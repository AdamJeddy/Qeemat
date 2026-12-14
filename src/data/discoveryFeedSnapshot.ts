import AsyncStorage from '@react-native-async-storage/async-storage';

import type { DiscoveryProduct, SiteKey } from '../domain/types';

export const DISCOVERY_FEED_SNAPSHOT_KEY = 'qeemat.discovery.feed-snapshot.v1';
export const DISCOVERY_FEED_SNAPSHOT_LIMIT = 120;
export const DISCOVERY_FEED_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type DiscoveryFeedSnapshotSource = { id: string; count: number; fetchedAt?: string; failed: boolean };

export type DiscoveryFeedSnapshot = {
  version: 1;
  scope: 'default';
  savedAt: string;
  parserVersion: number;
  products: DiscoveryProduct[];
  refreshedAt?: string;
  stale: boolean;
  failedCollectionIds: string[];
  sources?: DiscoveryFeedSnapshotSource[];
  historyUnavailable?: boolean;
};

export type DiscoveryFeedSnapshotInput = {
  products: DiscoveryProduct[];
  parserVersion: number;
  refreshedAt?: string;
  stale: boolean;
  failedCollectionIds?: string[];
  sources?: DiscoveryFeedSnapshotSource[];
  historyUnavailable?: boolean;
  savedAt?: string;
};

let writes: Promise<unknown> = Promise.resolve();

/**
 * The saved snapshot deliberately has no preference fingerprint. Ordinary
 * actions after a feed load (tracking a row, marking seen, dismissing an item)
 * must not make the saved feed disappear on the next launch. Dismissed rows
 * are filtered from the restored snapshot using the current preferences at
 * render time, and the live load revalidates the rest.
 */
export function isDiscoveryFeedSnapshotUsable(
  snapshot: DiscoveryFeedSnapshot | undefined,
  options: { parserVersion: number }
): snapshot is DiscoveryFeedSnapshot {
  return Boolean(snapshot) &&
    snapshot!.version === 1 &&
    snapshot!.scope === 'default' &&
    snapshot!.parserVersion === options.parserVersion &&
    Array.isArray(snapshot!.products);
}

/** Age is evaluated at display time so a snapshot saved as fresh yesterday is labelled stale today. */
export function isDiscoveryFeedSnapshotStale(
  snapshot: Pick<DiscoveryFeedSnapshot, 'refreshedAt' | 'savedAt' | 'stale'>,
  now = Date.now(),
  maxAgeMs = DISCOVERY_FEED_SNAPSHOT_MAX_AGE_MS
): boolean {
  if (snapshot.stale) {
    return true;
  }
  const timestamp = Date.parse(snapshot.refreshedAt ?? snapshot.savedAt);
  return !Number.isFinite(timestamp) || now - timestamp >= maxAgeMs;
}

/** Keep only the fields the Explore feed needs, then round-robin across stores for broad coverage. */
export function compactDiscoveryProducts(products: DiscoveryProduct[], limit = DISCOVERY_FEED_SNAPSHOT_LIMIT): DiscoveryProduct[] {
  const compacted = products
    .filter((product) => product && typeof product.id === 'string' && typeof product.title === 'string' && typeof product.url === 'string')
    .map(compactDiscoveryProduct);
  return interleaveBySite(compacted).slice(0, limit);
}

export function getDiscoveryFeedSnapshot(): Promise<DiscoveryFeedSnapshot | undefined> {
  return AsyncStorage.getItem(DISCOVERY_FEED_SNAPSHOT_KEY).then((raw) => {
    if (!raw) {
      return undefined;
    }
    try {
      const value = JSON.parse(raw) as Partial<DiscoveryFeedSnapshot>;
      if (
        value?.version !== 1 ||
        value.scope !== 'default' ||
        typeof value.savedAt !== 'string' ||
        typeof value.parserVersion !== 'number' ||
        !Array.isArray(value.products) ||
        typeof value.stale !== 'boolean'
      ) {
        return undefined;
      }
      return {
        version: 1 as const,
        scope: 'default' as const,
        savedAt: value.savedAt,
        parserVersion: value.parserVersion,
        products: value.products as DiscoveryProduct[],
        stale: value.stale,
        failedCollectionIds: Array.isArray(value.failedCollectionIds) ? value.failedCollectionIds.filter((id): id is string => typeof id === 'string') : [],
        ...(typeof value.refreshedAt === 'string' ? { refreshedAt: value.refreshedAt } : {}),
        ...(Array.isArray(value.sources) ? { sources: normalizeSources(value.sources) } : {}),
        ...(value.historyUnavailable === true ? { historyUnavailable: true } : {})
      };
    } catch {
      return undefined;
    }
  }).catch(() => undefined);
}

/** Serialize snapshot writes; an empty result never replaces a previously saved feed. */
export function saveDiscoveryFeedSnapshot(input: DiscoveryFeedSnapshotInput): Promise<void> {
  const task = writes.then(async () => {
    const products = compactDiscoveryProducts(input.products);
    if (!products.length) {
      return;
    }
    const snapshot: DiscoveryFeedSnapshot = {
      version: 1,
      scope: 'default',
      savedAt: input.savedAt ?? new Date().toISOString(),
      parserVersion: input.parserVersion,
      products,
      ...(input.refreshedAt ? { refreshedAt: input.refreshedAt } : {}),
      stale: input.stale === true,
      failedCollectionIds: [...new Set((input.failedCollectionIds ?? []).filter((id) => typeof id === 'string' && id.length > 0))],
      ...(input.sources?.length ? { sources: normalizeSources(input.sources) } : {}),
      ...(input.historyUnavailable ? { historyUnavailable: true } : {})
    };
    await AsyncStorage.setItem(DISCOVERY_FEED_SNAPSHOT_KEY, JSON.stringify(snapshot));
  });
  writes = task.catch(() => undefined);
  return task;
}

export function clearDiscoveryFeedSnapshot(): Promise<void> {
  const task = writes.then(() => AsyncStorage.removeItem(DISCOVERY_FEED_SNAPSHOT_KEY));
  writes = task.catch(() => undefined);
  return task;
}

function compactDiscoveryProduct(product: DiscoveryProduct): DiscoveryProduct {
  const compact: DiscoveryProduct = {
    id: product.id,
    siteKey: product.siteKey,
    category: product.category,
    brand: product.brand,
    title: product.title,
    url: product.url,
    currency: product.currency,
    availability: product.availability,
    observedAt: product.observedAt
  };
  if (Array.isArray(product.categories) && product.categories.length) {
    compact.categories = [...product.categories];
  }
  if (product.imageUrl) {
    compact.imageUrl = product.imageUrl;
  }
  if (product.priceMinor !== undefined) {
    compact.priceMinor = product.priceMinor;
  }
  if (product.hasPriceRange) {
    compact.hasPriceRange = true;
  }
  if (product.priceBasis) {
    compact.priceBasis = product.priceBasis;
  }
  if (product.previousPriceMinor !== undefined) {
    compact.previousPriceMinor = product.previousPriceMinor;
  }
  if (product.previousObservedAt) {
    compact.previousObservedAt = product.previousObservedAt;
  }
  return compact;
}

function interleaveBySite(products: DiscoveryProduct[]): DiscoveryProduct[] {
  const order: SiteKey[] = [];
  const buckets = new Map<SiteKey, DiscoveryProduct[]>();
  for (const product of products) {
    if (!buckets.has(product.siteKey)) {
      order.push(product.siteKey);
      buckets.set(product.siteKey, []);
    }
    buckets.get(product.siteKey)!.push(product);
  }
  const result: DiscoveryProduct[] = [];
  let remaining = products.length;
  while (remaining > 0) {
    for (const siteKey of order) {
      const next = buckets.get(siteKey)!.shift();
      if (next) {
        result.push(next);
        remaining--;
      }
    }
  }
  return result;
}

function normalizeSources(sources: DiscoveryFeedSnapshotSource[]): DiscoveryFeedSnapshotSource[] {
  return sources
    .filter((source) => source && typeof source.id === 'string')
    .map((source) => ({
      id: source.id,
      count: typeof source.count === 'number' && Number.isFinite(source.count) ? source.count : 0,
      failed: source.failed === true,
      ...(typeof source.fetchedAt === 'string' ? { fetchedAt: source.fetchedAt } : {})
    }));
}
