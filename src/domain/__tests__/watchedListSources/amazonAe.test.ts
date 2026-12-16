import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage, type SearchRequest } from '../../discoverySearch';
import amazonAe from '../../watchedListSources/amazonAe';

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
  id: 'watched-fixture-amazon-ae',
  siteKey: 'amazon_ae',
  label: 'Watched list fixture',
  category: 'phones',
  provider: 'html',
  url: amazonAe.exampleUrl
};
const searchRequest: SearchRequest = {
  id: 'watched-search-amazon-ae',
  siteKey: 'amazon_ae',
  label: 'Product search',
  category: 'general',
  provider: 'html',
  url: 'https://www.amazon.ae/s?k=shoes'
};

describe('Amazon UAE watched-list source', () => {
  it('registers the supported-site names, the UAE-only host allowlist and HTTP-first HTML', () => {
    expect(amazonAe).toMatchObject({
      siteKey: 'amazon_ae',
      displayName: 'Amazon',
      shortName: 'Amazon',
      notificationLabel: 'Amazon',
      host: 'www.amazon.ae',
      hosts: ['amazon.ae'],
      provider: 'html',
      fetchMode: 'http_first'
    });
    // `hosts` is the watched-list allowlist: other Amazon regional domains
    // that product tracking supports must not be accepted for watched lists.
    expect([amazonAe.host, ...(amazonAe.hosts ?? [])].sort()).toEqual(['amazon.ae', 'www.amazon.ae']);
    expect(amazonAe.placeholder).toBe('https://www.amazon.ae/s?...');
  });

  it('ships four distinct example kinds with canonical, tracking-free URLs', () => {
    expect(amazonAe.examples.map((example) => example.kind)).toEqual(['category', 'search', 'sale', 'new_arrivals']);
    expect(new Set(amazonAe.examples.map((example) => example.kind)).size).toBe(amazonAe.examples.length);
    expect(amazonAe.examples[0].url).toBe(amazonAe.exampleUrl);

    for (const example of amazonAe.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('www.amazon.ae');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|ref_=|origin=|qid=|sr=)/);
      expect(queryKeys(example.url)).toEqual([...queryKeys(example.url)].sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase())));
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/s?k=shoes');
        expect(amazonAe.listingPath.test(pathWithQuery)).toBe(false);
      } else {
        expect(amazonAe.listingPath.test(pathWithQuery)).toBe(true);
        expect(amazonAe.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts browse-node result pages and Deals, but rejects search, product and account pages', () => {
    for (const pathWithQuery of [
      '/s?fs=true&rh=n%3A15415001031',
      '/s?rh=n%3A15415001031&fs=true',
      '/s?fs=true&rh=n%3A206848282031',
      '/s?i=electronics&rh=n%3A15415001031%2Cp_36%3A160000-280000',
      '/s?node=15415001031',
      '/deals',
      '/deals/',
      '/deals?deals-widget=abc'
    ]) {
      expect(amazonAe.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/s',
      '/s?k=shoes',
      '/s?adv=shoes',
      '/dp/B0HJB12K5S',
      '/Apple-iPhone-18-Pro-Max-256-GB-Burgundy/dp/B0HJB12K5S',
      '/gp/product/B0HJB12K5S',
      '/gp/cart/view.html',
      '/gp/help/customer/display.html',
      '/ap/signin',
      '/b?node=15415001031'
    ]) {
      expect(amazonAe.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(amazonAe.listingPath.test('https://www.amazon.ae/deals')).toBe(false);
  });

  it('matches real Amazon.ae product URL shapes only', () => {
    for (const pathWithQuery of [
      '/dp/B0HJB12K5S',
      '/dp/B0HJB12K5S/',
      '/Apple-iPhone-18-Pro-Max-256-GB-Burgundy/dp/B0HJB12K5S',
      '/gp/product/B0HJB12K5S',
      '/dp/B0HJB12K5S?th=1&psc=1'
    ]) {
      expect(amazonAe.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/deals',
      '/s?k=shoes',
      '/dp/B0HJB12K',
      '/dp/B0HJB12K5S/extra',
      '/Product/B0HJB12K5S',
      '/gp/product/B0HJB12K5S/reviews',
      '/gp/cart/view.html'
    ]) {
      expect(amazonAe.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(amazonAe.productPath.test('https://www.amazon.ae/dp/B0HJB12K5S')).toBe(false);
  });

  it('parses organic products from the captured Mobile Phones fixture', () => {
    const html = readFixture('amazon_ae-category-mobile-phones.html');
    const products = parseDiscoveryListing(html, listingRequest, observedAt);

    // Eight organic cards; one card lacks a body price in the captured markup,
    // so the existing parser truthfully skips it.
    expect(products).toHaveLength(7);
    expect(products[0]).toMatchObject({
      id: 'amazon_ae:B0HJB12K5S',
      siteKey: 'amazon_ae',
      category: 'phones',
      title: 'Apple iPhone 18 Pro Max 256 GB: – Burgundy',
      brand: 'Other brands',
      priceMinor: 529900,
      currency: 'AED',
      url: 'https://www.amazon.ae/dp/B0HJB12K5S',
      observedAt
    });
    expect(products[0].title).not.toContain('Sponsored Ad');

    for (const product of products) {
      const { host, pathWithQuery } = splitUrl(product.url);
      expect(host).toBe('www.amazon.ae');
      expect(amazonAe.productPath.test(pathWithQuery)).toBe(true);
      expect(product.title).not.toContain('Sponsored Ad');
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.category).toBe('phones');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real carousel products from the captured Deals fixture', () => {
    const html = readFixture('amazon_ae-deals.html');
    const products = parseDiscoveryListing(html, { ...listingRequest, id: 'watched-fixture-amazon-deals', category: 'general', url: 'https://www.amazon.ae/deals' }, observedAt);

    expect(products).toHaveLength(8);
    expect(products[0]).toMatchObject({
      id: 'amazon_ae:B0DY2PB7RB',
      siteKey: 'amazon_ae',
      url: 'https://www.amazon.ae/dp/B0DY2PB7RB',
      priceMinor: 124100,
      currency: 'AED',
      observedAt
    });
    expect(products[0].title).toContain('WHOOP 5.0/MG');
    for (const product of products) {
      expect(amazonAe.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
    }
  });

  it('parses real organic products from the captured k=shoes search fixture through the search parser', () => {
    const html = readFixture('amazon_ae-search-shoes.html');
    const listingProducts = parseDiscoveryListing(html, { ...searchRequest, category: 'general' }, observedAt);
    expect(listingProducts).toHaveLength(8);
    expect(listingProducts.every((product) => !product.title.includes('Sponsored Ad'))).toBe(true);

    const page = parseSearchPage(html, searchRequest, 'shoes', observedAt);
    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(8);
    expect(page!.products[0]).toMatchObject({
      siteKey: 'amazon_ae',
      title: '574 Unisex Shoes',
      currency: 'AED',
      observedAt
    });
    expect(page!.products.some((product) => product.title.includes('Houston Sports Shoes'))).toBe(true);
    for (const product of page!.products) {
      expect(amazonAe.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
    }
  });
});
