import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DISCOVERY_PARSER_VERSION,
  getDiscoveryAttempt,
  getDiscoveryCache,
  listCachedDiscoveryCollectionIds
} from '../data/discovery';
import {
  getProductSearchCache,
  listSavedSearchSources,
  MAX_SAVED_SEARCH_SOURCES,
  SavedSearchSource
} from '../data/discoverySearch';
import {
  getDiscoveryWatch,
  saveDiscoveryBackgroundRun,
  DiscoveryBackgroundRun,
  DiscoveryBackgroundStopReason,
  DiscoveryWatch
} from '../data/discoveryWatch';
import { DISCOVERY_CACHE_TTL_MS, DiscoveryFetcher, isForegroundDiscoveryLoadActive, loadDiscoveryCatalog } from './discoveryCatalog';
import { waitForDiscoveryTimeout } from './backgroundScheduler';
import { refreshSavedSearchSource, SEARCH_CACHE_TTL_MS, type ProductSearchResult } from './discoverySearchCatalog';
import { DISCOVERY_SOURCE_MAPS } from './discoverySources';

const CURSOR_KEY = 'qeemat.discovery.background.cursor.v1';
export const DISCOVERY_BACKGROUND_BATCH_SIZE = 3;
/** Leaves headroom inside the 270-second Android headless task limit for cleanup and status writes. */
export const DISCOVERY_BACKGROUND_BUDGET_MS = 200_000;

type Dependencies = {
  collections: () => Promise<string[]>;
  searches: () => Promise<SavedSearchSource[]>;
  watch: () => Promise<DiscoveryWatch>;
  refreshCollection: (id: string) => Promise<unknown>;
  refreshSearch: (query: string, sourceId: string) => Promise<unknown>;
  isCollectionEligible: (id: string) => Promise<boolean>;
  isSearchEligible: (query: string, sourceId: string) => Promise<boolean>;
  shouldYield: () => boolean;
  now: () => number;
  budgetMs: number;
  saveRun: (run: Omit<DiscoveryBackgroundRun, 'version'>) => Promise<void>;
};

type CollectionJob = { key: string; kind: 'collection'; tier: 'priority' | 'fallback'; id: string; run: () => Promise<unknown> };
type SearchJob = { key: string; kind: 'search'; tier: 'priority' | 'fallback'; query: string; sourceId: string; run: () => Promise<unknown> };
type Job = CollectionJob | SearchJob;

/** Native deadlines continue while Android has paused ordinary JavaScript timers. */
export function createBackgroundFetcher(fetcher: DiscoveryFetcher, wait: (milliseconds: number) => Promise<void>): DiscoveryFetcher {
  return async (url, options) => {
    const controller = new AbortController();
    if (options?.signal?.aborted) { controller.abort(); }
    else { options?.signal?.addEventListener('abort', () => controller.abort(), { once: true }); }
    const deadline = wait(18000).then(() => { controller.abort(); throw new Error('Discovery request timed out'); });
    const response = await Promise.race([fetcher(url, { ...options, signal: controller.signal }), deadline]);
    return {
      ok: response.ok,
      ...('status' in response ? { status: response.status } : {}),
      json: () => Promise.race([response.json(), deadline]),
      ...(response.text ? { text: () => Promise.race([response.text!(), deadline]) } : {})
    };
  };
}

/**
 * Refresh a bounded batch of saved Explore sources. Default-feed and seen
 * sources are visited first, fresh/recently-failed sources do not consume batch
 * slots, and the run stops cleanly when the native budget or foreground work
 * asks it to yield.
 */
export async function runDiscoveryBackgroundRefresh(overrides: Partial<Dependencies> = {}): Promise<void> {
  const backgroundFetch = createBackgroundFetcher(fetch, waitForDiscoveryTimeout);
  const shouldYield = overrides.shouldYield ?? isForegroundDiscoveryLoadActive;
  const now = overrides.now ?? Date.now;
  const searchCacheReads = new Map<string, Promise<ProductSearchResult | undefined>>();
  const defaultSearchEligibility = async (query: string, sourceId: string): Promise<boolean> => {
    const key = query.toLowerCase();
    let read = searchCacheReads.get(key);
    if (!read) {
      read = getProductSearchCache(query);
      searchCacheReads.set(key, read);
    }
    return isCachedSearchSourceEligible(await read, sourceId);
  };
  const defaultRefreshCollection = async (id: string): Promise<'ok' | 'failed' | 'cancelled'> => {
    if (!DISCOVERY_SOURCE_MAPS.some((source) => source.id === id)) { return 'ok'; }
    const result = await loadDiscoveryCatalog(backgroundFetch, {
      scope: { collectionId: id },
      priority: 'background',
      isCancelled: shouldYield
    });
    // The worker stops between sources when foreground Explore becomes active;
    // refreshing:true means this collection was not actually refreshed.
    if (shouldYield() && result.refreshing) { return 'cancelled'; }
    const source = result.sources?.find((entry) => entry.id === id);
    return source && !source.failed && !result.failedCollectionIds.includes(id) ? 'ok' : 'failed';
  };
  const deps: Dependencies = {
    collections: listCachedDiscoveryCollectionIds,
    searches: listSavedSearchSources,
    watch: getDiscoveryWatch,
    refreshCollection: defaultRefreshCollection,
    refreshSearch: (query, sourceId) => refreshSavedSearchSource(query, sourceId, backgroundFetch, shouldYield),
    isCollectionEligible: defaultIsCollectionEligible,
    isSearchEligible: overrides.isSearchEligible ?? defaultSearchEligibility,
    shouldYield,
    now,
    budgetMs: DISCOVERY_BACKGROUND_BUDGET_MS,
    saveRun: saveDiscoveryBackgroundRun,
    ...overrides
  };
  // Capture the real run start before loading sources or checking eligibility
  // so the diagnostic status reflects the whole run, not just its job loop.
  const statusStartedAt = new Date().toISOString();
  const startedAt = now();
  console.info('[Discovery refresh] Loading saved sources');
  const [collectionIds, searchSources, cursor, watch] = await Promise.all([
    deps.collections(),
    deps.searches(),
    AsyncStorage.getItem(CURSOR_KEY),
    deps.watch()
  ]);
  const candidates = buildCandidateJobs(collectionIds, searchSources, watch, deps);
  const eligibility = new Map<string, boolean>();
  await Promise.all(candidates.map(async (job) => {
    try {
      eligibility.set(job.key, job.kind === 'collection' ? await deps.isCollectionEligible(job.id) : await deps.isSearchEligible(job.query, job.sourceId));
    } catch {
      eligibility.set(job.key, true);
    }
  }));
  const skippedSourceCount = [...eligibility.values()].filter((eligible) => !eligible).length;
  // Apply the saved-search cap only to eligible jobs so uncached/cancelled
  // sources and seen entries that have fallen out of the cache cannot starve
  // productive fallback searches. Keep cursor lookup in the full candidate
  // list, however: a source refreshed by the previous run becomes ineligible
  // for the next 24 hours, and filtering it out before reading the cursor
  // would restart the rotation from the first eligible source every time.
  const eligibleKeys = new Set<string>();
  let searchJobCount = 0;
  for (const job of candidates) {
    if (!eligibility.get(job.key)) { continue; }
    if (job.kind === 'search') {
      if (searchJobCount >= MAX_SAVED_SEARCH_SOURCES) { continue; }
      searchJobCount++;
    }
    eligibleKeys.add(job.key);
  }
  const attemptedKeys: string[] = [];
  let failedCount = 0;
  let stopReason: DiscoveryBackgroundStopReason = 'no-work';
  if (candidates.length) {
    stopReason = 'batch-complete';
    const cursorIndex = candidates.findIndex((job) => job.key === cursor);
    const firstFallbackIndex = candidates.findIndex((job) => job.tier === 'fallback');
    const cursorInFallback = cursorIndex >= 0 && firstFallbackIndex >= 0 && cursorIndex >= firstFallbackIndex;
    // If the previous run ended in the fallback rotation, start with any
    // eligible default/seen sources instead of waiting for the whole fallback
    // list to wrap around.
    const priorityPending = cursorInFallback &&
      candidates.slice(0, firstFallbackIndex).some((job) => eligibleKeys.has(job.key));
    const start = priorityPending ? 0 : cursorIndex >= 0 ? (cursorIndex + 1) % candidates.length : 0;
    let ran = 0;
    for (let offset = 0; offset < candidates.length && ran < DISCOVERY_BACKGROUND_BATCH_SIZE; offset++) {
      if (deps.shouldYield()) { stopReason = 'yield'; break; }
      if (deps.now() - startedAt >= deps.budgetMs) { stopReason = 'budget'; break; }
      const job = candidates[(start + offset) % candidates.length];
      if (!eligibleKeys.has(job.key)) { continue; }
      console.info(`[Discovery refresh] Starting source ${ran + 1}`);
      attemptedKeys.push(job.key);
      let failed = false;
      let cancelled = false;
      try {
        const outcome = await job.run();
        cancelled = outcome === 'cancelled';
        failed = outcome === 'failed' || outcome === false;
      } catch {
        failed = true;
      }
      if (cancelled) {
        stopReason = 'yield';
        break;
      }
      ran++;
      if (failed) { failedCount++; console.warn('[Discovery refresh] A source could not refresh'); }
      console.info(`[Discovery refresh] Finished source ${ran}`);
      await AsyncStorage.setItem(CURSOR_KEY, job.key);
      console.info(`[Discovery refresh] Saved progress ${ran}`);
    }
    if (ran === 0 && stopReason === 'batch-complete') { stopReason = 'no-work'; }
  } else {
    console.info('[Discovery refresh] No saved sources');
  }
  try {
    await deps.saveRun({
      lastStartedAt: statusStartedAt,
      lastCompletedAt: new Date().toISOString(),
      stopReason,
      attemptedKeys,
      failedCount,
      skippedSourceCount
    });
  } catch { /* Status is diagnostic only; never fail a refresh because it could not be written. */ }
}

function buildCandidateJobs(
  collectionIds: string[],
  searchSources: SavedSearchSource[],
  watch: DiscoveryWatch | undefined,
  deps: Dependencies
): Job[] {
  const defaultCollectionIds = [...new Set((watch?.defaultCollectionIds ?? []).filter(Boolean))].sort();
  const seenCollectionIds = [...new Set((watch?.seenCollectionSources ?? []).map((source) => source.id).filter(Boolean))].sort();
  const seenSearchSources = uniqueSearchSources((watch?.seenSearchSources ?? []).map((source) => ({ query: source.query, sourceId: source.sourceId })))
    .sort(compareSearchSources);
  const cachedCollectionIds = [...new Set(collectionIds)].sort();
  const savedSearchSources = uniqueSearchSources(searchSources).sort(compareSearchSources);
  const ordered: Job[] = [];
  const addedKeys = new Set<string>();
  const addCollection = (id: string): void => {
    const key = collectionJobKey(id);
    if (addedKeys.has(key)) { return; }
    addedKeys.add(key);
    ordered.push({ key, kind: 'collection', tier: 'priority', id, run: () => deps.refreshCollection(id) });
  };
  const addSearch = (source: SavedSearchSource): void => {
    const key = searchJobKey(source.query, source.sourceId);
    if (addedKeys.has(key)) { return; }
    addedKeys.add(key);
    ordered.push({ key, kind: 'search', tier: 'priority', query: source.query, sourceId: source.sourceId, run: () => deps.refreshSearch(source.query, source.sourceId) });
  };
  // Priority: default Explore feed, then sources that produced seen rows, then
  // the existing interleaved rotation through other cached/saved sources.
  for (const id of defaultCollectionIds) { addCollection(id); }
  for (const id of seenCollectionIds) { addCollection(id); }
  for (const source of seenSearchSources) { addSearch(source); }
  const fallbackCollections = cachedCollectionIds.filter((id) => !addedKeys.has(collectionJobKey(id)));
  const fallbackSearches = savedSearchSources.filter((source) => !addedKeys.has(searchJobKey(source.query, source.sourceId)));
  const collectionJobs: Job[] = fallbackCollections.map((id) => ({ key: collectionJobKey(id), kind: 'collection', tier: 'fallback', id, run: () => deps.refreshCollection(id) }));
  const searchJobs: Job[] = fallbackSearches.map((source) => ({
    key: searchJobKey(source.query, source.sourceId), kind: 'search', tier: 'fallback', query: source.query, sourceId: source.sourceId,
    run: () => deps.refreshSearch(source.query, source.sourceId)
  }));
  for (let index = 0; index < Math.max(collectionJobs.length, searchJobs.length); index++) {
    const collectionJob = collectionJobs[index];
    if (collectionJob && !addedKeys.has(collectionJob.key)) { addedKeys.add(collectionJob.key); ordered.push(collectionJob); }
    const searchJob = searchJobs[index];
    if (searchJob && !addedKeys.has(searchJob.key)) {
      addedKeys.add(searchJob.key);
      ordered.push(searchJob);
    }
  }
  return ordered;
}

async function defaultIsCollectionEligible(id: string): Promise<boolean> {
  const [cached, attempt] = await Promise.all([getDiscoveryCache(id), getDiscoveryAttempt(id)]);
  const now = Date.now();
  const fresh = cached?.parserVersion === DISCOVERY_PARSER_VERSION && isRecent(Date.parse(cached.fetchedAt), now, DISCOVERY_CACHE_TTL_MS);
  const recentFailure = Boolean(attempt?.failed && isRecent(attempt.attemptedAt, now, DISCOVERY_CACHE_TTL_MS));
  return !fresh && !recentFailure;
}

function isCachedSearchSourceEligible(cache: ProductSearchResult | undefined, sourceId: string): boolean {
  const source = cache?.sources.find((entry) => entry.request.id === sourceId);
  if (!cache || !source) {
    return false;
  }
  return !(source.observedAt && isRecent(Date.parse(source.observedAt), Date.now(), SEARCH_CACHE_TTL_MS));
}

function collectionJobKey(id: string): string {
  return JSON.stringify(['collection', id]);
}

function searchJobKey(query: string, sourceId: string): string {
  return JSON.stringify(['search', query.toLowerCase(), sourceId]);
}

function uniqueSearchSources(sources: SavedSearchSource[]): SavedSearchSource[] {
  const unique = new Map<string, SavedSearchSource>();
  for (const source of sources) {
    if (!source || typeof source.query !== 'string' || typeof source.sourceId !== 'string') { continue; }
    unique.set(searchJobKey(source.query, source.sourceId), { query: source.query, sourceId: source.sourceId });
  }
  return [...unique.values()];
}

function compareSearchSources(left: SavedSearchSource, right: SavedSearchSource): number {
  return `${left.query}\0${left.sourceId}`.localeCompare(`${right.query}\0${right.sourceId}`);
}

function isRecent(timestamp: number, now: number, ttlMs: number): boolean {
  return Number.isFinite(timestamp) && now >= timestamp && now - timestamp < ttlMs;
}
