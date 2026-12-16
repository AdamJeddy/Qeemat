import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Small persisted recency index used to bound per-listing discovery stores.
 * Keys are encoded listing identities; values are the last time that listing's
 * stored data was observed/shown, in milliseconds since the epoch.
 */
export type DiscoveryListingIndex = Record<string, number>;

/** Undefined when no usable index is stored, so callers can rebuild it from data keys. */
export async function readDiscoveryListingIndex(indexKey: string): Promise<DiscoveryListingIndex | undefined> {
  try {
    const raw = await AsyncStorage.getItem(indexKey);
    if (!raw) {
      return undefined;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return undefined;
    }
    const entries = Object.entries(parsed as Record<string, unknown>)
      .filter(([key, value]) => Boolean(key) && typeof value === 'number' && Number.isFinite(value));
    return Object.fromEntries(entries) as DiscoveryListingIndex;
  } catch {
    return undefined;
  }
}

export function writeDiscoveryListingIndex(indexKey: string, index: DiscoveryListingIndex): Promise<void> {
  return AsyncStorage.setItem(indexKey, JSON.stringify(index));
}

/**
 * Keep at most `limit` entries, ordered by recency. Protected keys win ties
 * at the same recency (so a new batch is not pruned immediately), but an old
 * batch cannot displace entries with newer observations: seeding history from
 * a stale cache must not evict the recency window. The remainder is returned
 * for removal from the data prefix.
 */
export function pruneDiscoveryListingIndex(
  index: DiscoveryListingIndex,
  limit: number,
  protectedKeys: Iterable<string> = []
): { index: DiscoveryListingIndex; removed: string[] } {
  const entries = Object.entries(index);
  if (entries.length <= limit || limit <= 0) {
    return { index, removed: [] };
  }
  const protectedSet = new Set(protectedKeys);
  const sorted = [...entries].sort((left, right) =>
    right[1] - left[1] ||
    Number(protectedSet.has(right[0])) - Number(protectedSet.has(left[0])) ||
    left[0].localeCompare(right[0])
  );
  const kept = new Set(sorted.slice(0, limit).map(([key]) => key));
  const next: DiscoveryListingIndex = {};
  const removed: string[] = [];
  for (const [key, recency] of entries) {
    if (kept.has(key)) {
      next[key] = recency;
    } else {
      removed.push(key);
    }
  }
  return { index: next, removed };
}
