import {
  DEFAULT_WATCHED_LIST_SITE_KEY,
  WATCHED_LIST_SOURCES,
  WatchedLink,
  WatchedLinkProduct,
  WatchedProductSort,
  acknowledgeWatchedLink,
  applyWatchedLinkCheck,
  captureWatchedProductRemovalRecovery,
  getWatchedListSource,
  ignoreWatchedLinkProduct,
  isWatchedLinkUnread,
  isWatchedProductIgnored,
  markWatchedLinkFailed,
  normalizeWatchedLinkUrl,
  notificationForWatchedLink,
  orderedWatchedLinkProducts,
  parseWatchedLinkHtml,
  restoreWatchedLinkProduct,
  restoreWatchedProductWithRecovery,
  sortWatchedLinkProducts,
  sortWatchedListsForDisplay,
  totalNewWatchedProducts,
  totalUnreadWatchedProducts,
  visibleWatchedLinkProducts,
  watchedLinkId,
  watchedLinkNotificationId,
  watchedLinkUnreadCount
} from '../watchedLinks';

const exampleUrl = 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes';
const t09 = '2026-12-16T09:00:00.000Z';
const t10 = '2026-12-16T10:00:00.000Z';
const t11 = '2026-12-16T11:00:00.000Z';
const t12 = '2026-12-16T12:00:00.000Z';
const t13 = '2026-12-16T13:00:00.000Z';
const t14 = '2026-12-16T14:00:00.000Z';
const t16 = '2026-12-16T16:00:00.000Z';

function card(id: number, title: string, brand: string, price: string): string {
  return `<a class="hover_view_content" href="/en-ae/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}/${id}/p/?origin=PLP&amp;queryId=abc"><div class="content_image"><img src="https://f.bflcdn.com/${id}.jpg" alt="${title}"></div><div class="item_description_wrapper"><h5 class="pdp_brand">${brand}</h5><h1 class="product_title">${title}</h1><div class="price_slab"><p class="item_price"><span class="price">AED ${price}</span></p><span class="rrp">RRP:AED 999</span></div></div></a>`;
}

function listing(...cards: string[]): string {
  return `<html><body><div id="product-listing" class="product_listing_page">${cards.join('')}</div></body></html>`;
}

function makeLink(): Pick<WatchedLink, 'id' | 'url' | 'label'> {
  const validation = normalizeWatchedLinkUrl(exampleUrl);
  if (!validation.ok) { throw new Error('test link should be valid'); }
  return { id: validation.id, url: validation.url, label: validation.label };
}

function makeWatchedLink(overrides: Partial<WatchedLink> = {}): WatchedLink {
  return {
    ...makeLink(),
    siteKey: 'brands_for_less',
    createdAt: t09,
    knownProductIds: [],
    ignoredProductIds: [],
    products: [],
    newProductIds: [],
    ...overrides
  };
}

function product(id: string, title: string, overrides: Partial<WatchedLinkProduct> = {}): WatchedLinkProduct {
  return {
    id,
    title,
    url: `https://www.brandsforless.com/en-ae/${id}/p/`,
    brand: 'Puma',
    priceMinor: 15900,
    currency: 'AED',
    ...overrides
  };
}

describe('watched list sources and ids', () => {
  it('keeps BFL as the first watched-list source with its display and add-list copy', () => {
    expect(WATCHED_LIST_SOURCES[0]).toEqual(expect.objectContaining({
      siteKey: 'brands_for_less',
      displayName: 'Brands For Less',
      shortName: 'BFL',
      notificationLabel: 'BFL',
      exampleUrl: 'https://www.brandsforless.com/en-ae/new-arrivals/',
      placeholder: 'https://www.brandsforless.com/en-ae/new-arrivals/...',
      provider: 'html',
      fetchMode: 'webview_first'
    }));
    expect(WATCHED_LIST_SOURCES[0].examples.length).toBeGreaterThanOrEqual(2);
    expect(WATCHED_LIST_SOURCES[0].exampleUrl).toBe(WATCHED_LIST_SOURCES[0].examples[0].url);
    expect(DEFAULT_WATCHED_LIST_SITE_KEY).toBe('brands_for_less');
    expect(getWatchedListSource('brands_for_less')).toBe(WATCHED_LIST_SOURCES[0]);
    expect(getWatchedListSource('noon')).toBeDefined();
    expect(getWatchedListSource(undefined)).toBeUndefined();
  });

  it('keeps the bfl- id prefix for BFL and namespaces other site keys', () => {
    const bflId = watchedLinkId(exampleUrl);
    expect(bflId).toMatch(/^bfl-/);
    expect(watchedLinkId(exampleUrl, 'brands_for_less')).toBe(bflId);
    expect(watchedLinkId(exampleUrl, 'noon')).toMatch(/^noon-/);
    expect(watchedLinkId(exampleUrl, 'noon')).not.toBe(bflId);
  });
});

describe('BFL watched link validation', () => {
  it('normalizes the filtered new-arrivals link and keeps its filters', () => {
    const validation = normalizeWatchedLinkUrl(
      'https://www.brandsforless.com/en-ae/new-arrivals/?origin=PLP&max=300&min=125&utm_source=share&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes&queryId=abc#top'
    );
    expect(validation).toEqual({
      ok: true,
      url: exampleUrl,
      id: expect.stringMatching(/^bfl-/),
      label: 'New Arrivals · AED 125-300 · Men Shoes Sports Shoes · Size: EU 44.5',
      siteKey: 'brands_for_less'
    });
  });

  it('accepts a host without a scheme and adds a trailing slash', () => {
    const validation = normalizeWatchedLinkUrl('www.brandsforless.com/en-ae/men/shoes');
    expect(validation).toEqual(expect.objectContaining({
      ok: true,
      url: 'https://www.brandsforless.com/en-ae/men/shoes/',
      label: 'Men Shoes',
      siteKey: 'brands_for_less'
    }));
  });

  it.each([
    ['', 'Paste a store listing or search link first.'],
    ['https://www.example.com/en-ae/new-arrivals/', 'Only supported store links can be watched right now.'],
    ['https://www.brandsforless.com/en-ae/running-shoes/2078248/p/', 'That is a product link.'],
    ['https://www.brandsforless.com/en-ae/', 'Paste a BFL new-arrivals or category link with filters.'],
    ['not a link', 'That does not look like a valid link.']
  ])('rejects %s', (raw, message) => {
    expect(normalizeWatchedLinkUrl(raw)).toEqual({ ok: false, message: expect.stringContaining(message) });
  });

  it('gives the same id to equivalent links', () => {
    const first = normalizeWatchedLinkUrl(exampleUrl);
    const second = normalizeWatchedLinkUrl(`${exampleUrl}&origin=PLP`);
    expect(first.ok && second.ok && first.id).toBe(second.ok ? second.id : undefined);
    expect(first.ok && first.id).toBe(watchedLinkId(exampleUrl));
  });
});

describe('BFL watched listing parsing', () => {
  it('reads current BFL rendered cards and ignores RRP', () => {
    const link = makeLink();
    const products = parseWatchedLinkHtml(
      listing(card(2094948, 'Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black', 'Puma', '289')),
      link,
      '2026-12-16T10:00:00.000Z'
    );
    expect(products).toEqual([
      expect.objectContaining({
        id: 'brands_for_less:2094948',
        title: 'Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black',
        brand: 'Puma',
        priceMinor: 28900,
        currency: 'AED',
        url: 'https://www.brandsforless.com/en-ae/men-fade-nitro-ls-y2k-lace-up-outdoor-shoes-black/2094948/p/'
      })
    ]);
    expect(products[0].firstSeenAt).toBeUndefined();
  });

  it('accepts a link with siteKey and keeps BFL error copy unchanged', () => {
    const link = { ...makeLink(), siteKey: 'brands_for_less' as const };
    expect(parseWatchedLinkHtml(listing(card(2094948, 'Shoe', 'Puma', '289')), link)).toEqual([
      expect.objectContaining({ id: 'brands_for_less:2094948' })
    ]);
    expect(() => parseWatchedLinkHtml('<html><title>Just a moment...</title>Cloudflare</html>', link))
      .toThrow('Brands For Less showed a Cloudflare challenge instead of the listing. Try again later.');
    expect(() => parseWatchedLinkHtml('<html><body>Some other page</body></html>', link))
      .toThrow('The page did not show a BFL product listing.');
  });

  it('reports a Cloudflare challenge as an error instead of an empty listing', () => {
    expect(() => parseWatchedLinkHtml('<html><title>Just a moment...</title>Cloudflare</html>', makeLink()))
      .toThrow('Cloudflare challenge');
  });

  it('reports an unrecognized page instead of an empty listing', () => {
    expect(() => parseWatchedLinkHtml('<html><body>Some other page</body></html>', makeLink()))
      .toThrow('did not show a BFL product listing');
  });

  it('accepts a listing that explicitly has no matching products', () => {
    expect(parseWatchedLinkHtml('<div id="product-listing"><h1>New Arrivals <span>0 Items</span></h1></div>', makeLink()))
      .toEqual([]);
  });

  it('reports a listing container whose products could not be read', () => {
    expect(() => parseWatchedLinkHtml('<div id="product-listing"><div>Loading</div></div>', makeLink()))
      .toThrow('could not read products');
  });
});

describe('new since the previous check', () => {
  const baseLink = makeWatchedLink();
  const p1 = product('brands_for_less:1', 'Shoe one');
  const p2 = product('brands_for_less:2', 'Shoe two');

  it('treats the first successful check as a baseline with firstSeenAt and listing order', () => {
    const first = applyWatchedLinkCheck(baseLink, [p2, p1], t10);
    expect(first.firstCheck).toBe(true);
    expect(first.newProducts).toEqual([]);
    expect(first.link).toEqual(expect.objectContaining({
      siteKey: 'brands_for_less',
      lastSuccessAt: t10,
      knownProductIds: [p2.id, p1.id],
      products: [
        { ...p2, firstSeenAt: t10 },
        { ...p1, firstSeenAt: t10 }
      ],
      newProductIds: []
    }));
    expect(first.link.newDetectedAt).toBeUndefined();
    expect(first.link.newAcknowledgedAt).toBeUndefined();
  });

  it('flags only products absent from the previous check, preserving firstSeenAt and listing order', () => {
    const first = applyWatchedLinkCheck(baseLink, [p1], t10);
    const second = applyWatchedLinkCheck(first.link, [p2, p1], t12);
    expect(second.firstCheck).toBe(false);
    expect(second.newProducts).toEqual([{ ...p2, firstSeenAt: t12 }]);
    expect(second.link.newProductIds).toEqual([p2.id]);
    expect(second.link.newDetectedAt).toBe(t12);
    expect(second.link.knownProductIds).toEqual([p2.id, p1.id]);
    expect(second.link.products).toEqual([
      { ...p2, firstSeenAt: t12 },
      { ...p1, firstSeenAt: t10 }
    ]);

    const third = applyWatchedLinkCheck(second.link, [p2, p1], t14);
    expect(third.newProducts).toEqual([]);
    expect(third.link.newProductIds).toEqual([]);
    expect(third.link.newDetectedAt).toBeUndefined();
    expect(third.link.newAcknowledgedAt).toBeUndefined();
    expect(third.link.products).toEqual([
      { ...p2, firstSeenAt: t12 },
      { ...p1, firstSeenAt: t10 }
    ]);
  });

  it('keeps existing firstSeenAt when legacy products lack it and dates new products at checkedAt', () => {
    const legacy = makeWatchedLink({
      lastSuccessAt: t10,
      lastCheckedAt: t10,
      knownProductIds: [p1.id],
      products: [p1],
      newProductIds: []
    });
    const outcome = applyWatchedLinkCheck(legacy, [p1, p2], t12);
    expect(outcome.link.products).toEqual([
      { ...p1, firstSeenAt: t10 },
      { ...p2, firstSeenAt: t12 }
    ]);
    expect(outcome.newProducts).toEqual([{ ...p2, firstSeenAt: t12 }]);
  });

  it('does not let an incoming product overwrite the stored firstSeenAt', () => {
    const baseline = applyWatchedLinkCheck(baseLink, [p1], t10).link;
    const next = applyWatchedLinkCheck(baseline, [{ ...p1, firstSeenAt: t11 }], t12);
    expect(next.link.products).toEqual([{ ...p1, firstSeenAt: t10 }]);
  });

  it('keeps newProductIds through acknowledgement until the next successful check', () => {
    const first = applyWatchedLinkCheck(baseLink, [p1], t10);
    const second = applyWatchedLinkCheck(first.link, [p1, p2], t12);
    const acknowledged = acknowledgeWatchedLink(second.link, t13);

    expect(acknowledged).not.toBe(second.link);
    expect(acknowledged.newAcknowledgedAt).toBe(t13);
    expect(acknowledged.newProductIds).toEqual([p2.id]);
    expect(acknowledged.newDetectedAt).toBe(t12);
    expect(second.link.newAcknowledgedAt).toBeUndefined();
    expect(isWatchedLinkUnread(acknowledged)).toBe(false);
    expect(watchedLinkUnreadCount(acknowledged)).toBe(0);
    expect(totalUnreadWatchedProducts([acknowledged])).toBe(0);
    expect(totalNewWatchedProducts([acknowledged])).toBe(1);

    const clean = applyWatchedLinkCheck(acknowledged, [p1, p2], t14);
    expect(clean.newProducts).toEqual([]);
    expect(clean.link.newProductIds).toEqual([]);
    expect(clean.link.newDetectedAt).toBeUndefined();
    expect(clean.link.newAcknowledgedAt).toBeUndefined();
  });

  it('resets acknowledgement when a later successful check finds new products', () => {
    const p3 = product('brands_for_less:3', 'Shoe three');
    const baseline = applyWatchedLinkCheck(baseLink, [p1], t10).link;
    const second = applyWatchedLinkCheck(baseline, [p1, p2], t12);
    const acknowledged = acknowledgeWatchedLink(second.link, t13);
    const third = applyWatchedLinkCheck(acknowledged, [p1, p2, p3], t16);

    expect(third.newProducts).toEqual([{ ...p3, firstSeenAt: t16 }]);
    expect(third.link.newProductIds).toEqual([p3.id]);
    expect(third.link.newDetectedAt).toBe(t16);
    expect(third.link.newAcknowledgedAt).toBeUndefined();
    expect(isWatchedLinkUnread(third.link)).toBe(true);
    expect(watchedLinkUnreadCount(third.link)).toBe(1);
  });

  it('does not flag removed products and flags them again if they return later', () => {
    const baseline = applyWatchedLinkCheck(baseLink, [p1, p2], t10).link;
    const removed = applyWatchedLinkCheck(baseline, [p2], t12);
    expect(removed.newProducts).toEqual([]);
    expect(removed.link.knownProductIds).toEqual([p2.id]);
    expect(removed.link.products).toEqual([{ ...p2, firstSeenAt: t10 }]);

    const returned = applyWatchedLinkCheck(removed.link, [p2, p1], t14);
    expect(returned.newProducts).toEqual([{ ...p1, firstSeenAt: t14 }]);
  });

  it('keeps the previous snapshot and unread state when a check fails', () => {
    const previous = {
      ...baseLink,
      lastSuccessAt: t10,
      knownProductIds: [p1.id],
      products: [{ ...p1, firstSeenAt: t10 }],
      newProductIds: [p1.id],
      newDetectedAt: t10,
      newAcknowledgedAt: t11
    };
    const failed = markWatchedLinkFailed(previous, t12, 'Blocked');
    expect(failed).toEqual(expect.objectContaining({
      lastCheckedAt: t12,
      lastSuccessAt: t10,
      lastError: 'Blocked',
      knownProductIds: [p1.id],
      products: [{ ...p1, firstSeenAt: t10 }],
      newProductIds: [p1.id],
      newDetectedAt: t10,
      newAcknowledgedAt: t11
    }));
  });

  it('builds BFL notification copy from the source registry and a stable negative id', () => {
    const link = makeLink();
    const one = notificationForWatchedLink(link, [p1]);
    expect(one).toEqual({
      title: 'New BFL product',
      message: `${link.label}: ${p1.title}`,
      notificationId: watchedLinkNotificationId(link.id),
      watchedListId: link.id
    });
    expect(one!.notificationId).toBeLessThan(0);

    const two = notificationForWatchedLink(link, [p1, p2]);
    expect(two).toEqual(expect.objectContaining({
      title: '2 new BFL products',
      message: `${link.label}: ${p1.title} +1 more`
    }));
    expect(notificationForWatchedLink(link, [])).toBeUndefined();
  });

  it('uses the link siteKey when choosing notification copy', () => {
    const link = { ...makeLink(), siteKey: 'brands_for_less' as const };
    expect(notificationForWatchedLink(link, [p1])?.title).toBe('New BFL product');
    expect(notificationForWatchedLink(link, [p1, p2])?.title).toBe('2 new BFL products');
  });
});

describe('unread and acknowledgement helpers', () => {
  const baseLink = makeWatchedLink();
  const p1 = product('brands_for_less:1', 'Shoe one');

  it('is unread only while new ids exist without an acknowledgement', () => {
    expect(isWatchedLinkUnread(baseLink)).toBe(false);
    expect(watchedLinkUnreadCount(baseLink)).toBe(0);

    const unread = { ...baseLink, newProductIds: [p1.id, 'brands_for_less:2'] };
    expect(isWatchedLinkUnread(unread)).toBe(true);
    expect(watchedLinkUnreadCount(unread)).toBe(2);

    expect(isWatchedLinkUnread({ ...unread, newAcknowledgedAt: t13 })).toBe(false);
    expect(watchedLinkUnreadCount({ ...unread, newAcknowledgedAt: t13 })).toBe(0);
    expect(isWatchedLinkUnread({ ...baseLink, newAcknowledgedAt: t13 })).toBe(false);
  });

  it('counts unread separately from all stored new ids', () => {
    const links = [
      { ...baseLink, id: 'bfl-a', newProductIds: ['a', 'b'] },
      { ...baseLink, id: 'bfl-b', newProductIds: ['c'], newAcknowledgedAt: t13 },
      { ...baseLink, id: 'bfl-c', newProductIds: [] }
    ];
    expect(totalUnreadWatchedProducts(links)).toBe(2);
    expect(totalNewWatchedProducts(links)).toBe(3);
  });

  it('does not count ignored ids in unread or new totals', () => {
    const partiallyIgnored = {
      ...baseLink,
      id: 'bfl-partially-ignored',
      newProductIds: [p1.id, 'brands_for_less:2'],
      ignoredProductIds: ['brands_for_less:2']
    };
    expect(isWatchedLinkUnread(partiallyIgnored)).toBe(true);
    expect(watchedLinkUnreadCount(partiallyIgnored)).toBe(1);
    expect(totalUnreadWatchedProducts([partiallyIgnored])).toBe(1);
    expect(totalNewWatchedProducts([partiallyIgnored])).toBe(1);

    const onlyIgnoredNew = { ...partiallyIgnored, newProductIds: ['brands_for_less:2'] };
    expect(isWatchedLinkUnread(onlyIgnoredNew)).toBe(false);
    expect(watchedLinkUnreadCount(onlyIgnoredNew)).toBe(0);
    expect(totalUnreadWatchedProducts([onlyIgnoredNew])).toBe(0);
    expect(totalNewWatchedProducts([onlyIgnoredNew])).toBe(0);
  });

  it('acknowledges a copy without clearing new ids and leaves links without new ids unchanged', () => {
    const unread = { ...baseLink, newProductIds: [p1.id, 'brands_for_less:2'], newDetectedAt: t12 };
    const acknowledged = acknowledgeWatchedLink(unread, t13);

    expect(acknowledged).not.toBe(unread);
    expect(acknowledged).toEqual({ ...unread, newAcknowledgedAt: t13 });
    expect(unread.newAcknowledgedAt).toBeUndefined();
    expect(acknowledged.newProductIds).toEqual([p1.id, 'brands_for_less:2']);
    expect(acknowledged.newDetectedAt).toBe(t12);

    expect(acknowledgeWatchedLink(baseLink, t13)).toBe(baseLink);
    expect(acknowledgeWatchedLink(baseLink, t13).newAcknowledgedAt).toBeUndefined();

    const defaulted = acknowledgeWatchedLink(unread);
    expect(defaulted.newAcknowledgedAt).toEqual(expect.any(String));
    expect(Number.isNaN(Date.parse(defaulted.newAcknowledgedAt!))).toBe(false);
  });
});

describe('ordered watched products', () => {
  const old = product('old', 'Old', { firstSeenAt: '2026-12-10T00:00:00.000Z' });
  const mid = product('mid', 'Mid', { firstSeenAt: '2026-12-12T00:00:00.000Z' });
  const tie = product('tie', 'Tie', { firstSeenAt: '2026-12-12T00:00:00.000Z' });
  const newB = product('new-b', 'New B', { firstSeenAt: '2026-12-15T00:00:00.000Z' });
  const newA = product('new-a', 'New A', { firstSeenAt: '2026-12-16T00:00:00.000Z' });
  const legacy = product('legacy', 'Legacy');

  it('puts new ids first in listing order, then remaining products newest first', () => {
    const link = makeWatchedLink({
      products: [old, newB, mid, newA, tie, legacy],
      newProductIds: [newA.id, newB.id]
    });
    const newIdsBefore = link.newProductIds.slice();

    const ordered = orderedWatchedLinkProducts(link);

    expect(ordered.map((entry) => entry.id)).toEqual(['new-b', 'new-a', 'mid', 'tie', 'old', 'legacy']);
    expect(ordered).not.toBe(link.products);
    expect(link.products.map((entry) => entry.id)).toEqual(['old', 'new-b', 'mid', 'new-a', 'tie', 'legacy']);
    expect(link.newProductIds).toEqual(newIdsBefore);
  });

  it('keeps original product order for products with the same firstSeenAt', () => {
    const first = product('first', 'First', { firstSeenAt: t12 });
    const second = product('second', 'Second', { firstSeenAt: t12 });
    const link = makeWatchedLink({ products: [second, first, mid], newProductIds: [] });

    expect(orderedWatchedLinkProducts(link).map((entry) => entry.id)).toEqual(['second', 'first', 'mid']);
  });

  it('returns every product once when new ids are missing from the snapshot', () => {
    const link = makeWatchedLink({ products: [old, mid], newProductIds: ['missing', old.id] });

    expect(orderedWatchedLinkProducts(link).map((entry) => entry.id)).toEqual(['old', 'mid']);
  });
});

describe('ignored watched products', () => {
  const p1 = product('brands_for_less:1', 'Shoe one');
  const p2 = product('brands_for_less:2', 'Shoe two');
  const p3 = product('brands_for_less:3', 'Shoe three');
  const p4 = product('brands_for_less:4', 'Shoe four');

  it('hides an ignored product, prunes its new flag and keeps the snapshot for restoring', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1], t10).link;
    const checked = applyWatchedLinkCheck(baseline, [p1, p2, p3], t12).link;
    expect(checked.newProductIds).toEqual([p2.id, p3.id]);

    const ignored = ignoreWatchedLinkProduct(checked, p2.id);
    expect(ignored).not.toBe(checked);
    expect(ignored.ignoredProductIds).toEqual([p2.id]);
    expect(ignored.newProductIds).toEqual([p3.id]);
    expect(ignored.newDetectedAt).toBe(t12);
    expect(ignored.newAcknowledgedAt).toBeUndefined();
    expect(ignored.products).toEqual(checked.products);
    expect(ignored.knownProductIds).toEqual(checked.knownProductIds);
    expect(checked.ignoredProductIds).toEqual([]);
    expect(checked.newProductIds).toEqual([p2.id, p3.id]);

    expect(isWatchedProductIgnored(ignored, p2.id)).toBe(true);
    expect(isWatchedProductIgnored(ignored, p3.id)).toBe(false);
    expect(watchedLinkUnreadCount(ignored)).toBe(1);
    expect(visibleWatchedLinkProducts(ignored).map((entry) => entry.id)).toEqual([p3.id, p1.id]);

    const ignoredAll = ignoreWatchedLinkProduct(ignored, p3.id);
    expect(ignoredAll.ignoredProductIds).toEqual([p2.id, p3.id]);
    expect(ignoredAll.newProductIds).toEqual([]);
    expect(ignoredAll.newDetectedAt).toBeUndefined();
    expect(ignoredAll.newAcknowledgedAt).toBeUndefined();
    expect(isWatchedLinkUnread(ignoredAll)).toBe(false);
    expect(ignoredAll.products.map((entry) => entry.id)).toEqual([p1.id, p2.id, p3.id]);
    expect(ignoredAll.knownProductIds).toEqual([p1.id, p2.id, p3.id]);
  });

  it('keeps acknowledgement while new items remain and clears it when the last new item is ignored', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1], t10).link;
    const checked = applyWatchedLinkCheck(baseline, [p1, p2, p3], t12).link;
    const acknowledged = acknowledgeWatchedLink(checked, t13);

    const oneLeft = ignoreWatchedLinkProduct(acknowledged, p2.id);
    expect(oneLeft.newProductIds).toEqual([p3.id]);
    expect(oneLeft.newAcknowledgedAt).toBe(t13);
    expect(oneLeft.newDetectedAt).toBe(t12);

    const noneLeft = ignoreWatchedLinkProduct(oneLeft, p3.id);
    expect(noneLeft.newProductIds).toEqual([]);
    expect(noneLeft.newAcknowledgedAt).toBeUndefined();
    expect(noneLeft.newDetectedAt).toBeUndefined();

    const repeated = ignoreWatchedLinkProduct(noneLeft, p2.id);
    expect(repeated.ignoredProductIds).toEqual([p2.id, p3.id]);
    expect(noneLeft.ignoredProductIds).toEqual([p2.id, p3.id]);
  });

  it('never flags ignored products as new and keeps current ignored ids known', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1], t10).link;
    const ignoredBeforeAppearing = { ...baseline, ignoredProductIds: [p2.id] };

    const appeared = applyWatchedLinkCheck(ignoredBeforeAppearing, [p1, p2], t12);
    expect(appeared.firstCheck).toBe(false);
    expect(appeared.newProducts).toEqual([]);
    expect(appeared.link.newProductIds).toEqual([]);
    expect(appeared.link.newDetectedAt).toBeUndefined();
    expect(appeared.link.newAcknowledgedAt).toBeUndefined();
    expect(appeared.link.ignoredProductIds).toEqual([p2.id]);
    expect(appeared.link.knownProductIds).toEqual([p1.id, p2.id]);
    expect(appeared.link.products).toEqual([
      { ...p1, firstSeenAt: t10 },
      { ...p2, firstSeenAt: t12 }
    ]);

    const next = applyWatchedLinkCheck(appeared.link, [p1, p2], t14);
    expect(next.newProducts).toEqual([]);
    expect(next.link.newProductIds).toEqual([]);
    expect(next.link.ignoredProductIds).toEqual([p2.id]);
    expect(next.link.knownProductIds).toEqual([p1.id, p2.id]);
    expect(next.link.products).toEqual([
      { ...p1, firstSeenAt: t10 },
      { ...p2, firstSeenAt: t12 }
    ]);

    const restored = restoreWatchedLinkProduct(next.link, p2.id);
    expect(restored).not.toBe(next.link);
    expect(restored.ignoredProductIds).toEqual([]);
    expect(restored.newProductIds).toEqual([]);
    expect(restored.newDetectedAt).toBeUndefined();
    expect(restored.knownProductIds).toEqual([p1.id, p2.id]);
    expect(isWatchedLinkUnread(restored)).toBe(false);
    expect(visibleWatchedLinkProducts(restored).map((entry) => entry.id)).toEqual([p2.id, p1.id]);
    expect(next.link.ignoredProductIds).toEqual([p2.id]);
  });

  it('flags only non-ignored new products and preserves ignored ids through a check', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1, p2], t10).link;
    const ignored = ignoreWatchedLinkProduct(baseline, p2.id);

    const next = applyWatchedLinkCheck(ignored, [p1, p2, p3, p4], t12);
    expect(next.newProducts).toEqual([
      { ...p3, firstSeenAt: t12 },
      { ...p4, firstSeenAt: t12 }
    ]);
    expect(next.link.newProductIds).toEqual([p3.id, p4.id]);
    expect(next.link.ignoredProductIds).toEqual([p2.id]);
    expect(next.link.knownProductIds).toEqual([p1.id, p2.id, p3.id, p4.id]);
    expect(next.link.products).toEqual([
      { ...p1, firstSeenAt: t10 },
      { ...p2, firstSeenAt: t10 },
      { ...p3, firstSeenAt: t12 },
      { ...p4, firstSeenAt: t12 }
    ]);
  });

  it('restores an ignored product as an earlier item without marking it new', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1], t10).link;
    const withNew = applyWatchedLinkCheck(baseline, [p1, p2], t12).link;
    const ignored = ignoreWatchedLinkProduct(withNew, p2.id);
    const next = applyWatchedLinkCheck(ignored, [p1, p2, p3], t14);

    expect(next.newProducts).toEqual([{ ...p3, firstSeenAt: t14 }]);
    expect(next.link.newProductIds).toEqual([p3.id]);

    const restored = restoreWatchedLinkProduct(next.link, p2.id);
    expect(restored.ignoredProductIds).toEqual([]);
    expect(restored.newProductIds).toEqual([p3.id]);
    expect(restored.newDetectedAt).toBe(t14);
    expect(restored.newAcknowledgedAt).toBeUndefined();
    expect(restored.knownProductIds).toEqual([p1.id, p2.id, p3.id]);
    expect(orderedWatchedLinkProducts(restored).map((entry) => entry.id)).toEqual([p3.id, p2.id, p1.id]);
    expect(restored.products.find((entry) => entry.id === p2.id)?.firstSeenAt).toBe(t12);
  });

  it('captures and restores the NEW state for an immediate undoable removal', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1], t10).link;
    const checked = applyWatchedLinkCheck(baseline, [p1, p2, p3], t12).link;
    const acknowledged = acknowledgeWatchedLink(checked, t13);
    const recoveryP2 = captureWatchedProductRemovalRecovery(acknowledged, p2.id);
    const recoveryP3 = captureWatchedProductRemovalRecovery(acknowledged, p3.id);
    expect(recoveryP2).toEqual({ productId: p2.id, wasNew: true, newProductIndex: 0, newDetectedAt: t12, newAcknowledgedAt: t13, lastSuccessAt: acknowledged.lastSuccessAt });

    const ignoredP2 = ignoreWatchedLinkProduct(acknowledged, p2.id);
    const ignoredBoth = ignoreWatchedLinkProduct(ignoredP2, p3.id);
    expect(ignoredBoth.newProductIds).toEqual([]);
    expect(ignoredBoth.newDetectedAt).toBeUndefined();
    expect(ignoredBoth.newAcknowledgedAt).toBeUndefined();

    const restoredP2 = restoreWatchedProductWithRecovery(ignoredBoth, recoveryP2);
    expect(restoredP2.ignoredProductIds).toEqual([p3.id]);
    expect(restoredP2.newProductIds).toEqual([p2.id]);
    expect(restoredP2.newDetectedAt).toBe(t12);
    expect(restoredP2.newAcknowledgedAt).toBe(t13);
    expect(watchedLinkUnreadCount(restoredP2)).toBe(0);

    const restoredBoth = restoreWatchedProductWithRecovery(restoredP2, recoveryP3);
    expect(restoredBoth.ignoredProductIds).toEqual([]);
    expect(restoredBoth.newProductIds).toEqual([p2.id, p3.id]);
    expect(restoredBoth.newDetectedAt).toBe(t12);
    expect(restoredBoth.newAcknowledgedAt).toBe(t13);
    expect(visibleWatchedLinkProducts(restoredBoth).map((entry) => entry.id)).toEqual([p2.id, p3.id, p1.id]);
  });

  it('keeps newer discoveries and acknowledgement state when undoing a removal later', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1], t10).link;
    const checked = applyWatchedLinkCheck(baseline, [p1, p2], t12).link;
    const acknowledged = acknowledgeWatchedLink(checked, t13);
    const recovery = captureWatchedProductRemovalRecovery(acknowledged, p2.id);
    const ignored = ignoreWatchedLinkProduct(acknowledged, p2.id);
    const later = {
      ...ignored,
      newProductIds: [p4.id],
      newDetectedAt: t16,
      newAcknowledgedAt: undefined
    };
    const restored = restoreWatchedProductWithRecovery(later, recovery);
    expect(restored.newProductIds).toEqual([p2.id, p4.id]);
    expect(restored.newDetectedAt).toBe(t16);
    expect(restored.newAcknowledgedAt).toBeUndefined();
    expect(watchedLinkUnreadCount(restored)).toBe(2);

    const laterAcknowledged = { ...later, newAcknowledgedAt: t16 };
    const restoredAcknowledged = restoreWatchedProductWithRecovery(laterAcknowledged, recovery);
    expect(restoredAcknowledged.newProductIds).toEqual([p2.id, p4.id]);
    expect(restoredAcknowledged.newDetectedAt).toBe(t16);
    expect(restoredAcknowledged.newAcknowledgedAt).toBe(t16);
  });

  it('does not invent NEW state when undoing removal of an earlier product', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1, p2], t10).link;
    const checked = applyWatchedLinkCheck(baseline, [p1, p2, p3], t12).link;
    const recovery = captureWatchedProductRemovalRecovery(checked, p1.id);
    expect(recovery.wasNew).toBe(false);
    expect(recovery.newProductIndex).toBe(-1);
    const ignored = ignoreWatchedLinkProduct(checked, p1.id);
    const restored = restoreWatchedProductWithRecovery(ignored, recovery);
    expect(restored.ignoredProductIds).toEqual([]);
    expect(restored.newProductIds).toEqual(checked.newProductIds);
    expect(restored.newDetectedAt).toBe(checked.newDetectedAt);
    expect(restored.newAcknowledgedAt).toBe(checked.newAcknowledgedAt);
  });

  it('does not restore NEW state after a newer successful snapshot omits or resets the product', () => {
    const baseline = applyWatchedLinkCheck(makeWatchedLink(), [p1], t10).link;
    const checked = applyWatchedLinkCheck(baseline, [p1, p2], t12).link;
    const recovery = captureWatchedProductRemovalRecovery(checked, p2.id);
    const ignored = ignoreWatchedLinkProduct(checked, p2.id);

    const newerWithProduct = { ...ignored, lastSuccessAt: t14, products: [p1, p2] };
    const restoredPresent = restoreWatchedProductWithRecovery(newerWithProduct, recovery);
    expect(restoredPresent.ignoredProductIds).toEqual([]);
    expect(restoredPresent.newProductIds).toEqual([]);
    expect(restoredPresent.newDetectedAt).toBeUndefined();
    expect(restoredPresent.newAcknowledgedAt).toBeUndefined();
    expect(restoredPresent.products.map((entry) => entry.id)).toEqual([p1.id, p2.id]);

    const newerWithoutProduct = { ...ignored, lastSuccessAt: t14, products: [p1] };
    const restoredAbsent = restoreWatchedProductWithRecovery(newerWithoutProduct, recovery);
    expect(restoredAbsent.ignoredProductIds).toEqual([]);
    expect(restoredAbsent.newProductIds).toEqual([]);
    expect(restoredAbsent.newDetectedAt).toBeUndefined();
    expect(restoredAbsent.newAcknowledgedAt).toBeUndefined();
    expect(restoredAbsent.products.map((entry) => entry.id)).toEqual([p1.id]);
  });
});

describe('visible and sorted watched products', () => {
  const t15 = '2026-12-16T15:00:00.000Z';
  const newA = product('new-a', 'New A', { priceMinor: 10000, firstSeenAt: t11 });
  const newB = product('new-b', 'New B', { priceMinor: 30000, firstSeenAt: t16 });
  const oldA = product('old-a', 'Old A', { priceMinor: 20000, firstSeenAt: t13 });
  const oldB = product('old-b', 'Old B', { priceMinor: 10000, firstSeenAt: t15 });
  const oldC = product('old-c', 'Old C', { priceMinor: undefined, firstSeenAt: t13 });
  const oldD = product('old-d', 'Old D', { priceMinor: 10000, firstSeenAt: t14 });
  const oldE = product('old-e', 'Old E', { priceMinor: undefined, firstSeenAt: t12 });
  const ignored = product('ignored', 'Ignored', { priceMinor: 100, firstSeenAt: t16 });
  const link = makeWatchedLink({
    products: [newA, newB, oldA, oldB, oldC, oldD, oldE, ignored],
    newProductIds: [newA.id, newB.id],
    ignoredProductIds: [ignored.id]
  });

  it('keeps orderedWatchedLinkProducts unchanged and filters ignored ids through visibleWatchedLinkProducts', () => {
    expect(orderedWatchedLinkProducts(link).map((entry) => entry.id)).toEqual([
      'new-a', 'new-b', 'ignored', 'old-b', 'old-d', 'old-a', 'old-c', 'old-e'
    ]);
    expect(visibleWatchedLinkProducts(link).map((entry) => entry.id)).toEqual([
      'new-a', 'new-b', 'old-b', 'old-d', 'old-a', 'old-c', 'old-e'
    ]);
    expect(link.products.map((entry) => entry.id)).toEqual([
      'new-a', 'new-b', 'old-a', 'old-b', 'old-c', 'old-d', 'old-e', 'ignored'
    ]);
  });

  it('supports new_first, added_newest and added_oldest over visible products', () => {
    expect(sortWatchedLinkProducts(link, 'new_first')).toEqual(visibleWatchedLinkProducts(link));
    expect(sortWatchedLinkProducts(link, 'new_first').map((entry) => entry.id)).toEqual([
      'new-a', 'new-b', 'old-b', 'old-d', 'old-a', 'old-c', 'old-e'
    ]);
    expect(sortWatchedLinkProducts(link, 'added_newest').map((entry) => entry.id)).toEqual([
      'new-b', 'old-b', 'old-d', 'old-a', 'old-c', 'old-e', 'new-a'
    ]);
    expect(sortWatchedLinkProducts(link, 'added_oldest').map((entry) => entry.id)).toEqual([
      'new-a', 'old-e', 'old-a', 'old-c', 'old-d', 'old-b', 'new-b'
    ]);
  });

  it('supports price_asc and price_desc with unpriced products last', () => {
    expect(sortWatchedLinkProducts(link, 'price_asc').map((entry) => entry.id)).toEqual([
      'old-b', 'old-d', 'new-a', 'old-a', 'new-b', 'old-c', 'old-e'
    ]);
    expect(sortWatchedLinkProducts(link, 'price_desc').map((entry) => entry.id)).toEqual([
      'new-b', 'old-a', 'old-b', 'old-d', 'new-a', 'old-c', 'old-e'
    ]);
  });

  it('breaks price ties by firstSeenAt descending and then listing order', () => {
    const first = product('first', 'First', { priceMinor: 10000, firstSeenAt: t13 });
    const second = product('second', 'Second', { priceMinor: 10000, firstSeenAt: t13 });
    const newer = product('newer', 'Newer', { priceMinor: 10000, firstSeenAt: t14 });
    const older = product('older', 'Older', { priceMinor: 20000, firstSeenAt: t15 });
    const tied = makeWatchedLink({ products: [first, second, newer, older] });

    expect(sortWatchedLinkProducts(tied, 'price_asc').map((entry) => entry.id)).toEqual(['newer', 'first', 'second', 'older']);
    expect(sortWatchedLinkProducts(tied, 'price_desc').map((entry) => entry.id)).toEqual(['older', 'newer', 'first', 'second']);
  });

  it('treats a zero price as priced and missing prices as last', () => {
    const free = product('free', 'Free', { priceMinor: 0, firstSeenAt: t10 });
    const priced = product('priced', 'Priced', { priceMinor: 500, firstSeenAt: t11 });
    const missing = product('missing', 'Missing', { priceMinor: undefined, firstSeenAt: t12 });
    const mixed = makeWatchedLink({ products: [missing, priced, free] });

    expect(sortWatchedLinkProducts(mixed, 'price_asc').map((entry) => entry.id)).toEqual(['free', 'priced', 'missing']);
    expect(sortWatchedLinkProducts(mixed, 'price_desc').map((entry) => entry.id)).toEqual(['priced', 'free', 'missing']);
  });

  it('does not mutate the stored snapshot for any sort mode', () => {
    const originalIds = link.products.map((entry) => entry.id);
    const newIdsBefore = link.newProductIds.slice();
    const ignoredBefore = link.ignoredProductIds.slice();
    const allSorts: WatchedProductSort[] = ['new_first', 'price_asc', 'price_desc', 'added_newest', 'added_oldest'];

    for (const sort of allSorts) {
      const result = sortWatchedLinkProducts(link, sort);
      expect(result).not.toBe(link.products);
      expect(result.some((entry) => entry.id === ignored.id)).toBe(false);
    }

    expect(link.products.map((entry) => entry.id)).toEqual(originalIds);
    expect(link.newProductIds).toEqual(newIdsBefore);
    expect(link.ignoredProductIds).toEqual(ignoredBefore);
  });
});

describe('sortWatchedListsForDisplay', () => {
  const unreadNewerChecked = makeWatchedLink({
    id: 'bfl-unread-newer-checked',
    newProductIds: ['a'],
    lastCheckedAt: t12,
    createdAt: '2026-12-01T00:00:00.000Z'
  });
  const unreadOlderChecked = makeWatchedLink({
    id: 'bfl-unread-older-checked',
    newProductIds: ['b'],
    lastCheckedAt: t10,
    createdAt: '2026-12-15T00:00:00.000Z'
  });
  const acknowledgedNew = makeWatchedLink({
    id: 'bfl-acknowledged-new',
    newProductIds: ['c'],
    newAcknowledgedAt: t13,
    lastCheckedAt: t14,
    createdAt: '2026-12-01T00:00:00.000Z'
  });
  const readOlderCreated = makeWatchedLink({
    id: 'bfl-read-older-created',
    lastCheckedAt: t11,
    createdAt: '2026-12-02T00:00:00.000Z'
  });
  const readNewerCreated = makeWatchedLink({
    id: 'bfl-read-newer-created',
    lastCheckedAt: t11,
    createdAt: '2026-12-03T00:00:00.000Z'
  });
  const neverChecked = makeWatchedLink({
    id: 'bfl-never-checked',
    lastCheckedAt: undefined,
    createdAt: '2026-12-16T15:00:00.000Z'
  });

  it('sorts unread first, then acknowledged-new, then checked and created recency without mutating input', () => {
    const input = [neverChecked, readOlderCreated, acknowledgedNew, unreadOlderChecked, readNewerCreated, unreadNewerChecked];
    const inputBefore = input.slice();

    const sorted = sortWatchedListsForDisplay(input);

    expect(sorted.map((link) => link.id)).toEqual([
      'bfl-unread-newer-checked',
      'bfl-unread-older-checked',
      'bfl-acknowledged-new',
      'bfl-read-newer-created',
      'bfl-read-older-created',
      'bfl-never-checked'
    ]);
    expect(sorted).not.toBe(input);
    expect(input).toEqual(inputBefore);
    expect(input.map((link) => link.id)).toEqual([
      'bfl-never-checked',
      'bfl-read-older-created',
      'bfl-acknowledged-new',
      'bfl-unread-older-checked',
      'bfl-read-newer-created',
      'bfl-unread-newer-checked'
    ]);
  });

  it('uses createdAt for lists checked at the same time and handles empty input', () => {
    const sorted = sortWatchedListsForDisplay([readOlderCreated, readNewerCreated, unreadOlderChecked, unreadNewerChecked]);
    expect(sorted.map((link) => link.id)).toEqual([
      'bfl-unread-newer-checked',
      'bfl-unread-older-checked',
      'bfl-read-newer-created',
      'bfl-read-older-created'
    ]);
    expect(sortWatchedListsForDisplay([])).toEqual([]);
  });
});
