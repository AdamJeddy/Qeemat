import AsyncStorage from '@react-native-async-storage/async-storage';

import type { TrackedAlternativesCoverage } from '../domain/trackedAlternatives';
import type { DiscoveryProduct } from '../domain/types';

export const TRACKED_ALTERNATIVES_CACHE_KEY = 'qeemat.tracked.alternatives.v1';
const MAX_CACHED_TRACKERS = 12;
const MAX_CACHED_CANDIDATES = 100;
let writes: Promise<unknown> = Promise.resolve();

/**
 * Compact cache for the detail-screen other-store section. It stores only
 * conservatively matched candidates and coverage metadata, never raw search
 * pages or Explore's shared search cache. Match/title/brand fields let the
 * hook reject a snapshot if the tracked product's identity changed.
 */
export type TrackedAlternativesSnapshot = {
  query: string;
  title: string;
  brand?: string;
  candidates: DiscoveryProduct[];
  coverage: TrackedAlternativesCoverage;
  observedAt: string;
  savedAt: string;
};

type SnapshotCache = Record<string, TrackedAlternativesSnapshot>;

async function read(): Promise<SnapshotCache> {
  try {
    const value = JSON.parse(await AsyncStorage.getItem(TRACKED_ALTERNATIVES_CACHE_KEY) ?? '{}');
    if (!value || Array.isArray(value) || typeof value !== 'object') {
      return {};
    }
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([, entry]) => isSnapshot(entry))) as SnapshotCache;
  } catch {
    return {};
  }
}

export async function getTrackedAlternativesSnapshot(productId: number): Promise<TrackedAlternativesSnapshot | undefined> {
  const snapshot = (await read())[String(productId)];
  return isSnapshot(snapshot) ? snapshot : undefined;
}

export function saveTrackedAlternativesSnapshot(
  productId: number,
  snapshot: TrackedAlternativesSnapshot
): Promise<unknown> {
  const write = writes.then(async () => {
    const cache = await read();
    cache[String(productId)] = {
      ...snapshot,
      candidates: snapshot.candidates.slice(0, MAX_CACHED_CANDIDATES)
    };
    const entries = Object.entries(cache)
      .sort(([, left], [, right]) => right.savedAt.localeCompare(left.savedAt))
      .slice(0, MAX_CACHED_TRACKERS);
    await AsyncStorage.setItem(TRACKED_ALTERNATIVES_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  });
  writes = write.catch(() => undefined);
  return write;
}

function isSnapshot(value: unknown): value is TrackedAlternativesSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const entry = value as Partial<TrackedAlternativesSnapshot>;
  const coverage = entry.coverage as Partial<TrackedAlternativesCoverage> | undefined;
  return typeof entry.query === 'string' &&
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
