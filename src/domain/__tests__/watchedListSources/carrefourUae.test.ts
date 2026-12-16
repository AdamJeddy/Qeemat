import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage, type SearchRequest } from '../../discoverySearch';
import carrefourUae from '../../watchedListSources/carrefourUae';

declare const require: (name: string) => any;
declare const __dirname: string;
const fs = require('fs');
const path = require('path');

const FIXTURE_DIR = path.resolve(__dirname, '..', 'fixtures', 'watchedLists');

function readFixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, name), 'utf8');
}

function splitUrl(url: string): { host: string; pathWithQuery: string } {
  const match = /^https:\/\/([^/]+)(\/[^?#]*)?(\?[^#]*)?$/.exec(url);
  if (!match) { throw new Error(`Unexpected URL: ${url}`); }
  return { host: match[1], pathWithQuery: `${match[2] ?? '/'}${match[3] ?? ''}` };
}

function queryKeys(url: string): string[] {
  const query = url.split('?')[1] ?? '';
  return query ? query.split('&').map((pair) => decodeURIComponent(pair.split('=')[0].replace(/\+/g, ' '))) : [];
}

const observedAt = '2026-12-16T16:00:00.000Z';
const listingRequest: DiscoveryCollection = {
  id: 'watched-fixture-carrefour-uae',
  siteKey: 'carrefour_uae',
  label: 'Watched list fixture',
  category: 'audio',
  provider: 'html',
  url: carrefourUae.exampleUrl
};
const searchRequest: SearchRequest = {
  id: 'watched-search-carrefour-uae',
  siteKey: 'carrefour_uae',
  label: 'Product search',
  category: 'general',
  provider: 'html',
  url: 'https://www.carrefouruae.com/mafuae/en/search?keyword=shoes'
};

describe('Carrefour UAE watched-list source', () => {
  it('registers the supported-site names and the HTTP-first HTML provider', () => {
    expect(carrefourUae).toMatchObject({
      siteKey: 'carrefour_uae',
      displayName: 'Carrefour UAE',
      shortName: 'Carrefour',
      notificationLabel: 'Carrefour',
      host: 'www.carrefouruae.com',
      provider: 'html',
      fetchMode: 'http_first'
    });
    expect(carrefourUae.placeholder).toBe('https://www.carrefouruae.com/mafuae/en/c/...');
  });

  it('ships four distinct example kinds with canonical, tracking-free URLs', () => {
    expect(carrefourUae.examples.map((example) => example.kind)).toEqual(['category', 'search', 'brand', 'filtered']);
    expect(new Set(carrefourUae.examples.map((example) => example.kind)).size).toBe(carrefourUae.examples.length);
    expect(carrefourUae.examples[0].url).toBe(carrefourUae.exampleUrl);

    for (const example of carrefourUae.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('www.carrefouruae.com');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=|queryid)/);
      expect(queryKeys(example.url)).toEqual([...queryKeys(example.url)].sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase())));
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/mafuae/en/search?keyword=shoes');
      } else {
        expect(carrefourUae.listingPath.test(pathWithQuery)).toBe(true);
        expect(carrefourUae.productPath.test(pathWithQuery)).toBe(false);
      }
    }
    expect(carrefourUae.examples.find((example) => example.kind === 'filtered')!.url).toContain("filter=brand_name%3A'JBL'");
  });

  it('accepts Carrefour category/brand listing routes and rejects search, product and account pages', () => {
    for (const pathWithQuery of [
      '/mafuae/en/c/NF1210300',
      '/mafuae/en/c/NF1210300/',
      '/mafuae/en/c/00005',
      '/mafuae/en/c/F1600000',
      '/mafuae/en/c/traditional-sweets',
      "/mafuae/en/c/NF1210300?filter=brand_name%3A'JBL'",
      '/mafuae/en/c/NF1210300?sortBy=price_asc',
      '/mafuae/en/c/NF1210300?currentPage=1'
    ]) {
      expect(carrefourUae.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/mafuae/en',
      '/mafuae/en/',
      '/mafuae/en/c/',
      '/mafuae/en/search?keyword=shoes',
      '/mafuae/ar/c/NF1210300',
      '/mafuae/en/helpcenter',
      '/mafuae/en/helpcenter/topics/214-delivery-and-returns?articleId=4260',
      '/mafuae/en/app/cart',
      '/mafuae/en/login',
      '/mafuae/en/true-wireless-earbuds/mcdodo-b05-series-wireless-earbuds-bluetooth-5-3-in-ear-headphones-with-mic-13mm-driver-21h-playtime-with-charging-case-ipx4-water-resistant-touch-control-usb-c-black-/p/6921002600415?offer=offer_1015117385&sellerId=17385&sid=DEFAULT',
      '/mafuae/en/n/c/clp_weekly-deals',
      '/seller/register/new?sc=DSR'
    ]) {
      expect(carrefourUae.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(carrefourUae.listingPath.test('https://www.carrefouruae.com/mafuae/en/c/NF1210300')).toBe(false);
  });

  it('matches real Carrefour product URL shapes only', () => {
    for (const pathWithQuery of [
      '/mafuae/en/true-wireless-earbuds/mcdodo-b05-series-wireless-earbuds-bluetooth-5-3-in-ear-headphones-with-mic-13mm-driver-21h-playtime-with-charging-case-ipx4-water-resistant-touch-control-usb-c-black-/p/6921002600415?offer=offer_1015117385&sellerId=17385&sid=DEFAULT',
      '/mafuae/en/chicken-leg/al-rawdah-chicken-drumstick-500g/p/12435',
      '/mafuae/en/chicken-leg/al-rawdah-chicken-drumstick-500g/p/12435?offer=offer_carrefour_&sellerId=0000&sid=SLOTTED'
    ]) {
      expect(carrefourUae.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/mafuae/en/c/NF1210300',
      '/mafuae/en/search?keyword=shoes',
      '/mafuae/en/foo/p/abc',
      '/mafuae/en/p/6921002600415',
      '/mafuae/ar/chicken-leg/al-rawdah-chicken-drumstick-500g/p/12435',
      '/mafuae/en/foo/p/6921002600415/extra',
      '/foo/p/6921002600415'
    ]) {
      expect(carrefourUae.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(carrefourUae.productPath.test('https://www.carrefouruae.com/mafuae/en/chicken-leg/al-rawdah-chicken-drumstick-500g/p/12435')).toBe(false);
  });

  it('parses real products and seller offers from the captured Headphones fixture', () => {
    const html = readFixture('carrefour_uae-category-headphones.html');
    const products = parseDiscoveryListing(html, listingRequest, observedAt);

    expect(products).toHaveLength(10);
    expect(products[0]).toMatchObject({
      id: 'carrefour_uae:6921002600415:17385:offer_1015117385:DEFAULT',
      siteKey: 'carrefour_uae',
      category: 'audio',
      title: 'Mcdodo B05 Series Wireless Earbuds, Bluetooth 5.3 In-Ear Headphones with Mic, 13mm Driver, 21H Playtime with Charging Case, IPX4 Water-Resistant, Touch Control, USB-C (Black)',
      brand: 'Mcdodo',
      priceMinor: 4100,
      currency: 'AED',
      availability: 'in_stock',
      observedAt
    });
    expect(products[0].url).toContain('/mafuae/en/true-wireless-earbuds/mcdodo-b05-series-wireless-earbuds-');
    expect(products[0].url).toContain('/p/6921002600415?offer=offer_1015117385&sellerId=17385&sid=DEFAULT');
    expect(new Set(products.map((product) => product.id)).size).toBe(10);

    for (const product of products) {
      const { host, pathWithQuery } = splitUrl(product.url);
      expect(host).toBe('www.carrefouruae.com');
      expect(carrefourUae.productPath.test(pathWithQuery)).toBe(true);
      expect(product.url).toMatch(/\/p\/\d+\?/);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.category).toBe('audio');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real products from the captured keyword=shoes search fixture through the search parser', () => {
    const html = readFixture('carrefour_uae-search-shoes.html');
    const listingProducts = parseDiscoveryListing(html, { ...searchRequest, category: 'general' }, observedAt);
    expect(listingProducts).toHaveLength(10);

    const page = parseSearchPage(html, searchRequest, 'shoes', observedAt);
    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(8);
    expect(page!.products[0]).toMatchObject({
      siteKey: 'carrefour_uae',
      title: 'Ellie Shoes Mens Platform Black Small',
      currency: 'AED',
      observedAt
    });
    for (const product of page!.products) {
      expect(carrefourUae.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(splitUrl(product.url).host).toBe('www.carrefouruae.com');
    }
  });
});
