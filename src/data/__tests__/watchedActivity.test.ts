jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';

import { deleteAllLocalData } from '../database';
import {
  WATCHED_LIST_ACTIVITY_KEY,
  clearWatchedListActivity,
  listWatchedListActivity,
  recordWatchedListActivity
} from '../watchedActivity';

const t10 = '2026-12-16T10:00:00.000Z';
const t12 = '2026-12-16T12:00:00.000Z';

function event(overrides: Record<string, unknown> = {}) {
  return {
    watchedLinkId: 'zara_uae-demo',
    listLabel: 'Women — Dresses',
    siteKey: 'zara_uae' as const,
    newProductCount: 2,
    firstNewProductTitle: 'Satin Midi Dress',
    firstNewProductImageUrl: 'https://static.zara.net/dress.jpg',
    firstNewProductPriceMinor: 24900,
    firstNewProductCurrency: 'AED',
    source: 'background' as const,
    checkedAt: t10,
    ...overrides
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('records watched-list new-product events newest-first with stable ids', async () => {
  const first = await recordWatchedListActivity(event());
  const second = await recordWatchedListActivity(event({ checkedAt: t12, newProductCount: 1, firstNewProductTitle: 'Satin Cut-Out Mini Dress', source: 'manual_batch' }));

  expect(first).toEqual(expect.objectContaining({ id: 1, watchedLinkId: 'zara_uae-demo', newProductCount: 2 }));
  expect(second).toEqual(expect.objectContaining({ id: 2, newProductCount: 1, firstNewProductTitle: 'Satin Cut-Out Mini Dress' }));

  const listed = await listWatchedListActivity();
  expect(listed.map((entry) => entry.id)).toEqual([2, 1]);
  expect(await listWatchedListActivity(1)).toEqual([expect.objectContaining({ id: 2 })]);
});

test('ignores malformed stored watched activity and keeps a monotonic id', async () => {
  await AsyncStorage.setItem(WATCHED_LIST_ACTIVITY_KEY, JSON.stringify({
    nextId: 7,
    events: [
      { id: 8, watchedLinkId: 'zara_uae-demo', listLabel: 'Dresses', siteKey: 'zara_uae', newProductCount: 1, firstNewProductTitle: 'Dress', checkedAt: t12, source: 'background' },
      { id: 9, watchedLinkId: '', listLabel: 'Bad', newProductCount: 1, firstNewProductTitle: 'Bad', checkedAt: t12 },
      'nonsense'
    ]
  }));
  const listed = await listWatchedListActivity();
  expect(listed).toHaveLength(1);
  expect(listed[0].id).toBe(8);
  const recorded = await recordWatchedListActivity(event({ checkedAt: t12 }));
  expect(recorded.id).toBe(9);
});

test('clears watched activity directly and with delete-all local data', async () => {
  await recordWatchedListActivity(event());
  await clearWatchedListActivity();
  expect(await listWatchedListActivity()).toEqual([]);
  expect(await AsyncStorage.getItem(WATCHED_LIST_ACTIVITY_KEY)).toBeNull();

  await recordWatchedListActivity(event());
  await deleteAllLocalData();
  expect(await listWatchedListActivity()).toEqual([]);
  expect(await AsyncStorage.getItem(WATCHED_LIST_ACTIVITY_KEY)).toBeNull();
});
