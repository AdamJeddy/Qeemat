import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import decathlonUae from '../../watchedListSources/decathlonUae';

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

function resolve(url: string): string {
  if (!decathlonUae.fetchUrl) { throw new Error('Decathlon fetchUrl is required'); }
  return decathlonUae.fetchUrl(url);
}

const observedAt = '2026-12-16T16:00:00.000Z';
const listingRequest: DiscoveryCollection = {
  id: 'watched-fixture-decathlon',
  siteKey: 'decathlon_uae',
  label: 'Watched list fixture',
  category: 'general',
  provider: 'shopify',
  url: 'https://decathlon.ae/collections/hike-camp'
};

describe('Decathlon UAE watched-list source', () => {
  it('registers the supported-site names and the Shopify API provider', () => {
    expect(decathlonUae).toMatchObject({
      siteKey: 'decathlon_uae',
      displayName: 'Decathlon UAE',
      shortName: 'Decathlon',
      notificationLabel: 'Decathlon',
      host: 'decathlon.ae',
      provider: 'shopify',
      fetchMode: 'api'
    });
    expect(decathlonUae.placeholder).toBe('https://decathlon.ae/collections/...');
    expect(typeof decathlonUae.fetchUrl).toBe('function');
  });

  it('ships diverse examples with exampleUrl first and only clean storefront URLs', () => {
    expect(decathlonUae.examples.length).toBeGreaterThanOrEqual(2);
    expect(decathlonUae.examples.length).toBeLessThanOrEqual(4);
    expect(decathlonUae.examples[0].url).toBe(decathlonUae.exampleUrl);
    expect(decathlonUae.examples.map((example) => example.kind)).toEqual(['category', 'category', 'brand', 'search']);
    expect(new Set(decathlonUae.examples.map((example) => example.kind)).size).toBe(3);

    for (const example of decathlonUae.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('decathlon.ae');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      expect(example.label.length).toBeGreaterThan(0);
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/search?type=product&q=shoes');
        // Search is an HTML page handled by the shared search path, not the Shopify feed.
        expect(decathlonUae.listingPath.test(pathWithQuery)).toBe(false);
      } else {
        expect(decathlonUae.listingPath.test(pathWithQuery)).toBe(true);
        expect(decathlonUae.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts only bare collection paths as listings', () => {
    for (const pathWithQuery of [
      '/collections/hike-camp',
      '/collections/hike-camp/',
      '/collections/all-sports',
      '/collections/men-footwear',
      '/collections/hiking-shoes-1',
      '/collections/nabaiji',
      '/collections/all'
    ]) {
      expect(decathlonUae.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/collections',
      '/collections/',
      '/collections/hike-camp/products',
      '/collections/hike-camp/products/instant-3-person-camping-tent-2-seconds-fresh-and-black',
      '/collections/hike-camp?sort_by=best-selling',
      '/collections/hike-camp?filter.v.price.gte=100',
      '/collections/hike-camp?filter.p.m.custom.activity=Hiking',
      '/collections/hike%20camp',
      '/products/instant-3-person-camping-tent-2-seconds-fresh-and-black',
      '/search?type=product&q=shoes',
      '/cart',
      '/account',
      '/account/login',
      '/pages/stores',
      '/blogs/news',
      '/products.json'
    ]) {
      expect(decathlonUae.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(decathlonUae.listingPath.test('https://decathlon.ae/collections/hike-camp')).toBe(false);
  });

  it('maps clean collection URLs to the real products.json endpoint', () => {
    expect(resolve('https://decathlon.ae/collections/hike-camp')).toBe('https://decathlon.ae/collections/hike-camp/products.json?limit=100');
    expect(resolve('https://decathlon.ae/collections/hike-camp/')).toBe('https://decathlon.ae/collections/hike-camp/products.json?limit=100');
    expect(resolve('https://decathlon.ae/collections/men-footwear')).toBe('https://decathlon.ae/collections/men-footwear/products.json?limit=100');
    expect(resolve('https://decathlon.ae/collections/nabaiji')).toBe('https://decathlon.ae/collections/nabaiji/products.json?limit=100');
    expect(resolve('https://www.decathlon.ae/collections/hiking-shoes-1')).toBe('https://decathlon.ae/collections/hiking-shoes-1/products.json?limit=100');

    for (const example of decathlonUae.examples) {
      if (example.kind === 'search') {
        expect(() => resolve(example.url)).toThrow(/Unsupported Decathlon UAE collection link/);
        continue;
      }
      const { pathWithQuery } = splitUrl(example.url);
      const requestUrl = resolve(example.url);
      expect(requestUrl).toBe(`https://decathlon.ae${pathWithQuery}/products.json?limit=100`);
      expect(requestUrl).toMatch(/^https:\/\/decathlon\.ae\/collections\/[a-z0-9-]+\/products\.json\?limit=100$/);
    }
  });

  it('refuses to fetch products.json for non-collection or query-bearing URLs', () => {
    for (const url of [
      'https://decathlon.ae/',
      'https://decathlon.ae/collections',
      'https://decathlon.ae/search?type=product&q=shoes',
      'https://decathlon.ae/collections/hike-camp?sort_by=best-selling',
      'https://decathlon.ae/collections/hike-camp?filter.v.price.gte=100',
      'https://decathlon.ae/products/instant-3-person-camping-tent-2-seconds-fresh-and-black',
      'https://decathlon.ae/collections/hike-camp/products/instant-3-person-camping-tent-2-seconds-fresh-and-black'
    ]) {
      expect(() => resolve(url)).toThrow(/Unsupported Decathlon UAE collection link/);
    }
  });

  it('matches real Decathlon product URL shapes only', () => {
    for (const pathWithQuery of [
      '/products/instant-3-person-camping-tent-2-seconds-fresh-and-black',
      '/products/adult-elasticated-water-shoes-aquashoes-120',
      '/products/15l-commuting-backpack-4-pockets',
      '/products/men-s-badminton-shoes-bs-sensation-530-black/'
    ]) {
      expect(decathlonUae.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/products',
      '/products/',
      '/collections/hike-camp',
      '/collections/hike-camp/products/instant-3-person-camping-tent-2-seconds-fresh-and-black',
      '/products/instant-3-person-camping-tent-2-seconds-fresh-and-black/reviews',
      '/search?type=product&q=shoes',
      '/cart',
      '/account'
    ]) {
      expect(decathlonUae.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(decathlonUae.productPath.test('https://decathlon.ae/products/instant-3-person-camping-tent-2-seconds-fresh-and-black')).toBe(false);
  });

  it('parses real products from the captured Hike & Camp products.json fixture', () => {
    const products = parseDiscoveryListing(readFixture('decathlon_uae-hike-camp.json'), listingRequest, observedAt);

    expect(products).toHaveLength(100);
    expect(products[0]).toMatchObject({
      id: 'decathlon_uae:8741597610174',
      siteKey: 'decathlon_uae',
      title: 'Instant 3-person camping tent, 2 Seconds Fresh & Black',
      brand: 'QUECHUA',
      url: 'https://decathlon.ae/products/instant-3-person-camping-tent-2-seconds-fresh-and-black',
      imageUrl: 'https://cdn.shopify.com/s/files/1/0468/8540/4839/files/pic_e32990c9-0113-432d-81f0-2948e38e78ff.jpg?v=1793228254',
      priceMinor: 77000,
      hasPriceRange: false,
      currency: 'AED',
      availability: 'in_stock',
      observedAt
    });
    expect(products.map((product) => product.id)).toHaveLength(new Set(products.map((product) => product.id)).size);
    expect(products.map((product) => product.brand)).toContain('SIMOND');
    expect(products.filter((product) => product.hasPriceRange)).toHaveLength(9);
    expect(products[99]).toMatchObject({
      id: 'decathlon_uae:8741589811390',
      title: 'Camping tent - MH100 - 4 person',
      priceMinor: 42500,
      availability: 'in_stock'
    });

    for (const product of products) {
      const { pathWithQuery } = splitUrl(product.url);
      expect(product.url.startsWith('https://decathlon.ae/products/')).toBe(true);
      expect(decathlonUae.productPath.test(pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.availability).toBe('in_stock');
      expect(product.observedAt).toBe(observedAt);
    }

    const socks = products.find((product) => product.id === 'decathlon_uae:8741575491774');
    expect(socks).toMatchObject({
      title: 'Adults’ high-rise hiking socks (2 pairs), Hike 100',
      brand: 'QUECHUA',
      priceMinor: 5500,
      hasPriceRange: true
    });
  });

  it('parses real products from the captured Men\'s Footwear fixture and keeps the lowest priced variant', () => {
    const request: DiscoveryCollection = { ...listingRequest, url: 'https://decathlon.ae/collections/men-footwear' };
    const products = parseDiscoveryListing(readFixture('decathlon_uae-men-footwear.json'), request, observedAt);

    expect(products).toHaveLength(24);
    expect(products[0]).toMatchObject({
      id: 'decathlon_uae:8741553176766',
      title: 'Adult water shoes, Aquashoes 120',
      brand: 'DECATHLON',
      url: 'https://decathlon.ae/products/adult-elasticated-water-shoes-aquashoes-120',
      priceMinor: 8500,
      hasPriceRange: false,
      currency: 'AED',
      availability: 'in_stock'
    });
    expect(products[1]).toMatchObject({
      id: 'decathlon_uae:8926265934014',
      title: 'Adult water shoes, Adjust Nava',
      brand: 'DECATHLON',
      priceMinor: 10500,
      hasPriceRange: true,
      availability: 'in_stock'
    });
    expect(products.filter((product) => product.hasPriceRange)).toHaveLength(1);

    for (const product of products) {
      expect(product.url.startsWith('https://decathlon.ae/products/')).toBe(true);
      expect(decathlonUae.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.observedAt).toBe(observedAt);
    }
  });
});
