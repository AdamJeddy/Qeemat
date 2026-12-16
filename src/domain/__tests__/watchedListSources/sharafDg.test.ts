import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage, type SearchRequest } from '../../discoverySearch';
import sharafDg from '../../watchedListSources/sharafDg';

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
  id: 'watched-fixture-sharaf-dg',
  siteKey: 'sharaf_dg',
  label: 'Watched list fixture',
  category: 'computers',
  provider: 'html',
  url: sharafDg.exampleUrl
};
const searchRequest: SearchRequest = {
  id: 'watched-search-sharaf-dg',
  siteKey: 'sharaf_dg',
  label: 'Product search',
  category: 'general',
  provider: 'html',
  url: 'https://uae.sharafdg.com/?post_type=product&q=iphone'
};

describe('Sharaf DG UAE watched-list source', () => {
  it('registers the supported-site names and the HTTP-first HTML provider', () => {
    expect(sharafDg).toMatchObject({
      siteKey: 'sharaf_dg',
      displayName: 'Sharaf DG UAE',
      shortName: 'Sharaf DG',
      notificationLabel: 'Sharaf DG',
      host: 'uae.sharafdg.com',
      provider: 'html',
      fetchMode: 'http_first'
    });
    expect(sharafDg.placeholder).toBe('https://uae.sharafdg.com/c/...');
  });

  it('ships four distinct example kinds with canonical, tracking-free URLs', () => {
    expect(sharafDg.examples.map((example) => example.kind)).toEqual(['category', 'search', 'brand', 'sale']);
    expect(new Set(sharafDg.examples.map((example) => example.kind)).size).toBe(sharafDg.examples.length);
    expect(sharafDg.examples[0].url).toBe(sharafDg.exampleUrl);

    for (const example of sharafDg.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('uae.sharafdg.com');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=|queryid)/);
      expect(queryKeys(example.url)).toEqual([...queryKeys(example.url)].sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase())));
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/?post_type=product&q=iphone');
        expect(sharafDg.listingPath.test(pathWithQuery)).toBe(false);
      } else {
        expect(sharafDg.listingPath.test(pathWithQuery)).toBe(true);
        expect(sharafDg.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts Sharaf DG category, brand and deals listings and rejects search, product and account pages', () => {
    for (const pathWithQuery of [
      '/c/computing/laptops/',
      '/c/computing/laptops',
      '/c/home_appliances/cooking/small_cooking_appliances/fryers/',
      '/c/tv_video_audio/tvs/?dFR%5Btaxonomies.attr.Brand%5D%5B0%5D=Sony',
      '/brand/apple/',
      '/brand/msi/?hFR%5Btaxonomies.taxonomies_hierarchical%5D%5B0%5D=Computing',
      '/brands/electrolux/',
      '/laptop-deals/',
      '/new-launches/',
      '/super-deals/',
      '/top-offers/'
    ]) {
      expect(sharafDg.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/?post_type=product&q=iphone',
      '/search?q=iphone',
      '/search/',
      '/product/',
      '/product/apple-iphone-18-pro-max-256gb-burgundy-middle-east-version/',
      '/contact-us/',
      '/customer-feedback-form/',
      '/newsletter/',
      '/checkout/',
      '/catalogue-uae/',
      '/promo/adib/',
      '/wp-content/themes/dgpnext-mobile/style.css'
    ]) {
      expect(sharafDg.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(sharafDg.listingPath.test('https://uae.sharafdg.com/c/computing/laptops/')).toBe(false);
  });

  it('matches real Sharaf DG product URL shapes only', () => {
    for (const pathWithQuery of [
      '/product/asus-vivobook-go-15-2026-intel-processor-n150-15-6inch-fhd-128gb-8gb-ram-shared-intel-uhd-graphics-windows-11-home-english-arabic-keyboard-mixed-black-middle-east-version-e1/',
      '/product/asus-vivobook-go-15-2026-intel-processor-n150-15-6inch-fhd-128gb-8gb-ram-shared-intel-uhd-graphics-windows-11-home-english-arabic-keyboard-mixed-black-middle-east-version-e1/?promo=4057409',
      '/product/apple-iphone-18-pro-max-256gb-burgundy-middle-east-version/',
      '/product/dg-member-subscription-non-refundable/'
    ]) {
      expect(sharafDg.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/product/',
      '/product/foo/bar',
      '/product/foo/extra/',
      '/c/computing/laptops/',
      '/brand/apple/',
      '/laptop-deals/'
    ]) {
      expect(sharafDg.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(sharafDg.productPath.test('https://uae.sharafdg.com/product/apple-iphone-18-pro-max-256gb-burgundy-middle-east-version/')).toBe(false);
  });

  it('parses the real rendered Laptops #hits grid fixture (the trimmed form the shared parser needs)', () => {
    const html = readFixture('sharaf_dg-category-laptops.html');
    const products = parseDiscoveryListing(html, listingRequest, observedAt);

    expect(products).toHaveLength(48);
    expect(products[0]).toMatchObject({
      id: 'sharaf_dg:S600972515--4057409',
      siteKey: 'sharaf_dg',
      category: 'computers',
      title: 'Asus Vivobook Go 15 (2026) - Intel Processor - N150 / 15.6inch FHD / 128GB / 8GB RAM / Shared Intel UHD Graphics / Windows 11 Home / English & Arabic Keyboard / Mixed Black / Middle East Version - [E1504TA-BQ225WS]',
      brand: 'Asus',
      url: 'https://uae.sharafdg.com/product/asus-vivobook-go-15-2026-intel-processor-n150-15-6inch-fhd-128gb-8gb-ram-shared-intel-uhd-graphics-windows-11-home-english-arabic-keyboard-mixed-black-middle-east-version-e1/?promo=4057409',
      priceMinor: 129499,
      currency: 'AED',
      observedAt
    });
    expect(new Set(products.map((product) => product.id)).size).toBe(48);

    for (const product of products) {
      const { host, pathWithQuery } = splitUrl(product.url);
      expect(host).toBe('uae.sharafdg.com');
      expect(sharafDg.productPath.test(pathWithQuery)).toBe(true);
      expect(product.url.startsWith('https://uae.sharafdg.com/product/')).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.category).toBe('computers');
      expect(product.observedAt).toBe(observedAt);
    }
    // Two real source tiles carry an empty data-brand; the parser honestly
    // reports those as "Other brands" rather than guessing from the title.
    expect(products.filter((product) => product.brand === 'Other brands')).toHaveLength(2);
    expect(products.filter((product) => product.brand !== 'Other brands')).toHaveLength(46);
  });

  it('parses the real rendered q=iphone search #hits tiles through the search parser', () => {
    const html = readFixture('sharaf_dg-search-iphone.html');
    const listingProducts = parseDiscoveryListing(html, { ...searchRequest, category: 'general' }, observedAt);
    expect(listingProducts).toHaveLength(12);

    const page = parseSearchPage(html, searchRequest, 'iphone', observedAt);
    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(12);
    expect(page!.products[0].siteKey).toBe('sharaf_dg');
    expect(page!.products[0].title).toContain('iPhone');
    expect(page!.products[0].title).toContain('Apple');
    for (const product of page!.products) {
      expect(product.title).toContain('iPhone');
      expect(product.url.startsWith('https://uae.sharafdg.com/product/')).toBe(true);
      expect(sharafDg.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
    }
  });
});
