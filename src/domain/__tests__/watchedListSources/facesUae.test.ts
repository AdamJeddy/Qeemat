// @ts-nocheck -- Jest environment: reads trimmed HTML fixtures with Node fs/path.
import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage } from '../../discoverySearch';
import { getSiteByKey } from '../../sites';
import source from '../../watchedListSources/facesUae';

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

describe('Faces UAE watched-list source', () => {
  it('publishes canonical examples for category, new-in, sale and search links', () => {
    const site = getSiteByKey('faces_uae');
    expect(source.siteKey).toBe('faces_uae');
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
    expect(search.url).toBe('https://www.faces.ae/en/search?q=perfume');
    const { parsed } = canonical(search.url);
    expect(parsed.pathname).toBe('/en/search');
    expect(parsed.searchParams.get('q')).toBe('perfume');
  });

  it('accepts brand, bestseller, new-in, sale and encoded-Arabic listings while rejecting products', () => {
    for (const example of source.examples.filter((entry) => entry.kind !== 'search')) {
      const { parsed, pathAndSearch } = canonical(example.url);
      expect(source.listingPath.test(pathAndSearch)).toBe(true);
      expect(source.productPath.test(parsed.pathname)).toBe(false);
    }
    for (const listing of [
      '/en/brands/chanel',
      '/en/new-beauty-products',
      '/en/brandpage_dior.html',
      '/en/beauty-free-gift-offers.html',
      '/en/best-selling-skincare',
      '/en/%D8%AA%D8%B3%D9%88%D9%82-%D8%AD%D8%B3%D8%A8-%D8%A7%D9%87%D8%AA%D9%85%D8%A7%D9%85%D8%A7%D8%AA-%D8%A7%D9%84%D8%A8%D8%B4%D8%B1%D8%A9/skin-concern',
      '/en/%D9%87%D8%A7%D9%8A%D9%84%D8%A7%D9%8A%D8%AA%D8%B1'
    ]) {
      expect(source.listingPath.test(listing)).toBe(true);
    }
    const products = [
      '/en/p/medicube-txa-niacinamide-capsule-cream-596017492456.html',
      '/en/p/dior-addict-glass-ultra-shine-and-hydrating-stick-pm009117909944.html',
      '/en/p/chanel-n1-de-chanel-lip-and-cheek-balm-PM_CHANEL_N1_De_Chanel_Lip_And_Cheek_Balm.html',
      '/en/p/mario-badescu-facial-spray-with-aloe%2C-sage-and-orange-blossom-247315266843.html'
    ];
    for (const product of products) {
      expect(source.productPath.test(product)).toBe(true);
      expect(source.listingPath.test(product)).toBe(false);
    }
    for (const unrelated of ['/', '/en', '/en/search?q=perfume', '/en/p', '/account', '/cart', '/help']) {
      expect(source.listingPath.test(unrelated)).toBe(false);
      expect(source.productPath.test(unrelated)).toBe(false);
    }
  });

  it('parses the real trimmed Faces skincare fixture from Salesforce product tiles', () => {
    const html = fixture('faces_uae-category.html');
    const body = withoutComments(html);
    expect(body).not.toMatch(/<script\b/i);
    expect(body).not.toMatch(/data-gtm-[\w-]+onclick|cookie|session|userAuthToken/i);

    const products = parseDiscoveryListing(html, collectionFor(source.exampleUrl), observedAt);
    expect(products).toHaveLength(8);
    expect(products[0]).toMatchObject({
      id: 'faces_uae:596017492456',
      siteKey: 'faces_uae',
      title: 'TXA Niacinamide Capsule Cream',
      brand: 'medicube',
      priceMinor: 16000,
      currency: 'AED',
      availability: 'in_stock',
      url: 'https://www.faces.ae/en/p/medicube-txa-niacinamide-capsule-cream-596017492456.html'
    });
    expect(products[0].imageUrl).toMatch(/^https:\/\/www\.faces\.ae\/dw\/image\/v2\/BJSM_PRD\//);
    expect(products[2]).toMatchObject({
      title: 'Advanced Night Repair Synchronized Multi-Recovery Complex',
      brand: 'Estee Lauder',
      priceMinor: 20500
    });
    expect(products[4]).toMatchObject({
      title: 'Beauty Of Joseon Relief Sun Cream Rice + Probiotics SPF 50+',
      brand: 'Beauty Of Joseon',
      priceMinor: 10500,
      url: 'https://www.faces.ae/en/p/beauty-of-joseon-relief-sun-cream-rice-%2B-probiotics-spf50%2B-520016594075.html'
    });
    expect(products.every((product) => product.siteKey === 'faces_uae' && product.currency === 'AED')).toBe(true);
    expect(products.every((product) => product.priceMinor > 0 && product.availability === 'in_stock')).toBe(true);
    expect(products.every((product) => (
      new URL(product.url).hostname === source.host && source.productPath.test(new URL(product.url).pathname)
    ))).toBe(true);
  });

  it('parses the real trimmed Faces search fixture through the shared search parser', () => {
    const html = fixture('faces_uae-search.html');
    const page = parseSearchPage(html, searchRequest(), 'perfume', observedAt);
    expect(page).toBeDefined();
    expect(page.products).toHaveLength(2);
    expect(page.observedProducts).toHaveLength(8);
    expect(page.products[0]).toMatchObject({
      siteKey: 'faces_uae',
      title: 'ICONIC FOR MEN EDP 100ML',
      brand: 'Guess',
      priceMinor: 29500,
      currency: 'AED',
      url: 'https://www.faces.ae/en/p/guess-iconic-eau-de-parfum-013617216714.html'
    });
    expect(page.products.every((product) => source.productPath.test(new URL(product.url).pathname))).toBe(true);
  });
});
