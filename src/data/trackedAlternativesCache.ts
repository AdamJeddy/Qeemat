import AsyncStorage from '@react-native-async-storage/async-storage';

import type { TrackedAlternativesCoverage } from '../domain/trackedAlternatives';
import type { DiscoveryProduct } from '../domain/types';

export const TRACKED_ALTERNATIVES_CACHE_KEY = 'qeemat.tracked.alternatives.v1';
/** Bump when matcher/claim semantics change so old snapshots are ignored. */
export const TRACKED_ALTERNATIVES_CACHE_VERSION = 3;
/** Snapshots older than this are ignored completely. */
export const TRACKED_ALTERNATIVES_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Saved snapshots older than this stay visible but cannot support claims. */
export const TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED_TRACKERS = 12;
const MAX_CACHED_CANDIDATES = 100;

let writes: Promise<unknown> = Promise.resolve();
let globalGeneration = 0;
const productGenerations = new Map<string, number>();

/**
 * Compact cache for the detail-screen other-store section. It stores only
 * conservatively matched candidates and coverage metadata, never raw search
 * pages or Explore's shared search cache. Match/title/brand fields let the
 * hook reject a snapshot if the tracked product's identity changed.
 *
 * Writes, deletes and clears share one queue so a read/clear cannot race a
 * pending save. A clear or tracker deletion invalidates saves requested before
 * it, and reads wait for already-requested writes to finish.
 */
export type TrackedAlternativesSnapshot = {
  version: number;
  query: string;
  title: string;
  brand?: string;
  candidates: DiscoveryProduct[];
  coverage: TrackedAlternativesCoverage;
  observedAt: string;
  savedAt: string;
};

export type TrackedAlternativesSnapshotInput = Omit<TrackedAlternativesSnapshot, 'version'>;

type SnapshotCache = Record<string, TrackedAlternativesSnapshot>;

function generationFor(productKey: string): string {
  return `${globalGeneration}:${productGenerations.get(productKey) ?? 0}`;
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = writes.then(task);
  writes = run.catch(() => undefined);
  return run;
}

async function read(now = Date.now()): Promise<SnapshotCache> {
  try {
    const value = JSON.parse(await AsyncStorage.getItem(TRACKED_ALTERNATIVES_CACHE_KEY) ?? '{}');
    if (!value || Array.isArray(value) || typeof value !== 'object') {
      return {};
    }
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).filter(([, entry]) => isFreshSnapshot(entry, now))
    ) as SnapshotCache;
  } catch {
    return {};
  }
}

export async function getTrackedAlternativesSnapshot(productId: number): Promise<TrackedAlternativesSnapshot | undefined> {
  // Do not miss a write that completed just before this read, or read half-
  // written state while a save/clear is still in the queue.
  await writes.catch(() => undefined);
  const snapshot = (await read())[String(productId)];
  return isFreshSnapshot(snapshot) ? snapshot : undefined;
}

export function saveTrackedAlternativesSnapshot(
  productId: number,
  snapshot: TrackedAlternativesSnapshotInput
): Promise<unknown> {
  const productKey = String(productId);
  const generation = generationFor(productKey);
  return enqueue(async () => {
    // A clear or deletion requested after this save supersedes it.
    if (generation !== generationFor(productKey)) {
      return;
    }
    const cache = await read();
    cache[productKey] = {
      ...snapshot,
      version: TRACKED_ALTERNATIVES_CACHE_VERSION,
      candidates: snapshot.candidates.slice(0, MAX_CACHED_CANDIDATES)
    };
    const entries = Object.entries(cache)
      .sort(([, left], [, right]) => right.savedAt.localeCompare(left.savedAt))
      .slice(0, MAX_CACHED_TRACKERS);
    await AsyncStorage.setItem(TRACKED_ALTERNATIVES_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  });
}

/** Remove cached alternatives for deleted trackers so deleted products leave no data behind. */
export function deleteTrackedAlternativesSnapshots(productIds: readonly number[]): Promise<unknown> {
  const keys = [...new Set(productIds.map((id) => String(id)))];
  for (const key of keys) {
    productGenerations.set(key, (productGenerations.get(key) ?? 0) + 1);
  }
  return enqueue(async () => {
    if (keys.length === 0) {
      return;
    }
    const cache = await read();
    let changed = false;
    for (const key of keys) {
      if (key in cache) {
        delete cache[key];
        changed = true;
      }
    }
    if (!changed) {
      return;
    }
    const entries = Object.entries(cache);
    if (entries.length > 0) {
      await AsyncStorage.setItem(TRACKED_ALTERNATIVES_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } else {
      await AsyncStorage.removeItem(TRACKED_ALTERNATIVES_CACHE_KEY);
    }
  });
}

/** Clear all cached alternatives and prevent older pending saves from resurrecting them. */
export function clearTrackedAlternativesCache(): Promise<unknown> {
  globalGeneration += 1;
  return enqueue(async () => {
    await AsyncStorage.removeItem(TRACKED_ALTERNATIVES_CACHE_KEY);
  });
}

function isFreshSnapshot(value: unknown, now = Date.now()): value is TrackedAlternativesSnapshot {
  if (!isSnapshotShape(value)) {
    return false;
  }
  const savedAt = Date.parse(value.savedAt);
  return Number.isFinite(savedAt) && now - savedAt <= TRACKED_ALTERNATIVES_CACHE_MAX_AGE_MS;
}

function isSnapshotShape(value: unknown): value is TrackedAlternativesSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const entry = value as Partial<TrackedAlternativesSnapshot>;
  const coverage = entry.coverage as Partial<TrackedAlternativesCoverage> | undefined;
  return entry.version === TRACKED_ALTERNATIVES_CACHE_VERSION &&
    typeof entry.query === 'string' &&
    typeof entry.title === 'string' &&
    (entry.brand === undefined || typeof entry.brand === 'string') &&
    Array.isArray(entry.candidates) &&
    Boolean(coverage) &&
    typeof coverage?.totalStores === 'number' &&
    typeof coverage?.checkedStores === 'number' &&
    Array.isArray(coverage?.unavailableStores) &&
    typeof entry.observedAt === 'string' &&
    typeof entry.savedAt === 'string';
}
