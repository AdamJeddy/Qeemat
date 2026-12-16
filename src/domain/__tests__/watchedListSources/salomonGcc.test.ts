import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import salomonGcc from '../../watchedListSources/salomonGcc';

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
  if (!salomonGcc.fetchUrl) { throw new Error('Salomon fetchUrl is required'); }
  return salomonGcc.fetchUrl(url);
}

const observedAt = '2026-12-16T16:00:00.000Z';
const listingRequest: DiscoveryCollection = {
  id: 'watched-fixture-salomon',
  siteKey: 'salomon_gcc',
  label: 'Watched list fixture',
  category: 'general',
  provider: 'shopify',
  url: 'https://salomongcc.com/collections/salomon-shoes'
};

describe('Salomon GCC watched-list source', () => {
  it('registers the supported-site names and the Shopify API provider', () => {
    expect(salomonGcc).toMatchObject({
      siteKey: 'salomon_gcc',
      displayName: 'Salomon GCC',
      shortName: 'Salomon',
      notificationLabel: 'Salomon',
      host: 'salomongcc.com',
      provider: 'shopify',
      fetchMode: 'api'
    });
    expect(salomonGcc.placeholder).toBe('https://salomongcc.com/collections/...');
    expect(typeof salomonGcc.fetchUrl).toBe('function');
  });

  it('ships four distinct example kinds with exampleUrl first and only clean storefront URLs', () => {
    expect(salomonGcc.examples.length).toBeGreaterThanOrEqual(2);
    expect(salomonGcc.examples.length).toBeLessThanOrEqual(4);
    expect(salomonGcc.examples[0].url).toBe(salomonGcc.exampleUrl);
    expect(salomonGcc.examples.map((example) => example.kind)).toEqual(['category', 'sale', 'new_arrivals', 'search']);
    expect(new Set(salomonGcc.examples.map((example) => example.kind)).size).toBe(4);

    for (const example of salomonGcc.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('salomongcc.com');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      expect(example.label.length).toBeGreaterThan(0);
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/search?type=product&q=shoes');
        // Search is an HTML page handled by the shared search path, not the Shopify feed.
        expect(salomonGcc.listingPath.test(pathWithQuery)).toBe(false);
      } else {
        expect(salomonGcc.listingPath.test(pathWithQuery)).toBe(true);
        expect(salomonGcc.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts only bare collection paths as listings', () => {
    for (const pathWithQuery of [
      '/collections/salomon-shoes',
      '/collections/salomon-shoes/',
      '/collections/sale',
      '/collections/newest-products',
      '/collections/salomon-apparel',
      '/collections/bags-packs',
      '/collections/xt-range',
      '/collections/all'
    ]) {
      expect(salomonGcc.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/collections',
      '/collections/',
      '/collections/salomon-shoes?sort_by=best-selling',
      '/collections/salomon-shoes?filter.v.price.gte=500',
      '/collections/salomon-shoes?filter.p.m.custom.gender=Men',
      '/collections/salomon-shoes/products',
      '/collections/salomon-shoes/products/salomon-xt-6-sportstyle-shoes-l41252900',
      '/products/salomon-xt-6-sportstyle-shoes-l41252900',
      '/search?type=product&q=shoes',
      '/cart',
      '/account',
      '/account/login',
      '/pages/contact',
      '/blogs/news',
      '/products.json'
    ]) {
      expect(salomonGcc.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(salomonGcc.listingPath.test('https://salomongcc.com/collections/salomon-shoes')).toBe(false);
  });

  it('maps clean collection URLs to the real products.json endpoint', () => {
    expect(resolve('https://salomongcc.com/collections/salomon-shoes')).toBe('https://salomongcc.com/collections/salomon-shoes/products.json?limit=100');
    expect(resolve('https://salomongcc.com/collections/salomon-shoes/')).toBe('https://salomongcc.com/collections/salomon-shoes/products.json?limit=100');
    expect(resolve('https://salomongcc.com/collections/sale')).toBe('https://salomongcc.com/collections/sale/products.json?limit=100');
    expect(resolve('https://salomongcc.com/collections/newest-products')).toBe('https://salomongcc.com/collections/newest-products/products.json?limit=100');
    expect(resolve('https://www.salomongcc.com/collections/xt-range')).toBe('https://salomongcc.com/collections/xt-range/products.json?limit=100');

    for (const example of salomonGcc.examples) {
      if (example.kind === 'search') {
        expect(() => resolve(example.url)).toThrow(/Unsupported Salomon GCC collection link/);
        continue;
      }
      const { pathWithQuery } = splitUrl(example.url);
      const requestUrl = resolve(example.url);
      expect(requestUrl).toBe(`https://salomongcc.com${pathWithQuery}/products.json?limit=100`);
      expect(requestUrl).toMatch(/^https:\/\/salomongcc\.com\/collections\/[a-z0-9-]+\/products\.json\?limit=100$/);
    }
  });

  it('refuses to fetch products.json for non-collection or query-bearing URLs', () => {
    for (const url of [
      'https://salomongcc.com/',
      'https://salomongcc.com/collections',
      'https://salomongcc.com/search?type=product&q=shoes',
      'https://salomongcc.com/collections/salomon-shoes?sort_by=best-selling',
      'https://salomongcc.com/collections/salomon-shoes?filter.v.price.gte=500',
      'https://salomongcc.com/products/salomon-xt-6-sportstyle-shoes-l41252900',
      'https://salomongcc.com/collections/salomon-shoes/products/salomon-xt-6-sportstyle-shoes-l41252900'
    ]) {
      expect(() => resolve(url)).toThrow(/Unsupported Salomon GCC collection link/);
    }
  });

  it('matches real Salomon product URL shapes only', () => {
    for (const pathWithQuery of [
      '/products/salomon-sense-aero-graphic-lc2694400',
      '/products/salomon-acs-large-lc3051900',
      '/products/salomon-xt-6-sportstyle-shoes-l41252900',
      '/products/salomon-xt-6-sportstyle-shoes-l41252900/'
    ]) {
      expect(salomonGcc.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/products',
      '/products/',
      '/collections/salomon-shoes',
      '/collections/salomon-shoes/products/salomon-xt-6-sportstyle-shoes-l41252900',
      '/products/salomon-xt-6-sportstyle-shoes-l41252900/reviews',
      '/search?type=product&q=shoes',
      '/cart',
      '/account'
    ]) {
      expect(salomonGcc.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(salomonGcc.productPath.test('https://salomongcc.com/products/salomon-xt-6-sportstyle-shoes-l41252900')).toBe(false);
  });

  it('parses real products from the captured Apparel products.json fixture', () => {
    const request: DiscoveryCollection = { ...listingRequest, url: 'https://salomongcc.com/collections/salomon-apparel' };
    const products = parseDiscoveryListing(readFixture('salomon_gcc-apparel.json'), request, observedAt);

    expect(products).toHaveLength(100);
    expect(products[0]).toMatchObject({
      id: 'salomon_gcc:9138825560320',
      siteKey: 'salomon_gcc',
      title: 'SENSE AERO GRAPHIC',
      brand: 'SALOMON',
      url: 'https://salomongcc.com/products/salomon-sense-aero-graphic-lc2694400',
      imageUrl: 'https://cdn.shopify.com/s/files/1/0679/6712/3712/files/LC2694400_1.png?v=1753946114',
      priceMinor: 24500,
      hasPriceRange: false,
      currency: 'AED',
      availability: 'in_stock',
      observedAt
    });
    expect(products[1]).toMatchObject({
      id: 'salomon_gcc:9030950682880',
      title: 'CROSS 5" NO LINER',
      priceMinor: 17500,
      brand: 'SALOMON'
    });
    expect(products[99]).toMatchObject({
      id: 'salomon_gcc:9336320459008',
      title: 'S/LAB SALOMON ULTRA SEAMLESS',
      priceMinor: 69500
    });
    expect(products.map((product) => product.id)).toHaveLength(new Set(products.map((product) => product.id)).size);

    for (const product of products) {
      expect(product.url.startsWith('https://salomongcc.com/products/')).toBe(true);
      expect(salomonGcc.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.brand).toBe('SALOMON');
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.availability).toBe('in_stock');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real products from the captured Bags & Packs products.json fixture', () => {
    const request: DiscoveryCollection = { ...listingRequest, url: 'https://salomongcc.com/collections/bags-packs' };
    const products = parseDiscoveryListing(readFixture('salomon_gcc-bags-packs.json'), request, observedAt);

    expect(products).toHaveLength(60);
    expect(products[0]).toMatchObject({
      id: 'salomon_gcc:10204467724544',
      title: 'ACS LARGE',
      brand: 'SALOMON',
      url: 'https://salomongcc.com/products/salomon-acs-large-lc3051900',
      priceMinor: 19500,
      currency: 'AED',
      availability: 'in_stock'
    });
    expect(products[2]).toMatchObject({ id: 'salomon_gcc:10204467626240', title: 'GRAVEL SKIN 2', priceMinor: 85000 });
    expect(products[59]).toMatchObject({ id: 'salomon_gcc:9122344108288', title: 'CROSS SEASON BOTTLE', priceMinor: 22700 });

    for (const product of products) {
      expect(product.url.startsWith('https://salomongcc.com/products/')).toBe(true);
      expect(salomonGcc.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.observedAt).toBe(observedAt);
    }
  });
});
