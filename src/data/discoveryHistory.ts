import AsyncStorage from '@react-native-async-storage/async-storage';

import { discoveryListingKey } from '../domain/discoveryChanges';
import type { DiscoveryObservation } from '../domain/discoveryChanges';
import type { DiscoveryProduct } from '../domain/types';
import {
  pruneDiscoveryListingIndex,
  readDiscoveryListingIndex,
  writeDiscoveryListingIndex,
  DiscoveryListingIndex
} from './discoveryRetention';

export type { DiscoveryObservation } from '../domain/discoveryChanges';

export const DISCOVERY_HISTORY_PREFIX = 'qeemat.discovery.history.v1.';
export const DISCOVERY_HISTORY_INDEX_KEY = 'qeemat.discovery.history.index.v1';
export const MAX_OBSERVATIONS_PER_LISTING = 30;
/** Upper bound on listings with stored observation history; least recently observed listings are pruned. */
export const MAX_DISCOVERY_HISTORY_LISTINGS = 300;
let writes: Promise<unknown> = Promise.resolve();

function storageKey(product: Pick<DiscoveryProduct, 'siteKey' | 'id' | 'url'>): string {
  return `${DISCOVERY_HISTORY_PREFIX}${discoveryListingKey(product)}`;
}

/** Read the stored observations without waiting for queued writes (used inside the write queue). */
async function readHistories(products: DiscoveryProduct[]): Promise<Record<string, DiscoveryObservation[]>> {
  const unique = [...new Map(products.filter(Boolean).map((product) => [discoveryListingKey(product), product])).values()];
  if (!unique.length) {
    return {};
  }
  const pending = AsyncStorage.multiGet(unique.map(storageKey));
  // multiGet normally waits for a JS timer, which Android can pause in the background.
  AsyncStorage.flushGetRequests();
  const stored = await pending;
  const histories: Record<string, DiscoveryObservation[]> = {};
  for (const [entryKey, raw] of stored) {
    if (!entryKey.startsWith(DISCOVERY_HISTORY_PREFIX)) {
      continue;
    }
    histories[entryKey.slice(DISCOVERY_HISTORY_PREFIX.length)] = parseObservations(raw);
  }
  return histories;
}

/** Batched read for surfaces that inspect several listings at once (the compare sheet). */
export function getDiscoveryHistories(products: DiscoveryProduct[]): Promise<Record<string, DiscoveryObservation[]>> {
  return writes.then(() => readHistories(products)).catch(() => ({}));
}

export async function getDiscoveryHistory(product: DiscoveryProduct): Promise<DiscoveryObservation[]> {
  const histories = await getDiscoveryHistories([product]);
  return histories[discoveryListingKey(product)] ?? [];
}

/** Serialize writes so concurrent retailer searches cannot overwrite observations. */
export function recordDiscoveryObservations(products: DiscoveryProduct[]): Promise<DiscoveryProduct[]> {
  const task = writes.then(async () => {
    if (!products.length) {
      return [];
    }
    const keys = [...new Set(products.map(storageKey))];
    const pending = AsyncStorage.multiGet(keys);
    AsyncStorage.flushGetRequests();
    const stored = await pending;
    const histories = new Map<string, DiscoveryObservation[]>();
    for (const [entryKey, raw] of stored) {
      histories.set(entryKey, parseObservations(raw));
    }
    const changed = new Set<string>();
    const results: DiscoveryProduct[] = [];
    for (const product of products) {
      const entryKey = storageKey(product);
      const history = histories.get(entryKey) ?? [];
      const current: DiscoveryObservation = { priceMinor: product.priceMinor, currency: product.currency, priceBasis: product.priceBasis,
        hasPriceRange: product.hasPriceRange, availability: product.availability, observedAt: product.observedAt };
      const previous = history.filter((entry) => entry.observedAt < current.observedAt && entry.priceMinor !== undefined &&
        entry.currency === current.currency && entry.priceBasis === current.priceBasis && Boolean(entry.hasPriceRange) === Boolean(current.hasPriceRange)).at(-1);
      if (!history.some((entry) => entry.observedAt === current.observedAt)) {
        const next = [...history, current].sort((a, b) => a.observedAt.localeCompare(b.observedAt)).slice(-MAX_OBSERVATIONS_PER_LISTING);
        histories.set(entryKey, next);
        changed.add(entryKey);
      }
      results.push({ ...product, previousPriceMinor: current.priceMinor === undefined ? undefined : previous?.priceMinor, previousObservedAt: previous?.observedAt });
    }
    if (changed.size) {
      await AsyncStorage.multiSet([...changed].map((entryKey) => [entryKey, JSON.stringify(histories.get(entryKey))]));
    }
    await updateHistoryIndex(products, histories);
    return results;
  });
  writes = task.catch(() => undefined);
  return task;
}

export function clearDiscoveryHistory(): Promise<void> {
  const task = writes.then(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((entryKey) =>
      entryKey.startsWith(DISCOVERY_HISTORY_PREFIX) || entryKey === DISCOVERY_HISTORY_INDEX_KEY
    );
    if (keys.length) {
      await AsyncStorage.multiRemove(keys);
    }
  });
  writes = task.catch(() => undefined);
  return task;
}

async function updateHistoryIndex(products: DiscoveryProduct[], histories: Map<string, DiscoveryObservation[]>): Promise<void> {
  const loaded = await loadHistoryIndex();
  let index = loaded.index;
  let indexChanged = loaded.rebuilt;
  const batchListingKeys: string[] = [];
  for (const product of products) {
    const listingKey = discoveryListingKey(product);
    batchListingKeys.push(listingKey);
    const latest = latestObservedMs(histories.get(storageKey(product)) ?? []);
    if (latest !== undefined) {
      const next = Math.max(index[listingKey] ?? 0, latest);
      if (index[listingKey] !== next) {
        index[listingKey] = next;
        indexChanged = true;
      }
    }
  }
  let removedKeys: string[] = [];
  if (Object.keys(index).length > MAX_DISCOVERY_HISTORY_LISTINGS) {
    const pruned = pruneDiscoveryListingIndex(index, MAX_DISCOVERY_HISTORY_LISTINGS, batchListingKeys);
    index = pruned.index;
    removedKeys = pruned.removed.map((listingKey) => `${DISCOVERY_HISTORY_PREFIX}${listingKey}`);
    indexChanged = true;
  }
  if (removedKeys.length) {
    await AsyncStorage.multiRemove(removedKeys);
  }
  if (indexChanged) {
    await writeDiscoveryListingIndex(DISCOVERY_HISTORY_INDEX_KEY, index);
  }
}

async function loadHistoryIndex(): Promise<{ index: DiscoveryListingIndex; rebuilt: boolean }> {
  const index = await readDiscoveryListingIndex(DISCOVERY_HISTORY_INDEX_KEY);
  if (index) {
    return { index, rebuilt: false };
  }
  return { index: await rebuildHistoryIndex(), rebuilt: true };
}

async function rebuildHistoryIndex(): Promise<DiscoveryListingIndex> {
  const keys = (await AsyncStorage.getAllKeys()).filter((entryKey) => entryKey.startsWith(DISCOVERY_HISTORY_PREFIX));
  if (!keys.length) {
    return {};
  }
  const pending = AsyncStorage.multiGet(keys);
  AsyncStorage.flushGetRequests();
  const entries = await pending;
  const index: DiscoveryListingIndex = {};
  for (const [entryKey, raw] of entries) {
    const latest = latestObservedMs(parseObservations(raw));
    if (latest !== undefined) {
      index[entryKey.slice(DISCOVERY_HISTORY_PREFIX.length)] = latest;
    }
  }
  return index;
}

function parseObservations(raw: string | null): DiscoveryObservation[] {
  try {
    const value = JSON.parse(raw ?? '[]') as unknown;
    return Array.isArray(value)
      ? value.filter((entry): entry is DiscoveryObservation => Boolean(entry) && typeof entry === 'object' && typeof (entry as { observedAt?: unknown }).observedAt === 'string')
      : [];
  } catch {
    return [];
  }
}

function latestObservedMs(history: DiscoveryObservation[]): number | undefined {
  let latest: number | undefined;
  for (const entry of history) {
    const time = Date.parse(entry.observedAt);
    if (Number.isFinite(time) && (latest === undefined || time > latest)) {
      latest = time;
    }
  }
  return latest;
}
