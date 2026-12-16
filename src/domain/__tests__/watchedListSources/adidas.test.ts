import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import adidas from '../../watchedListSources/adidas';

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
  id: 'watched-fixture-adidas',
  siteKey: 'adidas',
  label: 'Watched list fixture',
  category: 'general',
  provider: 'html',
  url: adidas.exampleUrl
};

describe('Adidas UAE watched-list source', () => {
  it('registers the supported-site names and the HTTP-first HTML provider', () => {
    expect(adidas).toMatchObject({
      siteKey: 'adidas',
      displayName: 'Adidas UAE',
      shortName: 'Adidas',
      notificationLabel: 'Adidas',
      host: 'www.adidas.ae',
      provider: 'html',
      fetchMode: 'http_first'
    });
    expect(adidas.placeholder).toBe('https://www.adidas.ae/en/...');
  });

  it('ships four distinct example kinds with exampleUrl first', () => {
    expect(adidas.examples.length).toBeGreaterThanOrEqual(2);
    expect(adidas.examples.length).toBeLessThanOrEqual(4);
    expect(adidas.examples[0].url).toBe(adidas.exampleUrl);
    expect(adidas.examples.map((example) => example.kind)).toEqual(['category', 'sale', 'new_arrivals', 'search']);
    expect(new Set(adidas.examples.map((example) => example.kind)).size).toBe(adidas.examples.length);

    for (const example of adidas.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('www.adidas.ae');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/en/search?q=shoes');
      } else {
        expect(adidas.listingPath.test(pathWithQuery)).toBe(true);
        expect(adidas.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts Adidas listing pages and rejects products, account/help and non-listing pages', () => {
    for (const pathWithQuery of [
      '/en/men-shoes',
      '/en/men-shoes/',
      '/en/men-shoes-sale',
      '/en/new-arrivals-men',
      '/en/originals',
      '/en/men-t_shirts',
      '/en/men-shoes?pmin=00.00&pmax=500.00'
    ]) {
      expect(adidas.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/en',
      '/en/account?cid=login',
      '/en/cart',
      '/en/wishlist',
      '/en/help-page.html',
      '/en/search?q=shoes',
      '/en/brands',
      '/en/collections',
      '/en/adizero-adios-pro-4-shoes/JP6623.html',
      '/on/demandware.store/Sites-adidas-AE-Site/en_AE/Login-OAuthLogin?oauthProvider=AIC&oauthLoginTargetEndPoint=1'
    ]) {
      expect(adidas.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(adidas.listingPath.test('https://www.adidas.ae/en/men-shoes')).toBe(false);
  });

  it('matches real Adidas product URL shapes only', () => {
    for (const pathWithQuery of [
      '/en/adizero-adios-pro-4-shoes/JP6623.html',
      '/en/run-70s-2.0-shoes/JR4887.html',
      '/en/comfort-flip-flops/HQ4431.html',
      '/en/comfort-flip-flops/HQ4431.html?forceSessionId=example'
    ]) {
      expect(adidas.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/en/men-shoes',
      '/en/men-shoes-sale',
      '/en/account?cid=login',
      '/en/help-page.html',
      '/product/JP6623.html',
      '/en/adizero-adios-pro-4-shoes/JP66.html',
      '/en/adizero-adios-pro-4-shoes/JP6623.html/extra'
    ]) {
      expect(adidas.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(adidas.productPath.test('https://www.adidas.ae/en/adizero-adios-pro-4-shoes/JP6623.html')).toBe(false);
  });

  it('parses real products from the captured men\'s shoes listing fixture', () => {
    const html = readFixture('adidas-listing.html');
    const products = parseDiscoveryListing(html, listingRequest, observedAt);

    expect(products).toHaveLength(6);
    expect(products[0]).toMatchObject({
      id: 'adidas:JP6623',
      title: 'ADIZERO ADIOS PRO 4 SHOES',
      brand: 'Adidas',
      priceMinor: 129900,
      currency: 'AED',
      siteKey: 'adidas',
      url: 'https://www.adidas.ae/en/adizero-adios-pro-4-shoes/JP6623.html'
    });
    expect(products.map((product) => product.id)).toEqual([
      'adidas:JP6623',
      'adidas:JR4887',
      'adidas:JP9251',
      'adidas:JP9252',
      'adidas:JS4941',
      'adidas:JS4939'
    ]);
    expect(products.map((product) => product.priceMinor)).toEqual([129900, 129900, 75900, 75900, 75900, 75900]);

    for (const product of products) {
      expect(product.url.startsWith('https://www.adidas.ae/en/')).toBe(true);
      expect(adidas.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.observedAt).toBe(observedAt);
    }
  });
});
