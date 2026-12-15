jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearDiscoverySeen,
  DISCOVERY_SEEN_INDEX_KEY,
  DISCOVERY_SEEN_PREFIX,
  getDiscoverySeenBaseline,
  getDiscoverySeenBaselines,
  MAX_DISCOVERY_SEEN_LISTINGS,
  recordDiscoverySeen
} from '../discoverySeen';
import { clearDiscoveryData } from '../discovery';
import { discoveryListingKey } from '../../domain/discoveryChanges';
import { DiscoveryProduct } from '../../domain/types';

const T1 = '2026-11-01T00:00:00.000Z';
const T2 = '2026-11-02T00:00:00.000Z';

const item: DiscoveryProduct = {
  id: 'shoe-1',
  siteKey: 'nike_uae',
  category: 'footwear',
  brand: 'Nike',
  title: 'Shoe',
  url: 'https://www.nike.ae/en/shoe',
  priceMinor: 10000,
  currency: 'AED',
  availability: 'in_stock',
  observedAt: T1
};

async function seenKeys(): Promise<string[]> {
  return (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(DISCOVERY_SEEN_PREFIX));
}

beforeEach(async () => {
  await getDiscoverySeenBaselines([]);
  await AsyncStorage.clear();
});

test('records the observation and seen time under the same listing identity as history', async () => {
  await recordDiscoverySeen([item], { seenAt: '2026-11-02T01:00:00.000Z' });
  await expect(getDiscoverySeenBaseline(item)).resolves.toMatchObject({
    priceMinor: 10000,
    currency: 'AED',
    availability: 'in_stock',
    observedAt: T1,
    seenAt: '2026-11-02T01:00:00.000Z'
  });
  await expect(seenKeys()).resolves.toEqual([`${DISCOVERY_SEEN_PREFIX}${discoveryListingKey(item)}`]);
  const other = { ...item, url: `${item.url}?variant=2` };
  await expect(getDiscoverySeenBaseline(other)).resolves.toBeUndefined();
});

test('records range, basis, availability and a missing price without pretending a price exists', async () => {
  const range = { ...item, priceMinor: undefined, priceBasis: 'kg' as const, hasPriceRange: true, availability: 'out_of_stock' as const };
  await recordDiscoverySeen([range], { seenAt: T2 });
  const baseline = await getDiscoverySeenBaseline(range);
  expect(baseline).toMatchObject({ priceBasis: 'kg', availability: 'out_of_stock', hasPriceRange: true });
  expect(baseline?.priceMinor).toBeUndefined();
  expect(baseline?.observedAt).toBe(T1);
});

test('advances to newer observations but never regresses to an older cached one', async () => {
  await recordDiscoverySeen([item], { seenAt: '2026-11-02T00:00:00.000Z' });
  await recordDiscoverySeen([{ ...item, priceMinor: 9000, observedAt: T2 }], { seenAt: '2026-11-03T00:00:00.000Z' });
  await expect(getDiscoverySeenBaseline(item)).resolves.toMatchObject({ priceMinor: 9000, observedAt: T2, seenAt: '2026-11-03T00:00:00.000Z' });

  await recordDiscoverySeen([{ ...item, priceMinor: 12000, observedAt: T1 }], { seenAt: '2026-11-04T00:00:00.000Z' });
  await expect(getDiscoverySeenBaseline(item)).resolves.toMatchObject({ priceMinor: 9000, observedAt: T2, seenAt: '2026-11-03T00:00:00.000Z' });
});

test('updates the seen time when the same observation is shown again', async () => {
  await recordDiscoverySeen([item], { seenAt: '2026-11-02T00:00:00.000Z' });
  await recordDiscoverySeen([item], { seenAt: '2026-11-04T00:00:00.000Z' });
  await expect(getDiscoverySeenBaseline(item)).resolves.toMatchObject({ priceMinor: 10000, observedAt: T1, seenAt: '2026-11-04T00:00:00.000Z' });
});

test('records the observation the shopper actually saw when the timestamp is unchanged', async () => {
  await recordDiscoverySeen([item], { seenAt: '2026-11-02T00:00:00.000Z' });
  await recordDiscoverySeen([{ ...item, priceMinor: 9500 }], { seenAt: '2026-11-04T00:00:00.000Z' });
  await expect(getDiscoverySeenBaseline(item)).resolves.toMatchObject({ priceMinor: 9500, observedAt: T1, seenAt: '2026-11-04T00:00:00.000Z' });
});

test('serializes concurrent writes and lets reads wait for queued writes', async () => {
  const first = recordDiscoverySeen([item], { seenAt: '2026-11-02T00:00:00.000Z' });
  const second = recordDiscoverySeen([{ ...item, priceMinor: 9000, observedAt: T2 }, { ...item, id: 'shirt', url: 'https://www.nike.ae/en/shirt', priceMinor: 5000 }], { seenAt: '2026-11-03T00:00:00.000Z' });
  const read = getDiscoverySeenBaseline(item);
  await Promise.all([first, second]);
  await expect(read).resolves.toMatchObject({ priceMinor: 9000, observedAt: T2, seenAt: '2026-11-03T00:00:00.000Z' });
  await expect(getDiscoverySeenBaseline({ ...item, id: 'shirt', url: 'https://www.nike.ae/en/shirt' })).resolves.toMatchObject({ priceMinor: 5000 });
});

test('an isCurrent guard prevents a cancelled or superseded view from recording seen data', async () => {
  await recordDiscoverySeen([item], { isCurrent: () => false });
  await expect(getDiscoverySeenBaseline(item)).resolves.toBeUndefined();
  await expect(seenKeys()).resolves.toEqual([]);

  let current = true;
  const earlier = recordDiscoverySeen([{ ...item, id: 'other', url: 'https://www.nike.ae/en/other' }]);
  const guarded = recordDiscoverySeen([item], { isCurrent: () => current });
  current = false;
  await Promise.all([earlier, guarded]);
  await expect(getDiscoverySeenBaseline(item)).resolves.toBeUndefined();
  await expect(getDiscoverySeenBaseline({ ...item, id: 'other', url: 'https://www.nike.ae/en/other' })).resolves.toMatchObject({ priceMinor: 10000 });
});

test('rebuilds a missing index from stored baselines without blocking the write', async () => {
  await recordDiscoverySeen([item], { seenAt: '2026-11-02T00:00:00.000Z' });
  await AsyncStorage.removeItem(DISCOVERY_SEEN_INDEX_KEY);
  const other = { ...item, id: 'shirt', url: 'https://www.nike.ae/en/shirt' };
  await recordDiscoverySeen([other], { seenAt: '2026-11-03T00:00:00.000Z' });
  const index = JSON.parse(await AsyncStorage.getItem(DISCOVERY_SEEN_INDEX_KEY) ?? '{}') as Record<string, number>;
  expect(index[discoveryListingKey(item)]).toBe(Date.parse('2026-11-02T00:00:00.000Z'));
  expect(index[discoveryListingKey(other)]).toBe(Date.parse('2026-11-03T00:00:00.000Z'));
});

test('keeps stored seen listings bounded by pruning the least recently seen entries', async () => {
  const old = { ...item, id: 'old', url: 'https://www.nike.ae/en/old', observedAt: T1 };
  await recordDiscoverySeen([old], { seenAt: '2026-01-01T00:00:00.000Z' });
  const batch = Array.from({ length: MAX_DISCOVERY_SEEN_LISTINGS }, (_, index) => ({
    ...item,
    id: `item-${index}`,
    url: `https://www.nike.ae/en/item-${index}`,
    priceMinor: 10000 + index,
    observedAt: T2
  }));
  await recordDiscoverySeen(batch, { seenAt: '2026-02-01T00:00:00.000Z' });

  expect(await seenKeys()).toHaveLength(MAX_DISCOVERY_SEEN_LISTINGS);
  await expect(getDiscoverySeenBaseline(old)).resolves.toBeUndefined();
  await expect(getDiscoverySeenBaseline(batch[0])).resolves.toMatchObject({ priceMinor: 10000, observedAt: T2 });
  await expect(getDiscoverySeenBaseline(batch[batch.length - 1])).resolves.toMatchObject({ priceMinor: 10000 + MAX_DISCOVERY_SEEN_LISTINGS - 1 });
  const index = JSON.parse(await AsyncStorage.getItem(DISCOVERY_SEEN_INDEX_KEY) ?? '{}') as Record<string, number>;
  expect(Object.keys(index)).toHaveLength(MAX_DISCOVERY_SEEN_LISTINGS);
  expect(index[discoveryListingKey(old)]).toBeUndefined();
});

test('ignores malformed stored baselines when reading', async () => {
  await AsyncStorage.setItem(`${DISCOVERY_SEEN_PREFIX}${discoveryListingKey(item)}`, '{not json');
  await expect(getDiscoverySeenBaseline(item)).resolves.toBeUndefined();
  await AsyncStorage.setItem(`${DISCOVERY_SEEN_PREFIX}${discoveryListingKey(item)}`, JSON.stringify({ priceMinor: 100 }));
  await expect(getDiscoverySeenBaseline(item)).resolves.toBeUndefined();
  await AsyncStorage.setItem(`${DISCOVERY_SEEN_PREFIX}${discoveryListingKey(item)}`, JSON.stringify({ ...item, observedAt: 'not-a-date', seenAt: T2 }));
  await expect(getDiscoverySeenBaseline(item)).resolves.toBeUndefined();
  await recordDiscoverySeen([item], { seenAt: T2 });
  await expect(getDiscoverySeenBaseline(item)).resolves.toMatchObject({ priceMinor: 10000, observedAt: T1 });
});

test('clears seen baselines and the retention index with local discovery data', async () => {
  await recordDiscoverySeen([item], { seenAt: T2 });
  await clearDiscoverySeen();
  await expect(getDiscoverySeenBaseline(item)).resolves.toBeUndefined();
  await expect(seenKeys()).resolves.toEqual([]);
  await expect(AsyncStorage.getItem(DISCOVERY_SEEN_INDEX_KEY)).resolves.toBeNull();

  await recordDiscoverySeen([item], { seenAt: T2 });
  await clearDiscoveryData();
  await expect(getDiscoverySeenBaseline(item)).resolves.toBeUndefined();
  await expect(seenKeys()).resolves.toEqual([]);
});

test('flushes batched seen reads without relying on background JS timers', async () => {
  let release = () => {};
  const read = jest.spyOn(AsyncStorage, 'multiGet').mockImplementationOnce((keys) => new Promise((resolve) => {
    release = () => resolve(keys.map((key) => [key, null] as const));
  }));
  const flush = jest.spyOn(AsyncStorage, 'flushGetRequests').mockImplementationOnce(() => release());
  try {
    await expect(recordDiscoverySeen([item], { seenAt: T2 })).resolves.toBeUndefined();
    expect(flush).toHaveBeenCalled();
  } finally {
    read.mockRestore();
    flush.mockRestore();
  }
});
