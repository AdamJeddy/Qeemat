import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  getTrackedAlternativesSnapshot,
  saveTrackedAlternativesSnapshot,
  TRACKED_ALTERNATIVES_CACHE_VERSION,
  TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS,
  type TrackedAlternativesSnapshot,
  type TrackedAlternativesSnapshotInput
} from '../data/trackedAlternativesCache';
import {
  buildTrackedSearchQuery,
  evaluateMatchedAlternatives,
  matchTrackedAlternatives,
  resolveTrackedBrand,
  summarizeTrackedSearchCoverage,
  type TrackedAlternativeOffer,
  type TrackedAlternativesCoverage,
  type TrackedComparisonSummary,
  type TrackedPriceReference
} from '../domain/trackedAlternatives';
import { buildSearchRequests } from '../domain/discoverySearch';
import { loadTrackedAlternativesSearch, type TrackedAlternativesSearchResult } from '../domain/trackedAlternativesSearch';
import type { TrackedProduct } from '../domain/types';

export type TrackedAlternativesSearchIssue = 'failed' | 'partial';

export type TrackedAlternativesViewState = {
  query?: string;
  coverage: TrackedAlternativesCoverage;
  /** Current-run coverage while a search is running; cached coverage stays in `coverage`. */
  progressCoverage?: TrackedAlternativesCoverage;
  searching: boolean;
  /** True once a cached or live result exists (even when it has no matches). */
  hasData: boolean;
  fromCache: boolean;
  searchIssue?: TrackedAlternativesSearchIssue;
  offers: TrackedAlternativeOffer[];
  reference: TrackedPriceReference;
  summary?: TrackedComparisonSummary;
  observedAt?: string;
  canCheck: boolean;
};

export type UseTrackedAlternativesResult = {
  state: TrackedAlternativesViewState;
  check: () => void;
};

const EMPTY_COVERAGE: TrackedAlternativesCoverage = { totalStores: 0, checkedStores: 0, unavailableStores: [] };

/**
 * Cache-first state for the detail-screen "Also available at other places"
 * section. Opening the screen only reads the local snapshot; a network search
 * starts exclusively from the explicit Check/Refresh action. In-flight work is
 * cancelled and late updates are ignored when the product, query or screen
 * changes.
 */
export function useTrackedAlternatives(product: TrackedProduct): UseTrackedAlternativesResult {
  const brand = resolveTrackedBrand(product);
  const query = useMemo(() => buildTrackedSearchQuery(product), [product]);
  const requests = useMemo(
    () => (query ? buildSearchRequests(query).filter((request) => request.siteKey !== product.siteKey) : []),
    [query, product.siteKey]
  );
  const baseCoverage = useMemo<TrackedAlternativesCoverage>(() => ({
    ...EMPTY_COVERAGE,
    totalStores: new Set(requests.map((request) => request.siteKey)).size
  }), [requests]);
  const contextKey = [product.id, product.siteKey, product.title, brand ?? '', query ?? ''].join('\u0000');

  const [cachedSnapshot, setCachedSnapshot] = useState<TrackedAlternativesSnapshot>();
  const [liveResult, setLiveResult] = useState<TrackedAlternativesSearchResult>();
  const [searching, setSearching] = useState(false);
  const [searchIssue, setSearchIssue] = useState<TrackedAlternativesSearchIssue>();
  const [, setFreshnessTick] = useState(0);

  const productRef = useRef(product);
  productRef.current = product;
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const searchingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      searchingRef.current = false;
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        setFreshnessTick((value) => value + 1);
      }
    });
    return () => subscription?.remove();
  }, []);

  useEffect(() => {
    contextRef.current = contextKey;
    requestIdRef.current += 1;
    searchingRef.current = false;
    setSearching(false);
    setSearchIssue(undefined);
    setLiveResult(undefined);
    setCachedSnapshot(undefined);
    if (!query) {
      return undefined;
    }
    const contextAtStart = contextKey;
    let active = true;
    getTrackedAlternativesSnapshot(product.id)
      .then((snapshot) => {
        if (!active || contextRef.current !== contextAtStart || !snapshot) {
          return;
        }
        if (
          snapshot.query !== query ||
          snapshot.title !== product.title ||
          (snapshot.brand ?? undefined) !== (brand ?? undefined)
        ) {
          return;
        }
        setCachedSnapshot(snapshot);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [contextKey, product.id, product.title, query, brand]);

  const check = useCallback(() => {
    if (!query || requests.length === 0 || searchingRef.current) {
      return;
    }
    const contextAtStart = contextKey;
    const requestId = ++requestIdRef.current;
    searchingRef.current = true;
    setSearching(true);
    setSearchIssue(undefined);
    // Drop the previous live result at the start of a refresh. Cached rows
    // stay on screen through `currentCachedSnapshot`; partial updates only
    // drive the current-run progress text until the new run settles.
    setLiveResult(undefined);
    const isCurrent = () => mountedRef.current &&
      requestIdRef.current === requestId &&
      contextRef.current === contextAtStart;
    loadTrackedAlternativesSearch(query, {
      requests,
      isCancelled: () => !isCurrent(),
      onUpdate: (result) => {
        if (isCurrent()) {
          setLiveResult(result);
        }
      }
    }).then((result) => {
      if (!isCurrent()) {
        return;
      }
      searchingRef.current = false;
      setSearching(false);
      const coverage = summarizeTrackedSearchCoverage(requests, result.sources);
      if (coverage.checkedStores === 0) {
        // Keep any cached prices visible; never replace them with an empty page.
        setLiveResult(undefined);
        setSearchIssue('failed');
        return;
      }
      const current = productRef.current;
      const candidates = matchTrackedAlternatives(current, result.sources.flatMap((source) => source.products));
      const snapshotInput: TrackedAlternativesSnapshotInput = {
        query,
        title: current.title,
        brand: resolveTrackedBrand(current),
        candidates,
        coverage,
        observedAt: result.observedAt,
        savedAt: new Date().toISOString()
      };
      const snapshot: TrackedAlternativesSnapshot = {
        ...snapshotInput,
        version: TRACKED_ALTERNATIVES_CACHE_VERSION
      };
      setLiveResult(result);
      setCachedSnapshot(snapshot);
      setSearchIssue(coverage.unavailableStores.length > 0 ? 'partial' : undefined);
      saveTrackedAlternativesSnapshot(current.id, snapshotInput).catch(() => undefined);
    }).catch(() => {
      if (!isCurrent()) {
        return;
      }
      searchingRef.current = false;
      setSearching(false);
      setLiveResult(undefined);
      setSearchIssue('failed');
    });
  }, [query, requests, contextKey]);

  const liveCoverage = useMemo(
    () => (liveResult ? summarizeTrackedSearchCoverage(requests, liveResult.sources) : undefined),
    [liveResult, requests]
  );
  // Guard against a stale snapshot during the render before an effect resets
  // state after the tracked product or query changes.
  const currentCachedSnapshot = cachedSnapshot &&
    cachedSnapshot.version === TRACKED_ALTERNATIVES_CACHE_VERSION &&
    cachedSnapshot.query === query &&
    cachedSnapshot.title === product.title &&
    (cachedSnapshot.brand ?? undefined) === (brand ?? undefined)
    ? cachedSnapshot
    : undefined;
  // While refreshing with a usable cached snapshot, keep showing cached rows
  // and coverage; partial live updates only drive current-run progress until
  // the run settles. A first run with no cache can still stream partial rows.
  const useLive = Boolean(liveResult && liveCoverage && liveCoverage.checkedStores > 0) && (!searching || !currentCachedSnapshot);
  const coverage = useLive && liveCoverage ? liveCoverage : currentCachedSnapshot?.coverage ?? baseCoverage;
  const progressCoverage = searching ? (liveCoverage ?? { ...baseCoverage, checkedStores: 0 }) : undefined;
  const rawProducts = useMemo(
    () => (useLive && liveResult ? liveResult.sources.flatMap((source) => source.products) : []),
    [useLive, liveResult]
  );
  const candidates = useMemo(
    () => (useLive ? matchTrackedAlternatives(product, rawProducts) : currentCachedSnapshot?.candidates ?? []),
    [useLive, product, rawProducts, currentCachedSnapshot]
  );
  const livePricesStale = useLive && isObservationStale(liveResult?.observedAt);
  const cachedPricesStale = !useLive && currentCachedSnapshot !== undefined && isSavedSnapshotStale(currentCachedSnapshot);
  const pricesStale = livePricesStale || cachedPricesStale;
  useEffect(() => {
    if (pricesStale) {
      return undefined;
    }
    const expiresAt = useLive && liveResult
      ? (liveResult.observedAt ? Date.parse(liveResult.observedAt) : NaN)
      : currentCachedSnapshot
        ? Date.parse(currentCachedSnapshot.savedAt)
        : NaN;
    if (!Number.isFinite(expiresAt)) {
      return undefined;
    }
    const remaining = expiresAt + TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS - Date.now();
    if (remaining <= 0) {
      setFreshnessTick((value) => value + 1);
      return undefined;
    }
    const timer = setTimeout(() => setFreshnessTick((value) => value + 1), remaining + 1);
    return () => clearTimeout(timer);
  }, [pricesStale, useLive, liveResult, currentCachedSnapshot]);
  const evaluation = useMemo(
    () => evaluateMatchedAlternatives(product, candidates, { pricesStale }),
    [product, candidates, pricesStale]
  );
  const hasData = currentCachedSnapshot !== undefined || useLive;
  const fromCache = hasData && !useLive;
  const observedAt = useLive && liveResult ? liveResult.observedAt : currentCachedSnapshot?.observedAt;

  return {
    state: {
      ...(query ? { query } : {}),
      coverage,
      ...(progressCoverage ? { progressCoverage } : {}),
      searching,
      hasData,
      fromCache,
      ...(searchIssue ? { searchIssue } : {}),
      offers: evaluation.offers,
      reference: evaluation.reference,
      ...(hasData ? { summary: evaluation.summary } : {}),
      ...(observedAt ? { observedAt } : {}),
      canCheck: Boolean(query) && requests.length > 0
    },
    check
  };
}

function isSavedSnapshotStale(snapshot: TrackedAlternativesSnapshot): boolean {
  const savedAt = Date.parse(snapshot.savedAt);
  return !Number.isFinite(savedAt) || Date.now() - savedAt > TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS;
}

function isObservationStale(observedAt: string | undefined): boolean {
  const timestamp = observedAt ? Date.parse(observedAt) : NaN;
  return !Number.isFinite(timestamp) || Date.now() - timestamp > TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS;
}
