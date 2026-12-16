// @ts-nocheck -- Jest environment: reads trimmed HTML fixtures with Node fs/path.
import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage } from '../../discoverySearch';
import { getSiteByKey } from '../../sites';
import source from '../../watchedListSources/theDeal';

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

describe('The Deal UAE watched-list source', () => {
  it('publishes canonical examples for category, flash-sale, new-in and search links', () => {
    const site = getSiteByKey('the_deal');
    expect(source.siteKey).toBe('the_deal');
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
    expect(source.examples.map((entry) => entry.kind)).toEqual(['category', 'sale', 'new_arrivals', 'search']);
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
    expect(search.url).toBe('https://www.thedealoutlet.com/ae-en/search?q=shoes');
    const { parsed } = canonical(search.url);
    expect(parsed.pathname).toBe('/ae-en/search');
    expect(parsed.searchParams.get('q')).toBe('shoes');
  });

  it('accepts sale, new-in, designer and category listings while rejecting products and unrelated paths', () => {
    for (const example of source.examples.filter((entry) => entry.kind !== 'search')) {
      const { parsed, pathAndSearch } = canonical(example.url);
      expect(source.listingPath.test(pathAndSearch)).toBe(true);
      expect(source.productPath.test(parsed.pathname)).toBe(false);
    }
    for (const listing of [
      '/ae-en/women/shoes/sneakers',
      '/ae-en/women/designers/guess',
      '/ae-en/women/clothing/tops-tees',
      '/ae-en/women/sale?sort=new-arrivals'
    ]) {
      expect(source.listingPath.test(listing)).toBe(true);
    }
    const products = [
      '/ae-en/flowy-sleeves-dress/08531198-R115L.html',
      '/ae-en/serve-slide-1.0-fabric/0188147CMA0025.html',
      '/ae-en/flexfit-7%2F8-pocket-legging/57461NICFLETROBLA0000.html',
      '/ae-en/ember-small-embellished-pebbled-leather-messenger-bag/023327198678.html'
    ];
    for (const product of products) {
      expect(source.productPath.test(product)).toBe(true);
      expect(source.listingPath.test(product)).toBe(false);
    }
    for (const unrelated of [
      '/',
      '/ae-en',
      '/ae-en/search?q=shoes',
      '/ae-en/search',
      '/account',
      '/cart',
      '/help',
      '/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?pid=1'
    ]) {
      expect(source.listingPath.test(unrelated)).toBe(false);
      expect(source.productPath.test(unrelated)).toBe(false);
    }
  });

  it('parses the real trimmed The Deal women/clothing fixture from Salesforce product tiles', () => {
    const html = fixture('the_deal-category.html');
    const body = withoutComments(html);
    expect(body).not.toMatch(/<script\b/i);
    expect(body).not.toMatch(/data-gtm-[\w-]+onclick|cookie|session|userAuthToken/i);

    const products = parseDiscoveryListing(html, collectionFor(source.exampleUrl), observedAt);
    expect(products).toHaveLength(8);
    expect(products[0]).toMatchObject({
      id: 'the_deal:08531198-R115L',
      siteKey: 'the_deal',
      title: 'Flowy Sleeves Dress',
      brand: 'PAULE KA',
      priceMinor: 123200,
      currency: 'AED',
      availability: 'in_stock',
      url: 'https://www.thedealoutlet.com/ae-en/flowy-sleeves-dress/08531198-R115L.html'
    });
    expect(products[0].imageUrl).toMatch(/^https:\/\/www\.thedealoutlet\.com\/dw\/image\/v2\/BGBX_PRD\//);
    expect(products[5]).toMatchObject({ id: 'the_deal:51391BISOUSPANT', title: 'Bisous Pant', brand: 'L’IDEE WOMAN', priceMinor: 19500 });
    expect(products[7]).toMatchObject({ id: 'the_deal:51381A-01-10860-MTL66', title: 'Sara Blazer', brand: 'ANINE BING', priceMinor: 79500 });
    expect(products.every((product) => product.siteKey === 'the_deal' && product.currency === 'AED')).toBe(true);
    expect(products.every((product) => product.priceMinor > 0 && product.availability === 'in_stock')).toBe(true);
    expect(products.every((product) => (
      new URL(product.url).hostname === source.host && source.productPath.test(new URL(product.url).pathname)
    ))).toBe(true);
  });

  it('parses the real trimmed The Deal search fixture through the shared search parser', () => {
    const html = fixture('the_deal-search.html');
    const page = parseSearchPage(html, searchRequest(), 'shoes', observedAt);
    expect(page).toBeDefined();
    expect(page.products).toHaveLength(8);
    expect(page.observedProducts).toBeUndefined();
    expect(page.products[0]).toMatchObject({
      siteKey: 'the_deal',
      title: '1461 Shoes',
      brand: 'DR. MARTENS',
      priceMinor: 34500,
      currency: 'AED',
      url: 'https://www.thedealoutlet.com/ae-en/1461-shoes/2311111838600.html'
    });
    expect(page.products[7]).toMatchObject({ title: 'Norma Mary Jane Shoes', brand: 'CAPULETTE', priceMinor: 34500 });
    expect(page.products.every((product) => source.productPath.test(new URL(product.url).pathname))).toBe(true);
  });
});
