jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';

import { deleteAllLocalData } from '../database';
import {
  WATCHED_LINKS_KEY,
  addWatchedLink,
  clearWatchedLinks,
  listWatchedLinks,
  markWatchedLinksSeen,
  removeWatchedLink,
  saveWatchedLink
} from '../watchedLinks';
import { MAX_WATCHED_LINKS, WatchedLink } from '../../domain/watchedLinks';

const exampleUrl = 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes';

async function addExample(min = 125): Promise<WatchedLink> {
  const url = `${exampleUrl.replace('min=125', `min=${min}`)}`;
  const added = await addWatchedLink(url);
  if (!added.ok) { throw new Error(added.message); }
  return added.link;
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('adds, lists and deduplicates watched BFL links', async () => {
  const added = await addWatchedLink(exampleUrl);
  expect(added).toEqual(expect.objectContaining({
    ok: true,
    link: expect.objectContaining({
      url: exampleUrl,
      label: 'New Arrivals · AED 125-300 · Men Shoes Sports Shoes · Size: EU 44.5',
      knownProductIds: [],
      products: [],
      newProductIds: []
    })
  }));
  expect(await listWatchedLinks()).toHaveLength(1);

  expect(await addWatchedLink(`${exampleUrl}&origin=PLP`)).toEqual({ ok: false, message: 'This link is already being watched.' });
  expect(await listWatchedLinks()).toHaveLength(1);
});

test('rejects invalid links without writing storage', async () => {
  expect(await addWatchedLink('https://www.noon.com/en-ae/new-arrivals/')).toEqual({
    ok: false,
    message: 'Only Brands For Less links can be watched right now.'
  });
  expect(await listWatchedLinks()).toEqual([]);
});

test('caps the number of watched links and keeps stored new flags until acknowledged', async () => {
  const links: WatchedLink[] = [];
  for (let index = 0; index < MAX_WATCHED_LINKS; index += 1) {
    links.push(await addExample(125 + index));
  }
  expect(links).toHaveLength(MAX_WATCHED_LINKS);
  expect(await addWatchedLink(exampleUrl.replace('min=125', 'min=999'))).toEqual({
    ok: false,
    message: `You can watch up to ${MAX_WATCHED_LINKS} links.`
  });

  const first = links[0];
  const product = {
    id: 'brands_for_less:2094948',
    title: 'Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black',
    url: 'https://www.brandsforless.com/en-ae/men-fade-nitro-ls-y2k-lace-up-outdoor-shoes-black/2094948/p/',
    brand: 'Puma',
    imageUrl: 'https://f.bflcdn.com/2094948.jpg',
    priceMinor: 28900,
    currency: 'AED'
  };
  await saveWatchedLink({
    ...first,
    lastCheckedAt: '2026-12-16T10:00:00.000Z',
    lastSuccessAt: '2026-12-16T10:00:00.000Z',
    knownProductIds: [product.id],
    products: [product],
    newProductIds: [product.id],
    newDetectedAt: '2026-12-16T10:00:00.000Z'
  });

  const stored = (await listWatchedLinks()).find((link) => link.id === first.id)!;
  expect(stored.newProductIds).toEqual([product.id]);
  await markWatchedLinksSeen();
  const acknowledged = (await listWatchedLinks()).find((link) => link.id === first.id)!;
  expect(acknowledged.newProductIds).toEqual([]);
  expect(acknowledged.newDetectedAt).toBeUndefined();
  expect(acknowledged.products).toEqual([product]);
});

test('removes links, clears all watched data, and clears with local data deletion', async () => {
  const first = await addExample(125);
  await addExample(126);
  await removeWatchedLink(first.id);
  expect((await listWatchedLinks()).map((link) => link.id)).not.toContain(first.id);

  await clearWatchedLinks();
  expect(await listWatchedLinks()).toEqual([]);

  await addExample(125);
  await deleteAllLocalData();
  expect(await listWatchedLinks()).toEqual([]);
  expect(await AsyncStorage.getItem(WATCHED_LINKS_KEY)).toBeNull();
});

test('recovers from corrupt storage and drops malformed entries', async () => {
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, 'not json');
  expect(await listWatchedLinks()).toEqual([]);

  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify([
    { url: 'https://www.noon.com/en-ae/new-arrivals/' },
    { url: exampleUrl, products: [{ id: 3 }, { id: 'brands_for_less:1', title: 'Shoe', url: 'https://www.brandsforless.com/1/p/' }], newProductIds: ['missing', 'brands_for_less:1'] }
  ]));
  const stored = await listWatchedLinks();
  expect(stored).toHaveLength(1);
  expect(stored[0]).toEqual(expect.objectContaining({
    url: exampleUrl,
    products: [expect.objectContaining({ id: 'brands_for_less:1', title: 'Shoe', currency: 'AED' })],
    newProductIds: ['brands_for_less:1']
  }));
});
