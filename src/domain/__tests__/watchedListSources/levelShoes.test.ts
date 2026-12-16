// @ts-nocheck -- Jest environment: reads trimmed HTML fixtures with Node fs/path.
import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage } from '../../discoverySearch';
import { getSiteByKey } from '../../sites';
import source from '../../watchedListSources/levelShoes';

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

describe('Level Shoes watched-list source', () => {
  it('publishes canonical examples for category, brand, new-in and search links', () => {
    const site = getSiteByKey('level_shoes');
    expect(source.siteKey).toBe('level_shoes');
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
    expect(source.examples.map((entry) => entry.kind)).toEqual(['category', 'brand', 'new_arrivals', 'search']);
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
    expect(search.url).toBe('https://www.levelshoes.com/search?gender=women&term=shoes');
    const { parsed } = canonical(search.url);
    expect(parsed.pathname).toBe('/search');
    expect(parsed.searchParams.get('term')).toBe('shoes');
    expect(parsed.searchParams.get('gender')).toBe('women');
  });

  it('accepts browsing and designer pages while rejecting product and unrelated paths', () => {
    for (const example of source.examples.filter((entry) => entry.kind !== 'search')) {
      const { parsed, pathAndSearch } = canonical(example.url);
      expect(source.listingPath.test(pathAndSearch)).toBe(true);
      expect(source.productPath.test(parsed.pathname)).toBe(false);
    }
    for (const listing of [
      '/men/shoes.html',
      '/women/bags',
      '/women/shoes/sandals',
      '/women/brands/adidas.html',
      '/women/drop-category',
      '/women/shoes/sneakers?sort=price'
    ]) {
      expect(source.listingPath.test(listing)).toBe(true);
    }
    const products = [
      '/nike-dunk-low-cacao-wow-sneakers-brown-leather-low-tops-pjgzrz.html',
      '/asics-gel-kayano-14-sneakers-white-mesh-low-tops-vquctg.html',
      '/jimmy-choo-eyla-45-slingback-pumps-animal-print-calf-leather-women-slingbacks-fy6uds.html',
      '/asics-gel-kinetic-fluent-sneakers-beige-fabric-low-tops-0d7vyb.html'
    ];
    for (const product of products) {
      expect(source.productPath.test(product)).toBe(true);
      expect(source.listingPath.test(product)).toBe(false);
    }
    for (const unrelated of [
      '/',
      '/account',
      '/cart',
      '/help',
      '/search?gender=women&term=shoes',
      '/pages/store-locator',
      '/womenx/shoes',
      '/women/brands'
    ]) {
      expect(source.listingPath.test(unrelated)).toBe(false);
      expect(source.productPath.test(unrelated)).toBe(false);
    }
  });

  it('parses the real trimmed Level Shoes women/shoes/sneakers fixture', () => {
    const html = fixture('level_shoes-category.html');
    const body = withoutComments(html);
    expect(body).not.toMatch(/userAuthToken|customerData|growthBook|"analytics"/i);
    expect(body).not.toMatch(/<script(?![^>]*id="__NEXT_DATA__")/i);

    const products = parseDiscoveryListing(html, collectionFor(source.exampleUrl), observedAt);
    expect(products).toHaveLength(10);
    expect(products[0]).toMatchObject({
      id: 'level_shoes:1223700',
      siteKey: 'level_shoes',
      title: 'GEL-KAYANO 14 sneakers',
      brand: 'ASICS',
      priceMinor: 70000,
      currency: 'AED',
      availability: 'in_stock',
      url: 'https://www.levelshoes.com/asics-gel-kayano-14-sneakers-white-mesh-low-tops-vquctg.html'
    });
    expect(products[0].imageUrl).toMatch(/^https:\/\/assets\.levelshoes\.com\/.+1203a537-117_1\.jpg/);
    expect(products[4]).toMatchObject({ title: 'DG Athletic calfskin sneakers', brand: 'Dolce&Gabbana', priceMinor: 330000 });
    expect(products[8]).toMatchObject({ title: 'Sunny sneakers', brand: 'Jimmy Choo', priceMinor: 295000 });
    expect(products.every((product) => product.siteKey === 'level_shoes' && product.currency === 'AED')).toBe(true);
    expect(products.every((product) => product.priceMinor > 0 && product.availability === 'in_stock')).toBe(true);
    expect(products.every((product) => (
      new URL(product.url).hostname === source.host && source.productPath.test(new URL(product.url).pathname)
    ))).toBe(true);
  });

  it('parses the real trimmed Level Shoes search fixture through the shared search parser', () => {
    const html = fixture('level_shoes-search.html');
    const page = parseSearchPage(html, searchRequest(), 'shoes', observedAt);
    expect(page).toBeDefined();
    expect(page.products).toHaveLength(10);
    expect(page.observedProducts).toBeUndefined();
    expect(page.products[0]).toMatchObject({
      siteKey: 'level_shoes',
      title: '327 sneakers',
      brand: 'New Balance',
      priceMinor: 33000,
      currency: 'AED',
      url: 'https://www.levelshoes.com/new-balance-327-sneakers-grey-fabric-men-low-tops-ltistg.html'
    });
    expect(page.products[4]).toMatchObject({ title: 'Cloud 6 sneakers', brand: 'On', priceMinor: 80000 });
    expect(page.products.every((product) => source.productPath.test(new URL(product.url).pathname))).toBe(true);
  });
});
