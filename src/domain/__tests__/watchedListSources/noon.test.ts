import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage, type SearchRequest } from '../../discoverySearch';
import noon from '../../watchedListSources/noon';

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
  id: 'watched-fixture-noon',
  siteKey: 'noon',
  label: 'Watched list fixture',
  category: 'audio',
  provider: 'html',
  url: noon.exampleUrl
};
const searchRequest: SearchRequest = {
  id: 'watched-search-noon',
  siteKey: 'noon',
  label: 'Product search',
  category: 'general',
  provider: 'html',
  url: 'https://www.noon.com/uae-en/search/?q=shoes'
};

describe('Noon UAE watched-list source', () => {
  it('registers the supported-site names and the HTTP-first HTML provider', () => {
    expect(noon).toMatchObject({
      siteKey: 'noon',
      displayName: 'Noon UAE',
      shortName: 'Noon',
      notificationLabel: 'Noon',
      host: 'www.noon.com',
      provider: 'html',
      fetchMode: 'http_first'
    });
    expect(noon.placeholder).toBe('https://www.noon.com/uae-en/...');
  });

  it('ships four distinct example kinds with canonical, tracking-free URLs', () => {
    expect(noon.examples.map((example) => example.kind)).toEqual(['category', 'search', 'sale', 'filtered']);
    expect(new Set(noon.examples.map((example) => example.kind)).size).toBe(noon.examples.length);
    expect(noon.examples[0].url).toBe(noon.exampleUrl);

    for (const example of noon.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('www.noon.com');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=|queryid)/);
      // Examples are written in the normalized form (sorted query keys) so
      // exampleUrl matches the URL produced by the shared normalizer.
      expect(queryKeys(example.url)).toEqual([...queryKeys(example.url)].sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase())));
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/uae-en/search/?q=shoes');
      } else {
        expect(noon.listingPath.test(pathWithQuery)).toBe(true);
        expect(noon.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts Noon listing shapes and rejects search, product, account and cart pages', () => {
    for (const pathWithQuery of [
      '/uae-en/electronics-and-mobiles/portable-audio-and-video/headphones-24056/',
      '/uae-en/noon-deals-ae/',
      '/uae-en/noon-deals-ae',
      '/uae-en/~adidas/',
      '/uae-en/~adidas/CPUL2URRFYSC/g/',
      '/uae-en/beauty/fragrance/beauty-bestseller-AE/',
      '/uae-en/electronics-and-mobiles/mobiles-and-accessories/mobiles-20905/samsung/',
      '/uae-en/electronics-and-mobiles/computers-and-accessories/laptops/apple/?sort%5Bby%5D=popularity&sort%5Bdir%5D=desc'
    ]) {
      expect(noon.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/uae-en/',
      '/uae-en/search/',
      '/uae-en/search/?q=shoes',
      '/uae-en/account_mobile/',
      '/uae-en/wishlist/',
      '/uae-en/cart/',
      '/uae-en/help/',
      '/uae-en/checkout/',
      '/uae-en/orders/',
      '/uae-en/airpods-pro-3-white/N70212301V/p/',
      '/uae-en/electronics-and-mobiles/portable-audio-and-video/headphones-24056/N70212301V/p/',
      '/electronics-and-mobiles/headphones-24056/'
    ]) {
      expect(noon.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(noon.listingPath.test('https://www.noon.com/uae-en/noon-deals-ae/')).toBe(false);
  });

  it('matches real Noon product URL shapes only', () => {
    for (const pathWithQuery of [
      '/uae-en/airpods-pro-3-wireless-earbuds-bluetooth-headphones-active-noise-cancellation-hearing-test-hearing-aid-hearing-protection-features-heart-rate-sensing-during-workouts-live-translation-high-fidelity-sound-h2-chip-usb-c-charging-white/N70212301V/p/',
      '/uae-en/men-s-white-low-top-sneakers-lightweight-shoes-casual-for-classic-look/Z4A4181796742506098EFZ/p/',
      '/uae-en/anti-acne-treatment-cream-30g/N38919678A/p/?o=abcdef'
    ]) {
      expect(noon.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/uae-en/noon-deals-ae/',
      '/uae-en/~adidas/',
      '/uae-en/search/?q=shoes',
      '/uae-en/N70212301V/p/',
      '/uae-en/foo/bar/p/',
      '/uae-en/foo/N70212301V/p/extra',
      '/uae-en/foo/n70212301v/p/',
      '/electronics-and-mobiles/headphones-24056/N70212301V/p/'
    ]) {
      expect(noon.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(noon.productPath.test('https://www.noon.com/uae-en/foo/N70212301V/p/')).toBe(false);
  });

  it('parses real AirPods and other products from the captured Headphones listing fixture', () => {
    const html = readFixture('noon-category-headphones.html');
    const products = parseDiscoveryListing(html, listingRequest, observedAt);

    expect(products).toHaveLength(8);
    expect(products[0]).toMatchObject({
      id: 'noon:N70212301V',
      siteKey: 'noon',
      category: 'audio',
      title: 'AirPods Pro 3 Wireless Earbuds, Bluetooth Headphones, Active Noise Cancellation, Hearing Test, Hearing Aid,Hearing Protection features, Heart rate sensing during workouts, Live Translation, High-Fidelity Sound, H2 Chip, USB-C Charging - White',
      brand: 'Apple',
      priceMinor: 74500,
      currency: 'AED',
      observedAt
    });
    expect(splitUrl(products[0].url).pathWithQuery).toMatch(/^\/uae-en\/airpods-pro-3-wireless-earbuds-.+\/N70212301V\/p\/$/);
    expect(splitUrl(products[0].url).host).toBe('www.noon.com');

    for (const product of products) {
      const { host, pathWithQuery } = splitUrl(product.url);
      expect(host).toBe('www.noon.com');
      expect(noon.productPath.test(pathWithQuery)).toBe(true);
      expect(product.url).not.toContain('?');
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.category).toBe('audio');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real products from the captured q=shoes search fixture through the search parser', () => {
    const html = readFixture('noon-search-shoes.html');
    const listingProducts = parseDiscoveryListing(html, { ...searchRequest, category: 'general' }, observedAt);
    expect(listingProducts).toHaveLength(8);

    const page = parseSearchPage(html, searchRequest, 'shoes', observedAt);
    expect(page).toBeDefined();
    expect(page!.products).toHaveLength(8);
    expect(page!.products[0]).toMatchObject({
      siteKey: 'noon',
      title: 'Puma Anzarun Lite Low Top Sneaker - Unisex - Black',
      currency: 'AED',
      observedAt
    });
    for (const product of page!.products) {
      const { host, pathWithQuery } = splitUrl(product.url);
      expect(host).toBe('www.noon.com');
      expect(noon.productPath.test(pathWithQuery)).toBe(true);
    }
  });
});
