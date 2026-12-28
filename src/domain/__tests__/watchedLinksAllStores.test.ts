jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../discoveryCatalog', () => ({
  fetchDiscoveryHtmlViaWebView: jest.fn()
}));

import { fetchDiscoveryHtmlViaWebView } from '../discoveryCatalog';
import { SUPPORTED_SITES } from '../sites';
import {
  WATCHED_LIST_SOURCES,
  WatchedLink,
  getWatchedListSource,
  normalizeWatchedLinkUrl,
  parseWatchedLinkHtml,
  watchedLinkId,
  watchedListRequestUrl,
  watchedListSearchQueryForUrl
} from '../watchedLinks';
import { checkWatchedLink } from '../watchedLinksChecker';
import { bflListingCount } from '../watchedListSources/brandsForLess';

// @ts-ignore - Node built-ins are available in the Jest environment.
import * as fs from 'fs';
// @ts-ignore - Node built-ins are available in the Jest environment.
import * as path from 'path';
declare const __dirname: string;

const FIXTURE_DIR = path.resolve(__dirname, 'fixtures', 'watchedLists');
const AYM_STORE_API = 'https://ay-accessories.com/wp-json/wc/store/v1/products';
const t09 = '2026-12-16T09:00:00.000Z';
const t10 = '2026-12-16T10:00:00.000Z';
const mockWebView = fetchDiscoveryHtmlViaWebView as jest.MockedFunction<typeof fetchDiscoveryHtmlViaWebView>;
const originalFetch = globalThis.fetch;

function readFixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, name), 'utf8');
}

function linkFor(rawUrl: string): Pick<WatchedLink, 'id' | 'siteKey' | 'url' | 'label'> {
  const validation = normalizeWatchedLinkUrl(rawUrl);
  if (!validation.ok) {
    throw new Error(`test link should be valid: ${rawUrl} (${validation.message})`);
  }
  return { id: validation.id, siteKey: validation.siteKey, url: validation.url, label: validation.label };
}

function watchedLink(rawUrl: string, overrides: Partial<WatchedLink> = {}): WatchedLink {
  return {
    ...linkFor(rawUrl),
    createdAt: t09,
    knownProductIds: [],
    ignoredProductIds: [],
    products: [],
    newProductIds: [],
    ...overrides
  };
}

function respondWith(body: string, ok = true) {
  return jest.fn().mockResolvedValue({ ok, status: ok ? 200 : 403, text: async () => body });
}

beforeEach(() => {
  mockWebView.mockReset();
  globalThis.fetch = originalFetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('watched-list store registry', () => {
  it('registers every supported store (including BFL) with 2-4 distinct-kind examples', () => {
    const keys = WATCHED_LIST_SOURCES.map((source) => source.siteKey);
    const supported = SUPPORTED_SITES.map((site) => site.key);
    expect(keys[0]).toBe('brands_for_less');
    expect(new Set(keys)).toEqual(new Set(supported));
    expect(WATCHED_LIST_SOURCES).toHaveLength(21);

    for (const source of WATCHED_LIST_SOURCES) {
      expect(getWatchedListSource(source.siteKey)).toBe(source);
      expect(source.examples.length).toBeGreaterThanOrEqual(2);
      expect(source.examples.length).toBeLessThanOrEqual(4);
      expect(source.examples[0].url).toBe(source.exampleUrl);
      expect(source.examples[0].kind).not.toBe('search');
      expect(new Set(source.examples.map((example) => example.kind)).size).toBeGreaterThanOrEqual(2);
      expect(source.examples.filter((example) => example.kind === 'search').length).toBeLessThanOrEqual(1);

      for (const example of source.examples) {
        const validation = normalizeWatchedLinkUrl(example.url);
        if (!validation.ok) {
          throw new Error(`${source.siteKey} example rejected: ${example.url} (${validation.message})`);
        }
        expect(validation.siteKey).toBe(source.siteKey);
        expect(validation.id.startsWith(source.siteKey === 'brands_for_less' ? 'bfl-' : `${source.siteKey}-`)).toBe(true);
        const query = watchedListSearchQueryForUrl(validation.url, source.siteKey);
        const requestUrl = watchedListRequestUrl(validation.url, source.siteKey);
        expect(requestUrl).toMatch(/^https:\/\//);
        if (example.kind === 'search') {
          expect(query).toBeTruthy();
          expect(validation.label).toBe(`Search: ${query}`);
        } else {
          expect(query).toBeUndefined();
          const pathAndQuery = validation.url.replace(/^https:\/\/[^/]+/, '');
          expect(source.listingPath.test(pathAndQuery)).toBe(true);
          expect(validation.label.length).toBeGreaterThan(2);
          if (source.fetchMode === 'api') {
            expect(requestUrl).not.toBe(validation.url);
            expect(existsApiRequest(source.siteKey, requestUrl)).toBe(true);
          } else {
            // Verified HTML page builders may force a page-size window on page 1
            // (for example Nike/Adidas start=0&sz=48); the path must stay the same.
            expect(requestUrl.split('?')[0]).toBe(validation.url.split('?')[0]);
            if (!source.pagination?.pageUrl) {
              expect(requestUrl).toBe(validation.url);
            }
          }
        }
      }
    }
  });
});

function existsApiRequest(siteKey: string, requestUrl: string): boolean {
  if (siteKey === 'ay_accessories') { return requestUrl.startsWith('https://ay-accessories.com/wp-json/wc/store/v1/products?'); }
  if (siteKey === 'decathlon_uae') { return requestUrl.startsWith('https://decathlon.ae/collections/') && requestUrl.endsWith('/products.json?limit=100'); }
  if (siteKey === 'salomon_gcc') { return requestUrl.startsWith('https://salomongcc.com/collections/') && requestUrl.endsWith('/products.json?limit=100'); }
  return false;
}

describe('multi-store watched link normalization', () => {
  it('normalizes store aliases, strips tracking, keeps filters and namespaces ids', () => {
    const cases: Array<{ raw: string; siteKey: string; url?: string; label?: string; search?: string }> = [
      { raw: 'https://noon.com/uae-en/noon-deals-ae/?utm_source=share&origin=PLP#top', siteKey: 'noon', url: 'https://www.noon.com/uae-en/noon-deals-ae/', label: 'Deals' },
      { raw: 'www.adidas.ae/en/men-shoes-sale?utm_campaign=x', siteKey: 'adidas', url: 'https://www.adidas.ae/en/men-shoes-sale', label: "Men's Shoes Sale" },
      { raw: 'https://amazon.ae/deals?utm_source=x', siteKey: 'amazon_ae', url: 'https://www.amazon.ae/deals', label: 'Deals' },
      { raw: 'https://www.noon.com/uae-en/search/?q=shoes&utm_source=x', siteKey: 'noon', search: 'shoes', label: 'Search: shoes' },
      { raw: 'https://www.nike.ae/en/search?q=air%20max&utm_source=x', siteKey: 'nike_uae', url: 'https://www.nike.ae/en/search?q=air+max', search: 'air max', label: 'Search: air max' },
      { raw: 'https://www.ounass.ae/women?fh_location=%2F%24s%3Dshoes&utm_source=x', siteKey: 'ounass', search: 'shoes', label: 'Search: shoes' },
      { raw: 'https://www.zara.com/ae/en/search?section=WOMAN&searchTerm=shoes', siteKey: 'zara_uae', search: 'shoes', label: 'Search: shoes' },
      { raw: 'https://decathlon.ae/pages/search?q=thermal', siteKey: 'decathlon_uae', search: 'thermal', label: 'Search: thermal' },
      { raw: 'https://decathlon.ae/pages/search?q=thermal&searchedKey=NzhHalJra25ucnVzZThqMmlwemRMZWRqOU1Gam5lV2g3M096L1Z2YXRQYz0%3D&product_value_tags_gender_new[]=Men', siteKey: 'decathlon_uae', search: 'thermal', label: 'Search: thermal · Men' },
      { raw: 'https://ay-accessories.com/?s=helmet&post_type=product', siteKey: 'ay_accessories', search: 'helmet', label: 'Search: helmet' },
      { raw: 'https://uae.sharafdg.com/?post_type=product&q=iphone', siteKey: 'sharaf_dg', search: 'iphone', label: 'Search: iphone' },
      { raw: 'https://www.noon.com/uae-en/electronics-and-mobiles/portable-audio-and-video/headphones-24056/?utm_source=x', siteKey: 'noon', url: 'https://www.noon.com/uae-en/electronics-and-mobiles/portable-audio-and-video/headphones-24056/', label: 'Headphones & Earphones' }
    ];
    for (const testCase of cases) {
      const validation = normalizeWatchedLinkUrl(testCase.raw);
      if (!validation.ok) { throw new Error(`${testCase.raw}: ${validation.message}`); }
      expect(validation.siteKey).toBe(testCase.siteKey);
      if (testCase.url) { expect(validation.url).toBe(testCase.url); }
      if (testCase.label) { expect(validation.label).toBe(testCase.label); }
      expect(watchedListSearchQueryForUrl(validation.url, validation.siteKey)).toBe(testCase.search);
    }
  });

  it('gives equivalent query order the same id and resolves API/search fetches', () => {
    const first = normalizeWatchedLinkUrl('https://ay-accessories.com/?s=helmet&post_type=product');
    const second = normalizeWatchedLinkUrl('https://ay-accessories.com/?post_type=product&s=helmet');
    expect(first.ok && second.ok && first.id).toBe(second.ok ? second.id : undefined);
    if (!first.ok) { throw new Error(first.message); }
    expect(first.url).toBe('https://ay-accessories.com/?post_type=product&s=helmet');
    expect(watchedListRequestUrl(first.url, 'ay_accessories')).toBe('https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&search=helmet');

    const ay = linkFor('https://ay-accessories.com/product-category/on-road/helmets/');
    expect(watchedListRequestUrl(ay.url, ay.siteKey)).toBe('https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&category=helmets');
    const decathlon = linkFor('https://decathlon.ae/collections/hike-camp');
    expect(watchedListRequestUrl(decathlon.url, decathlon.siteKey)).toBe('https://decathlon.ae/collections/hike-camp/products.json?limit=100');
    const salomon = linkFor('https://salomongcc.com/collections/sale');
    expect(watchedListRequestUrl(salomon.url, salomon.siteKey)).toBe('https://salomongcc.com/collections/sale/products.json?limit=100');
  });

  it('watches Decathlon /pages/search with and without its Men filter', () => {
    const plain = normalizeWatchedLinkUrl('https://decathlon.ae/pages/search?q=thermal');
    const men = normalizeWatchedLinkUrl('https://decathlon.ae/pages/search?q=thermal&searchedKey=NzhHalJra25ucnVzZThqMmlwemRMZWRqOU1Gam5lV2g3M096L1Z2YXRQYz0%3D&product_value_tags_gender_new[]=Men');
    if (!plain.ok || !men.ok) { throw new Error('Decathlon search links should be valid'); }
    expect(plain.url).toBe('https://decathlon.ae/pages/search?q=thermal');
    expect(men.url).toBe('https://decathlon.ae/pages/search?product_value_tags_gender_new%5B%5D=Men&q=thermal&searchedKey=NzhHalJra25ucnVzZThqMmlwemRMZWRqOU1Gam5lV2g3M096L1Z2YXRQYz0%3D');
    expect(plain.id).not.toBe(men.id);
    expect(watchedListSearchQueryForUrl(plain.url, 'decathlon_uae')).toBe('thermal');
    expect(watchedListSearchQueryForUrl(men.url, 'decathlon_uae')).toBe('thermal');
    expect(watchedListRequestUrl(plain.url, 'decathlon_uae')).toBe(plain.url);
    expect(watchedListRequestUrl(men.url, 'decathlon_uae')).toBe(men.url);

    const plainProducts = parseWatchedLinkHtml(readFixture('decathlon_uae-pages-search-thermal.html'), linkFor(plain.url));
    expect(plainProducts).toHaveLength(3);
    expect(plainProducts).toEqual(expect.arrayContaining([expect.objectContaining({
      id: 'decathlon_uae:/products/men-s-ski-base-layer-bottoms-bl-500-black-1',
      title: 'Men’s Skiing Thermal Base Layer Bottoms - BL 500 - Black',
      brand: 'WEDZE',
      priceMinor: 9900,
      currency: 'AED',
      url: 'https://decathlon.ae/products/men-s-ski-base-layer-bottoms-bl-500-black-1'
    })]));
    const menProducts = parseWatchedLinkHtml(readFixture('decathlon_uae-pages-search-thermal.html'), linkFor(men.url));
    expect(menProducts).toHaveLength(3);
    expect(parseWatchedLinkHtml('<html><body><h1>You searched for zzzznotathing</h1><p>We couldn\'t find any matches!</p></body></html>', linkFor(plain.url))).toEqual([]);
  });

  it('reads BFL brand cards with sale-price modifiers from the captured brand listing', () => {
    const html = readFixture('brands_for_less-brand-tommy-hilfiger.html');
    expect(bflListingCount(html)).toBe(95);
    expect(parseWatchedLinkHtml(html, linkFor('https://www.brandsforless.com/en-ae/brands/tommy-hilfiger/?p_cat=men'))).toEqual([
      expect.objectContaining({ title: 'Men Brand Logo Bucket Hat, Olive', brand: 'Tommy Hilfiger', priceMinor: 6300 }),
      expect.objectContaining({ title: 'Men Embroidered Logo Adjustable Buckle Closure Cap, Red', brand: 'Tommy Hilfiger', priceMinor: 8900 })
    ]);
  });

  it('canonicalizes the verified AYM protector landing link to one category list', () => {
    const canonicalUrl = 'https://ay-accessories.com/product-category/on-road/safety-gear/protector/';
    const validations = [
      'https://ay-accessories.com/protector/',
      'https://ay-accessories.com/protector',
      'https://ay-accessories.com/PROTECTOR/',
      'https://www.ay-accessories.com/protector/?utm_source=share#top',
    ].map(normalizeWatchedLinkUrl);

    for (const validation of validations) {
      expect(validation).toEqual({
        ok: true,
        url: canonicalUrl,
        id: expect.stringMatching(/^ay_accessories-/),
        label: 'Safety Gear Protector',
        siteKey: 'ay_accessories'
      });
    }
    expect(new Set(validations.map((validation) => validation.ok ? validation.id : '')).size).toBe(1);
    const canonicalId = validations[0].ok ? validations[0].id : '';
    expect(watchedListRequestUrl(canonicalUrl, 'ay_accessories')).toBe(`${AYM_STORE_API}?per_page=100&category=protector`);
    expect(watchedListRequestUrl(canonicalUrl, 'ay_accessories', 2)).toBe(`${AYM_STORE_API}?per_page=100&category=protector&page=2`);
    expect(watchedListRequestUrl('https://ay-accessories.com/protector/', 'ay_accessories')).toBe(`${AYM_STORE_API}?per_page=100&category=protector`);

    const legacyShortcut = normalizeWatchedLinkUrl('https://ay-accessories.com/product-category/protector/');
    expect(legacyShortcut).toEqual({
      ok: true,
      url: 'https://ay-accessories.com/product-category/protector/',
      id: watchedLinkId('https://ay-accessories.com/product-category/protector/', 'ay_accessories'),
      label: 'Protector',
      siteKey: 'ay_accessories'
    });
    expect(legacyShortcut.ok && legacyShortcut.id).not.toBe(canonicalId);
  });

  it.each([
    ['https://www.noon.com/uae-en/airpods-pro-3-wireless-earbuds/N70212301V/p/', 'product link'],
    ['https://www.noon.com/uae-en/airpods-pro-3/N70212301V/p/', 'product link'],
    ['https://www.adidas.ae/en/adizero-adios-pro-4-shoes/JP6623.html', 'product link'],
    ['https://www.nike.ae/en/air-max-plus-mens-shoes/NKIX7920-001.html', 'product link'],
    ['https://www.amazon.ae/dp/B0HJB12K5S', 'product link'],
    ['https://www.amazon.com/dp/B0HJB12K5S', 'Only supported store links'],
    ['https://www.amazon.eg/deals', 'Only supported store links'],
    ['https://www.example.com/category', 'Only supported store links'],
    ['https://www.noon.com/uae-en/', 'from Noon UAE'],
    ['https://www.adidas.ae/en/account', 'from Adidas UAE'],
    ['https://www.zara.com/ae/en/search?section=WOMAN', 'from Zara UAE'],
    ['https://www.carrefouruae.com/mafuae/en/', 'from Carrefour UAE'],
    ['https://decathlon.ae/collections/hike-camp?sort_by=best-selling', "filters, sorting or pagination Qeemat can't reproduce"],
    ['https://ay-accessories.com/product-category/on-road/helmets/?min_price=50', "filters, sorting or pagination Qeemat can't reproduce"],
    ['https://ay-accessories.com/helmets/', 'from Al Yousuf Accessories'],
    ['https://ay-accessories.com/deals-under-199/', 'from Al Yousuf Accessories'],
    ['https://ay-accessories.com/on-road-safety-gear/', 'from Al Yousuf Accessories'],
    ['', 'Paste a store listing or search link first.']
  ])('rejects %s', (raw, message) => {
    expect(normalizeWatchedLinkUrl(raw)).toEqual({ ok: false, message: expect.stringContaining(message) });
  });

  it('explains unsupported AYM page types and unsupported listing filters without offering product tracking', () => {
    const result = normalizeWatchedLinkUrl('https://ay-accessories.com/faq/');

    expect(result).toEqual({
      ok: false,
      message: "That page isn't a category, brand, sale, search or other product listing Qeemat can watch. Paste a category, brand, sale, search or listing link from Al Yousuf Accessories — for example https://ay-accessories.com/product-category/on-road/helmets/."
    });
    expect(result.ok ? '' : result.message).not.toMatch(/product link/i);

    const filtered = normalizeWatchedLinkUrl('https://ay-accessories.com/product-category/on-road/helmets/?min_price=50');
    expect(filtered).toEqual({
      ok: false,
      message: "That listing link from Al Yousuf Accessories includes filters, sorting or pagination Qeemat can't reproduce. Paste a plain category, brand, sale, search or listing link — for example https://ay-accessories.com/product-category/on-road/helmets/."
    });
    expect(filtered.ok ? '' : filtered.message).not.toMatch(/product link/i);
  });
});

describe('watched-list parsing across store formats', () => {
  it('parses a generic HTML listing, search and explicit-empty page', () => {
    const adidas = linkFor('https://www.adidas.ae/en/men-shoes');
    const products = parseWatchedLinkHtml(readFixture('adidas-listing.html'), adidas, t10);
    expect(products).toHaveLength(6);
    expect(products[0]).toEqual(expect.objectContaining({
      id: 'adidas:JP6623',
      title: 'ADIZERO ADIOS PRO 4 SHOES',
      brand: 'Adidas',
      priceMinor: 129900,
      currency: 'AED',
      url: 'https://www.adidas.ae/en/adizero-adios-pro-4-shoes/JP6623.html'
    }));
    expect(products[0].firstSeenAt).toBeUndefined();

    const nikeSearch = linkFor('https://www.nike.ae/en/search?q=air+max');
    const matches = parseWatchedLinkHtml(readFixture('nike_uae-search.html'), nikeSearch, t10);
    expect(matches).toHaveLength(8);
    expect(matches[0]).toEqual(expect.objectContaining({ id: 'nike_uae:NKIX7920-001', title: 'nike air max plus', priceMinor: 109900 }));

    expect(parseWatchedLinkHtml('<html><body><p>No products found</p></body></html>', adidas, t10)).toEqual([]);
    expect(() => parseWatchedLinkHtml('<html><head><title>Just a moment...</title></head><body>cf</body></html>', adidas, t10))
      .toThrow('Adidas UAE showed a security challenge instead of the listing. Try again later.');
    expect(() => parseWatchedLinkHtml('<html><body><h1>Welcome</h1></body></html>', adidas, t10))
      .toThrow('Qeemat could not read products from this Adidas link. Try again later.');
  });

  it('reads rendered Sharaf DG grids and rejects a JS shell with a template hit area', () => {
    const sharaf = linkFor('https://uae.sharafdg.com/c/computing/laptops/');
    const products = parseWatchedLinkHtml(readFixture('sharaf_dg-category-laptops.html'), sharaf, t10);
    expect(products).toHaveLength(48);
    expect(products[0]).toEqual(expect.objectContaining({ id: 'sharaf_dg:S600972515--4057409', priceMinor: 129499 }));
    const shell = '<html><body><script type="text/html"><div id="hits"><a class="product-link" data-objectid="x"><h4 class="name">Template</h4><div class="price">AED 1</div></a><p>No results found</p></div></script><div id="hits"></div></body></html>';
    expect(() => parseWatchedLinkHtml(shell, sharaf, t10)).toThrow('Qeemat could not read products from this Sharaf DG link. Try again later.');
  });

  it('parses API listings and empty provider responses', () => {
    const ay = linkFor('https://ay-accessories.com/product-category/on-road/helmets/');
    const helmets = parseWatchedLinkHtml(readFixture('ay_accessories-helmets.json'), ay, t10);
    expect(helmets).toHaveLength(71);
    expect(helmets[0]).toEqual(expect.objectContaining({ id: 'ay_accessories:39549', title: 'AIROH J110 Slim Convertible Helmet', priceMinor: 107900, currency: 'AED' }));
    expect(parseWatchedLinkHtml('[]', ay, t10)).toEqual([]);

    const decathlon = linkFor('https://decathlon.ae/collections/hike-camp');
    const tents = parseWatchedLinkHtml(readFixture('decathlon_uae-hike-camp.json'), decathlon, t10);
    expect(tents).toHaveLength(100);
    expect(tents[0]).toEqual(expect.objectContaining({ id: 'decathlon_uae:8741597610174', priceMinor: 77000 }));
    expect(parseWatchedLinkHtml(JSON.stringify({ products: [] }), decathlon, t10)).toEqual([]);
  });

  it('parses AY storefront search through the WooCommerce search feed', () => {
    const search = linkFor('https://ay-accessories.com/?s=helmet&post_type=product');
    const products = parseWatchedLinkHtml(readFixture('ay_accessories-search-helmet.json'), search, t10);
    expect(products).toHaveLength(20);
    expect(products[0]).toEqual(expect.objectContaining({ id: 'ay_accessories:51860', title: 'UFO Defcon MTB Helmet', priceMinor: 31900 }));
  });

  it('parses Sephora flight products with their live /p/ product URLs', () => {
    const sephora = linkFor('https://www.sephora.me/ae-en/shop/makeup/C302');
    const products = parseWatchedLinkHtml(readFixture('sephora_uae-storefront-flight.html'), sephora, t10);
    expect(products).toHaveLength(4);
    expect(products[0]).toEqual(expect.objectContaining({
      id: 'sephora_uae:P1000215855',
      title: 'Blush Blush Glow Set',
      priceMinor: 17500,
      url: 'https://www.sephora.me/ae-en/p/blush-blush-glow-set/P1000215855'
    }));
  });
});

describe('watched-list checker across fetch modes', () => {
  it('falls back to the native WebView when an HTTP-first listing returns 403', async () => {
    globalThis.fetch = respondWith('<html><head><title>Access Denied</title></head></html>', false) as unknown as typeof fetch;
    mockWebView.mockResolvedValue(readFixture('adidas-listing.html'));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(watchedLink('https://www.adidas.ae/en/men-shoes'), {
      saveLink: async (link) => { saves.push(link); },
      now: () => t10,
      notifier: jest.fn().mockResolvedValue(true)
    });
    expect(result.ok).toBe(true);
    expect(mockWebView).toHaveBeenCalledWith('https://www.adidas.ae/en/men-shoes?start=0&sz=48');
    expect(mockWebView).toHaveBeenCalledWith('https://www.adidas.ae/en/men-shoes?start=48&sz=48');
    expect(saves[0].products).toHaveLength(6);
    expect(saves[0].products[0].firstSeenAt).toBe(t10);
  });

  it('retries in the WebView when HTTP returns an empty Sharaf JS shell', async () => {
    const shell = '<html><body><script type="text/html"><div id="hits"><p>No results found</p></div></script><div id="hits"></div></body></html>';
    globalThis.fetch = respondWith(shell) as unknown as typeof fetch;
    mockWebView.mockResolvedValue(readFixture('sharaf_dg-category-laptops.html'));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(watchedLink('https://uae.sharafdg.com/c/computing/laptops/'), {
      saveLink: async (link) => { saves.push(link); },
      now: () => t10,
      notifier: jest.fn().mockResolvedValue(true)
    });
    expect(result.ok).toBe(true);
    expect(mockWebView).toHaveBeenCalledWith('https://uae.sharafdg.com/c/computing/laptops/');
    expect(saves[0].products).toHaveLength(48);
    expect(saves[0].lastError).toBeUndefined();
  });

  it('retries a search link in the WebView when HTTP is challenged', async () => {
    globalThis.fetch = respondWith('<html><head><title>Access Denied</title></head></html>', false) as unknown as typeof fetch;
    mockWebView.mockResolvedValue(readFixture('nike_uae-search.html'));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(watchedLink('https://www.nike.ae/en/search?q=air+max'), {
      saveLink: async (link) => { saves.push(link); },
      now: () => t10,
      notifier: jest.fn().mockResolvedValue(true)
    });
    expect(result.ok).toBe(true);
    expect(mockWebView).toHaveBeenCalledWith('https://www.nike.ae/en/search?q=air+max');
    expect(saves[0].products).toHaveLength(8);
    expect(saves[0].products[0].title).toBe('nike air max plus');
  });

  it('fetches API listings from the resolved provider endpoint without the WebView', async () => {
    const fetchMock = respondWith(readFixture('ay_accessories-helmets.json'));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(watchedLink('https://ay-accessories.com/product-category/on-road/helmets/'), {
      saveLink: async (link) => { saves.push(link); },
      now: () => t10,
      notifier: jest.fn().mockResolvedValue(true)
    });
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&category=helmets', expect.objectContaining({ headers: expect.any(Object), signal: expect.any(Object) }));
    expect(mockWebView).not.toHaveBeenCalled();
    expect(saves[0].products).toHaveLength(71);
  });

  it('fetches a verified AYM landing-page list from its category feed and records the 8-product baseline', async () => {
    const body = readFixture('ay_accessories-protector.json');
    const fetchMock = jest.fn(async (url: RequestInfo | URL) => ({
      ok: true,
      status: 200,
      text: async () => String(url).includes('&page=2') ? '[]' : body
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const saves: WatchedLink[] = [];

    const result = await checkWatchedLink(watchedLink('https://ay-accessories.com/protector/'), {
      saveLink: async (link) => { saves.push(link); },
      now: () => t10,
      notifier: jest.fn().mockResolvedValue(true)
    });

    expect(result.ok).toBe(true);
    if (!result.ok) { throw new Error(result.message); }
    expect(result.firstCheck).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, `${AYM_STORE_API}?per_page=100&category=protector`, expect.objectContaining({ headers: expect.any(Object), signal: expect.any(Object) }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, `${AYM_STORE_API}?per_page=100&category=protector&page=2`, expect.objectContaining({ headers: expect.any(Object), signal: expect.any(Object) }));
    expect(mockWebView).not.toHaveBeenCalled();
    expect(saves[0]).toEqual(expect.objectContaining({
      url: 'https://ay-accessories.com/product-category/on-road/safety-gear/protector/',
      label: 'Safety Gear Protector',
      lastError: undefined
    }));
    expect(saves[0].products.map((product) => product.id)).toEqual([
      'ay_accessories:26808',
      'ay_accessories:24241',
      'ay_accessories:20189',
      'ay_accessories:20185',
      'ay_accessories:20182',
      'ay_accessories:19457',
      'ay_accessories:19442',
      'ay_accessories:19436'
    ]);
    expect(saves[0].products[0]).toMatchObject({
      title: 'ALPINESTARS Nucleon Kr-Celli Insertable Back Protector',
      priceMinor: 27600,
      currency: 'AED'
    });
    expect(saves[0].knownProductIds).toHaveLength(8);
    expect(saves[0].newProductIds).toEqual([]);
  });

  it('keeps the previous snapshot and reports a challenge when the WebView retry also fails', async () => {
    globalThis.fetch = respondWith('<html><head><title>Access Denied</title></head></html>', false) as unknown as typeof fetch;
    mockWebView.mockResolvedValue('<html><head><title>Just a moment...</title></head><body>cf</body></html>');
    const previous = watchedLink('https://www.adidas.ae/en/men-shoes', {
      lastCheckedAt: t09,
      lastSuccessAt: t09,
      knownProductIds: ['adidas:JP6623'],
      products: [{ id: 'adidas:JP6623', title: 'ADIZERO ADIOS PRO 4 SHOES', url: 'https://www.adidas.ae/en/adizero-adios-pro-4-shoes/JP6623.html', currency: 'AED', priceMinor: 129900, firstSeenAt: t09 }]
    });
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(previous, {
      saveLink: async (link) => { saves.push(link); },
      now: () => t10,
      notifier: jest.fn().mockResolvedValue(true)
    });
    expect(result.ok).toBe(false);
    if (result.ok) { throw new Error('expected a failed check'); }
    expect(result.message).toContain('security challenge');
    expect(saves[0]).toEqual(expect.objectContaining({
      lastSuccessAt: t09,
      lastCheckedAt: t10,
      knownProductIds: ['adidas:JP6623'],
      products: previous.products
    }));
  });
});
