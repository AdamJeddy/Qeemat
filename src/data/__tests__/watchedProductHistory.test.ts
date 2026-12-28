jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  MAX_WATCHED_PRODUCT_HISTORY_POINTS,
  WATCHED_PRODUCT_HISTORY_PREFIX,
  clearAllWatchedProductHistory,
  clearWatchedProductHistory,
  getWatchedProductHistory,
  mergeWatchedProductHistory,
  recordWatchedProductHistory
} from '../watchedProductHistory';
import type { WatchedLinkProduct } from '../../domain/watchedLinks';

function product(id: string, priceMinor?: number, currency = 'AED'): WatchedLinkProduct {
  return {
    id,
    title: `Product ${id}`,
    url: `https://www.brandsforless.com/en-ae/${id}/p/`,
    currency,
    priceMinor
  };
}

const t10 = '2026-12-16T10:00:00.000Z';
const t12 = '2026-12-16T12:00:00.000Z';
const t14 = '2026-12-16T14:00:00.000Z';

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('mergeWatchedProductHistory', () => {
  it('records a first baseline for priced products and skips unpriced ones', () => {
    const merged = mergeWatchedProductHistory({}, [product('a', 10000), product('b'), product('c', 25000, 'USD')], t10);
    expect(merged).toEqual({
      a: [{ priceMinor: 10000, currency: 'AED', checkedAt: t10 }],
      c: [{ priceMinor: 25000, currency: 'USD', checkedAt: t10 }]
    });
  });

  it('records only price or currency changes and keeps one point for unchanged checks', () => {
    const initial = mergeWatchedProductHistory({}, [product('a', 10000), product('b', 20000)], t10);
    const unchanged = mergeWatchedProductHistory(initial, [product('a', 10000), product('b', 20000)], t12);
    expect(unchanged).toEqual(initial);
    const changed = mergeWatchedProductHistory(unchanged, [product('a', 9000), product('b', 20000, 'USD')], t14);
    expect(changed.a).toEqual([
      { priceMinor: 10000, currency: 'AED', checkedAt: t10 },
      { priceMinor: 9000, currency: 'AED', checkedAt: t14 }
    ]);
    expect(changed.b).toEqual([
      { priceMinor: 20000, currency: 'AED', checkedAt: t10 },
      { priceMinor: 20000, currency: 'USD', checkedAt: t14 }
    ]);
  });

  it('caps observations per product at the newest points', () => {
    let history = {};
    for (let index = 0; index < MAX_WATCHED_PRODUCT_HISTORY_POINTS + 5; index += 1) {
      const checkedAt = new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString();
      history = mergeWatchedProductHistory(history, [product('a', 10000 + index)], checkedAt);
    }
    const points = (history as Record<string, { priceMinor: number }[]>).a;
    expect(points).toHaveLength(MAX_WATCHED_PRODUCT_HISTORY_POINTS);
    expect(points[0].priceMinor).toBe(10005);
    expect(points[points.length - 1].priceMinor).toBe(10000 + MAX_WATCHED_PRODUCT_HISTORY_POINTS + 4);
  });

  it('prunes products absent from the new snapshot but keeps history while a current product is unpriced', () => {
    const initial = mergeWatchedProductHistory({}, [product('a', 10000), product('b', 20000)], t10);
    const next = mergeWatchedProductHistory(initial, [product('a'), product('c', 30000)], t12);
    expect(next).toEqual({
      a: [{ priceMinor: 10000, currency: 'AED', checkedAt: t10 }],
      c: [{ priceMinor: 30000, currency: 'AED', checkedAt: t12 }]
    });
  });
});

describe('watched product history storage', () => {
  it('records, reads and clears history per watched list', async () => {
    await recordWatchedProductHistory('list-one', [product('a', 10000), product('b', 20000)], t10);
    await recordWatchedProductHistory('list-one', [product('a', 9500), product('b', 20000)], t12);
    await recordWatchedProductHistory('list-two', [product('x', 5000)], t10);

    expect(await getWatchedProductHistory('list-one')).toEqual({
      a: [
        { priceMinor: 10000, currency: 'AED', checkedAt: t10 },
        { priceMinor: 9500, currency: 'AED', checkedAt: t12 }
      ],
      b: [{ priceMinor: 20000, currency: 'AED', checkedAt: t10 }]
    });
    expect(await getWatchedProductHistory('list-two')).toEqual({
      x: [{ priceMinor: 5000, currency: 'AED', checkedAt: t10 }]
    });
    expect(await getWatchedProductHistory('missing-list')).toEqual({});

    await clearWatchedProductHistory('list-one');
    expect(await getWatchedProductHistory('list-one')).toEqual({});
    expect(await getWatchedProductHistory('list-two')).toEqual({
      x: [{ priceMinor: 5000, currency: 'AED', checkedAt: t10 }]
    });

    await recordWatchedProductHistory('list-one', [product('a', 10000)], t10);
    await AsyncStorage.setItem('qeemat.local-store.v1', '{"keep":"me"}');
    await clearAllWatchedProductHistory();
    expect(await getWatchedProductHistory('list-one')).toEqual({});
    expect(await getWatchedProductHistory('list-two')).toEqual({});
    expect(await AsyncStorage.getItem('qeemat.local-store.v1')).toBe('{"keep":"me"}');
    expect((await AsyncStorage.getAllKeys()).some((key) => key.startsWith(WATCHED_PRODUCT_HISTORY_PREFIX))).toBe(false);
  });

  it('returns an empty history for malformed or invalid stored data and ignores bad points', async () => {
    await AsyncStorage.setItem(`${WATCHED_PRODUCT_HISTORY_PREFIX}broken`, '{not-json');
    expect(await getWatchedProductHistory('broken')).toEqual({});
    await AsyncStorage.setItem(`${WATCHED_PRODUCT_HISTORY_PREFIX}partial`, JSON.stringify({
      a: [{ priceMinor: 12000, currency: 'AED', checkedAt: t10 }, { priceMinor: 'oops', currency: 'AED', checkedAt: t12 }, null],
      b: 'not-an-array'
    }));
    expect(await getWatchedProductHistory('partial')).toEqual({
      a: [{ priceMinor: 12000, currency: 'AED', checkedAt: t10 }]
    });
  });

  it('serializes concurrent record calls so no observation is lost', async () => {
    await Promise.all([
      recordWatchedProductHistory('concurrent', [product('a', 10000)], t10),
      recordWatchedProductHistory('concurrent', [product('a', 9000)], t12),
      recordWatchedProductHistory('concurrent', [product('a', 8000)], t14)
    ]);
    const history = await getWatchedProductHistory('concurrent');
    expect(history.a?.map((point) => point.priceMinor)).toEqual([10000, 9000, 8000]);
  });
});
