jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearDiscoveryFeedSnapshot,
  compactDiscoveryProducts,
  DISCOVERY_FEED_SNAPSHOT_KEY,
  DISCOVERY_FEED_SNAPSHOT_LIMIT,
  getDiscoveryFeedSnapshot,
  isDiscoveryFeedSnapshotStale,
  isDiscoveryFeedSnapshotUsable,
  saveDiscoveryFeedSnapshot
} from '../discoveryFeedSnapshot';
import type { DiscoveryProduct } from '../../domain/types';

function product(overrides: Partial<DiscoveryProduct> & { id: string }): DiscoveryProduct {
  return {
    siteKey: 'noon',
    category: 'footwear',
    brand: 'Nike',
    title: 'Running shoe',
    url: `https://www.noon.com/${overrides.id}`,
    currency: 'AED',
    availability: 'in_stock',
    observedAt: '2026-12-01T10:00:00.000Z',
    priceMinor: 10000,
    ...overrides
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('persists a bounded, compact feed snapshot with feed fields and store diversity', async () => {
  const products = Array.from({ length: DISCOVERY_FEED_SNAPSHOT_LIMIT + 30 }, (_, index) =>
    product({
      id: `p-${index}`,
      siteKey: index % 2 === 0 ? 'noon' : 'amazon_ae',
      url: `https://example.test/${index}`,
      collectionIds: ['collection-a'],
      searchCategory: 'Running Shoes',
      previousPriceMinor: 11000,
      previousObservedAt: '2026-11-30T10:00:00.000Z'
    })
  );

  await saveDiscoveryFeedSnapshot({
    products,
    parserVersion: 7,
    refreshedAt: '2026-12-01T10:00:00.000Z',
    stale: false,
    failedCollectionIds: ['broken-source'],
    sources: [{ id: 'collection-a', count: 4, fetchedAt: '2026-12-01T10:00:00.000Z', failed: true }]
  });

  const snapshot = await getDiscoveryFeedSnapshot();
  expect(snapshot).toEqual(expect.objectContaining({
    version: 1,
    scope: 'default',
    parserVersion: 7,
    stale: false,
    refreshedAt: '2026-12-01T10:00:00.000Z',
    failedCollectionIds: ['broken-source']
  }));
  expect(snapshot?.products).toHaveLength(DISCOVERY_FEED_SNAPSHOT_LIMIT);
  expect(snapshot?.products[0].siteKey).not.toBe(snapshot?.products[1].siteKey);
  expect(snapshot?.products[0]).toEqual(expect.objectContaining({
    id: 'p-0',
    priceMinor: 10000,
    previousPriceMinor: 11000,
    previousObservedAt: '2026-11-30T10:00:00.000Z'
  }));
  expect(snapshot?.products[0]).not.toHaveProperty('collectionIds');
  expect(snapshot?.products[0]).not.toHaveProperty('searchCategory');
});

test('invalidates saved snapshots only for parser versions or malformed products', async () => {
  await saveDiscoveryFeedSnapshot({
    products: [product({ id: 'shoe' })],
    parserVersion: 7,
    refreshedAt: '2026-12-01T10:00:00.000Z',
    stale: false
  });
  const snapshot = await getDiscoveryFeedSnapshot();

  expect(isDiscoveryFeedSnapshotUsable(snapshot, { parserVersion: 7 })).toBe(true);
  expect(isDiscoveryFeedSnapshotUsable(snapshot, { parserVersion: 8 })).toBe(false);
  expect(isDiscoveryFeedSnapshotUsable({ ...snapshot!, products: undefined as unknown as DiscoveryProduct[] }, { parserVersion: 7 })).toBe(false);
});

test('reads snapshots written by earlier builds with a preference fingerprint', async () => {
  await AsyncStorage.setItem(DISCOVERY_FEED_SNAPSHOT_KEY, JSON.stringify({
    version: 1,
    scope: 'default',
    savedAt: '2026-12-01T10:00:00.000Z',
    parserVersion: 7,
    preferencesFingerprint: '{"seenProductIds":["noon:shoe"]}',
    products: [product({ id: 'shoe' })],
    stale: false
  }));
  const snapshot = await getDiscoveryFeedSnapshot();
  expect(snapshot?.products[0].id).toBe('shoe');
  expect(isDiscoveryFeedSnapshotUsable(snapshot, { parserVersion: 7 })).toBe(true);
});

test('labels a saved snapshot stale when its observation time is older than the cache window', () => {
  const base = { savedAt: '2026-12-01T10:00:00.000Z', refreshedAt: '2026-12-01T10:00:00.000Z', stale: false };
  const now = Date.parse('2026-12-02T12:00:00.000Z');
  expect(isDiscoveryFeedSnapshotStale(base, now)).toBe(true);
  expect(isDiscoveryFeedSnapshotStale(base, Date.parse('2026-12-01T12:00:00.000Z'))).toBe(false);
  expect(isDiscoveryFeedSnapshotStale({ ...base, stale: true }, Date.parse('2026-12-01T10:01:00.000Z'))).toBe(true);
});

test('never replaces a saved feed with an empty result and clears it with discovery data', async () => {
  await saveDiscoveryFeedSnapshot({
    products: [product({ id: 'saved-shoe' })],
    parserVersion: 7,
    refreshedAt: '2026-12-01T10:00:00.000Z',
    stale: false
  });
  await saveDiscoveryFeedSnapshot({
    products: [],
    parserVersion: 7,
    refreshedAt: '2026-12-02T10:00:00.000Z',
    stale: true
  });
  expect((await getDiscoveryFeedSnapshot())?.products[0].id).toBe('saved-shoe');

  await clearDiscoveryFeedSnapshot();
  expect(await getDiscoveryFeedSnapshot()).toBeUndefined();
  expect(await AsyncStorage.getItem(DISCOVERY_FEED_SNAPSHOT_KEY)).toBeNull();
});

test('ignores corrupt snapshot payloads', async () => {
  await AsyncStorage.setItem(DISCOVERY_FEED_SNAPSHOT_KEY, '{not-json');
  expect(await getDiscoveryFeedSnapshot()).toBeUndefined();
  await AsyncStorage.setItem(DISCOVERY_FEED_SNAPSHOT_KEY, JSON.stringify({ version: 1, scope: 'default' }));
  expect(await getDiscoveryFeedSnapshot()).toBeUndefined();
});

test('compaction handles products without optional fields', () => {
  const [compacted] = compactDiscoveryProducts([product({ id: 'plain', priceMinor: undefined, hasPriceRange: false })], 10);
  expect(compacted).toEqual(expect.objectContaining({ id: 'plain' }));
  expect(compacted).not.toHaveProperty('priceMinor');
  expect(compacted).not.toHaveProperty('hasPriceRange');
});
