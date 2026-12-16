import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage, type SearchRequest } from '../../discoverySearch';
import nike from '../../watchedListSources/nikeUae';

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

const observedAt = '2026-12-16T16:00:00.000Z';
const listingRequest: DiscoveryCollection = {
  id: 'watched-fixture-nike_uae',
  siteKey: 'nike_uae',
  label: 'Watched list fixture',
  category: 'general',
  provider: 'html',
  url: nike.exampleUrl
};

describe('Nike UAE watched-list source', () => {
  it('registers the supported-site names and the HTTP-first HTML provider', () => {
    expect(nike).toMatchObject({
      siteKey: 'nike_uae',
      displayName: 'Nike UAE',
      shortName: 'Nike',
      notificationLabel: 'Nike',
      host: 'www.nike.ae',
      provider: 'html',
      fetchMode: 'http_first'
    });
    expect(nike.placeholder).toBe('https://www.nike.ae/en/...');
  });

  it('ships four distinct example kinds with exampleUrl first', () => {
    expect(nike.examples.length).toBeGreaterThanOrEqual(2);
    expect(nike.examples.length).toBeLessThanOrEqual(4);
    expect(nike.examples[0].url).toBe(nike.exampleUrl);
    expect(nike.examples.map((example) => example.kind)).toEqual(['category', 'sale', 'brand', 'search']);
    expect(new Set(nike.examples.map((example) => example.kind)).size).toBe(nike.examples.length);

    for (const example of nike.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('www.nike.ae');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/en/search?q=air%20max');
        expect(decodeURIComponent(pathWithQuery.slice('/en/search?q='.length))).toBe('air max');
      } else {
        expect(nike.listingPath.test(pathWithQuery)).toBe(true);
        expect(nike.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts real Nike listing shapes and rejects products, account/help and search routes', () => {
    for (const pathWithQuery of [
      '/en/mens/shoes',
      '/en/mens/shoes/',
      '/en/sale/mens/shoes',
      '/en/brands/jordan',
      '/en/shoes?prefn1=nikeBrands&prefv1=acg',
      '/en/collections/24.7',
      '/en/collections/jordan/air-jordan-1',
      '/en/trends/new-season-2026',
      '/en/mens/clothing/tops-and-t-shirts/kits-and-jerseys',
      '/en/ramadan-collections?prefn1=gender&prefv1=MENS%7CUNISEX'
    ]) {
      expect(nike.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/en',
      '/en/account',
      '/en/cart',
      '/en/wishlist',
      '/en/login',
      '/en/stores?showMap=true&horizontalView=true&isForm=true',
      '/en/customer-support/',
      '/en/search?q=shoes',
      '/en/help-shipping-and-delivery/shipping-delivery-gs.html',
      '/en/payment-options.html',
      '/en/air-jordan-3-retro-mens-shoes/NKIX6986-047.html'
    ]) {
      expect(nike.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(nike.listingPath.test('https://www.nike.ae/en/mens/shoes')).toBe(false);
  });

  it('matches real Nike product URL shapes only', () => {
    for (const pathWithQuery of [
      '/en/air-jordan-3-retro-mens-shoes/NKIX6986-047.html',
      '/en/kobe-a.d.-protro-basketball-shoes/NKIO8233-002.html',
      '/en/sportswear-essentials---dxb-t-shirt/NKFZ5539KDXB-610.html',
      '/en/air-max-plus-mens-shoes/NK604133-050.html',
      '/en/acg-pegasus-trail-gore-tex-mens-waterproof-trail-running-shoes/NKIQ1084-005.html?cid=example'
    ]) {
      expect(nike.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/en/mens/shoes',
      '/en/sale/mens/shoes',
      '/en/brands/jordan',
      '/en/search?q=shoes',
      '/en/payment-options.html',
      '/en/help-shipping-and-delivery/shipping-delivery-gs.html',
      '/product/NKIX6986-047.html',
      '/en/air-jordan-3-retro-mens-shoes/NKIX6986.html'
    ]) {
      expect(nike.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(nike.productPath.test('https://www.nike.ae/en/air-jordan-3-retro-mens-shoes/NKIX6986-047.html')).toBe(false);
  });

  it('parses real products from the captured men\'s shoes listing fixture', () => {
    const html = readFixture('nike_uae-listing.html');
    const products = parseDiscoveryListing(html, listingRequest, observedAt);

    expect(products).toHaveLength(8);
    expect(products[0]).toMatchObject({
      id: 'nike_uae:NKIX6986-047',
      title: 'air jordan 3 retro',
      brand: 'jordan',
      priceMinor: 119900,
      currency: 'AED',
      siteKey: 'nike_uae',
      url: 'https://www.nike.ae/en/air-jordan-3-retro-mens-shoes/NKIX6986-047.html'
    });
    expect(products.map((product) => product.id)).toEqual([
      'nike_uae:NKIX6986-047',
      'nike_uae:NKIO8233-002',
      'nike_uae:NKHF7545-003',
      'nike_uae:NKCT8012-900',
      'nike_uae:NKIR0150-001',
      'nike_uae:NKHQ7978-001',
      'nike_uae:NKIZ9936-001',
      'nike_uae:NKIM5546-800'
    ]);

    for (const product of products) {
      expect(product.url.startsWith('https://www.nike.ae/en/')).toBe(true);
      expect(nike.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real air max search results with the shared search request config', () => {
    const html = readFixture('nike_uae-search.html');
    const searchExample = nike.examples.find((example) => example.kind === 'search')!;
    const request: SearchRequest = { ...listingRequest, id: 'search-nike_uae', label: 'Product search', url: searchExample.url };
    const page = parseSearchPage(html, request, 'air max', observedAt);

    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(8);
    expect(page!.products[0]).toMatchObject({
      id: 'nike_uae:NKIX7920-001',
      title: 'nike air max plus',
      brand: 'nike',
      priceMinor: 109900,
      currency: 'AED',
      url: 'https://www.nike.ae/en/air-max-plus-mens-shoes/NKIX7920-001.html'
    });
    for (const product of page!.products) {
      expect(product.title.toLowerCase()).toContain('air max');
      expect(product.url.startsWith('https://www.nike.ae/en/')).toBe(true);
      expect(nike.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
    }
  });
});
