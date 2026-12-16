import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage, type SearchRequest } from '../../discoverySearch';
import puma from '../../watchedListSources/pumaUae';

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
  id: 'watched-fixture-puma_uae',
  siteKey: 'puma_uae',
  label: 'Watched list fixture',
  category: 'general',
  provider: 'html',
  url: puma.exampleUrl
};

describe('PUMA UAE watched-list source', () => {
  it('registers the supported-site names and the HTTP-first HTML provider', () => {
    expect(puma).toMatchObject({
      siteKey: 'puma_uae',
      displayName: 'PUMA UAE',
      shortName: 'PUMA',
      notificationLabel: 'PUMA',
      host: 'ae.puma.com',
      provider: 'html',
      fetchMode: 'http_first'
    });
    expect(puma.placeholder).toBe('https://ae.puma.com/ae/en/...');
  });

  it('ships four distinct example kinds with exampleUrl first', () => {
    expect(puma.examples.length).toBeGreaterThanOrEqual(2);
    expect(puma.examples.length).toBeLessThanOrEqual(4);
    expect(puma.examples[0].url).toBe(puma.exampleUrl);
    expect(puma.examples.map((example) => example.kind)).toEqual(['category', 'sale', 'new_arrivals', 'search']);
    expect(new Set(puma.examples.map((example) => example.kind)).size).toBe(puma.examples.length);

    for (const example of puma.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('ae.puma.com');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/ae/en/search?q=shoes');
      } else {
        expect(puma.listingPath.test(pathWithQuery)).toBe(true);
        expect(puma.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts real PUMA listing shapes and rejects products, account/help and search routes', () => {
    for (const pathWithQuery of [
      '/ae/en/men/shoes',
      '/ae/en/men/shoes/',
      '/ae/en/sale/men',
      '/ae/en/men/new-arrivals',
      '/ae/en/sale-2',
      '/ae/en/kids/boys/shoes',
      '/ae/en/women/clothing/t-shirts-and-tops',
      '/ae/en/sports/football/neymar-jr.-collection',
      '/ae/en/sports/running/nitrotm?limit=16&refine=c_gender%3DMale&sort=best-matches',
      '/ae/en/sport/running/nitro?limit=16&refine=c_gender%3DFemale&sort=best-matches'
    ]) {
      expect(puma.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/ae/en',
      '/ae/en/',
      '/ae/en/account',
      '/ae/en/cart',
      '/ae/en/search?q=shoes',
      '/ae/en/help',
      '/ae/en/storefinder',
      '/ae/en/terms-of-sale.html',
      '/ae/en/delivery-and-payment.html',
      '/ae/en/pd/mb.06-safari-basketball-shoes-unisex/313670.html?color=01'
    ]) {
      expect(puma.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(puma.listingPath.test('https://ae.puma.com/ae/en/men/shoes')).toBe(false);
  });

  it('matches real PUMA product URL shapes only', () => {
    for (const pathWithQuery of [
      '/ae/en/pd/puma-x-247-by-represent-deviate-pure-nitrotm-road-running-shoes-men/315046.html',
      '/ae/en/pd/mb.06-safari-basketball-shoes-unisex/313670.html?color=01',
      '/ae/en/pd/scuderia-ferrari-speedcat-pro-vegas-boots-men/309601.html?color=01',
      '/ae/en/pd/agile-lite-training-shoes-unisex/313739.html?color=09'
    ]) {
      expect(puma.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/ae/en/men/shoes',
      '/ae/en/sale/men',
      '/ae/en/pd',
      '/ae/en/terms-of-sale.html',
      '/ae/en/help',
      '/ae/en/pd/mb.06-safari-basketball-shoes-unisex/12345.html',
      '/ae/en/pd/mb.06-safari-basketball-shoes-unisex/313670.html/extra',
      '/product/313670.html'
    ]) {
      expect(puma.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(puma.productPath.test('https://ae.puma.com/ae/en/pd/mb.06-safari-basketball-shoes-unisex/313670.html?color=01')).toBe(false);
  });

  it('parses real products from the captured men\'s shoes listing fixture', () => {
    const html = readFixture('puma_uae-listing.html');
    const products = parseDiscoveryListing(html, listingRequest, observedAt);

    expect(products).toHaveLength(8);
    expect(products[0]).toMatchObject({
      id: 'puma_uae:315046_01',
      title: 'PUMA x 247 BY REPRESENT Deviate Pure NITRO™ Road Running Shoes Men',
      brand: 'Puma',
      priceMinor: 69900,
      currency: 'AED',
      siteKey: 'puma_uae',
      url: 'https://ae.puma.com/ae/en/pd/puma-x-247-by-represent-deviate-pure-nitrotm-road-running-shoes-men/315046.html?color=01'
    });
    expect(products.map((product) => product.id)).toEqual([
      'puma_uae:315046_01',
      'puma_uae:313670_01',
      'puma_uae:309601_01',
      'puma_uae:309598_01',
      'puma_uae:313739_01',
      'puma_uae:313739_09',
      'puma_uae:109613_01',
      'puma_uae:109618_01'
    ]);
    expect(products[2].priceMinor).toBe(219900);
    expect(products[4].priceMinor).toBe(29900);

    for (const product of products) {
      expect(product.url.startsWith('https://ae.puma.com/ae/en/pd/')).toBe(true);
      expect(puma.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real shoe search results with the shared search request config', () => {
    const html = readFixture('puma_uae-search.html');
    const searchExample = puma.examples.find((example) => example.kind === 'search')!;
    const request: SearchRequest = { ...listingRequest, id: 'search-puma_uae', label: 'Product search', url: searchExample.url };
    const page = parseSearchPage(html, request, 'shoes', observedAt);

    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(11);
    expect(page!.observedProducts).toHaveLength(16);
    expect(page!.products[0]).toMatchObject({
      id: 'puma_uae:313739_01',
      title: 'Agile Lite Training Shoes Unisex',
      brand: 'Puma',
      priceMinor: 29900,
      currency: 'AED',
      url: 'https://ae.puma.com/ae/en/pd/agile-lite-training-shoes-unisex/313739.html?color=01'
    });
    for (const product of page!.products) {
      expect(product.title.toLowerCase()).toContain('shoe');
      expect(puma.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
    }
    for (const product of page!.observedProducts!) {
      expect(puma.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
    }
  });
});
