jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  TRACKED_ALTERNATIVES_CACHE_KEY,
  TRACKED_ALTERNATIVES_CACHE_MAX_AGE_MS,
  TRACKED_ALTERNATIVES_CACHE_VERSION,
  TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS,
  clearTrackedAlternativesCache,
  deleteTrackedAlternativesSnapshots,
  getTrackedAlternativesSnapshot,
  saveTrackedAlternativesSnapshot,
  type TrackedAlternativesSnapshot
} from '../trackedAlternativesCache';
import { clearDiscoveryData } from '../discovery';
import { deleteAllLocalData, deleteTrackedProduct, deleteTrackedProducts } from '../database';
import type { DiscoveryProduct } from '../../domain/types';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function product(id: string): DiscoveryProduct {
  return {
    id,
    siteKey: 'amazon_ae',
    category: 'footwear',
    brand: 'Nike',
    title: 'Nike Air Zoom Pegasus 41 Running Shoes',
    url: `https://www.amazon.ae/dp/${id}`,
    priceMinor: 37900,
    currency: 'AED',
    availability: 'in_stock',
    observedAt: new Date().toISOString()
  };
}

function snapshot(overrides: Partial<TrackedAlternativesSnapshot> = {}): TrackedAlternativesSnapshot {
  const now = new Date().toISOString();
  return {
    version: TRACKED_ALTERNATIVES_CACHE_VERSION,
    query: 'Nike zoom pegasus 41',
    title: 'Nike Air Zoom Pegasus 41 Running Shoes',
    brand: 'Nike',
    candidates: [product('amazon')],
    coverage: { totalStores: 19, checkedStores: 1, unavailableStores: [] },
    observedAt: now,
    savedAt: now,
    ...overrides
  };
}

describe('tracked alternatives cache', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('stores and reads a compact snapshot per tracker', async () => {
    await saveTrackedAlternativesSnapshot(7, snapshot());
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toMatchObject({
      version: TRACKED_ALTERNATIVES_CACHE_VERSION,
      query: 'Nike zoom pegasus 41',
      candidates: [expect.objectContaining({ id: 'amazon' })]
    });
    await expect(getTrackedAlternativesSnapshot(8)).resolves.toBeUndefined();
  });

  it('waits for a freshly completed write before reading', async () => {
    const write = saveTrackedAlternativesSnapshot(7, snapshot());
    const [read] = await Promise.all([getTrackedAlternativesSnapshot(7), write]);
    expect(read?.candidates[0].id).toBe('amazon');
  });

  it('ignores snapshots with an old parser/matcher version or expired max age', async () => {
    const fresh = snapshot();
    await AsyncStorage.setItem(TRACKED_ALTERNATIVES_CACHE_KEY, JSON.stringify({
      7: { ...fresh, version: TRACKED_ALTERNATIVES_CACHE_VERSION - 1 }
    }));
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();

    const tooOld = new Date(Date.now() - TRACKED_ALTERNATIVES_CACHE_MAX_AGE_MS - HOUR_MS).toISOString();
    await saveTrackedAlternativesSnapshot(8, snapshot({ observedAt: tooOld, savedAt: tooOld }));
    await expect(getTrackedAlternativesSnapshot(8)).resolves.toBeUndefined();

    // Still cached for display after the claim window, just not claimable.
    const claimStale = new Date(Date.now() - TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS - HOUR_MS).toISOString();
    expect(Date.now() - Date.parse(claimStale)).toBeLessThan(TRACKED_ALTERNATIVES_CACHE_MAX_AGE_MS);
    await saveTrackedAlternativesSnapshot(9, snapshot({ observedAt: claimStale, savedAt: claimStale }));
    await expect(getTrackedAlternativesSnapshot(9)).resolves.toMatchObject({ savedAt: claimStale });
  });

  it('returns undefined for corrupt or malformed cache data', async () => {
    await AsyncStorage.setItem(TRACKED_ALTERNATIVES_CACHE_KEY, '{not json');
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();

    await AsyncStorage.setItem(TRACKED_ALTERNATIVES_CACHE_KEY, JSON.stringify({
      7: { query: 'x', title: 'y', candidates: 'nope', coverage: {}, observedAt: 'z', savedAt: 'z' },
      8: snapshot()
    }));
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();
    await expect(getTrackedAlternativesSnapshot(8)).resolves.toMatchObject({ query: 'Nike zoom pegasus 41' });
  });

  it('caps cached candidates and retains the most recently saved trackers', async () => {
    const base = Date.now();
    await saveTrackedAlternativesSnapshot(1, snapshot({
      candidates: Array.from({ length: 120 }, (_, index) => product(`item-${index}`)),
      savedAt: new Date(base - DAY_MS).toISOString()
    }));
    expect((await getTrackedAlternativesSnapshot(1))?.candidates).toHaveLength(100);

    for (let id = 2; id <= 14; id++) {
      await saveTrackedAlternativesSnapshot(id, snapshot({
        savedAt: new Date(base + id * 1000).toISOString()
      }));
    }
    const cache = JSON.parse(await AsyncStorage.getItem(TRACKED_ALTERNATIVES_CACHE_KEY) ?? '{}') as Record<string, unknown>;
    expect(Object.keys(cache)).toHaveLength(12);
    expect(cache['1']).toBeUndefined();
    expect(cache['3']).toBeDefined();
    expect(cache['14']).toBeDefined();
  });

  it('serializes overlapping writes instead of dropping one', async () => {
    await Promise.all([
      saveTrackedAlternativesSnapshot(1, snapshot()),
      saveTrackedAlternativesSnapshot(2, snapshot())
    ]);
    await expect(getTrackedAlternativesSnapshot(1)).resolves.toBeDefined();
    await expect(getTrackedAlternativesSnapshot(2)).resolves.toBeDefined();
  });

  it('removes only the deleted tracker snapshot when trackers are deleted', async () => {
    await saveTrackedAlternativesSnapshot(7, snapshot());
    await saveTrackedAlternativesSnapshot(8, snapshot());
    await deleteTrackedProducts([7]);
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();
    await expect(getTrackedAlternativesSnapshot(8)).resolves.toBeDefined();

    await deleteTrackedProduct(8);
    await expect(getTrackedAlternativesSnapshot(8)).resolves.toBeUndefined();
  });

  it('clears with local data and with clear-all', async () => {
    await saveTrackedAlternativesSnapshot(7, snapshot());
    await clearDiscoveryData();
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();

    await saveTrackedAlternativesSnapshot(7, snapshot());
    await deleteAllLocalData();
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();
  });

  it('does not let a pending save resurrect data cleared or deleted while it was queued', async () => {
    const saveBeforeClear = saveTrackedAlternativesSnapshot(7, snapshot());
    const clear = clearDiscoveryData();
    await Promise.all([saveBeforeClear, clear]);
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();

    const saveBeforeDelete = saveTrackedAlternativesSnapshot(9, snapshot());
    const remove = deleteTrackedProducts([9]);
    await Promise.all([saveBeforeDelete, remove]);
    await expect(getTrackedAlternativesSnapshot(9)).resolves.toBeUndefined();

    // A new save requested after the clear is legitimate new data.
    await saveTrackedAlternativesSnapshot(7, snapshot());
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeDefined();
  });

  it('serializes direct cache clears and snapshot deletes with writes', async () => {
    await saveTrackedAlternativesSnapshot(7, snapshot());
    await deleteTrackedAlternativesSnapshots([7]);
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();

    await saveTrackedAlternativesSnapshot(8, snapshot());
    const pending = saveTrackedAlternativesSnapshot(8, snapshot({ query: 'Nike air force 1 7' }));
    const clear = clearTrackedAlternativesCache();
    await Promise.all([pending, clear]);
    await expect(getTrackedAlternativesSnapshot(8)).resolves.toBeUndefined();
  });
});
