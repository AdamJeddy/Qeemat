import AsyncStorage from '@react-native-async-storage/async-storage';

import type { SavedSearchSource } from './discoverySearch';

export const DISCOVERY_WATCH_KEY = 'qeemat.discovery.watch.v1';
export const DISCOVERY_BACKGROUND_STATUS_KEY = 'qeemat.discovery.background-status.v1';
export const MAX_DEFAULT_EXPLORE_SOURCES = 60;
export const MAX_SEEN_COLLECTION_SOURCES = 80;
export const MAX_SEEN_SEARCH_SOURCES = 40;

export type DiscoverySeenCollectionSource = { id: string; seenAt: string };
export type DiscoverySeenSearchSource = { query: string; sourceId: string; seenAt: string };

export type DiscoveryWatch = {
  version: 1;
  defaultCollectionIds: string[];
  seenCollectionSources: DiscoverySeenCollectionSource[];
  seenSearchSources: DiscoverySeenSearchSource[];
};

export type DiscoveryBackgroundStopReason = 'no-work' | 'batch-complete' | 'budget' | 'yield';

export type DiscoveryBackgroundRun = {
  version: 1;
  lastStartedAt: string;
  lastCompletedAt: string;
  stopReason: DiscoveryBackgroundStopReason;
  attemptedKeys: string[];
  failedCount: number;
  skippedSourceCount: number;
};

let writes: Promise<unknown> = Promise.resolve();

function emptyWatch(): DiscoveryWatch {
  return {
    version: 1,
    defaultCollectionIds: [],
    seenCollectionSources: [],
    seenSearchSources: []
  };
}

async function readWatch(): Promise<DiscoveryWatch> {
  try {
    const raw = await AsyncStorage.getItem(DISCOVERY_WATCH_KEY);
    if (!raw) {
      return emptyWatch();
    }
    const value = JSON.parse(raw) as Partial<DiscoveryWatch>;
    return {
      version: 1,
      defaultCollectionIds: Array.isArray(value.defaultCollectionIds)
        ? [...new Set(value.defaultCollectionIds.filter((id): id is string => typeof id === 'string' && id.length > 0))].slice(0, MAX_DEFAULT_EXPLORE_SOURCES)
        : [],
      seenCollectionSources: normalizeSeenCollections(value.seenCollectionSources),
      seenSearchSources: normalizeSeenSearches(value.seenSearchSources)
    };
  } catch {
    return emptyWatch();
  }
}

async function writeWatch(watch: DiscoveryWatch): Promise<void> {
  await AsyncStorage.setItem(DISCOVERY_WATCH_KEY, JSON.stringify(watch));
}

function enqueue(work: () => Promise<void>): Promise<void> {
  const task = writes.then(work);
  writes = task.catch(() => undefined);
  return task;
}

export async function getDiscoveryWatch(): Promise<DiscoveryWatch> {
  return readWatch();
}

/** Persist the source set selected for the default Explore feed so background work can keep it warm. */
export function recordDefaultExploreSources(collectionIds: string[]): Promise<void> {
  const unique = [...new Set(collectionIds.filter((id) => typeof id === 'string' && id.length > 0))].slice(0, MAX_DEFAULT_EXPLORE_SOURCES);
  if (!unique.length) {
    return Promise.resolve();
  }
  return enqueue(async () => {
    const current = await readWatch();
    await writeWatch({ ...current, defaultCollectionIds: unique });
  });
}

/** Record sources that produced displayed Explore feed/search rows so background work updates them first. */
export function recordSeenExploreSources(input: { collectionIds?: string[]; searchSources?: SavedSearchSource[] }): Promise<void> {
  const collectionIds = [...new Set((input.collectionIds ?? []).filter((id) => typeof id === 'string' && id.length > 0))];
  const searchSources = (input.searchSources ?? []).filter((source) => source && typeof source.query === 'string' && typeof source.sourceId === 'string');
  if (!collectionIds.length && !searchSources.length) {
    return Promise.resolve();
  }
  const seenAt = new Date().toISOString();
  return enqueue(async () => {
    const current = await readWatch();
    const seenCollectionSources: DiscoverySeenCollectionSource[] = [];
    const seenCollectionIds = new Set<string>();
    for (const id of collectionIds) {
      if (!seenCollectionIds.has(id)) {
        seenCollectionIds.add(id);
        seenCollectionSources.push({ id, seenAt });
      }
    }
    for (const source of current.seenCollectionSources) {
      if (!seenCollectionIds.has(source.id)) {
        seenCollectionIds.add(source.id);
        seenCollectionSources.push(source);
      }
    }
    const seenSearchSources: DiscoverySeenSearchSource[] = [];
    const seenSearchKeys = new Set<string>();
    for (const source of searchSources) {
      const key = searchSourceKey(source.query, source.sourceId);
      if (!seenSearchKeys.has(key)) {
        seenSearchKeys.add(key);
        seenSearchSources.push({ query: source.query, sourceId: source.sourceId, seenAt });
      }
    }
    for (const source of current.seenSearchSources) {
      const key = searchSourceKey(source.query, source.sourceId);
      if (!seenSearchKeys.has(key)) {
        seenSearchKeys.add(key);
        seenSearchSources.push(source);
      }
    }
    await writeWatch({
      version: 1,
      defaultCollectionIds: current.defaultCollectionIds.slice(0, MAX_DEFAULT_EXPLORE_SOURCES),
      seenCollectionSources: seenCollectionSources.slice(0, MAX_SEEN_COLLECTION_SOURCES),
      seenSearchSources: seenSearchSources.slice(0, MAX_SEEN_SEARCH_SOURCES)
    });
  });
}

export function clearDiscoveryWatch(): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.removeItem(DISCOVERY_WATCH_KEY);
  });
}

export async function getDiscoveryBackgroundRun(): Promise<DiscoveryBackgroundRun | undefined> {
  try {
    const raw = await AsyncStorage.getItem(DISCOVERY_BACKGROUND_STATUS_KEY);
    if (!raw) {
      return undefined;
    }
    const value = JSON.parse(raw) as Partial<DiscoveryBackgroundRun>;
    if (
      value?.version !== 1 ||
      typeof value.lastStartedAt !== 'string' ||
      typeof value.lastCompletedAt !== 'string' ||
      !isStopReason(value.stopReason) ||
      !Array.isArray(value.attemptedKeys)
    ) {
      return undefined;
    }
    return {
      version: 1,
      lastStartedAt: value.lastStartedAt,
      lastCompletedAt: value.lastCompletedAt,
      stopReason: value.stopReason,
      attemptedKeys: value.attemptedKeys.filter((key): key is string => typeof key === 'string'),
      failedCount: typeof value.failedCount === 'number' ? value.failedCount : 0,
      skippedSourceCount: typeof value.skippedSourceCount === 'number' ? value.skippedSourceCount : 0
    };
  } catch {
    return undefined;
  }
}

export function saveDiscoveryBackgroundRun(run: Omit<DiscoveryBackgroundRun, 'version'>): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.setItem(DISCOVERY_BACKGROUND_STATUS_KEY, JSON.stringify({ version: 1, ...run }));
  });
}

export function clearDiscoveryBackgroundStatus(): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.removeItem(DISCOVERY_BACKGROUND_STATUS_KEY);
  });
}

function searchSourceKey(query: string, sourceId: string): string {
  return JSON.stringify([query.toLowerCase(), sourceId]);
}

function normalizeSeenCollections(value: unknown): DiscoverySeenCollectionSource[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((entry): entry is DiscoverySeenCollectionSource =>
      Boolean(entry) && typeof entry.id === 'string' && typeof entry.seenAt === 'string'
    )
    .slice(0, MAX_SEEN_COLLECTION_SOURCES);
}

function normalizeSeenSearches(value: unknown): DiscoverySeenSearchSource[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((entry): entry is DiscoverySeenSearchSource =>
      Boolean(entry) && typeof entry.query === 'string' && typeof entry.sourceId === 'string' && typeof entry.seenAt === 'string'
    )
    .slice(0, MAX_SEEN_SEARCH_SOURCES);
}

function isStopReason(value: unknown): value is DiscoveryBackgroundStopReason {
  return value === 'no-work' || value === 'batch-complete' || value === 'budget' || value === 'yield';
}
