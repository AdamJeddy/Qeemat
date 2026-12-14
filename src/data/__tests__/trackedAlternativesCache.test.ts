jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getTrackedAlternativesSnapshot,
  saveTrackedAlternativesSnapshot,
  TRACKED_ALTERNATIVES_CACHE_KEY,
  type TrackedAlternativesSnapshot
} from '../trackedAlternativesCache';
import { clearDiscoveryData } from '../discovery';
import type { DiscoveryProduct } from '../../domain/types';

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
    observedAt: '2026-12-14T08:00:00.000Z'
  };
}

function snapshot(overrides: Partial<TrackedAlternativesSnapshot> = {}): TrackedAlternativesSnapshot {
  return {
    query: 'Nike zoom pegasus 41',
    title: 'Nike Air Zoom Pegasus 41 Running Shoes',
    brand: 'Nike',
    candidates: [product('amazon')],
    coverage: { totalStores: 19, checkedStores: 1, unavailableStores: [] },
    observedAt: '2026-12-14T08:00:00.000Z',
    savedAt: '2026-12-14T08:00:00.000Z',
    ...overrides
  };
}

describe('tracked alternatives cache', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('stores and reads a compact snapshot per tracker', async () => {
    await saveTrackedAlternativesSnapshot(7, snapshot());
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toEqual(snapshot());
    await expect(getTrackedAlternativesSnapshot(8)).resolves.toBeUndefined();
  });

  it('returns undefined for corrupt or malformed cache data', async () => {
    await AsyncStorage.setItem(TRACKED_ALTERNATIVES_CACHE_KEY, '{not json');
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();

    await AsyncStorage.setItem(TRACKED_ALTERNATIVES_CACHE_KEY, JSON.stringify({
      7: { query: 'x', title: 'y', candidates: 'nope', coverage: {}, observedAt: 'z', savedAt: 'z' },
      8: snapshot()
    }));
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();
    await expect(getTrackedAlternativesSnapshot(8)).resolves.toEqual(snapshot());
  });

  it('caps cached candidates and retains the most recently saved trackers', async () => {
    await saveTrackedAlternativesSnapshot(1, snapshot({
      candidates: Array.from({ length: 120 }, (_, index) => product(`item-${index}`)),
      savedAt: '2026-12-13T08:00:00.000Z'
    }));
    expect((await getTrackedAlternativesSnapshot(1))?.candidates).toHaveLength(100);

    for (let id = 2; id <= 14; id++) {
      await saveTrackedAlternativesSnapshot(id, snapshot({
        savedAt: `2026-12-14T${String(id).padStart(2, '0')}:00:00.000Z`
      }));
    }
    const cache = JSON.parse(await AsyncStorage.getItem(TRACKED_ALTERNATIVES_CACHE_KEY) ?? '{}') as Record<string, unknown>;
    expect(Object.keys(cache)).toHaveLength(12);
    expect(cache['1']).toBeUndefined();
    expect(cache['14']).toBeDefined();
  });

  it('serializes overlapping writes instead of dropping one', async () => {
    await Promise.all([
      saveTrackedAlternativesSnapshot(1, snapshot({ savedAt: '2026-12-14T08:00:00.000Z' })),
      saveTrackedAlternativesSnapshot(2, snapshot({ savedAt: '2026-12-14T09:00:00.000Z' }))
    ]);
    await expect(getTrackedAlternativesSnapshot(1)).resolves.toBeDefined();
    await expect(getTrackedAlternativesSnapshot(2)).resolves.toBeDefined();
  });

  it('is cleared with other local discovery data', async () => {
    await saveTrackedAlternativesSnapshot(7, snapshot());
    await clearDiscoveryData();
    await expect(getTrackedAlternativesSnapshot(7)).resolves.toBeUndefined();
  });
});
