import AsyncStorage from '@react-native-async-storage/async-storage';

import { discoveryListingKey } from '../domain/discoveryChanges';
import type { DiscoverySeenBaseline } from '../domain/discoveryChanges';
import type { PriceBasis } from '../domain/priceBasis';
import type { Availability, DiscoveryProduct } from '../domain/types';
import {
  pruneDiscoveryListingIndex,
  readDiscoveryListingIndex,
  writeDiscoveryListingIndex,
  DiscoveryListingIndex
} from './discoveryRetention';

export const DISCOVERY_SEEN_PREFIX = 'qeemat.discovery.seen.v1.';
export const DISCOVERY_SEEN_INDEX_KEY = 'qeemat.discovery.seen.index.v1';
/** Upper bound on stored last-seen listings; the least recently seen entries are pruned. */
export const MAX_DISCOVERY_SEEN_LISTINGS = 500;
let writes: Promise<unknown> = Promise.resolve();

export type RecordDiscoverySeenOptions = {
  /** Override for deterministic tests. Defaults to the time of the write. */
  seenAt?: string;
  /**
   * Checked before the queued write starts and again before it commits. A
   * cancelled or superseded Explore view passes a guard here so listings that
   * are no longer on screen never become "seen".
   */
  isCurrent?: () => boolean;
};

function storageKey(product: Pick<DiscoveryProduct, 'siteKey' | 'id' | 'url'>): string {
  return `${DISCOVERY_SEEN_PREFIX}${discoveryListingKey(product)}`;
}

/** Read stored baselines without waiting for queued writes (used inside the write queue). */
async function readBaselines(products: DiscoveryProduct[]): Promise<Record<string, DiscoverySeenBaseline>> {
  const unique = deduplicate(products);
  if (!unique.length) {
    return {};
  }
  const pending = AsyncStorage.multiGet(unique.map(storageKey));
  // multiGet normally waits for a JS timer, which Android can pause in the background.
  AsyncStorage.flushGetRequests();
  const stored = await pending;
  const baselines: Record<string, DiscoverySeenBaseline> = {};
  for (const [entryKey, raw] of stored) {
    if (!entryKey.startsWith(DISCOVERY_SEEN_PREFIX)) {
      continue;
    }
    const baseline = parseBaseline(raw);
    if (baseline) {
      baselines[entryKey.slice(DISCOVERY_SEEN_PREFIX.length)] = baseline;
    }
  }
  return baselines;
}

/**
 * Read the last-seen baseline for the requested listings. Waits for queued
 * writes so a view never compares against a baseline that is still being saved.
 */
export function getDiscoverySeenBaselines(products: DiscoveryProduct[]): Promise<Record<string, DiscoverySeenBaseline>> {
  return writes.then(() => readBaselines(products)).catch(() => ({}));
}

export async function getDiscoverySeenBaseline(product: DiscoveryProduct): Promise<DiscoverySeenBaseline | undefined> {
  const baselines = await getDiscoverySeenBaselines([product]);
  return baselines[discoveryListingKey(product)];
}

/**
 * Record what the shopper was actually shown for each listing.
 *
 * A newer (or same-time) observation replaces the stored baseline. An older
 * observation never regresses a newer baseline: a cached Explore view cannot
 * overwrite a fresher observation the shopper already saw elsewhere. Writes
 * are serialized through a promise queue, and the set of stored listings is
 * bounded, with the least recently seen entries pruned.
 */
export function recordDiscoverySeen(products: DiscoveryProduct[], options: RecordDiscoverySeenOptions = {}): Promise<void> {
  const task = writes.then(async () => {
    if (options.isCurrent && !options.isCurrent()) {
      return;
    }
    const unique = deduplicate(products);
    if (!unique.length) {
      return;
    }
    const pending = AsyncStorage.multiGet(unique.map(storageKey));
    AsyncStorage.flushGetRequests();
    const stored = await pending;
    if (options.isCurrent && !options.isCurrent()) {
      return;
    }
    const storedByKey = new Map(stored.map(([entryKey, raw]) => [entryKey, raw]));
    const seenAt = normalizeSeenAt(options.seenAt);
    const seenTime = Date.parse(seenAt);
    const loaded = await loadSeenIndex();
    let index = loaded.index;
    let indexChanged = loaded.rebuilt;
    const updates: [string, string][] = [];
    const updatedListingKeys: string[] = [];

    for (const product of unique) {
      const listingKey = discoveryListingKey(product);
      const entryKey = storageKey(product);
      const existing = parseBaseline(storedByKey.get(entryKey) ?? null);
      const baseline = toBaseline(product, seenAt);
      const existingTime = existing ? timeOf(existing.observedAt) : undefined;
      const currentTime = timeOf(baseline.observedAt);
      // No baseline yet, or this observation is at least as recent as the stored one.
      if (existing && (currentTime === undefined || (existingTime !== undefined && currentTime < existingTime))) {
        continue;
      }
      updates.push([entryKey, JSON.stringify(baseline)]);
      updatedListingKeys.push(listingKey);
      const recency = Number.isFinite(seenTime) ? Math.max(index[listingKey] ?? 0, seenTime) : Date.now();
      if (index[listingKey] !== recency) {
        index[listingKey] = recency;
        indexChanged = true;
      }
    }

    let removedKeys: string[] = [];
    if (Object.keys(index).length > MAX_DISCOVERY_SEEN_LISTINGS) {
      const pruned = pruneDiscoveryListingIndex(index, MAX_DISCOVERY_SEEN_LISTINGS, updatedListingKeys);
      index = pruned.index;
      removedKeys = pruned.removed.map((listingKey) => `${DISCOVERY_SEEN_PREFIX}${listingKey}`);
      indexChanged = true;
    }

    if (options.isCurrent && !options.isCurrent()) {
      return;
    }
    if (updates.length) {
      await AsyncStorage.multiSet(updates);
    }
    if (removedKeys.length) {
      await AsyncStorage.multiRemove(removedKeys);
    }
    if (indexChanged) {
      await writeDiscoveryListingIndex(DISCOVERY_SEEN_INDEX_KEY, index);
    }
  });
  writes = task.catch(() => undefined);
  return task;
}

export function clearDiscoverySeen(): Promise<void> {
  const task = writes.then(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((entryKey) =>
      entryKey.startsWith(DISCOVERY_SEEN_PREFIX) || entryKey === DISCOVERY_SEEN_INDEX_KEY
    );
    if (keys.length) {
      await AsyncStorage.multiRemove(keys);
    }
  });
  writes = task.catch(() => undefined);
  return task;
}

async function loadSeenIndex(): Promise<{ index: DiscoveryListingIndex; rebuilt: boolean }> {
  const index = await readDiscoveryListingIndex(DISCOVERY_SEEN_INDEX_KEY);
  if (index) {
    return { index, rebuilt: false };
  }
  return { index: await rebuildSeenIndex(), rebuilt: true };
}

async function rebuildSeenIndex(): Promise<DiscoveryListingIndex> {
  const keys = (await AsyncStorage.getAllKeys()).filter((entryKey) => entryKey.startsWith(DISCOVERY_SEEN_PREFIX));
  if (!keys.length) {
    return {};
  }
  const pending = AsyncStorage.multiGet(keys);
  AsyncStorage.flushGetRequests();
  const entries = await pending;
  const index: DiscoveryListingIndex = {};
  for (const [entryKey, raw] of entries) {
    const baseline = parseBaseline(raw);
    if (!baseline) {
      continue;
    }
    const listingKey = entryKey.slice(DISCOVERY_SEEN_PREFIX.length);
    const recency = timeOf(baseline.seenAt) ?? timeOf(baseline.observedAt) ?? 0;
    index[listingKey] = Math.max(index[listingKey] ?? 0, recency);
  }
  return index;
}

function normalizeSeenAt(value: string | undefined): string {
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) {
    return value;
  }
  return new Date().toISOString();
}

function deduplicate(products: DiscoveryProduct[]): DiscoveryProduct[] {
  const byKey = new Map<string, DiscoveryProduct>();
  for (const product of products) {
    if (!product || typeof product !== 'object') {
      continue;
    }
    const listingKey = discoveryListingKey(product);
    const existing = byKey.get(listingKey);
    if (!existing) {
      byKey.set(listingKey, product);
      continue;
    }
    const existingTime = timeOf(existing.observedAt);
    const currentTime = timeOf(product.observedAt);
    if (currentTime !== undefined && (existingTime === undefined || currentTime >= existingTime)) {
      byKey.set(listingKey, product);
    }
  }
  return [...byKey.values()];
}

function toBaseline(product: DiscoveryProduct, seenAt: string): DiscoverySeenBaseline {
  return {
    priceMinor: isPrice(product.priceMinor) ? product.priceMinor : undefined,
    currency: typeof product.currency === 'string' && product.currency ? product.currency : 'AED',
    priceBasis: isPriceBasis(product.priceBasis) ? product.priceBasis : undefined,
    hasPriceRange: product.hasPriceRange === true ? true : undefined,
    availability: isAvailability(product.availability) ? product.availability : 'unknown',
    observedAt: product.observedAt,
    seenAt
  };
}

function parseBaseline(raw: string | null): DiscoverySeenBaseline | undefined {
  if (!raw) {
    return undefined;
  }
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return undefined;
    }
    if (typeof value.observedAt !== 'string' || !Number.isFinite(Date.parse(value.observedAt)) ||
      typeof value.seenAt !== 'string' || !Number.isFinite(Date.parse(value.seenAt))) {
      return undefined;
    }
    return {
      priceMinor: isPrice(value.priceMinor) ? value.priceMinor : undefined,
      currency: typeof value.currency === 'string' && value.currency ? value.currency : 'AED',
      priceBasis: isPriceBasis(value.priceBasis) ? value.priceBasis : undefined,
      hasPriceRange: value.hasPriceRange === true ? true : undefined,
      availability: isAvailability(value.availability) ? value.availability : 'unknown',
      observedAt: value.observedAt,
      seenAt: value.seenAt
    };
  } catch {
    return undefined;
  }
}

function isPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isPriceBasis(value: unknown): value is PriceBasis {
  return value === 'kg' || (typeof value === 'string' && value.startsWith('pack:'));
}

function isAvailability(value: unknown): value is Availability {
  return value === 'in_stock' || value === 'out_of_stock' || value === 'unknown';
}

function timeOf(value: string | undefined): number | undefined {
  if (typeof value !== 'string' || !value) {
    return undefined;
  }
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}
