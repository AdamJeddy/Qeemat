jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';

import { deleteAllLocalData } from '../database';
import {
  WATCHED_LINKS_KEY,
  WATCHED_LINKS_INDEX_KEY,
  addWatchedLink,
  clearWatchedLinks,
  getWatchedLink,
  ignoreWatchedLinkProduct,
  listWatchedLinks,
  markWatchedLinkSeen,
  markWatchedLinksSeen,
  removeWatchedLink,
  restoreWatchedLinkProduct,
  restoreWatchedLinkProductWithRecovery,
  saveWatchedLink,
  saveWatchedLinkCheck,
  setWatchedLinkNotifications
} from '../watchedLinks';
import {
  MAX_IGNORED_WATCHED_PRODUCTS,
  MAX_WATCHED_LINKS,
  WatchedLink,
  WatchedLinkProduct,
  captureWatchedProductRemovalRecovery,
  isWatchedLinkUnread,
  watchedLinkId,
  watchedLinkUnreadCount
} from '../../domain/watchedLinks';
import { getWatchedProductHistory, recordWatchedProductHistory } from '../watchedProductHistory';

const exampleUrl = 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes';
const EPOCH = new Date(0).toISOString();
const t08 = '2026-12-16T08:00:00.000Z';
const t09 = '2026-12-16T09:00:00.000Z';
const t10 = '2026-12-16T10:00:00.000Z';
const t12 = '2026-12-16T12:00:00.000Z';
const t13 = '2026-12-16T13:00:00.000Z';

function urlFor(variant: string): string {
  return `${exampleUrl}&variant=${variant}`;
}

function product(id: string, title: string, overrides: Partial<WatchedLinkProduct> = {}): WatchedLinkProduct {
  return {
    id,
    title,
    url: `https://www.brandsforless.com/en-ae/${id.split(':')[1] ?? id}/p/`,
    brand: 'Puma',
    imageUrl: 'https://f.bflcdn.com/2094948.jpg',
    priceMinor: 15900,
    currency: 'AED',
    ...overrides
  };
}

function legacyProduct(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    title: `Shoe ${id.split(':')[1] ?? id}`,
    url: `https://www.brandsforless.com/en-ae/${id.split(':')[1] ?? id}/p/`,
    brand: 'Puma',
    priceMinor: 15900,
    currency: 'AED',
    ...overrides
  };
}

async function addExample(min = 125): Promise<WatchedLink> {
  const url = `${exampleUrl.replace('min=125', `min=${min}`)}`;
  const added = await addWatchedLink(url);
  if (!added.ok) { throw new Error(added.message); }
  return added.link;
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('adds, lists and deduplicates watched BFL links with the existing list id', async () => {
  const added = await addWatchedLink(exampleUrl);
  if (!added.ok) { throw new Error(added.message); }
  expect(added.link).toEqual(expect.objectContaining({
    id: expect.stringMatching(/^bfl-/),
    siteKey: 'brands_for_less',
    url: exampleUrl,
    label: 'New Arrivals · AED 125-300 · Men Shoes Sports Shoes · Size: EU 44.5',
    knownProductIds: [],
    ignoredProductIds: [],
    products: [],
    newProductIds: []
  }));
  expect(added.link.newAcknowledgedAt).toBeUndefined();
  expect(await listWatchedLinks()).toHaveLength(1);
  expect(await getWatchedLink(added.link.id)).toEqual(added.link);
  expect(await getWatchedLink('bfl-missing')).toBeUndefined();

  expect(await addWatchedLink(`${exampleUrl}&origin=PLP`)).toEqual({
    ok: false,
    message: 'This link is already being watched.',
    existingId: added.link.id
  });
  expect(await listWatchedLinks()).toHaveLength(1);
});

test('adds new lists at the front of the stored order', async () => {
  const first = await addExample(125);
  const second = await addExample(126);
  const third = await addExample(127);
  expect((await listWatchedLinks()).map((link) => link.id)).toEqual([third.id, second.id, first.id]);
});

test('rejects invalid links without writing storage', async () => {
  expect(await addWatchedLink('https://www.example.com/shoes')).toEqual({
    ok: false,
    message: 'Only supported store links can be watched right now.'
  });
  expect(await listWatchedLinks()).toEqual([]);
});

test('caps the number of watched links and acknowledges unread lists without clearing new flags', async () => {
  const links: WatchedLink[] = [];
  for (let index = 0; index < MAX_WATCHED_LINKS; index += 1) {
    links.push(await addExample(125 + index));
  }
  expect(MAX_WATCHED_LINKS).toBe(50);
  expect(links).toHaveLength(MAX_WATCHED_LINKS);
  expect(await listWatchedLinks()).toHaveLength(50);
  expect((await listWatchedLinks()).every((link) => link.siteKey === 'brands_for_less')).toBe(true);
  expect(await addWatchedLink(exampleUrl.replace('min=125', 'min=999'))).toEqual({
    ok: false,
    message: `You can watch up to ${MAX_WATCHED_LINKS} links.`
  });

  const first = links[0];
  const firstProduct = product('brands_for_less:1', 'Shoe one', { firstSeenAt: t10 });
  const newProduct = product('brands_for_less:2', 'Shoe two', { firstSeenAt: '2026-12-16T11:00:00.000Z' });
  await saveWatchedLink({
    ...first,
    lastCheckedAt: t12,
    lastSuccessAt: t12,
    knownProductIds: [firstProduct.id, newProduct.id],
    products: [firstProduct, newProduct],
    newProductIds: [newProduct.id],
    newDetectedAt: t12
  });

  const stored = (await listWatchedLinks()).find((link) => link.id === first.id)!;
  expect(stored.newProductIds).toEqual([newProduct.id]);
  expect(stored.newAcknowledgedAt).toBeUndefined();
  expect(isWatchedLinkUnread(stored)).toBe(true);

  await markWatchedLinksSeen();
  const acknowledged = (await listWatchedLinks()).find((link) => link.id === first.id)!;
  expect(acknowledged.newProductIds).toEqual([newProduct.id]);
  expect(acknowledged.newDetectedAt).toBe(t12);
  expect(acknowledged.newAcknowledgedAt).toEqual(expect.any(String));
  expect(Number.isNaN(Date.parse(acknowledged.newAcknowledgedAt!))).toBe(false);
  expect(isWatchedLinkUnread(acknowledged)).toBe(false);
  expect(acknowledged.products).toEqual([firstProduct, newProduct]);

  const untouched = (await listWatchedLinks()).find((link) => link.id === links[1].id)!;
  expect(untouched.newProductIds).toEqual([]);
  expect(untouched.newAcknowledgedAt).toBeUndefined();
});

test('marks one list seen without clearing its new items, then acknowledges every unread list', async () => {
  const first = await addExample(125);
  const second = await addExample(126);
  const third = await addExample(127);

  const snapshot = (link: WatchedLink, productId: string): WatchedLink => ({
    ...link,
    lastCheckedAt: t12,
    lastSuccessAt: t12,
    knownProductIds: [productId],
    products: [product(productId, `Shoe ${productId.split(':')[1]}`, { firstSeenAt: t12 })],
    newProductIds: [productId],
    newDetectedAt: t12
  });
  await saveWatchedLink(snapshot(first, 'brands_for_less:1'));
  await saveWatchedLink(snapshot(second, 'brands_for_less:2'));

  await markWatchedLinkSeen(first.id);
  const firstAck = (await getWatchedLink(first.id))!;
  expect(firstAck.newProductIds).toEqual(['brands_for_less:1']);
  expect(firstAck.newDetectedAt).toBe(t12);
  expect(firstAck.newAcknowledgedAt).toEqual(expect.any(String));
  expect(isWatchedLinkUnread(firstAck)).toBe(false);

  const secondUnread = (await getWatchedLink(second.id))!;
  expect(secondUnread.newProductIds).toEqual(['brands_for_less:2']);
  expect(secondUnread.newAcknowledgedAt).toBeUndefined();
  expect(isWatchedLinkUnread(secondUnread)).toBe(true);

  await expect(markWatchedLinkSeen('bfl-missing')).resolves.toBeUndefined();

  // Re-acknowledging an already acknowledged list keeps the original timestamp.
  await saveWatchedLink({ ...firstAck, newAcknowledgedAt: '2026-12-16T11:30:00.000Z' });
  await markWatchedLinkSeen(first.id);
  expect((await getWatchedLink(first.id))!.newAcknowledgedAt).toBe('2026-12-16T11:30:00.000Z');

  await markWatchedLinksSeen();
  const secondAck = (await getWatchedLink(second.id))!;
  expect(secondAck.newProductIds).toEqual(['brands_for_less:2']);
  expect(secondAck.newDetectedAt).toBe(t12);
  expect(secondAck.newAcknowledgedAt).toEqual(expect.any(String));
  expect(isWatchedLinkUnread(secondAck)).toBe(false);

  const untouched = (await getWatchedLink(third.id))!;
  expect(untouched.newProductIds).toEqual([]);
  expect(untouched.newAcknowledgedAt).toBeUndefined();
});

test('updates an existing list but never re-adds a removed list', async () => {
  const added = await addExample(125);
  const savedProduct = product('brands_for_less:1', 'Shoe one', { firstSeenAt: t10 });
  const updated: WatchedLink = {
    ...added,
    lastCheckedAt: t10,
    lastSuccessAt: t10,
    knownProductIds: [savedProduct.id],
    products: [savedProduct],
    newProductIds: [savedProduct.id],
    newDetectedAt: t10
  };

  await saveWatchedLink(updated);
  expect(await getWatchedLink(added.id)).toEqual(expect.objectContaining({
    lastSuccessAt: t10,
    knownProductIds: [savedProduct.id],
    products: [savedProduct],
    newProductIds: [savedProduct.id],
    newDetectedAt: t10
  }));

  await removeWatchedLink(added.id);
  expect(await listWatchedLinks()).toEqual([]);

  // A check that finishes after removal must not resurrect the list.
  await saveWatchedLink({ ...updated, lastCheckedAt: t12, newProductIds: [], newDetectedAt: undefined });
  expect(await listWatchedLinks()).toEqual([]);
  expect(await getWatchedLink(added.id)).toBeUndefined();
  await expect(ignoreWatchedLinkProduct(added.id, savedProduct.id)).resolves.toBeUndefined();
  await expect(restoreWatchedLinkProduct(added.id, savedProduct.id)).resolves.toBeUndefined();
  expect(await listWatchedLinks()).toEqual([]);
});

test('ignores and restores products per list, preserving ignored ids through saves and acknowledgements', async () => {
  const first = await addExample(125);
  const p1 = product('brands_for_less:1', 'Shoe one', { firstSeenAt: t10 });
  const p2 = product('brands_for_less:2', 'Shoe two', { firstSeenAt: t12 });
  const p3 = product('brands_for_less:3', 'Shoe three', { firstSeenAt: t12 });
  await saveWatchedLink({
    ...first,
    lastCheckedAt: t12,
    lastSuccessAt: t12,
    knownProductIds: [p1.id, p2.id, p3.id],
    products: [p1, p2, p3],
    newProductIds: [p2.id, p3.id],
    newDetectedAt: t12
  });

  const afterFirstIgnore = await ignoreWatchedLinkProduct(first.id, p2.id);
  expect(afterFirstIgnore).toBeDefined();
  expect(afterFirstIgnore!.ignoredProductIds).toEqual([p2.id]);
  expect(afterFirstIgnore!.newProductIds).toEqual([p3.id]);
  expect(afterFirstIgnore!.newDetectedAt).toBe(t12);
  expect(afterFirstIgnore!.newAcknowledgedAt).toBeUndefined();
  expect(afterFirstIgnore!.products).toEqual([p1, p2, p3]);
  expect(afterFirstIgnore!.knownProductIds).toEqual([p1.id, p2.id, p3.id]);
  expect(watchedLinkUnreadCount(afterFirstIgnore!)).toBe(1);
  expect(await getWatchedLink(first.id)).toEqual(afterFirstIgnore);

  await saveWatchedLink({ ...afterFirstIgnore!, lastCheckedAt: t12 });
  expect((await getWatchedLink(first.id))!.ignoredProductIds).toEqual([p2.id]);

  await markWatchedLinkSeen(first.id);
  const afterAck = (await getWatchedLink(first.id))!;
  expect(afterAck.ignoredProductIds).toEqual([p2.id]);
  expect(afterAck.newProductIds).toEqual([p3.id]);
  expect(afterAck.newDetectedAt).toBe(t12);
  expect(afterAck.newAcknowledgedAt).toEqual(expect.any(String));

  const afterSecondIgnore = await ignoreWatchedLinkProduct(first.id, p3.id);
  expect(afterSecondIgnore!.ignoredProductIds).toEqual([p2.id, p3.id]);
  expect(afterSecondIgnore!.newProductIds).toEqual([]);
  expect(afterSecondIgnore!.newDetectedAt).toBeUndefined();
  expect(afterSecondIgnore!.newAcknowledgedAt).toBeUndefined();
  expect(afterSecondIgnore!.products).toEqual([p1, p2, p3]);
  expect(afterSecondIgnore!.knownProductIds).toEqual([p1.id, p2.id, p3.id]);
  expect(isWatchedLinkUnread(afterSecondIgnore!)).toBe(false);
  expect(await getWatchedLink(first.id)).toEqual(afterSecondIgnore);

  // A second list proves markWatchedLinksSeen keeps its own ignored ids.
  const second = await addExample(126);
  const ignoredOnSecond = product('brands_for_less:8', 'Shoe eight', { firstSeenAt: t10 });
  const newOnSecond = product('brands_for_less:9', 'Shoe nine', { firstSeenAt: t12 });
  await saveWatchedLink({
    ...second,
    lastCheckedAt: t12,
    lastSuccessAt: t12,
    knownProductIds: [ignoredOnSecond.id, newOnSecond.id],
    ignoredProductIds: [ignoredOnSecond.id],
    products: [ignoredOnSecond, newOnSecond],
    newProductIds: [newOnSecond.id],
    newDetectedAt: t12
  });
  await markWatchedLinksSeen();
  const secondAck = (await getWatchedLink(second.id))!;
  expect(secondAck.ignoredProductIds).toEqual([ignoredOnSecond.id]);
  expect(secondAck.newProductIds).toEqual([newOnSecond.id]);
  expect(secondAck.newAcknowledgedAt).toEqual(expect.any(String));

  const afterRestore = await restoreWatchedLinkProduct(first.id, p2.id);
  expect(afterRestore!.ignoredProductIds).toEqual([p3.id]);
  expect(afterRestore!.newProductIds).toEqual([]);
  expect(afterRestore!.newDetectedAt).toBeUndefined();
  expect(afterRestore!.newAcknowledgedAt).toBeUndefined();
  expect(afterRestore!.products).toEqual([p1, p2, p3]);
  expect(afterRestore!.knownProductIds).toEqual([p1.id, p2.id, p3.id]);
  expect(isWatchedLinkUnread(afterRestore!)).toBe(false);
  expect(await getWatchedLink(first.id)).toEqual(afterRestore);

  const afterRestoreAll = await restoreWatchedLinkProduct(first.id, p3.id);
  expect(afterRestoreAll!.ignoredProductIds).toEqual([]);
  expect(afterRestoreAll!.newProductIds).toEqual([]);
  expect(afterRestoreAll!.knownProductIds).toEqual([p1.id, p2.id, p3.id]);

  await expect(ignoreWatchedLinkProduct('bfl-missing', p1.id)).resolves.toBeUndefined();
  await expect(restoreWatchedLinkProduct('bfl-missing', p1.id)).resolves.toBeUndefined();
  expect((await listWatchedLinks()).map((link) => link.id)).toEqual([second.id, first.id]);
});

test('migrates ignoredProductIds and keeps ignored ids out of new flags', async () => {
  const keptIgnoredAbsent = 'brands_for_less:not-in-snapshot';
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify([
    {
      url: urlFor('ignored-new'),
      createdAt: t09,
      lastSuccessAt: t10,
      newDetectedAt: t12,
      knownProductIds: ['brands_for_less:ignored', 'brands_for_less:kept', 'brands_for_less:new', 'brands_for_less:ignored-new'],
      ignoredProductIds: ['brands_for_less:ignored', 42, '', 'brands_for_less:ignored', keptIgnoredAbsent, 'brands_for_less:ignored-new'],
      products: [
        legacyProduct('brands_for_less:ignored', { firstSeenAt: '2026-12-01T00:00:00.000Z' }),
        legacyProduct('brands_for_less:kept'),
        legacyProduct('brands_for_less:new'),
        legacyProduct('brands_for_less:ignored-new')
      ],
      newProductIds: ['brands_for_less:ignored', 'brands_for_less:ignored-new', 'brands_for_less:new', 'missing']
    }
  ]));

  const links = await listWatchedLinks();
  expect(links).toHaveLength(1);
  const [link] = links;
  expect(link.siteKey).toBe('brands_for_less');
  expect(link.ignoredProductIds).toEqual(['brands_for_less:ignored', keptIgnoredAbsent, 'brands_for_less:ignored-new']);
  expect(link.newProductIds).toEqual(['brands_for_less:new']);
  expect(link.newDetectedAt).toBe(t12);
  expect(watchedLinkUnreadCount(link)).toBe(1);
  expect(isWatchedLinkUnread(link)).toBe(true);
  expect(link.products.map((entry) => entry.firstSeenAt)).toEqual([
    '2026-12-01T00:00:00.000Z', // stored firstSeenAt wins
    t10, // lastSuccessAt fallback for an existing product
    t12, // newDetectedAt fallback for a remaining new product
    t12 // ignored new product keeps its newDetectedAt-based firstSeenAt
  ]);
});

test('bounds ignored ids to 500 and defaults malformed ignored fields to empty', async () => {
  const manyIgnored = Array.from({ length: 520 }, (_, index) => `brands_for_less:${index + 100}`);
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify([
    { url: urlFor('many-ignored'), ignoredProductIds: manyIgnored, products: [], newProductIds: [] },
    { url: urlFor('bad-ignored'), ignoredProductIds: 'brands_for_less:1', products: [], newProductIds: [] }
  ]));

  const stored = await listWatchedLinks();
  expect(stored).toHaveLength(2);
  const many = stored.find((link) => link.url === urlFor('many-ignored'))!;
  expect(many.ignoredProductIds).toHaveLength(MAX_IGNORED_WATCHED_PRODUCTS);
  expect(many.ignoredProductIds[0]).toBe('brands_for_less:100');
  expect(many.ignoredProductIds[many.ignoredProductIds.length - 1]).toBe('brands_for_less:599');
  const bad = stored.find((link) => link.url === urlFor('bad-ignored'))!;
  expect(bad.ignoredProductIds).toEqual([]);
});

test('migrates legacy records: default siteKey and product firstSeenAt fallbacks', async () => {
  const storedFirstSeenAt = '2026-12-01T00:00:00.000Z';
  const legacyProducts = [
    legacyProduct('brands_for_less:old'),
    legacyProduct('brands_for_less:new'),
    legacyProduct('brands_for_less:stored', { firstSeenAt: storedFirstSeenAt })
  ];
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify([
    {
      id: 'legacy-bfl-id',
      url: exampleUrl,
      label: 'Legacy list',
      createdAt: t09,
      lastCheckedAt: t12,
      lastSuccessAt: t10,
      knownProductIds: legacyProducts.map((entry) => entry.id),
      products: legacyProducts,
      newProductIds: ['brands_for_less:new'],
      newDetectedAt: t12
    },
    {
      url: urlFor('created-only'),
      siteKey: 'brands_for_less',
      createdAt: t08,
      knownProductIds: ['brands_for_less:created'],
      products: [legacyProduct('brands_for_less:created')],
      newProductIds: []
    },
    {
      url: 'https://www.noon.com/uae-en/noon-deals-ae/',
      products: [legacyProduct('noon:epoch')],
      newProductIds: [],
      newAcknowledgedAt: ''
    }
  ]));

  const stored = await listWatchedLinks();
  expect(stored).toHaveLength(3);

  const legacy = stored.find((link) => link.url === exampleUrl)!;
  expect(legacy.id).toMatch(/^bfl-/);
  expect(legacy.id).not.toBe('legacy-bfl-id');
  expect(legacy.siteKey).toBe('brands_for_less');
  expect(legacy.label).toBe('Legacy list');
  expect(legacy.ignoredProductIds).toEqual([]);
  expect(legacy.products.map((entry) => entry.id)).toEqual([
    'brands_for_less:old',
    'brands_for_less:new',
    'brands_for_less:stored'
  ]);
  expect(legacy.products.map((entry) => entry.firstSeenAt)).toEqual([
    t10, // existing product: falls back to the last successful snapshot
    t12, // product in newProductIds: falls back to newDetectedAt
    storedFirstSeenAt // stored value wins
  ]);
  expect(legacy.newProductIds).toEqual(['brands_for_less:new']);
  expect(legacy.newDetectedAt).toBe(t12);
  expect(legacy.newAcknowledgedAt).toBeUndefined();

  const createdOnly = stored.find((link) => link.url === urlFor('created-only'))!;
  expect(createdOnly.siteKey).toBe('brands_for_less');
  expect(createdOnly.lastSuccessAt).toBeUndefined();
  expect(createdOnly.ignoredProductIds).toEqual([]);
  expect(createdOnly.products[0].firstSeenAt).toBe(t08);

  const epoch = stored.find((link) => link.url === 'https://www.noon.com/uae-en/noon-deals-ae/')!;
  expect(epoch.siteKey).toBe('noon');
  expect(epoch.id).toMatch(/^noon-/);
  expect(epoch.createdAt).toBe(EPOCH);
  expect(epoch.ignoredProductIds).toEqual([]);
  expect(epoch.products[0].firstSeenAt).toBe(EPOCH);
  expect(epoch.newAcknowledgedAt).toBeUndefined();
});

test('preserves legacy AYM archive ids while canonicalizing only the protector landing alias', async () => {
  const shortcutUrl = 'https://ay-accessories.com/product-category/protector/';
  const canonicalUrl = 'https://ay-accessories.com/product-category/on-road/safety-gear/protector/';
  const shortcutId = watchedLinkId(shortcutUrl, 'ay_accessories');
  const canonicalId = watchedLinkId(canonicalUrl, 'ay_accessories');
  expect(shortcutId).not.toBe(canonicalId);
  const shortcutProduct = {
    id: 'ay_accessories:20189',
    title: 'Oxford Insert Protector Level 2 Shoulder (Pair)',
    url: 'https://ay-accessories.com/product/oxford-insert-protector-level-2-shoulder/',
    currency: 'AED',
    priceMinor: 5600
  };
  const canonicalProduct = {
    id: 'ay_accessories:26808',
    title: 'ALPINESTARS Nucleon Kr-Celli Insertable Back Protector',
    url: 'https://ay-accessories.com/product/alpinestars-nucleon-kr-celli-back-protection-insert/',
    currency: 'AED',
    priceMinor: 27600
  };
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify([
    {
      id: shortcutId,
      siteKey: 'ay_accessories',
      url: shortcutUrl,
      label: 'Legacy shortcut',
      createdAt: t09,
      knownProductIds: [shortcutProduct.id],
      products: [shortcutProduct],
      newProductIds: []
    },
    {
      id: canonicalId,
      siteKey: 'ay_accessories',
      url: canonicalUrl,
      label: 'Legacy canonical',
      createdAt: t10,
      knownProductIds: [canonicalProduct.id],
      products: [canonicalProduct],
      newProductIds: []
    }
  ]));

  const stored = await listWatchedLinks();
  expect(stored).toHaveLength(2);
  expect(stored.find((link) => link.id === shortcutId)).toEqual(expect.objectContaining({
    url: shortcutUrl,
    label: 'Legacy shortcut',
    products: [expect.objectContaining(shortcutProduct)]
  }));
  expect(stored.find((link) => link.id === canonicalId)).toEqual(expect.objectContaining({
    url: canonicalUrl,
    label: 'Legacy canonical',
    products: [expect.objectContaining(canonicalProduct)]
  }));

  // A newly pasted landing link joins the existing canonical archive list.
  await expect(addWatchedLink('https://ay-accessories.com/protector/')).resolves.toEqual({
    ok: false,
    message: 'This link is already being watched.',
    existingId: canonicalId
  });
});

test('preserves newAcknowledgedAt and new items when reading an acknowledged list', async () => {
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify([
    {
      url: urlFor('acked'),
      siteKey: 'brands_for_less',
      createdAt: t09,
      lastSuccessAt: t12,
      newDetectedAt: t12,
      newAcknowledgedAt: t13,
      knownProductIds: ['brands_for_less:acked'],
      products: [legacyProduct('brands_for_less:acked')],
      newProductIds: ['brands_for_less:acked']
    }
  ]));

  const links = await listWatchedLinks();
  expect(links).toHaveLength(1);
  const [link] = links;
  expect(link.siteKey).toBe('brands_for_less');
  expect(link.newAcknowledgedAt).toBe(t13);
  expect(link.newProductIds).toEqual(['brands_for_less:acked']);
  expect(link.newDetectedAt).toBe(t12);
  expect(link.products[0].firstSeenAt).toBe(t12);
  expect(isWatchedLinkUnread(link)).toBe(false);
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
  expect(await AsyncStorage.getItem(WATCHED_LINKS_INDEX_KEY)).toBeNull();
  expect((await AsyncStorage.getAllKeys()).some((key) => key.startsWith('qeemat.watched.links.v2.'))).toBe(false);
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
    siteKey: 'brands_for_less',
    url: exampleUrl,
    createdAt: EPOCH,
    ignoredProductIds: [],
    products: [expect.objectContaining({
      id: 'brands_for_less:1',
      title: 'Shoe',
      currency: 'AED',
      firstSeenAt: EPOCH
    })],
    newProductIds: ['brands_for_less:1']
  }));
  expect(stored[0].newAcknowledgedAt).toBeUndefined();
});

test('persists the per-list new-product notification preference and defaults old records to on', async () => {
  const link = await addExample(125);
  expect(link.notifyNewProducts).toBeUndefined();

  expect((await setWatchedLinkNotifications(link.id, false))?.notifyNewProducts).toBe(false);
  expect((await getWatchedLink(link.id))?.notifyNewProducts).toBe(false);
  expect((await listWatchedLinks())[0].notifyNewProducts).toBe(false);

  expect((await setWatchedLinkNotifications(link.id, true))?.notifyNewProducts).toBe(true);
  expect((await getWatchedLink(link.id))?.notifyNewProducts).toBe(true);
  expect(await setWatchedLinkNotifications('missing-list', false)).toBeUndefined();

  // Simulate a fresh legacy installation, not an existing v2 index.
  await AsyncStorage.clear();
  // Legacy records with no preference stay on (undefined is treated as enabled).
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify([{ url: exampleUrl, createdAt: t09 }]));
  const [legacy] = await listWatchedLinks();
  expect(legacy.notifyNewProducts).toBeUndefined();
});

test('restores an immediate removal with its NEW state and timestamps, but never touches other lists', async () => {
  const first = await addExample(125);
  const second = await addExample(126);
  const p1 = product('brands_for_less:1', 'Shoe one', { firstSeenAt: t10 });
  const p2 = product('brands_for_less:2', 'Shoe two', { firstSeenAt: t12 });
  const p3 = product('brands_for_less:3', 'Shoe three', { firstSeenAt: t12 });
  const withNew: WatchedLink = {
    ...first,
    lastCheckedAt: t12,
    lastSuccessAt: t12,
    knownProductIds: [p1.id, p2.id, p3.id],
    products: [p1, p2, p3],
    newProductIds: [p2.id, p3.id],
    newDetectedAt: t12,
    newAcknowledgedAt: t13,
    ignoredProductIds: []
  };
  await saveWatchedLink(withNew);
  await saveWatchedLink({
    ...second,
    lastCheckedAt: t12,
    lastSuccessAt: t12,
    knownProductIds: [p1.id],
    products: [p1],
    newProductIds: []
  });

  const recovery = captureWatchedProductRemovalRecovery(withNew, p2.id);
  const ignored = await ignoreWatchedLinkProduct(first.id, p2.id);
  expect(ignored!.ignoredProductIds).toEqual([p2.id]);
  expect(ignored!.newProductIds).toEqual([p3.id]);

  const restored = await restoreWatchedLinkProductWithRecovery(first.id, recovery);
  expect(restored).toBeDefined();
  expect(restored!.ignoredProductIds).toEqual([]);
  expect(restored!.newProductIds).toEqual([p2.id, p3.id]);
  expect(restored!.newDetectedAt).toBe(t12);
  expect(restored!.newAcknowledgedAt).toBe(t13);
  expect(restored!.products).toEqual([p1, p2, p3]);
  expect(await getWatchedLink(first.id)).toEqual(restored);
  expect((await getWatchedLink(second.id))!.ignoredProductIds).toEqual([]);
  expect((await getWatchedLink(second.id))!.newProductIds).toEqual([]);

  await expect(restoreWatchedLinkProductWithRecovery('bfl-missing', recovery)).resolves.toBeUndefined();
});

test('clears a list’s product history when the list is removed or all watched links are cleared', async () => {
  const first = await addExample(125);
  const second = await addExample(126);
  const p1 = product('brands_for_less:1', 'Shoe one', { firstSeenAt: t10 });
  await recordWatchedProductHistory(first.id, [p1], t10);
  await recordWatchedProductHistory(second.id, [p1], t10);
  expect((await getWatchedProductHistory(first.id))[p1.id]?.[0]?.priceMinor).toBe(p1.priceMinor);

  await removeWatchedLink(first.id);
  expect(await getWatchedProductHistory(first.id)).toEqual({});
  expect((await getWatchedProductHistory(second.id))[p1.id]).toHaveLength(1);

  await clearWatchedLinks();
  expect(await getWatchedProductHistory(second.id)).toEqual({});
});

test('saves a check and its history atomically and never recreates history after a list is removed', async () => {
  const link = await addExample(130);
  const p1 = product('brands_for_less:1', 'Shoe one', { firstSeenAt: t10 });
  const checked = {
    ...link,
    lastCheckedAt: t10,
    lastSuccessAt: t10,
    knownProductIds: [p1.id],
    products: [p1],
    newProductIds: []
  };
  const writer = jest.fn().mockResolvedValue(undefined);
  await expect(saveWatchedLinkCheck(checked, writer)).resolves.toBe(true);
  expect(writer).toHaveBeenCalledWith(link.id, [p1], t10);
  expect((await listWatchedLinks())[0].products).toHaveLength(1);

  // Default path records history through the real writer.
  const checkedAgain = { ...checked, lastCheckedAt: t12, lastSuccessAt: t12 };
  await expect(saveWatchedLinkCheck(checkedAgain)).resolves.toBe(true);
  expect((await getWatchedProductHistory(link.id))[p1.id]).toHaveLength(1);

  await removeWatchedLink(link.id);
  expect(await getWatchedProductHistory(link.id)).toEqual({});
  const lateWriter = jest.fn().mockResolvedValue(undefined);
  await expect(saveWatchedLinkCheck({ ...checkedAgain, lastCheckedAt: t13, lastSuccessAt: t13 }, lateWriter)).resolves.toBe(false);
  expect(lateWriter).not.toHaveBeenCalled();
  expect(await listWatchedLinks()).toEqual([]);
  expect(await getWatchedProductHistory(link.id)).toEqual({});
});

test('migrates eight legacy lists when adding a ninth without losing saved details', async () => {
  const legacy = Array.from({ length: 8 }, (_, index) => ({
    url: exampleUrl.replace('min=125', `min=${125 + index}`),
    createdAt: t09,
    lastCheckedAt: t12,
    lastSuccessAt: t12,
    notifyNewProducts: false,
    ignoredProductIds: ['brands_for_less:ignored'],
    knownProductIds: ['brands_for_less:1', 'brands_for_less:ignored'],
    products: [product('brands_for_less:1', 'Shoe', { firstSeenAt: t12 })],
    newProductIds: ['brands_for_less:1'],
    newDetectedAt: t12
  }));
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify(legacy));
  const before = await listWatchedLinks();
  expect(before).toHaveLength(8);
  const ninth = await addExample(133);
  const noon = await addWatchedLink('https://www.noon.com/uae-en/search/?q=shoes');
  expect(noon.ok).toBe(true);
  expect((await listWatchedLinks()).slice(2)).toEqual(before);
  expect(await getWatchedLink(ninth.id)).toEqual(ninth);
  expect(await AsyncStorage.getItem(WATCHED_LINKS_KEY)).toBeNull();
  const index = JSON.parse((await AsyncStorage.getItem(WATCHED_LINKS_INDEX_KEY))!);
  expect(index).toHaveLength(10);
  const keys = await AsyncStorage.getAllKeys();
  expect(keys.filter((key) => key.startsWith('qeemat.watched.links.v2.entry.'))).toHaveLength(10);
  expect(await addWatchedLink(exampleUrl + '&origin=PLP')).toEqual({
    ok: false, message: 'This link is already being watched.', existingId: before[0].id
  });
  await removeWatchedLink(ninth.id);
  expect(await getWatchedLink(ninth.id)).toBeUndefined();
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('qeemat.watched.links.v2.entry.'))).toHaveLength(9);
});

test('does not truncate legacy entries that exceed the new add limit', async () => {
  const legacy = Array.from({ length: MAX_WATCHED_LINKS + 1 }, (_, index) => ({
    url: exampleUrl.replace('min=125', `min=${125 + index}`), createdAt: t09
  }));
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify(legacy));
  const links = await listWatchedLinks();
  expect(links).toHaveLength(51);
  await setWatchedLinkNotifications(links[50].id, false);
  expect(await listWatchedLinks()).toHaveLength(51);
  expect((await getWatchedLink(links[50].id))?.notifyNewProducts).toBe(false);
  expect((await addWatchedLink(exampleUrl.replace('min=125', 'min=999'))).ok).toBe(false);
});

test('keeps the legacy snapshot if the new index cannot be committed', async () => {
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify([{ url: exampleUrl, createdAt: t09 }]));
  const before = await listWatchedLinks();
  (AsyncStorage.setItem as jest.MockedFunction<typeof AsyncStorage.setItem>).mockRejectedValueOnce(new Error('Storage full'));
  await expect(addExample(126)).rejects.toThrow('Storage full');
  expect(await listWatchedLinks()).toEqual(before);
  expect(await AsyncStorage.getItem(WATCHED_LINKS_KEY)).not.toBeNull();
  expect(await AsyncStorage.getItem(WATCHED_LINKS_INDEX_KEY)).toBeNull();
  await addExample(127);
  expect(await listWatchedLinks()).toHaveLength(2);
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('qeemat.watched.links.v2.entry.'))).toHaveLength(2);
});

test('refuses to overwrite a corrupt v2 index', async () => {
  await addExample();
  await AsyncStorage.setItem(WATCHED_LINKS_INDEX_KEY, 'invalid JSON');
  await expect(addExample(126)).rejects.toThrow();
  expect(await AsyncStorage.getItem(WATCHED_LINKS_INDEX_KEY)).toBe('invalid JSON');
});
