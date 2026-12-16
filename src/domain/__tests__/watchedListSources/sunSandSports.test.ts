import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage, type SearchRequest } from '../../discoverySearch';
import sunSandSports from '../../watchedListSources/sunSandSports';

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
  id: 'watched-fixture-sun_sand_sports',
  siteKey: 'sun_sand_sports',
  label: 'Watched list fixture',
  category: 'general',
  provider: 'html',
  url: sunSandSports.exampleUrl
};

describe('Sun & Sand Sports UAE watched-list source', () => {
  it('registers the supported-site names and the HTTP-first HTML provider', () => {
    expect(sunSandSports).toMatchObject({
      siteKey: 'sun_sand_sports',
      displayName: 'Sun & Sand Sports UAE',
      shortName: 'Sun & Sand',
      notificationLabel: 'Sun & Sand',
      host: 'en-ae.sssports.com',
      provider: 'html',
      fetchMode: 'http_first'
    });
    expect(sunSandSports.placeholder).toBe('https://en-ae.sssports.com/...');
  });

  it('ships four distinct example kinds with exampleUrl first', () => {
    expect(sunSandSports.examples.length).toBeGreaterThanOrEqual(2);
    expect(sunSandSports.examples.length).toBeLessThanOrEqual(4);
    expect(sunSandSports.examples[0].url).toBe(sunSandSports.exampleUrl);
    expect(sunSandSports.examples.map((example) => example.kind)).toEqual(['category', 'sale', 'brand', 'search']);
    expect(new Set(sunSandSports.examples.map((example) => example.kind)).size).toBe(sunSandSports.examples.length);

    for (const example of sunSandSports.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('en-ae.sssports.com');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/search?q=shoes');
      } else {
        expect(sunSandSports.listingPath.test(pathWithQuery)).toBe(true);
        expect(sunSandSports.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts real Sun & Sand listing shapes and rejects products, account/help and search routes', () => {
    for (const pathWithQuery of [
      '/mens/shoes',
      '/mens/shoes/',
      '/sale-2',
      '/brands/nike',
      '/new-in',
      '/new-in/mens',
      '/sale/shoes/running-shoes?gs=3&pmin=0&pmax=299',
      '/collections/trends/offer/exclusives?pmin=0,00&prefn1=gender&prefv1=Men&gs=3',
      '/brands/sugarbear%C2%AE',
      '/health-and-nutrition',
      '/home-fitness',
      '/mens/accessories/bags-and-luggage/backpacks'
    ]) {
      expect(sunSandSports.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/sale.html',
      '/mens.html',
      '/sports-outlet-store.html',
      '/policy-privacy.html',
      '/account',
      '/cart',
      '/stores',
      '/track-order',
      '/search?q=shoes',
      '/on/demandware.store/Sites-UAE-Site/en_AE/Page-Show?cid=mens-sale',
      '/new-balance-530-shoes/NBMR530EMA-D.html'
    ]) {
      expect(sunSandSports.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(sunSandSports.listingPath.test('https://en-ae.sssports.com/mens/shoes')).toBe(false);
  });

  it('matches real Sun & Sand product URL shapes only', () => {
    for (const pathWithQuery of [
      '/new-balance-530-shoes/NBMR530EMA-D.html',
      '/asics-mens-gel-nimbus-28-running-shoes/AS1011C127-251.html',
      '/jordan-mens-air-jordan-11-retro-shoes/NKCT8012-900.html',
      '/nike-mens-24.7-shoes/NKIR0447-001.html',
      '/puma-mens-homura-og%2B-shoes/PM40912507.html',
      '/adidas-mens-manchester-united-26%2F27-away-authentic-football-jersey/ADKA6864.html',
      '/new-balance-530-shoes/NBMR530EMA-D.html?dwvar_example=1'
    ]) {
      expect(sunSandSports.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/mens/shoes',
      '/sale-2',
      '/brands/nike',
      '/mens.html',
      '/policy-privacy.html',
      '/search?q=shoes',
      '/on/demandware.store/Sites-UAE-Site/en_AE/Page-Show?cid=mens-sale',
      '/foo/bar.html',
      '/new-balance-530-shoes/NBMR530EMA-D.html/extra',
      '/product/NBMR530EMA-D'
    ]) {
      expect(sunSandSports.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(sunSandSports.productPath.test('https://en-ae.sssports.com/new-balance-530-shoes/NBMR530EMA-D.html')).toBe(false);
  });

  it('parses real products from the captured men\'s shoes listing fixture', () => {
    const html = readFixture('sun_sand_sports-listing.html');
    const products = parseDiscoveryListing(html, listingRequest, observedAt);

    expect(products).toHaveLength(8);
    expect(products[0]).toMatchObject({
      id: 'sun_sand_sports:NBMR530EMA-D',
      title: '530 shoes',
      brand: 'New Balance',
      priceMinor: 34900,
      currency: 'AED',
      siteKey: 'sun_sand_sports',
      url: 'https://en-ae.sssports.com/new-balance-530-shoes/NBMR530EMA-D.html'
    });
    expect(products.map((product) => product.id)).toEqual([
      'sun_sand_sports:NBMR530EMA-D',
      'sun_sand_sports:NBMR530KAD',
      'sun_sand_sports:AS1011C127-251',
      'sun_sand_sports:NKHM9862-001',
      'sun_sand_sports:NKCT8012-900',
      'sun_sand_sports:AS1011C144-001',
      'sun_sand_sports:NBU530KLA-D',
      'sun_sand_sports:NKCW2288-111'
    ]);
    expect(products.map((product) => product.priceMinor)).toEqual([34900, 31500, 49900, 29900, 109900, 49900, 39900, 64900]);

    for (const product of products) {
      expect(product.url.startsWith('https://en-ae.sssports.com/')).toBe(true);
      expect(sunSandSports.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real shoe search results with the shared search request config', () => {
    const html = readFixture('sun_sand_sports-search.html');
    const searchExample = sunSandSports.examples.find((example) => example.kind === 'search')!;
    const request: SearchRequest = { ...listingRequest, id: 'search-sun_sand_sports', label: 'Product search', url: searchExample.url };
    const page = parseSearchPage(html, request, 'shoes', observedAt);

    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(8);
    expect(page!.observedProducts).toBeUndefined();
    expect(page!.products[0]).toMatchObject({
      id: 'sun_sand_sports:NBMR530EMA-D',
      title: '530 shoes',
      brand: 'New Balance',
      priceMinor: 34900,
      currency: 'AED',
      url: 'https://en-ae.sssports.com/new-balance-530-shoes/NBMR530EMA-D.html'
    });
    for (const product of page!.products) {
      expect(product.title.toLowerCase()).toContain('shoe');
      expect(product.url.startsWith('https://en-ae.sssports.com/')).toBe(true);
      expect(sunSandSports.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
    }
  });
});
