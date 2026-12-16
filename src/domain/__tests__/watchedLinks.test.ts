import {
  WatchedLink,
  WatchedLinkProduct,
  applyWatchedLinkCheck,
  markWatchedLinkFailed,
  normalizeWatchedLinkUrl,
  notificationForWatchedLink,
  parseWatchedLinkHtml,
  totalNewWatchedProducts,
  watchedLinkNotificationId
} from '../watchedLinks';

const exampleUrl = 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes';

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

function product(id: string, title: string): WatchedLinkProduct {
  return {
    id,
    title,
    url: `https://www.brandsforless.com/en-ae/${id}/p/`,
    brand: 'Puma',
    priceMinor: 15900,
    currency: 'AED'
  };
}

describe('BFL watched link validation', () => {
  it('normalizes the filtered new-arrivals link and keeps its filters', () => {
    const validation = normalizeWatchedLinkUrl(
      'https://www.brandsforless.com/en-ae/new-arrivals/?origin=PLP&max=300&min=125&utm_source=share&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes&queryId=abc#top'
    );
    expect(validation).toEqual({
      ok: true,
      url: exampleUrl,
      id: expect.stringMatching(/^bfl-/),
      label: 'New Arrivals · AED 125-300 · Men Shoes Sports Shoes · Size: EU 44.5'
    });
  });

  it('accepts a host without a scheme and adds a trailing slash', () => {
    const validation = normalizeWatchedLinkUrl('www.brandsforless.com/en-ae/men/shoes');
    expect(validation).toEqual(expect.objectContaining({
      ok: true,
      url: 'https://www.brandsforless.com/en-ae/men/shoes/',
      label: 'Men Shoes'
    }));
  });

  it.each([
    ['', 'Paste a Brands For Less link first.'],
    ['https://www.noon.com/en-ae/new-arrivals/', 'Only Brands For Less links can be watched right now.'],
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
  const baseLink: WatchedLink = {
    ...makeLink(),
    createdAt: '2026-12-16T09:00:00.000Z',
    knownProductIds: [],
    products: [],
    newProductIds: []
  };
  const p1 = product('brands_for_less:1', 'Shoe one');
  const p2 = product('brands_for_less:2', 'Shoe two');

  it('treats the first successful check as a baseline with no new items', () => {
    const first = applyWatchedLinkCheck(baseLink, [p1], '2026-12-16T10:00:00.000Z');
    expect(first.firstCheck).toBe(true);
    expect(first.newProducts).toEqual([]);
    expect(first.link).toEqual(expect.objectContaining({
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: ['brands_for_less:1'],
      products: [p1],
      newProductIds: []
    }));
  });

  it('flags only products absent from the previous check, then resets the baseline', () => {
    const first = applyWatchedLinkCheck(baseLink, [p1], '2026-12-16T10:00:00.000Z');
    const second = applyWatchedLinkCheck(first.link, [p1, p2], '2026-12-16T12:00:00.000Z');
    expect(second.firstCheck).toBe(false);
    expect(second.newProducts).toEqual([p2]);
    expect(second.link.newProductIds).toEqual(['brands_for_less:2']);
    expect(second.link.newDetectedAt).toBe('2026-12-16T12:00:00.000Z');
    expect(second.link.knownProductIds).toEqual(['brands_for_less:1', 'brands_for_less:2']);

    const third = applyWatchedLinkCheck(second.link, [p1, p2], '2026-12-16T14:00:00.000Z');
    expect(third.newProducts).toEqual([]);
    expect(third.link.newProductIds).toEqual([]);
    expect(third.link.newDetectedAt).toBeUndefined();
  });

  it('does not flag removed products and flags them again if they return later', () => {
    const baseline = applyWatchedLinkCheck(baseLink, [p1, p2], '2026-12-16T10:00:00.000Z').link;
    const removed = applyWatchedLinkCheck(baseline, [p2], '2026-12-16T12:00:00.000Z');
    expect(removed.newProducts).toEqual([]);
    expect(removed.link.knownProductIds).toEqual(['brands_for_less:2']);

    const returned = applyWatchedLinkCheck(removed.link, [p2, p1], '2026-12-16T14:00:00.000Z');
    expect(returned.newProducts).toEqual([p1]);
  });

  it('keeps the previous snapshot when a check fails', () => {
    const failed = markWatchedLinkFailed({ ...baseLink, lastSuccessAt: '2026-12-16T10:00:00.000Z', knownProductIds: [p1.id], products: [p1], newProductIds: [p1.id] }, '2026-12-16T12:00:00.000Z', 'Blocked');
    expect(failed).toEqual(expect.objectContaining({
      lastCheckedAt: '2026-12-16T12:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      lastError: 'Blocked',
      knownProductIds: [p1.id],
      products: [p1],
      newProductIds: [p1.id]
    }));
  });

  it('builds notification copy and a stable negative notification id', () => {
    const link = makeLink();
    const one = notificationForWatchedLink(link, [p1]);
    expect(one).toEqual({
      title: 'New BFL product',
      message: `${link.label}: ${p1.title}`,
      notificationId: watchedLinkNotificationId(link.id)
    });
    expect(one!.notificationId).toBeLessThan(0);

    const two = notificationForWatchedLink(link, [p1, p2]);
    expect(two).toEqual(expect.objectContaining({
      title: '2 new BFL products',
      message: `${link.label}: ${p1.title} +1 more`
    }));
    expect(notificationForWatchedLink(link, [])).toBeUndefined();
  });

  it('counts unacknowledged new products across links', () => {
    expect(totalNewWatchedProducts([
      { ...baseLink, newProductIds: ['a', 'b'] },
      { ...baseLink, id: 'bfl-other', newProductIds: ['c'] },
      { ...baseLink, id: 'bfl-empty', newProductIds: [] }
    ])).toBe(3);
  });
});
