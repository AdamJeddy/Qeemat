import type { DiscoveryCollection } from '../../discovery';
import { buildSearchRequests, parseSearchPage, type SearchRequest } from '../../discoverySearch';
import { parseDiscoveryListing } from '../../discoveryListings';
import namshi from '../../watchedListSources/namshi';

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
  id: 'watched-fixture-namshi-dresses',
  siteKey: 'namshi',
  label: 'Watched list fixture',
  category: 'clothing',
  provider: 'html',
  url: 'https://www.namshi.com/uae-en/women-clothing-dresses/'
};

describe('Namshi UAE watched-list source', () => {
  it('registers the supported-site names, canonical host and HTTP-first HTML provider', () => {
    expect(namshi).toMatchObject({
      siteKey: 'namshi',
      displayName: 'Namshi UAE',
      shortName: 'Namshi',
      notificationLabel: 'Namshi',
      host: 'www.namshi.com',
      provider: 'html',
      fetchMode: 'http_first'
    });
    expect(namshi.placeholder).toBe('https://www.namshi.com/uae-en/...');
  });

  it('ships four live-verified example kinds with exampleUrl first', () => {
    expect(namshi.examples).toHaveLength(4);
    expect(namshi.examples[0].url).toBe(namshi.exampleUrl);
    expect(namshi.examples.map((example) => example.kind)).toEqual(['category', 'sale', 'new_arrivals', 'search']);
    expect(namshi.examples.map((example) => example.url)).toEqual([
      'https://www.namshi.com/uae-en/women-clothing-dresses/',
      'https://www.namshi.com/uae-en/women/all-sale/',
      'https://www.namshi.com/uae-en/women/womens-new-arrivals/',
      'https://www.namshi.com/uae-en/search/?q=sneakers'
    ]);

    for (const example of namshi.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('www.namshi.com');
      expect(example.url.startsWith('https://')).toBe(true);
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/uae-en/search/?q=sneakers');
        expect(queryParam(example.url, 'q')).toBe('sneakers');
        expect(namshi.listingPath.test(pathWithQuery)).toBe(false);
        expect(namshi.productPath.test(splitUrl(example.url).pathname)).toBe(false);
      } else {
        expect(namshi.listingPath.test(pathWithQuery)).toBe(true);
        expect(namshi.productPath.test(splitUrl(example.url).pathname)).toBe(false);
      }
    }
  });

  it('keeps the search example aligned with the shared Namshi search request', () => {
    const searchExample = namshi.examples.find((example) => example.kind === 'search')!;
    const request = buildSearchRequests('sneakers').find((entry) => entry.siteKey === 'namshi');
    expect(request?.url).toBe(searchExample.url);
  });

  it('accepts real Namshi listing shapes including brand, sale, new-in and filtered URLs', () => {
    for (const pathWithQuery of [
      '/uae-en/women-clothing-dresses/',
      '/uae-en/women/all-sale/',
      '/uae-en/women/womens-new-arrivals/',
      '/uae-en/calvin-klein-brand/',
      '/uae-en/men/calvin-klein-brand/',
      '/uae-en/kids/new-arrivals/',
      '/uae-en/outlet-ae/men/min30-outlet-store/',
      '/uae-en/women-clothing/adidas/?f%5Bbrand_code%5D=adidas%2Cadidas_originals&page=1',
      '/uae-en/women-beauty/?sort%5Bby%5D=arrival_date&sort%5Bdir%5D=desc&page=1',
      '/uae-en/women-clothing-dresses/?page=2'
    ]) {
      expect(namshi.listingPath.test(pathWithQuery)).toBe(true);
    }
  });

  it('rejects home, account, cart, help, brand-directory, search and product routes', () => {
    for (const pathWithQuery of [
      '/',
      '/uae-en/',
      '/uae-en/account/',
      '/uae-en/cart/',
      '/uae-en/checkout/',
      '/uae-en/wishlist/',
      '/uae-en/help/',
      '/uae-en/about/',
      '/uae-en/privacy-policy/',
      '/uae-en/brands/',
      '/uae-en/search/?q=sneakers',
      '/uae-en/all/search/?q=luggage',
      '/uae-en/men/search/?q=laptop%20bag',
      '/uae-en/buy-ginger-velvet-bodycon-evening-dress-with-mesh-detail/Z268BE4A1F231DA4D1051Z/p/'
    ]) {
      expect(namshi.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(namshi.listingPath.test('https://www.namshi.com/uae-en/women-clothing-dresses/')).toBe(false);
  });

  it('matches real Namshi product URLs only', () => {
    for (const pathname of [
      '/uae-en/buy-ginger-velvet-bodycon-evening-dress-with-mesh-detail/Z268BE4A1F231DA4D1051Z/p/',
      '/uae-en/buy-adidas-originals-samba-og/V5FAAFB5FEC4145E570F3V/p/',
      '/uae-en/buy-u-s-polo-assn-men-s-full-white-sneakers-lightweight-breathable-and-comfortable-shoes/Z0A2592678C7DC0B1248AZ/p/'
    ]) {
      expect(namshi.productPath.test(pathname)).toBe(true);
    }

    for (const pathname of [
      '/',
      '/uae-en/',
      '/uae-en/women-clothing-dresses/',
      '/uae-en/women/all-sale/',
      '/uae-en/search/',
      '/uae-en/account/',
      '/uae-en/cart/',
      '/uae-en/buy-slug/too-short/p/',
      '/uae-en/buy-slug/Z268BE4A1F231DA4D1051Z/p',
      '/uae-en/buy-slug/Z268BE4A1F231DA4D1051Z/'
    ]) {
      expect(namshi.productPath.test(pathname)).toBe(false);
    }
    expect(namshi.productPath.test('https://www.namshi.com/uae-en/buy-adidas-originals-samba-og/V5FAAFB5FEC4145E570F3V/p/')).toBe(false);
  });

  it('parses real products from the captured women\'s dresses listing fixture', () => {
    const products = parseDiscoveryListing(readFixture('namshi-category-dresses.html'), listingRequest, observedAt);

    expect(products).toHaveLength(10);
    expect(products[0]).toMatchObject({
      id: 'namshi:Z268BE4A1F231DA4D1051Z',
      title: 'Velvet Bodycon Evening Dress with Mesh Detail',
      brand: 'Ginger',
      priceMinor: 13900,
      currency: 'AED',
      siteKey: 'namshi',
      url: 'https://www.namshi.com/uae-en/buy-ginger-velvet-bodycon-evening-dress-with-mesh-detail/Z268BE4A1F231DA4D1051Z/p/'
    });
    expect(products.map((product) => product.brand)).toEqual(expect.arrayContaining(['Ginger', 'Ella Limited Edition', 'Ella', 'Vero Moda', 'Maryisa']));
    expect(products.some((product) => product.title === 'Asymmetric Midi Dress' && product.priceMinor === 3600)).toBe(true);

    for (const product of products) {
      expect(product.url.startsWith('https://www.namshi.com/uae-en/buy-')).toBe(true);
      expect(namshi.productPath.test(splitUrl(product.url).pathname)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real sneaker search results with the shared search request config', () => {
    const searchExample = namshi.examples.find((example) => example.kind === 'search')!;
    const request: SearchRequest = { ...listingRequest, id: 'search-namshi', label: 'Product search', category: 'general', url: searchExample.url };
    const page = parseSearchPage(readFixture('namshi-search-sneakers.html'), request, 'sneakers', observedAt);

    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(8);
    expect(page!.products[0]).toMatchObject({
      id: 'namshi:Z17928C41A9284BECDA7FZ',
      title: 'Minimalist White Lace-Up Casual Sneakers',
      brand: 'Styli',
      priceMinor: 4200,
      currency: 'AED',
      url: 'https://www.namshi.com/uae-en/buy-styli-minimalist-white-lace-up-casual-sneakers/Z17928C41A9284BECDA7FZ/p/'
    });
    for (const product of page!.products) {
      expect(product.title).toMatch(/sneakers?/i);
      expect(product.url.startsWith('https://www.namshi.com/uae-en/buy-')).toBe(true);
      expect(namshi.productPath.test(splitUrl(product.url).pathname)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
    }
  });
});
