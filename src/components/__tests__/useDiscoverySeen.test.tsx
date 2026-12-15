jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useDiscoverySeen } from '../useDiscoverySeen';
import { groupDiscoveryProducts } from '../../domain/discoveryGroups';
import { discoveryListingKey } from '../../domain/discoveryChanges';
import { getDiscoverySeenBaseline, getDiscoverySeenBaselines, recordDiscoverySeen } from '../../data/discoverySeen';
import { DiscoveryProduct, DiscoveryProductGroup } from '../../domain/types';

const T1 = '2026-11-01T00:00:00.000Z';
const T2 = '2026-11-02T00:00:00.000Z';

const item: DiscoveryProduct = {
  id: 'shoe-1',
  siteKey: 'noon',
  category: 'footwear',
  brand: 'Nike',
  title: 'Nike Shoe',
  url: 'https://www.noon.com/shoe-1',
  priceMinor: 10000,
  currency: 'AED',
  availability: 'in_stock',
  observedAt: T1
};

function groupFor(product: DiscoveryProduct): DiscoveryProductGroup {
  return groupDiscoveryProducts([product])[0];
}

function Harness({ active = true, groups, compareOffers = [] }: {
  active?: boolean;
  groups: DiscoveryProductGroup[];
  compareOffers?: DiscoveryProduct[];
}) {
  const view = useDiscoverySeen({ active, groups, compareOffers });
  return <Text>{JSON.stringify(view)}</Text>;
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    await new Promise<void>((resolve) => setImmediate(resolve));
  });
}

function viewOf(tree: renderer.ReactTestRenderer): { changes: Record<string, { status: string }>; histories: Record<string, unknown[]> } {
  return JSON.parse(tree.root.findByType(Text).props.children as string);
}

beforeEach(async () => {
  await getDiscoverySeenBaselines([]);
  await AsyncStorage.clear();
});

it('keeps the row change when compare opens and records the newly shown offers', async () => {
  await recordDiscoverySeen([item], { seenAt: '2026-11-01T01:00:00.000Z' });
  const current: DiscoveryProduct = { ...item, priceMinor: 9000, observedAt: T2, previousPriceMinor: 9000 };
  const other: DiscoveryProduct = { ...item, id: 'shoe-2', url: 'https://www.noon.com/shoe-2', priceMinor: 7000, observedAt: T2 };
  const group = groupFor(current);
  let tree: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<Harness groups={[group]} />); });
  await flush();

  expect(viewOf(tree!).changes[discoveryListingKey(current)]?.status).toBe('down');
  await expect(getDiscoverySeenBaseline(current)).resolves.toMatchObject({ priceMinor: 9000, observedAt: T2 });

  // Opening compare adds a second offer without resetting the row's since-last-seen direction.
  await act(async () => { tree!.update(<Harness groups={[group]} compareOffers={[current, other]} />); });
  await flush();
  expect(viewOf(tree!).changes[discoveryListingKey(current)]?.status).toBe('down');
  expect(viewOf(tree!).changes[discoveryListingKey(other)]?.status).toBe('new');
  await expect(getDiscoverySeenBaseline(other)).resolves.toMatchObject({ priceMinor: 7000, observedAt: T2 });
  await act(async () => tree!.unmount());

  // A fresh view now compares against the observation that was shown.
  await act(async () => { tree = renderer.create(<Harness groups={[group]} />); });
  await flush();
  expect(viewOf(tree!).changes[discoveryListingKey(current)]?.status).toBe('unchanged');
  await act(async () => tree!.unmount());
});

it('does not record seen listings while Explore is hidden', async () => {
  const current: DiscoveryProduct = { ...item, priceMinor: 9000, observedAt: T2 };
  const group = groupFor(current);
  let tree: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<Harness active={false} groups={[group]} />); });
  await flush();
  expect(viewOf(tree!).changes[discoveryListingKey(current)]?.status).toBe('new');
  await expect(getDiscoverySeenBaseline(current)).resolves.toBeUndefined();

  await act(async () => { tree!.update(<Harness active groups={[group]} />); });
  await flush();
  await expect(getDiscoverySeenBaseline(current)).resolves.toMatchObject({ priceMinor: 9000, observedAt: T2 });
  await act(async () => tree!.unmount());
});

it('does not record a listing whose view was superseded before the read completed', async () => {
  const superseded: DiscoveryProduct = { ...item, priceMinor: 9000, observedAt: T2 };
  const current: DiscoveryProduct = { ...item, id: 'shoe-2', url: 'https://www.noon.com/shoe-2', priceMinor: 7000, observedAt: T2 };
  let releaseRead = () => {};
  const read = jest.spyOn(AsyncStorage, 'multiGet').mockImplementationOnce((keys) => new Promise((resolve) => {
    releaseRead = () => resolve(keys.map((key) => [key, null] as const));
  }));
  let tree: renderer.ReactTestRenderer;
  try {
    await act(async () => { tree = renderer.create(<Harness groups={[groupFor(superseded)]} />); });
    // The first baseline read is held open; replace the displayed product before it resolves.
    await act(async () => { tree!.update(<Harness groups={[groupFor(current)]} />); });
    await flush();
    await expect(getDiscoverySeenBaseline(current)).resolves.toMatchObject({ priceMinor: 7000, observedAt: T2 });

    await act(async () => { releaseRead(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await flush();
    await expect(getDiscoverySeenBaseline(superseded)).resolves.toBeUndefined();
    expect(viewOf(tree!).changes[discoveryListingKey(superseded)]).toBeUndefined();
    await act(async () => tree!.unmount());
  } finally {
    read.mockRestore();
  }
});
