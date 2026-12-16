import type { DiscoveryCollection } from '../../discovery';
import { buildSearchRequests, parseSearchPage, type SearchRequest } from '../../discoverySearch';
import { parseDiscoveryListing } from '../../discoveryListings';
import sephora from '../../watchedListSources/sephoraUae';

declare const require: (name: string) => any;
declare const __dirname: string;
const fs = require('fs');
const path = require('path');

const FIXTURE_DIR = path.resolve(__dirname, '..', 'fixtures', 'watchedLists');

function readFixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, name), 'utf8');
}

function splitUrl(url: string): { host: string; pathname: string; pathWithQuery: string } {
  const match = /^https:\/\/([^/]+)(\/[^?#]*)?(\?[^#]*)?$/.exec(url);
  if (!match) { throw new Error(`Unexpected URL: ${url}`); }
  const pathname = match[2] ?? '/';
  return { host: match[1], pathname, pathWithQuery: `${pathname}${match[3] ?? ''}` };
}

function queryParam(url: string, name: string): string | undefined {
  const match = new RegExp(`[?&]${name}=([^&#]*)`).exec(url);
  return match ? decodeURIComponent(match[1].replace(/\+/g, ' ')) : undefined;
}

const observedAt = '2026-12-16T12:00:00.000Z';
const listingRequest: DiscoveryCollection = {
  id: 'watched-fixture-sephora-makeup',
  siteKey: 'sephora_uae',
  label: 'Watched list fixture',
  category: 'makeup',
  provider: 'html',
  url: 'https://www.sephora.me/ae-en/shop/makeup/C302'
};

describe('Sephora UAE watched-list source', () => {
  it('registers the supported-site names, canonical host and WebView-first HTML provider', () => {
    expect(sephora).toMatchObject({
      siteKey: 'sephora_uae',
      displayName: 'Sephora UAE',
      shortName: 'Sephora',
      notificationLabel: 'Sephora',
      host: 'www.sephora.me',
      provider: 'html',
      fetchMode: 'webview_first'
    });
    expect(sephora.placeholder).toBe('https://www.sephora.me/ae-en/shop/...');
  });

  it('ships four example kinds with exampleUrl first', () => {
    expect(sephora.examples).toHaveLength(4);
    expect(sephora.examples[0].url).toBe(sephora.exampleUrl);
    expect(sephora.examples.map((example) => example.kind)).toEqual(['category', 'new_arrivals', 'brand', 'search']);
    expect(sephora.examples.map((example) => example.url)).toEqual([
      'https://www.sephora.me/ae-en/shop/makeup/C302',
      'https://www.sephora.me/ae-en/shop/hair/new-arrivals/shop-new-hair',
      'https://www.sephora.me/ae-en/shop/makeup/by-brands/fenty-beauty/brands-fenty',
      'https://www.sephora.me/ae-en/search?q=perfume'
    ]);

    for (const example of sephora.examples) {
      const { host, pathname, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('www.sephora.me');
      expect(example.url.startsWith('https://')).toBe(true);
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      if (example.kind === 'search') {
        expect(pathname).toBe('/ae-en/search');
        expect(queryParam(example.url, 'q')).toBe('perfume');
        expect(sephora.listingPath.test(pathWithQuery)).toBe(false);
        expect(sephora.productPath.test(pathname)).toBe(false);
      } else {
        expect(sephora.listingPath.test(pathWithQuery)).toBe(true);
        expect(sephora.productPath.test(pathname)).toBe(false);
      }
    }
  });

  it('keeps the search example aligned with the shared Sephora search request', () => {
    const searchExample = sephora.examples.find((example) => example.kind === 'search')!;
    const request = buildSearchRequests('perfume').find((entry) => entry.siteKey === 'sephora_uae');
    expect(request?.url).toBe(searchExample.url);
  });

  it('accepts real Sephora listing shapes including category, bestseller, new-in and brand pages', () => {
    for (const pathWithQuery of [
      '/ae-en/shop/makeup/C302',
      '/ae-en/shop/hair/new-arrivals/shop-new-hair',
      '/ae-en/shop/makeup/by-brands/fenty-beauty/brands-fenty',
      '/ae-en/shop/bestsellers/bestsellers',
      '/ae-en/shop/sephora-collection/new-arrivals/sc-newarrivals',
      '/ae-en/shop/makeup/bestsellers/shop-bestsellers-makeup',
      '/ae-en/shop/bath-body/body-care/d%C3%A9odorant/C429',
      '/ae-en/shop/makeup/C302?sort=best-sellers'
    ]) {
      expect(sephora.listingPath.test(pathWithQuery)).toBe(true);
    }
  });

  it('rejects home, basket, account, search, brand-landing and product routes', () => {
    for (const pathWithQuery of [
      '/',
      '/ae-en',
      '/ae-en/',
      '/ae-en/shop/',
      '/ae-en/basket',
      '/ae-en/account',
      '/ae-en/help',
      '/ae-en/search?q=perfume',
      '/ae-en/brands/kayali/KAYAL',
      '/ae-en/p/blush-blush-glow-set/P1000215855',
      '/ae-en/blush-blush-glow-set/P1000215855',
      '/ae/en/shop/makeup/C302'
    ]) {
      expect(sephora.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(sephora.listingPath.test('https://www.sephora.me/ae-en/shop/makeup/C302')).toBe(false);
  });

  it('matches both canonical and flight-payload Sephora product URL shapes only', () => {
    for (const pathname of [
      '/ae-en/p/blush-blush-glow-set/P1000215855',
      '/ae-en/p/earth-eau-de-parfum/P10043114',
      '/ae-en/p/loewe-7-anonimo-eau-de-parfum/P10014220',
      '/ae-en/p/airwrap-co-anda2x-multi-styler-and-dryer/P10065110',
      '/ae-en/blush-blush-glow-set/P1000215855'
    ]) {
      expect(sephora.productPath.test(pathname)).toBe(true);
    }

    for (const pathname of [
      '/',
      '/ae-en',
      '/ae-en/',
      '/ae-en/shop/makeup/C302',
      '/ae-en/search',
      '/ae-en/basket',
      '/ae-en/p/blush-blush-glow-set',
      '/ae-en/P1000215855',
      '/ae-en/p/blush-blush-glow-set/P1000abc',
      '/ae/en/p/blush-blush-glow-set/P1000215855'
    ]) {
      expect(sephora.productPath.test(pathname)).toBe(false);
    }
    expect(sephora.productPath.test('https://www.sephora.me/ae-en/p/blush-blush-glow-set/P1000215855')).toBe(false);
  });

  it('parses real products from the captured Sephora product-flight fixture', () => {
    const products = parseDiscoveryListing(readFixture('sephora_uae-storefront-flight.html'), listingRequest, observedAt);

    expect(products.map((product) => product.title)).toEqual([
      'Blush Blush Glow Set',
      'Shiny Lip Duo',
      'Good Girl Blush Eau de Parfum Gift Set',
      'Bespoke Brightening Holiday Kit'
    ]);
    expect(products[0]).toMatchObject({
      id: 'sephora_uae:P1000215855',
      title: 'Blush Blush Glow Set',
      brand: 'Sephora Collection',
      priceMinor: 17500,
      currency: 'AED',
      siteKey: 'sephora_uae'
    });
    // The shared flight parser currently builds `/ae-en/<slug>/P<id>` from
    // `c_productSlug`; the storefront's canonical href is `/ae-en/p/<slug>/P<id>`.
    // Both shapes are accepted here so a shared-parser canonicalisation fix does
    // not break this fixture test (see the report for the suggested fix).
    expect(products[0].url).toMatch(/^https:\/\/www\.sephora\.me\/ae-en\/(?:p\/)?blush-blush-glow-set\/P1000215855$/);
    expect(products[1]).toMatchObject({ brand: 'M.A.C', priceMinor: 16300 });
    expect(products[2]).toMatchObject({ brand: 'Carolina Herrera', priceMinor: 70000 });
    expect(products[3]).toMatchObject({ brand: 'Drunk Elephant', priceMinor: 45000 });

    for (const product of products) {
      const { host, pathname } = splitUrl(product.url);
      expect(host).toBe('www.sephora.me');
      expect(sephora.productPath.test(pathname)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real perfume search results with the shared search request config', () => {
    const searchExample = sephora.examples.find((example) => example.kind === 'search')!;
    const request: SearchRequest = { ...listingRequest, id: 'search-sephora_uae', label: 'Product search', category: 'general', url: searchExample.url };
    const page = parseSearchPage(readFixture('sephora_uae-search-perfume.html'), request, 'perfume', observedAt);

    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(6);
    expect(page!.products[0]).toMatchObject({
      id: 'sephora_uae:P10043114',
      title: 'Earth Eau De Parfum',
      priceMinor: 76000,
      currency: 'AED',
      siteKey: 'sephora_uae',
      url: 'https://www.sephora.me/ae-en/p/earth-eau-de-parfum/P10043114'
    });
    for (const product of page!.products) {
      expect(product.title).toMatch(/parfum|perfume/i);
      expect(product.url.startsWith('https://www.sephora.me/ae-en/p/')).toBe(true);
      expect(sephora.productPath.test(splitUrl(product.url).pathname)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
    }
  });
});
