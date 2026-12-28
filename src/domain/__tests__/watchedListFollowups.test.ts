jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../discoveryCatalog', () => ({
  fetchDiscoveryHtmlViaWebView: jest.fn()
}));

import {
  WatchedLink,
  WatchedLinkNotification,
  normalizeWatchedLinkUrl,
  parseWatchedLinkHtml,
  watchedListRequestUrl
} from '../watchedLinks';
import {
  checkAllWatchedLinksInForeground,
  checkWatchedLink,
  checkWatchedLinkNow,
  checkWatchedLinksInBackground,
  hasDueWatchedListChecks,
  WATCHED_LINK_BACKGROUND_LIMIT,
  watchedListCoverage,
  WATCHED_LINK_REFRESH_INTERVAL_MS
} from '../watchedLinksChecker';
import { fetchDiscoveryHtmlViaWebView } from '../discoveryCatalog';

const mockWebView = fetchDiscoveryHtmlViaWebView as jest.MockedFunction<typeof fetchDiscoveryHtmlViaWebView>;

const bflUrl = 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes';
const ayUrl = 'https://ay-accessories.com/product-category/on-road/helmets/';
const t09 = '2026-12-16T09:00:00.000Z';
const t10 = '2026-12-16T10:00:00.000Z';
const t12 = '2026-12-16T12:00:00.000Z';

function card(id: number, title: string): string {
  return `<a class="hover_view_content" href="/en-ae/shoe/${id}/p/"><div class="content_image"><img src="https://f.bflcdn.com/${id}.jpg" alt="${title}"></div><div class="item_description_wrapper"><h5 class="pdp_brand">Puma</h5><h1 class="product_title">${title}</h1><div class="price_slab"><p class="item_price"><span class="price">AED 159</span></p></div></div></a>`;
}

function listing(...ids: number[]): string {
  return `<html><body><div id="product-listing">${ids.map((id) => card(id, `Shoe ${id}`)).join('')}</div></body></html>`;
}

function wooPage(ids: number[]): string {
  return JSON.stringify(ids.map((id) => ({
    id,
    name: `Helmet ${id}`,
    permalink: `https://ay-accessories.com/product/helmet-${id}/`,
    images: [{ src: `https://ay-accessories.com/img/${id}.jpg` }],
    prices: { price: String(100 + id), currency_code: 'AED', currency_minor_unit: 2 },
    is_in_stock: true,
    brands: [{ name: 'AYM' }]
  })));
}

function noonPage(ids: number[]): string {
  const records = ids.map((id) => `{offer_code:"o${id}", sku:"N${id}", name:"Noon Shoe ${id}", brand:"Puma", sale_price:${100 + id}, pdp_url:"/noon-shoe-${id}/N${id}/p/", image_url:"https://f.nooncdn.com/${id}.jpg", is_buyable:!0}`);
  return `<html><body><script>window.x=[${records.join(',')}];</script></body></html>`;
}

function makeLink(overrides: Partial<WatchedLink> = {}): WatchedLink {
  const validation = normalizeWatchedLinkUrl(bflUrl);
  if (!validation.ok) { throw new Error(validation.message); }
  return {
    id: validation.id,
    siteKey: validation.siteKey,
    url: validation.url,
    label: validation.label,
    createdAt: t09,
    knownProductIds: [],
    ignoredProductIds: [],
    products: [],
    newProductIds: [],
    ...overrides
  };
}

function baseline(overrides: Partial<WatchedLink> = {}): WatchedLink {
  const base = makeLink(overrides);
  return {
    ...base,
    lastCheckedAt: t10,
    lastSuccessAt: t10,
    knownProductIds: ['brands_for_less:1'],
    products: [{
      id: 'brands_for_less:1',
      title: 'Shoe 1',
      url: 'https://www.brandsforless.com/en-ae/shoe/1/p/',
      brand: 'Puma',
      priceMinor: 15900,
      currency: 'AED',
      firstSeenAt: t10
    }],
    ...overrides
  };
}

function variantLink(id: string, lastCheckedAt: string, overrides: Partial<WatchedLink> = {}): WatchedLink {
  return makeLink({
    id,
    url: `${bflUrl}&variant=${id}`,
    lastCheckedAt,
    lastSuccessAt: lastCheckedAt,
    knownProductIds: ['brands_for_less:1'],
    products: [{
      id: 'brands_for_less:1',
      title: 'Shoe 1',
      url: 'https://www.brandsforless.com/en-ae/shoe/1/p/',
      brand: 'Puma',
      priceMinor: 15900,
      currency: 'AED',
      firstSeenAt: lastCheckedAt
    }],
    ...overrides
  });
}

function ayLink(overrides: Partial<WatchedLink> = {}): WatchedLink {
  const validation = normalizeWatchedLinkUrl(ayUrl);
  if (!validation.ok) { throw new Error(validation.message); }
  return {
    id: validation.id,
    siteKey: validation.siteKey,
    url: validation.url,
    label: validation.label,
    createdAt: t09,
    knownProductIds: [],
    ignoredProductIds: [],
    products: [],
    newProductIds: [],
    ...overrides
  };
}

describe('watched-list pagination', () => {
  it('unwraps provider JSON rendered by the Android WebView (<pre> wrapper)', async () => {
    const wrapped = `<html><head><meta charset="utf-8"></head><body><pre>${wooPage([1, 2])}</pre></body></html>`;
    const products = parseWatchedLinkHtml(wrapped, ayLink(), t10);
    expect(products.map((product) => product.title)).toEqual(['Helmet 1', 'Helmet 2']);
  });

  it('maps page 2 for provider feeds and verified HTML page builders, leaving unverified stores first-page', () => {
    expect(watchedListRequestUrl(ayUrl, 'ay_accessories', 2)).toBe(
      'https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&category=helmets&page=2'
    );
    expect(watchedListRequestUrl('https://ay-accessories.com/?s=helmet&post_type=product', 'ay_accessories', 2)).toBe(
      'https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&search=helmet&page=2'
    );
    expect(watchedListRequestUrl('https://decathlon.ae/collections/hike-camp', 'decathlon_uae', 2)).toBe(
      'https://decathlon.ae/collections/hike-camp/products.json?limit=100&page=2'
    );
    expect(watchedListRequestUrl('https://salomongcc.com/collections/sale', 'salomon_gcc', 2)).toBe(
      'https://salomongcc.com/collections/sale/products.json?limit=100&page=2'
    );
    expect(watchedListRequestUrl('https://www.noon.com/uae-en/search/?q=shoes', 'noon', 2)).toBe(
      'https://www.noon.com/uae-en/search/?q=shoes&page=2'
    );
    // A pasted page-2 URL is normalized back to the true first page before the
    // builder starts scanning; page-1-only sources keep other filters intact.
    expect(watchedListRequestUrl('https://www.noon.com/uae-en/search/?q=shoes&page=3', 'noon', 1)).toBe(
      'https://www.noon.com/uae-en/search/?q=shoes'
    );
    expect(watchedListRequestUrl('https://www.centrepointstores.com/ae/en/c/women-shoes?q=%3Aindex%3Arecent-products&p=4', 'centrepoint_uae', 1)).toBe(
      'https://www.centrepointstores.com/ae/en/c/women-shoes?q=%3Aindex%3Arecent-products'
    );
    expect(watchedListRequestUrl('https://www.carrefouruae.com/mafuae/en/c/NF1210300?currentPage=2&sort=relevance', 'carrefour_uae', 1)).toBe(
      'https://www.carrefouruae.com/mafuae/en/c/NF1210300?sort=relevance'
    );
    expect(watchedListRequestUrl('https://www.ounass.ae/women/shoes?fh_start_index=48', 'ounass', 1)).toBe(
      'https://www.ounass.ae/women/shoes'
    );
    expect(watchedListRequestUrl('https://www.amazon.ae/s?k=shoes&page=2', 'amazon_ae', 1)).toBe(
      'https://www.amazon.ae/s?k=shoes'
    );
    expect(watchedListRequestUrl('https://www.brandsforless.com/en-ae/new-arrivals/?min=125', 'brands_for_less', 2)).toBe(
      'https://www.brandsforless.com/en-ae/new-arrivals/?min=125&page=2'
    );
    expect(watchedListRequestUrl('https://www.centrepointstores.com/ae/en/c/women-shoes?q=%3Aindex%3Arecent-products', 'centrepoint_uae', 2)).toBe(
      'https://www.centrepointstores.com/ae/en/c/women-shoes?q=%3Aindex%3Arecent-products&p=2'
    );
    expect(watchedListRequestUrl('https://www.carrefouruae.com/mafuae/en/c/NF1210300', 'carrefour_uae', 2)).toBe(
      'https://www.carrefouruae.com/mafuae/en/c/NF1210300?currentPage=1'
    );
    expect(watchedListRequestUrl('https://www.zara.com/ae/en/woman-dresses-l1066.html', 'zara_uae', 2)).toBe(
      'https://www.zara.com/ae/en/woman-dresses-l1066.html?page=2'
    );
    expect(watchedListRequestUrl('https://www.nike.ae/en/mens/shoes?colour=black', 'nike_uae', 2)).toBe(
      'https://www.nike.ae/en/mens/shoes?colour=black&start=48&sz=48'
    );
    expect(watchedListRequestUrl('https://www.nike.ae/en/mens/shoes?colour=black', 'nike_uae', 1)).toBe(
      'https://www.nike.ae/en/mens/shoes?colour=black&start=0&sz=48'
    );
    expect(watchedListRequestUrl('https://www.thedealoutlet.com/ae-en/women/clothing', 'the_deal', 2)).toBe(
      'https://www.thedealoutlet.com/ae-en/women/clothing?start=24&sz=24'
    );
    expect(watchedListRequestUrl('https://www.ounass.ae/women/shoes', 'ounass', 2)).toBe(
      'https://www.ounass.ae/women/shoes?fh_start_index=24'
    );
    expect(watchedListRequestUrl('https://www.amazon.ae/s?k=shoes', 'amazon_ae', 2)).toBe(
      'https://www.amazon.ae/s?k=shoes&page=2'
    );
    // H&M and Sephora have no verified URL pagination; Carrefour search was
    // not verified and keeps its first page.
    expect(watchedListRequestUrl('https://ae.hm.com/en/shop-women/shop-product/dresses', 'hm_uae', 2)).toBe(
      'https://ae.hm.com/en/shop-women/shop-product/dresses'
    );
    expect(watchedListRequestUrl('https://www.sephora.me/ae-en/shop/makeup/C302', 'sephora_uae', 2)).toBe(
      'https://www.sephora.me/ae-en/shop/makeup/C302'
    );
  });

  it('merges the second provider page, drops duplicates and records one baseline from all pages', async () => {
    const fetchHtml = jest.fn().mockResolvedValue(wooPage([1, 2]));
    const fetchPageHtml = jest.fn().mockResolvedValue(wooPage([2, 3]));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(ayLink(), {
      fetchHtml,
      fetchPageHtml,
      saveLink: async (link) => { saves.push(link); },
      now: () => t10,
      notifier: jest.fn()
    });
    expect(result.ok).toBe(true);
    expect(result.ok && result.firstCheck).toBe(true);
    expect(result.ok && result.products.map((product) => product.title)).toEqual(['Helmet 1', 'Helmet 2', 'Helmet 3']);
    expect(fetchPageHtml).toHaveBeenCalledTimes(1);
    expect(fetchPageHtml).toHaveBeenCalledWith(ayUrl, 2);
    expect(saves[0].knownProductIds).toHaveLength(3);
    expect(saves[0].newProductIds).toEqual([]);
  });

  it('stops at an empty page, but fails the check if page 2 cannot be read', async () => {
    const emptyResult = await checkWatchedLink(ayLink(), {
      fetchHtml: jest.fn().mockResolvedValue(wooPage([1])),
      fetchPageHtml: jest.fn().mockResolvedValue('[]'),
      saveLink: async () => undefined,
      now: () => t10,
      notifier: jest.fn()
    });
    expect(emptyResult.ok && emptyResult.products.map((product) => product.title)).toEqual(['Helmet 1']);

    const previous = ayLink({
      lastCheckedAt: t10,
      lastSuccessAt: t10,
      knownProductIds: ['ay_accessories:1'],
      products: [{ id: 'ay_accessories:1', title: 'Helmet 1', url: 'https://ay-accessories.com/product/helmet-1/', priceMinor: 10100, currency: 'AED', firstSeenAt: t10 }]
    });
    const saves: WatchedLink[] = [];
    const failed = await checkWatchedLink(previous, {
      fetchHtml: jest.fn().mockResolvedValue(wooPage([1, 2])),
      fetchPageHtml: jest.fn().mockResolvedValue(null),
      saveLink: async (link) => { saves.push(link); },
      now: () => t12,
      notifier: jest.fn()
    });
    expect(failed.ok).toBe(false);
    expect(failed.ok ? '' : failed.message).toContain('page 2');
    expect(saves[0]).toEqual(expect.objectContaining({
      lastSuccessAt: t10,
      knownProductIds: ['ay_accessories:1'],
      lastError: expect.stringContaining('page 2')
    }));
  });

  it('does not request a second page for a source without verified pagination (H&M)', async () => {
    const hm = normalizeWatchedLinkUrl('https://ae.hm.com/en/shop-women/shop-product/dresses');
    if (!hm.ok) { throw new Error(hm.message); }
    const hmLink = makeLink({ id: hm.id, siteKey: hm.siteKey, url: hm.url, label: hm.label });
    const fetchPageHtml = jest.fn();
    await checkWatchedLink(hmLink, {
      fetchHtml: jest.fn().mockResolvedValue(listing(1, 2)),
      fetchPageHtml,
      saveLink: async () => undefined,
      now: () => t10,
      notifier: jest.fn()
    });
    expect(fetchPageHtml).not.toHaveBeenCalled();
  });

  it('merges verified HTML pages, dedupes overlapping products and records scan metadata', async () => {
    const validation = normalizeWatchedLinkUrl('https://www.noon.com/uae-en/search/?q=shoes');
    if (!validation.ok) { throw new Error(validation.message); }
    const link = makeLink({ id: validation.id, siteKey: validation.siteKey, url: validation.url, label: validation.label });
    const fetchHtml = jest.fn().mockResolvedValue(noonPage([1, 2, 3]));
    const fetchPageHtml = jest.fn()
      .mockResolvedValueOnce(noonPage([2, 3, 4, 5]))
      .mockResolvedValueOnce(noonPage([5, 6, 7]));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(link, {
      fetchHtml,
      fetchPageHtml,
      saveLink: async (saved) => { saves.push(saved); },
      now: () => t10,
      notifier: jest.fn()
    });
    expect(result.ok).toBe(true);
    expect(fetchHtml).toHaveBeenCalledWith(link.url);
    expect(fetchPageHtml).toHaveBeenNthCalledWith(1, link.url, 2);
    expect(fetchPageHtml).toHaveBeenNthCalledWith(2, link.url, 3);
    expect(fetchPageHtml).toHaveBeenCalledTimes(2);
    expect(result.ok && result.products.map((product) => product.title)).toEqual([
      'Noon Shoe 1', 'Noon Shoe 2', 'Noon Shoe 3', 'Noon Shoe 4', 'Noon Shoe 5', 'Noon Shoe 6', 'Noon Shoe 7'
    ]);
    expect(saves[0].scanPages).toBe(3);
    expect(saves[0].scanTruncated).toBe(true);
  });

  it('caps a multi-page HTML scan at 150 products and does not fetch beyond its verified page cap', async () => {
    const validation = normalizeWatchedLinkUrl('https://www.noon.com/uae-en/search/?q=shoes');
    if (!validation.ok) { throw new Error(validation.message); }
    const link = makeLink({ id: validation.id, siteKey: validation.siteKey, url: validation.url, label: validation.label });
    const range = (start: number, end: number) => Array.from({ length: end - start + 1 }, (_, index) => start + index);
    const fetchHtml = jest.fn().mockResolvedValue(noonPage(range(1, 60)));
    const fetchPageHtml = jest.fn().mockImplementation(async (_url: string, page: number) => noonPage(range((page - 1) * 60 + 1, page * 60)));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(link, {
      fetchHtml,
      fetchPageHtml,
      saveLink: async (saved) => { saves.push(saved); },
      now: () => t10,
      notifier: jest.fn()
    });
    expect(result.ok).toBe(true);
    expect(result.ok && result.products).toHaveLength(150);
    expect(new Set(result.ok ? result.products.map((product) => product.id) : []).size).toBe(150);
    expect(fetchPageHtml).toHaveBeenCalledTimes(2);
    expect(saves[0].scanPages).toBe(3);
    expect(saves[0].scanTruncated).toBe(true);
  });

  it('does not fetch later pages when the first page is a valid explicit empty listing', async () => {
    const fetchHtml = jest.fn().mockResolvedValue('<html><body><div id="product-listing"></div><p>No products found</p></body></html>');
    const fetchPageHtml = jest.fn().mockResolvedValue(noonPage([9]));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(makeLink(), {
      fetchHtml,
      fetchPageHtml,
      saveLink: async (saved) => { saves.push(saved); },
      now: () => t10,
      notifier: jest.fn()
    });
    expect(result.ok).toBe(true);
    expect(result.ok && result.products).toEqual([]);
    expect(fetchPageHtml).not.toHaveBeenCalled();
    expect(saves[0].scanPages).toBe(1);
    expect(saves[0].scanTruncated).toBe(false);
  });

  it('stops at a duplicate-only later page without claiming the page contributed or truncated', async () => {
    const validation = normalizeWatchedLinkUrl('https://www.noon.com/uae-en/search/?q=shoes');
    if (!validation.ok) { throw new Error(validation.message); }
    const link = makeLink({ id: validation.id, siteKey: validation.siteKey, url: validation.url, label: validation.label });
    const fetchPageHtml = jest.fn().mockResolvedValue(noonPage([2, 1]));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(link, {
      fetchHtml: jest.fn().mockResolvedValue(noonPage([1, 2])),
      fetchPageHtml,
      saveLink: async (saved) => { saves.push(saved); },
      now: () => t10,
      notifier: jest.fn()
    });
    expect(result.ok).toBe(true);
    expect(result.ok && result.products).toHaveLength(2);
    expect(fetchPageHtml).toHaveBeenCalledTimes(1);
    expect(saves[0].scanPages).toBe(1);
    expect(saves[0].scanTruncated).toBe(false);
  });

  it('never treats a security challenge later page as an empty-grid end-of-list', async () => {
    const previous = baseline({ lastCheckedAt: t10, lastSuccessAt: t10, scanPages: 3, scanTruncated: true });
    const challenge = '<html><head><title>Just a moment...</title></head><body><div id="product-listing"></div></body></html>';
    const fetchPageHtml = jest.fn().mockResolvedValue(challenge);
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(previous, {
      fetchHtml: jest.fn().mockResolvedValue(listing(1, 2)),
      fetchPageHtml,
      saveLink: async (saved) => { saves.push(saved); },
      now: () => t12,
      notifier: jest.fn()
    });
    expect(result.ok).toBe(false);
    expect(fetchPageHtml).toHaveBeenCalledWith(previous.url, 2);
    // The failed attempt keeps the prior snapshot and its last-successful-scan metadata.
    expect(saves[0]).toEqual(expect.objectContaining({
      lastSuccessAt: t10,
      scanPages: 3,
      scanTruncated: true,
      lastError: expect.any(String)
    }));
    expect(saves[0].products).toHaveLength(1);
  });

  it('strips pasted pagination params from the first page even when deeper scanning is inactive', async () => {
    const nike = normalizeWatchedLinkUrl('https://www.nike.ae/en/search?q=shoes&start=24&sz=48');
    if (!nike.ok) { throw new Error(nike.message); }
    const nikeFetch = jest.fn().mockResolvedValue(null);
    const nikePageFetch = jest.fn();
    await checkWatchedLink(makeLink({ id: nike.id, siteKey: nike.siteKey, url: nike.url, label: nike.label }), {
      fetchHtml: nikeFetch,
      fetchPageHtml: nikePageFetch,
      saveLink: async () => undefined,
      now: () => t10,
      notifier: jest.fn()
    });
    expect(nikeFetch).toHaveBeenCalledTimes(1);
    expect(nikeFetch.mock.calls[0][0]).not.toMatch(/[?&](start|sz)=/);
    expect(nikeFetch.mock.calls[0][0]).toContain('q=shoes');
    expect(nikePageFetch).not.toHaveBeenCalled();

    const carrefour = normalizeWatchedLinkUrl('https://www.carrefouruae.com/mafuae/en/search?keyword=shoes&currentPage=1');
    if (!carrefour.ok) { throw new Error(carrefour.message); }
    const carrefourFetch = jest.fn().mockResolvedValue(null);
    const carrefourPageFetch = jest.fn();
    await checkWatchedLink(makeLink({ id: carrefour.id, siteKey: carrefour.siteKey, url: carrefour.url, label: carrefour.label }), {
      fetchHtml: carrefourFetch,
      fetchPageHtml: carrefourPageFetch,
      saveLink: async () => undefined,
      now: () => t10,
      notifier: jest.fn()
    });
    expect(carrefourFetch.mock.calls[0][0]).not.toContain('currentPage=');
    expect(carrefourFetch.mock.calls[0][0]).toContain('keyword=shoes');
    expect(carrefourPageFetch).not.toHaveBeenCalled();
  });

  it('treats an empty-grid later page as end-of-list and keeps earlier pages', async () => {
    const link = makeLink();
    const fetchHtml = jest.fn().mockResolvedValue(listing(1, 2, 3));
    const emptyGrid = '<html><body><div id="product-listing"></div></body></html>';
    const fetchPageHtml = jest.fn()
      .mockResolvedValueOnce(listing(1, 2, 3, 4))
      .mockResolvedValueOnce(emptyGrid);
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(link, {
      fetchHtml,
      fetchPageHtml,
      saveLink: async (saved) => { saves.push(saved); },
      now: () => t10,
      notifier: jest.fn()
    });
    expect(result.ok).toBe(true);
    expect(result.ok && result.products.map((product) => product.title)).toEqual(['Shoe 1', 'Shoe 2', 'Shoe 3', 'Shoe 4']);
    expect(fetchPageHtml).toHaveBeenCalledTimes(2);
    expect(fetchPageHtml).toHaveBeenLastCalledWith(link.url, 3);
    expect(saves[0].scanPages).toBe(2);
    expect(saves[0].scanTruncated).toBe(false);
  });

  it('fails the check when a later page is unreadable junk instead of silently truncating', async () => {
    const previous = baseline({ lastCheckedAt: t10, lastSuccessAt: t10 });
    const fetchPageHtml = jest.fn().mockResolvedValue('<html><body>oops</body></html>');
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(previous, {
      fetchHtml: jest.fn().mockResolvedValue(listing(1, 2)),
      fetchPageHtml,
      saveLink: async (saved) => { saves.push(saved); },
      now: () => t12,
      notifier: jest.fn()
    });
    expect(result.ok).toBe(false);
    expect(fetchPageHtml).toHaveBeenCalledWith(previous.url, 2);
    expect(saves[0]).toEqual(expect.objectContaining({
      lastSuccessAt: t10,
      lastError: expect.any(String)
    }));
    expect(saves[0].products).toHaveLength(1);
  });

  it('falls back to fresh WebView JSON when the provider HTTP endpoint returns 429', async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 429, text: async () => '' });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    mockWebView.mockReset();
    mockWebView.mockResolvedValueOnce(`<html><body><pre>${wooPage([1, 2])}</pre></body></html>`);
    mockWebView.mockResolvedValueOnce('<html><body><pre>[]</pre></body></html>');
    try {
      const result = await checkWatchedLink(ayLink(), {
        saveLink: jest.fn(),
        now: () => t10,
        notifier: jest.fn()
      });
      expect(result.ok).toBe(true);
      expect(result.ok && result.products.map((product) => product.title)).toEqual(['Helmet 1', 'Helmet 2']);
      expect(fetchMock).toHaveBeenCalledWith(
        'https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&category=helmets',
        expect.objectContaining({ headers: expect.any(Object), signal: expect.any(Object) })
      );
      expect(mockWebView).toHaveBeenNthCalledWith(1, 'https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&category=helmets');
      expect(mockWebView).toHaveBeenNthCalledWith(2, 'https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&category=helmets&page=2');
    } finally {
      globalThis.fetch = originalFetch;
      mockWebView.mockReset();
    }
  });
});

describe('watched-list notifications per list', () => {
  it('flags new products but skips the OS notification when the list is muted', async () => {
    const notifier = jest.fn().mockResolvedValue(true);
    const recordActivity = jest.fn().mockResolvedValue(undefined);
    const previous = baseline({ notifyNewProducts: false });
    const result = await checkWatchedLink(previous, {
      fetchHtml: jest.fn().mockResolvedValue(listing(1, 2)),
      saveLink: jest.fn(),
      now: () => t12,
      notifier,
      recordActivity
    });
    expect(result).toEqual(expect.objectContaining({ ok: true, notified: false }));
    expect(result.ok && result.newProducts.map((product) => product.title)).toEqual(['Shoe 2']);
    expect(result.ok && result.link.newProductIds).toEqual(['brands_for_less:2']);
    expect(notifier).not.toHaveBeenCalled();
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({
      watchedLinkId: previous.id,
      newProductCount: 1,
      firstNewProductTitle: 'Shoe 2',
      source: 'background'
    }));
  });

  it('keeps notifying by default when the preference is undefined or true', async () => {
    for (const notifyNewProducts of [undefined, true]) {
      const notifier = jest.fn().mockResolvedValue(true);
      const result = await checkWatchedLink(baseline({ notifyNewProducts }), {
        fetchHtml: jest.fn().mockResolvedValue(listing(1, 2)),
        saveLink: jest.fn(),
        now: () => t12,
        notifier,
        recordActivity: jest.fn()
      });
      expect(result.ok && result.notified).toBe(true);
      expect(notifier).toHaveBeenCalledWith(expect.objectContaining({
        title: 'New BFL product',
        watchedListId: expect.any(String)
      } satisfies Partial<WatchedLinkNotification>));
    }
  });
});

describe('watched-list Activity events', () => {
  it('records only non-baseline checks that found new products', async () => {
    const recordActivity = jest.fn().mockResolvedValue(undefined);
    const fetchHtml = jest.fn()
      .mockResolvedValueOnce(listing(1))
      .mockResolvedValueOnce(listing(1, 2))
      .mockResolvedValueOnce(listing(1, 2));
    const saves: WatchedLink[] = [];
    const deps = {
      fetchHtml,
      saveLink: async (link: WatchedLink) => { saves.push(link); },
      notifier: jest.fn().mockResolvedValue(true),
      recordActivity
    };
    const first = await checkWatchedLink(makeLink(), { ...deps, now: () => t10 });
    expect(first.ok).toBe(true);
    expect(recordActivity).not.toHaveBeenCalled();

    const second = await checkWatchedLink(saves[saves.length - 1], { ...deps, now: () => t12 });
    expect(second.ok && second.newProducts).toHaveLength(1);
    expect(recordActivity).toHaveBeenCalledTimes(1);
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({
      watchedLinkId: saves[0].id,
      listLabel: saves[0].label,
      siteKey: 'brands_for_less',
      newProductCount: 1,
      firstNewProductTitle: 'Shoe 2',
      firstNewProductPriceMinor: 15900,
      firstNewProductCurrency: 'AED',
      source: 'background',
      checkedAt: t12
    }));

    const third = await checkWatchedLink(saves[saves.length - 1], { ...deps, now: () => '2026-12-16T13:00:00.000Z' });
    expect(third.ok && third.newProducts).toEqual([]);
    expect(recordActivity).toHaveBeenCalledTimes(1);
  });

  it('records foreground check-now events as manual_single', async () => {
    const previous = baseline();
    const recordActivity = jest.fn().mockResolvedValue(undefined);
    await checkWatchedLinkNow(previous.id, {
      listLinks: async () => [previous],
      fetchHtml: jest.fn().mockResolvedValue(listing(1, 2)),
      saveLink: jest.fn(),
      now: () => t12,
      recordActivity
    });
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({
      source: 'manual_single',
      newProductCount: 1
    }));
  });
});

describe('watched-list background cadence', () => {
  it('checks only due lists, oldest/never-checked first, with the dedicated limit', async () => {
    const nowMs = Date.parse('2026-12-16T20:00:00.000Z');
    const never = variantLink('bfl-never', '');
    delete never.lastCheckedAt;
    delete never.lastSuccessAt;
    const older = variantLink('bfl-older', '2026-12-16T08:00:00.000Z');
    const recent = variantLink('bfl-recent', '2026-12-16T18:00:00.000Z');
    recent.lastSuccessAt = recent.lastCheckedAt;
    const fetchHtml = jest.fn().mockResolvedValue(listing(1));
    const results = await checkWatchedLinksInBackground({
      listLinks: async () => [recent, older, never],
      fetchHtml,
      saveLink: jest.fn(),
      now: () => '2026-12-16T20:00:00.000Z',
      notifier: jest.fn(),
      recordActivity: jest.fn(),
      dueOnly: true,
      nowMs
    });
    expect(WATCHED_LINK_BACKGROUND_LIMIT).toBe(6);
    expect(results.map((result) => result.ok ? result.link.id : 'failed')).toEqual(['bfl-never', 'bfl-older']);
    expect(fetchHtml).toHaveBeenCalledTimes(2);

    fetchHtml.mockClear();
    const fresh = await checkWatchedLinksInBackground({
      listLinks: async () => [recent],
      fetchHtml,
      saveLink: jest.fn(),
      dueOnly: true,
      nowMs,
      notifier: jest.fn()
    });
    expect(fresh).toEqual([]);
    expect(fetchHtml).not.toHaveBeenCalled();
  });

  it('rotates twelve mixed queries in two runs', async () => {
    const bfl = Array.from({ length: 10 }, (_, index) => variantLink(`bfl-${index}`, t09));
    const ay = [ayLink({ id: 'ay-first' }), ayLink({ id: 'ay-second' })];
    let links = [...bfl, ...ay];
    const checked = new Set<string>();
    const initial = Date.parse('2026-12-16T20:00:00.000Z');
    for (let run = 0; run < 2; run += 1) {
      const nowMs = initial + run * 2 * 60 * 60 * 1000;
      const results = await checkWatchedLinksInBackground({
        sleep: jest.fn(),
        listLinks: async () => links,
        fetchHtml: async (url) => url === watchedListRequestUrl(ayUrl, 'ay_accessories', 1) ? wooPage([1]) : listing(1),
        fetchPageHtml: async (url) => url === ayUrl ? '[]' : listing(1),
        saveLink: async (link) => { links = links.map((entry) => entry.id === link.id ? link : entry); },
        now: () => new Date(nowMs).toISOString(),
        nowMs,
        dueOnly: true,
        notifier: jest.fn(),
        recordActivity: jest.fn()
      });
      expect(results.every((result) => result.ok)).toBe(true);
      expect(results).toHaveLength(6);

      for (const result of results) {
        if (result.ok) { checked.add(result.link.id); }
      }
    }
    expect(checked.size).toBe(12);
  });

  it('uses six slots for a large mixed watchlist and records failures honestly', async () => {
    const bfl = Array.from({ length: 10 }, (_, index) => variantLink(`bfl-${index}`, t09));
    const ay = Array.from({ length: 10 }, (_, index) => ayLink({ id: `ay-${index}`, lastCheckedAt: t09 }));
    const noon = Array.from({ length: 10 }, (_, index) => makeLink({
      id: `noon-${index}`, siteKey: 'noon', url: 'https://www.noon.com/uae-en/search/?q=shoes', lastCheckedAt: t09
    }));
    const saveLink = jest.fn();
    const results = await checkWatchedLinksInBackground({
      sleep: jest.fn(),
      listLinks: async () => [...bfl, ...ay, ...noon],
      fetchHtml: async () => null,
      saveLink,
      now: () => t12,
      nowMs: Date.parse('2026-12-16T20:00:00.000Z'),
      dueOnly: true,
      notifier: jest.fn(),
      recordActivity: jest.fn()
    });
    expect(results).toHaveLength(6);
    expect(results.every((result) => !result.ok)).toBe(true);
    expect(results.map(result => result.link?.id)).toEqual(bfl.slice(0, 6).map(link => link.id));
    expect(saveLink).toHaveBeenCalledTimes(6);
  });

  it('rotates all 50 same-retailer queries in nine two-hour runs with pauses', async () => {
    let links = Array.from({ length: 50 }, (_, index) => variantLink(`bfl-${index}`, t09));
    const checked = new Set<string>();
    const initial = Date.parse('2026-12-16T20:00:00.000Z');
    const sleep = jest.fn();
    for (let run = 0; run < 9; run += 1) {
      const nowMs = initial + run * 2 * 60 * 60 * 1000;
      const results = await checkWatchedLinksInBackground({
        sleep,
        listLinks: async () => links,
        fetchHtml: async () => listing(1),
        saveLink: async (link) => { links = links.map((entry) => entry.id === link.id ? link : entry); },
        now: () => new Date(nowMs).toISOString(),
        nowMs,
        dueOnly: true,
        notifier: jest.fn(),
        recordActivity: jest.fn()
      });
      expect(results).toHaveLength(6);
      expect(results.every((result) => result.ok)).toBe(true);
      for (const result of results) {
        if (result.ok) { checked.add(result.link.id); }
      }
    }
    expect(checked.size).toBe(50);
    expect(sleep).toHaveBeenCalledTimes(45);
    expect(sleep).toHaveBeenCalledWith(1000);
    expect(watchedListCoverage(links, initial + 18 * 3600000).successful).toBe(50);
  });

  it('defers the store on a second-page 429 without saving a partial baseline', async () => {
    const original = globalThis.fetch;
    const request = jest.fn()
      .mockResolvedValueOnce({ ok: true, text: async () => wooPage([1]) })
      .mockResolvedValue({ ok: false, status: 429 });
    globalThis.fetch = request;
    const saveLink = jest.fn().mockResolvedValue(undefined);
    const recordHistory = jest.fn();
    try {
      const results = await checkWatchedLinksInBackground({
        listLinks: async () => [ayLink({ id: 'first' }), ayLink({ id: 'second' })],
        saveLink,
        recordHistory
      });
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({ ok: false, message: expect.stringContaining('rate limit') });
      expect(request).toHaveBeenCalledTimes(2);
      expect(request.mock.calls[1][0]).toBe(watchedListRequestUrl(ayUrl, 'ay_accessories', 2));
      expect(saveLink).toHaveBeenCalledWith(expect.objectContaining({ products: [], knownProductIds: [] }));
      expect(recordHistory).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = original;
    }
  });

  it('skips a rate-limited retailer for the rest of the run but continues other stores', async () => {
    const original = globalThis.fetch;
    const request = jest.fn().mockResolvedValue({ ok: false, status: 429 });
    globalThis.fetch = request;
    try {
      const results = await checkWatchedLinksInBackground({
        listLinks: async () => [
          ayLink({ id: 'first', lastCheckedAt: t09 }),
          ayLink({ id: 'second', lastCheckedAt: t10 }),
          variantLink('other', t12)
        ],
        saveLink: jest.fn().mockResolvedValue(undefined)
      });
      expect(results.map(result => result.link?.id)).toEqual(['first', 'other']);
      expect(results[0]).toMatchObject({ ok: false, message: expect.stringContaining('rate limit') });
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('counts successful checks at the 24-hour boundary and gives new lists time', () => {
    const now = Date.parse(t10) + 24 * 3600000;
    expect(watchedListCoverage([
      variantLink('ok', t10),
      variantLink('failed', t09, { createdAt: t09, lastCheckedAt: t12, lastError: 'Failed' }),
      variantLink('new', '', { createdAt: t12 })
    ], now)).toEqual({ total: 3, successful: 1, overdue: 1 });
  });

  it('stops starting new checks once the run budget is spent', async () => {
    const older = variantLink('bfl-older', '2026-12-16T08:00:00.000Z');
    const evenOlder = variantLink('bfl-even-older', '2026-12-16T07:00:00.000Z');
    const fetchHtml = jest.fn().mockResolvedValue(listing(1));
    const clock = jest.fn().mockReturnValueOnce(0).mockReturnValueOnce(200_000);
    const results = await checkWatchedLinksInBackground({
      listLinks: async () => [older, evenOlder],
      fetchHtml,
      saveLink: jest.fn(),
      now: () => t12,
      notifier: jest.fn(),
      recordActivity: jest.fn(),
      nowMs: Date.parse('2026-12-16T20:00:00.000Z'),
      dueOnly: true,
      limit: 2,
      budgetMs: 180_000,
      clock
    });
    expect(results).toHaveLength(1);
    expect(fetchHtml).toHaveBeenCalledTimes(1);
    expect(results[0].ok && results[0].link.id).toBe('bfl-even-older');
  });

  it('reports whether any list is due without checking it', async () => {
    const nowMs = Date.parse('2026-12-16T20:00:00.000Z');
    const fresh = variantLink('bfl-fresh', '2026-12-16T18:00:00.000Z');
    const stale = variantLink('bfl-stale', '2026-12-16T08:00:00.000Z');
    expect(await hasDueWatchedListChecks(nowMs, { listLinks: async () => [fresh] })).toBe(false);
    expect(await hasDueWatchedListChecks(nowMs, { listLinks: async () => [fresh, stale] })).toBe(true);
    expect(await hasDueWatchedListChecks(nowMs, { listLinks: async () => [variantLink('bfl-never', '')], minAgeMs: WATCHED_LINK_REFRESH_INTERVAL_MS })).toBe(true);
  });
});

describe('Check all lists', () => {
  it('checks every query beyond the previous eight-list limit', async () => {
    const links = Array.from({ length: 12 }, (_, index) => variantLink(`bfl-${index}`, t10));
    const fetchHtml = jest.fn().mockResolvedValue(listing(1));
    const progress = jest.fn();
    const result = await checkAllWatchedLinksInForeground({
      listLinks: async () => links,
      fetchHtml,
      saveLink: jest.fn(),
      now: () => t12,
      notifier: jest.fn(),
      recordActivity: jest.fn(),
      onProgress: progress
    });
    expect(result).toEqual(expect.objectContaining({ total: 12, checked: 12, failed: 0 }));
    expect(fetchHtml).toHaveBeenCalledTimes(12);
    expect(progress).toHaveBeenLastCalledWith(12, 12);
  });

  it('checks every list sequentially, reports progress, suppresses notifications and counts failures', async () => {
    const first = baseline();
    const second = variantLink('bfl-two', t10);
    const fetchHtml = jest.fn()
      .mockResolvedValueOnce(listing(1, 2))
      .mockResolvedValueOnce(null);
    const notifier = jest.fn();
    const recordActivity = jest.fn().mockResolvedValue(undefined);
    const progress: Array<[number, number]> = [];
    const result = await checkAllWatchedLinksInForeground({
      listLinks: async () => [first, second],
      fetchHtml,
      saveLink: jest.fn(),
      now: () => t12,
      notifier,
      recordActivity,
      onProgress: (done, total) => progress.push([done, total])
    });
    expect(result).toEqual(expect.objectContaining({ total: 2, checked: 2, failed: 1, newProducts: 1 }));
    expect(fetchHtml).toHaveBeenCalledTimes(2);
    expect(notifier).not.toHaveBeenCalled();
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ source: 'manual_batch', newProductCount: 1 }));
    expect(progress).toEqual([[0, 2], [0, 2], [1, 2], [2, 2]]);
    expect(result.results[0]).toEqual(expect.objectContaining({ ok: true }));
    expect(result.results[1]).toEqual(expect.objectContaining({ ok: false }));
  });
});
