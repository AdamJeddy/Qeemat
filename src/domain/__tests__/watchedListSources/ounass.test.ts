// @ts-nocheck -- Jest environment: reads trimmed HTML fixtures with Node fs/path.
import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage } from '../../discoverySearch';
import { getSiteByKey } from '../../sites';
import source from '../../watchedListSources/ounass';

const fs = require('fs');
const path = require('path');

const observedAt = '2026-12-16T12:00:00.000Z';
const FIXTURES = path.resolve(__dirname, '..', 'fixtures', 'watchedLists');
const fixture = (name: string) => fs.readFileSync(path.resolve(FIXTURES, name), 'utf8');
const withoutComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');
const collectionFor = (url: string): DiscoveryCollection => ({
  id: 'watched-test',
  label: 'Watched test',
  category: 'general',
  siteKey: source.siteKey,
  url,
  provider: 'html'
});
const searchExample = () => source.examples.find((entry) => entry.kind === 'search');
const searchRequest = () => ({
  id: `search-${source.siteKey}`,
  label: 'Product search',
  category: 'general',
  siteKey: source.siteKey,
  provider: 'html',
  url: searchExample().url
});
const TRACKING_PARAMS = new Set([
  'origin', 'queryid', 'gclid', 'fbclid', 'msclkid', '_gl', 'igshid', 'ref', 'referrer',
  'srsltid', 'yclid', 'mc_cid', 'mc_eid', '_hsenc', '_hsmi', 'spm', 'sc_uid'
]);
const encodeQueryPart = (value: string) => encodeURIComponent(value).replace(/%20/g, '+');
function canonical(exampleUrl: string) {
  const parsed = new URL(exampleUrl);
  const params = [...parsed.searchParams.entries()]
    .sort(([left], [right]) => left.toLowerCase().localeCompare(right.toLowerCase()));
  const search = params
    .map(([key, value]) => `${encodeQueryPart(key)}=${encodeQueryPart(value)}`)
    .join('&');
  return { parsed, pathAndSearch: `${parsed.pathname}${search ? `?${search}` : ''}` };
}

describe('Ounass UAE watched-list source', () => {
  it('publishes canonical examples for category, new-in, sale and search links', () => {
    const site = getSiteByKey('ounass');
    expect(source.siteKey).toBe('ounass');
    expect(source.displayName).toBe(site.displayName);
    expect(source.shortName).toBe(site.shortName);
    expect(source.notificationLabel).toBe(site.shortName);
    expect(site.hostnames).toContain(source.host);
    expect(source.provider).toBe('html');
    expect(source.fetchMode).toBe('http_first');
    expect(source.placeholder.startsWith(`https://${source.host}/`)).toBe(true);
    expect(source.examples.length).toBeGreaterThanOrEqual(2);
    expect(source.examples.length).toBeLessThanOrEqual(4);
    expect(source.examples[0].kind).toBe('category');
    expect(source.examples[0].url).toBe(source.exampleUrl);
    expect(source.examples.map((entry) => entry.kind)).toEqual(['category', 'new_arrivals', 'sale', 'search']);
    expect(new Set(source.examples.map((entry) => entry.url)).size).toBe(source.examples.length);

    for (const example of source.examples) {
      expect(example.label.trim().length).toBeGreaterThan(0);
      expect(example.url.startsWith('https://')).toBe(true);
      expect(new URL(example.url).hostname).toBe(source.host);
      const { pathAndSearch } = canonical(example.url);
      expect(`https://${source.host}${pathAndSearch}`).toBe(example.url);
      for (const key of new URL(example.url).searchParams.keys()) {
        expect(TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')).toBe(false);
      }
    }

    const search = searchExample();
    expect(search.url).toBe('https://www.ounass.ae/women?fh_location=%2F%24s%3Dshoes');
    const { parsed } = canonical(search.url);
    expect(parsed.pathname).toBe('/women');
    expect(parsed.searchParams.get('fh_location')).toBe('/$s=shoes');
  });

  it('accepts department, designer and filtered listings while rejecting products and unrelated paths', () => {
    for (const example of source.examples.filter((entry) => entry.kind !== 'search')) {
      const { parsed, pathAndSearch } = canonical(example.url);
      expect(source.listingPath.test(pathAndSearch)).toBe(true);
      expect(source.productPath.test(parsed.pathname)).toBe(false);
    }
    for (const listing of [
      '/women',
      '/women/clothing/dresses',
      '/women/designers/gucci',
      '/women/beauty?priceTypeBySaleId%5B%5D=sale',
      '/men/shoes',
      '/kids'
    ]) {
      expect(source.listingPath.test(listing)).toBe(true);
    }
    const products = [
      '/shop-saint-laurent-babylone-slides-in-leather-for-women-219675124_13.html',
      '/shop-givenchy-beauty-gentleman-givenchy-eau-de-parfum-boisee-200ml-for-men-1216083751_242.html',
      '/shop-new-balance-9060-sneakers-in-mesh-for-women-219713416_2709.html'
    ];
    for (const product of products) {
      expect(source.productPath.test(product)).toBe(true);
      expect(source.listingPath.test(product)).toBe(false);
    }
    for (const unrelated of ['/', '/account', '/cart', '/help', '/search?q=shoes', '/womenx']) {
      expect(source.listingPath.test(unrelated)).toBe(false);
      expect(source.productPath.test(unrelated)).toBe(false);
    }
  });

  it('parses the real trimmed Ounass women/shoes fixture with JSON-LD data and tile brands', () => {
    const html = fixture('ounass-category.html');
    const body = withoutComments(html);
    expect(body).not.toMatch(/<script(?![^>]*type="application\/ld\+json")/i);
    expect(body).not.toMatch(/userAuthToken|customerData|cookie|session/i);

    const products = parseDiscoveryListing(html, collectionFor(source.exampleUrl), observedAt);
    expect(products).toHaveLength(8);
    expect(products[0]).toMatchObject({
      id: 'ounass:https://www.ounass.ae/shop-saint-laurent-babylone-slides-in-leather-for-women-219675124_13.html',
      siteKey: 'ounass',
      title: 'Babylone Slides in Leather',
      brand: 'SAINT LAURENT',
      priceMinor: 380000,
      currency: 'AED',
      availability: 'unknown',
      url: 'https://www.ounass.ae/shop-saint-laurent-babylone-slides-in-leather-for-women-219675124_13.html'
    });
    expect(products[0].imageUrl).toMatch(/^https:\/\/ounass-ae\.atgcdn\.ae\/.+219318336_black_in\.jpg/);
    expect(products[1]).toMatchObject({ title: 'Slingback 75 Pumps in Suede', brand: 'Prada', priceMinor: 540000 });
    expect(products[7]).toMatchObject({ title: 'Bow-embellished 105 Sandals in Satin', brand: 'René Caovilla', priceMinor: 748000 });
    expect(products.every((product) => product.siteKey === 'ounass' && product.currency === 'AED')).toBe(true);
    expect(products.every((product) => product.priceMinor > 0 && product.imageUrl?.startsWith('https://'))).toBe(true);
    expect(products.every((product) => (
      new URL(product.url).hostname === source.host && source.productPath.test(new URL(product.url).pathname)
    ))).toBe(true);
  });

  it('parses the real trimmed Ounass women search fixture through the shared search parser', () => {
    const html = fixture('ounass-search.html');
    const page = parseSearchPage(html, searchRequest(), 'shoes', observedAt);
    expect(page).toBeDefined();
    expect(page.products).toHaveLength(8);
    expect(page.observedProducts).toBeUndefined();
    expect(page.products[0]).toMatchObject({
      siteKey: 'ounass',
      title: '9060 Sneakers in Mesh',
      brand: 'New Balance',
      priceMinor: 79900,
      currency: 'AED',
      url: 'https://www.ounass.ae/shop-new-balance-9060-sneakers-in-mesh-for-women-219713416_2709.html'
    });
    expect(page.products[5]).toMatchObject({ title: 'True Star Sneakers in Suede', brand: 'GOLDEN GOOSE', priceMinor: 317000 });
    expect(page.products.every((product) => source.productPath.test(new URL(product.url).pathname))).toBe(true);
  });
});
