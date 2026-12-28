import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import ayAccessories from '../../watchedListSources/ayAccessories';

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

function resolve(url: string): string {
  if (!ayAccessories.fetchUrl) { throw new Error('Al Yousuf fetchUrl is required'); }
  return ayAccessories.fetchUrl(url);
}

const STORE_API = 'https://ay-accessories.com/wp-json/wc/store/v1/products';
const observedAt = '2026-12-16T16:00:00.000Z';
const listingRequest: DiscoveryCollection = {
  id: 'watched-fixture-ay',
  siteKey: 'ay_accessories',
  label: 'Watched list fixture',
  category: 'general',
  provider: 'woocommerce',
  url: ayAccessories.exampleUrl
};

describe('Al Yousuf Accessories watched-list source', () => {
  it('registers the supported-site names and the WooCommerce API provider', () => {
    expect(ayAccessories).toMatchObject({
      siteKey: 'ay_accessories',
      displayName: 'Al Yousuf Accessories',
      shortName: 'AYM',
      notificationLabel: 'AYM',
      host: 'ay-accessories.com',
      provider: 'woocommerce',
      fetchMode: 'api'
    });
    expect(ayAccessories.placeholder).toBe('https://ay-accessories.com/product-category/...');
    expect(typeof ayAccessories.fetchUrl).toBe('function');
  });

  it('ships four distinct example kinds with exampleUrl first and only clean storefront URLs', () => {
    expect(ayAccessories.examples.length).toBeGreaterThanOrEqual(2);
    expect(ayAccessories.examples.length).toBeLessThanOrEqual(4);
    expect(ayAccessories.examples[0].url).toBe(ayAccessories.exampleUrl);
    expect(ayAccessories.examples.map((example) => example.kind)).toEqual(['category', 'sale', 'collection', 'search']);
    expect(new Set(ayAccessories.examples.map((example) => example.kind)).size).toBe(4);

    for (const example of ayAccessories.examples) {
      const { host, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('ay-accessories.com');
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      expect(example.label.length).toBeGreaterThan(0);
      if (example.kind === 'search') {
        expect(pathWithQuery).toBe('/?s=helmet&post_type=product');
        // Search is validated by the shared search path, not listingPath.
        expect(ayAccessories.listingPath.test(pathWithQuery)).toBe(false);
        expect(ayAccessories.productPath.test(pathWithQuery)).toBe(false);
      } else {
        expect(ayAccessories.listingPath.test(pathWithQuery)).toBe(true);
        expect(ayAccessories.productPath.test(pathWithQuery)).toBe(false);
      }
    }
  });

  it('accepts clean product-category, shop and verified landing-page paths, including nested categories', () => {
    for (const pathWithQuery of [
      '/product-category/on-road/helmets/',
      '/product-category/on-road/helmets',
      '/product-category/big-deals/',
      '/product-category/big-deals',
      '/product-category/accessories-2/',
      '/product-category/accessories-2/marine-accessories-2/accessories-marine-accessories-2/',
      '/product-category/on-road/helmets/full-face/',
      '/product-category/protector/',
      '/protector/',
      '/protector',
      '/PROTECTOR/',
      '/shop',
      '/shop/'
    ]) {
      expect(ayAccessories.listingPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/?s=helmet&post_type=product',
      '/product-category',
      '/product-category/',
      '/product/airoh-j110-slim-convertible-helmet/',
      '/cart',
      '/my-account',
      '/checkout',
      '/shop/page/2/',
      '/product-category/big-deals/page/2/',
      '/product-category/big-deals/?min_price=50&max_price=100',
      '/shop/?min_price=50&max_price=100',
      '/shop/?filter_cat%5B%5D=helmets',
      '/shop/?filter_cat[]=helmets',
      '/product-category/big-deals/?orderby=price',
      '/wp-json/wc/store/v1/products?per_page=100&category=597',
      '/wp-json/wc/store/v1/products?per_page=100',
      '/protector/page/2/',
      '/protector/?min_price=50',
      '/product-category/protector/page/2/',
      '/helmets/',
      '/about-us/',
      '/faq/',
      '/deals-under-199/',
      '/on-road-safety-gear/',
      '/wp-login.php'
    ]) {
      expect(ayAccessories.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(ayAccessories.listingPath.test('https://ay-accessories.com/product-category/on-road/helmets/')).toBe(false);
  });

  it('maps user-facing category and shop URLs to Store API feeds using the verified category slug', () => {
    expect(resolve('https://ay-accessories.com/product-category/on-road/helmets/')).toBe(`${STORE_API}?per_page=100&category=helmets`);
    expect(resolve('https://ay-accessories.com/product-category/on-road/helmets')).toBe(`${STORE_API}?per_page=100&category=helmets`);
    expect(resolve('https://ay-accessories.com/product-category/big-deals/')).toBe(`${STORE_API}?per_page=100&category=big-deals`);
    expect(resolve('https://ay-accessories.com/product-category/accessories-2/marine-accessories-2/accessories-marine-accessories-2/')).toBe(`${STORE_API}?per_page=100&category=accessories-marine-accessories-2`);
    expect(resolve('https://ay-accessories.com/product-category/on-road/helmets/full-face/')).toBe(`${STORE_API}?per_page=100&category=full-face`);
    expect(resolve('https://ay-accessories.com/shop/')).toBe(`${STORE_API}?per_page=100`);
    expect(resolve('https://ay-accessories.com/shop')).toBe(`${STORE_API}?per_page=100`);
    expect(resolve('https://www.ay-accessories.com/product-category/on-road/helmets/')).toBe(`${STORE_API}?per_page=100&category=helmets`);
    expect(resolve('https://ay-accessories.com/protector/')).toBe(`${STORE_API}?per_page=100&category=protector`);
    expect(resolve('https://ay-accessories.com/protector')).toBe(`${STORE_API}?per_page=100&category=protector`);
    expect(resolve('https://www.ay-accessories.com/protector/')).toBe(`${STORE_API}?per_page=100&category=protector`);
    expect(resolve('https://ay-accessories.com/product-category/protector/')).toBe(`${STORE_API}?per_page=100&category=protector`);
    expect(resolve('https://ay-accessories.com/product-category/on-road/safety-gear/protector/')).toBe(`${STORE_API}?per_page=100&category=protector`);

    for (const example of ayAccessories.examples) {
      if (example.kind === 'search') {
        // Defensive support only; the shared search path resolves AY search before fetchUrl.
        expect(resolve(example.url)).toBe(`${STORE_API}?per_page=100&search=helmet`);
        continue;
      }
      const requestUrl = resolve(example.url);
      expect(requestUrl.startsWith(`${STORE_API}?per_page=100`)).toBe(true);
      expect(requestUrl).not.toContain('search=');
    }
  });

  it('resolves a clean search URL to the Store API search feed when fetchUrl is called directly', () => {
    expect(resolve('https://ay-accessories.com/?s=helmet&post_type=product')).toBe(`${STORE_API}?per_page=100&search=helmet`);
    expect(resolve('https://ay-accessories.com/?post_type=product&s=helmet')).toBe(`${STORE_API}?per_page=100&search=helmet`);
    expect(resolve('https://ay-accessories.com/?s=riding+boots&post_type=product')).toBe(`${STORE_API}?per_page=100&search=riding%20boots`);
    expect(resolve('https://ay-accessories.com/?s=riding%20boots&post_type=product')).toBe(`${STORE_API}?per_page=100&search=riding%20boots`);
  });

  it('refuses to fetch the Store API for filtered, paginated, product or unknown URLs', () => {
    for (const url of [
      'https://ay-accessories.com/',
      'https://ay-accessories.com/?post_type=product',
      'https://ay-accessories.com/?s=helmet&post_type=post',
      'https://ay-accessories.com/product-category/big-deals/?min_price=50&max_price=100',
      'https://ay-accessories.com/shop/?min_price=50&max_price=100',
      'https://ay-accessories.com/shop/?filter_cat%5B%5D=helmets',
      'https://ay-accessories.com/product-category/big-deals/?orderby=price',
      'https://ay-accessories.com/shop/page/2/',
      'https://ay-accessories.com/product-category/',
      'https://ay-accessories.com/product/airoh-j110-slim-convertible-helmet/',
      'https://ay-accessories.com/cart/',
      'https://ay-accessories.com/protector/?min_price=50',
      'https://ay-accessories.com/protector/page/2/',
      'https://ay-accessories.com/faq/',
      'https://ay-accessories.com/helmets/',
      'https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&category=597'
    ]) {
      expect(() => resolve(url)).toThrow(/Unsupported Al Yousuf Accessories listing link/);
    }
  });

  it('matches real Al Yousuf product URL shapes only, including percent-encoded slugs', () => {
    for (const pathWithQuery of [
      '/product/airoh-j110-slim-convertible-helmet/',
      '/product/axxis-ff122-hawk-sv-evo-sick-joke/',
      '/product/jobe-kayak-sup-carry-strap/',
      '/product/yamaha-paddock-blue-essentials-kids-t%e2%80%91shirt/',
      '/product/axor-apex-carbon-small-checks-full-face-helmet'
    ]) {
      expect(ayAccessories.productPath.test(pathWithQuery)).toBe(true);
    }

    for (const pathWithQuery of [
      '/',
      '/product',
      '/product/',
      '/product-category/on-road/helmets/',
      '/product-category/',
      '/shop/',
      '/cart',
      '/my-account',
      '/wp-json/wc/store/v1/products',
      '/product/airoh-j110-slim-convertible-helmet/reviews'
    ]) {
      expect(ayAccessories.productPath.test(pathWithQuery)).toBe(false);
    }
    expect(ayAccessories.productPath.test('https://ay-accessories.com/product/airoh-j110-slim-convertible-helmet/')).toBe(false);
  });

  it('parses real products from the captured Helmets Store API fixture', () => {
    const products = parseDiscoveryListing(readFixture('ay_accessories-helmets.json'), listingRequest, observedAt);

    expect(products).toHaveLength(71);
    expect(products[0]).toMatchObject({
      id: 'ay_accessories:39549',
      siteKey: 'ay_accessories',
      title: 'AIROH J110 Slim Convertible Helmet',
      brand: 'Other brands',
      url: 'https://ay-accessories.com/product/airoh-j110-slim-convertible-helmet/',
      imageUrl: 'https://ay-accessories.com/wp-content/uploads/2025/09/J1S55.jpg',
      priceMinor: 107900,
      currency: 'AED',
      availability: 'in_stock',
      observedAt
    });
    expect(products[4]).toMatchObject({
      id: 'ay_accessories:29044',
      title: 'AXXIS – FF122 HAWK SV EVO SICK JOKE',
      priceMinor: 27500
    });
    expect(products[70]).toMatchObject({
      id: 'ay_accessories:19089',
      title: 'AXOR – RAGE CARBON-E',
      priceMinor: 56700
    });
    expect(products.map((product) => product.id)).toHaveLength(new Set(products.map((product) => product.id)).size);

    for (const product of products) {
      expect(product.url.startsWith('https://ay-accessories.com/product/')).toBe(true);
      expect(ayAccessories.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.currency).toBe('AED');
      expect(product.availability).toBe('in_stock');
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real products from the captured Big Deals Store API fixture', () => {
    const request: DiscoveryCollection = { ...listingRequest, url: 'https://ay-accessories.com/product-category/big-deals/' };
    const products = parseDiscoveryListing(readFixture('ay_accessories-big-deals.json'), request, observedAt);

    expect(products).toHaveLength(97);
    expect(products[0]).toMatchObject({
      id: 'ay_accessories:48551',
      title: 'YAMAHA 24 PB Ess Cap Kids Bely',
      brand: 'Other brands',
      url: 'https://ay-accessories.com/product/yamaha-24-pb-ess-cap-kids-bely/',
      imageUrl: 'https://ay-accessories.com/wp-content/uploads/2025/05/B24-FH412-E0.jpg',
      priceMinor: 6300,
      currency: 'AED',
      availability: 'in_stock'
    });
    expect(products[1]).toMatchObject({ id: 'ay_accessories:44771', title: 'Alpinestars Tech-Air 5 Air Bag System', priceMinor: 68500 });
    expect(products[2]).toMatchObject({ id: 'ay_accessories:39313', title: 'YAMAHA Sports Heritage Men’s T-Shirt', priceMinor: 12400 });
    expect(products[96]).toMatchObject({ id: 'ay_accessories:17899', title: 'DAINESE Men’s Air Frame D1 Motorbike Tex Jacket', priceMinor: 74800 });

    for (const product of products) {
      expect(ayAccessories.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.availability).toBe('in_stock');
    }
  });

  it('parses real products from the captured Shop All Store API fixture', () => {
    const request: DiscoveryCollection = { ...listingRequest, url: 'https://ay-accessories.com/shop/' };
    const products = parseDiscoveryListing(readFixture('ay_accessories-shop.json'), request, observedAt);

    expect(products).toHaveLength(100);
    expect(products[0]).toMatchObject({
      id: 'ay_accessories:51992',
      title: 'CELLULARLINE Momodesign Rectangular Smartwatch',
      url: 'https://ay-accessories.com/product/cellularline-momodesign-rectangular-smartwatch/',
      priceMinor: 26000,
      currency: 'AED',
      availability: 'in_stock'
    });
    expect(products[4]).toMatchObject({ id: 'ay_accessories:51973', title: 'AXOR Apex Carbon Small Checks Full-Face Helmet', priceMinor: 110800 });
    expect(products[99]).toMatchObject({ id: 'ay_accessories:50824', title: 'ALPINESTARS T-Stunt Air Jacket', priceMinor: 138800 });
    expect(products.find((product) => product.title === 'IXON Vyper Waterproof Men’s Motorcycle Shoes')).toMatchObject({
      id: 'ay_accessories:51434',
      priceMinor: 84400
    });

    for (const product of products) {
      expect(product.url.startsWith('https://ay-accessories.com/product/')).toBe(true);
      expect(ayAccessories.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.priceMinor).toBeGreaterThan(0);
      expect(product.observedAt).toBe(observedAt);
    }
  });

  it('parses real products from the captured helmet search Store API fixture', () => {
    const request: DiscoveryCollection = { ...listingRequest, url: 'https://ay-accessories.com/?s=helmet&post_type=product' };
    const products = parseDiscoveryListing(readFixture('ay_accessories-search-helmet.json'), request, observedAt);

    expect(products).toHaveLength(20);
    expect(products[0]).toMatchObject({
      id: 'ay_accessories:51973',
      title: 'AXOR Apex Carbon Small Checks Full-Face Helmet',
      url: 'https://ay-accessories.com/product/axor-apex-carbon-small-checks-full-face-helmet/',
      priceMinor: 110800,
      currency: 'AED',
      availability: 'in_stock'
    });
    expect(products[19]).toMatchObject({ id: 'ay_accessories:51605', title: 'AXOR MX Carbon Full Face Helmet', priceMinor: 78800 });
    expect(products.every((product) => /helmet/i.test(product.title))).toBe(true);

    for (const product of products) {
      expect(ayAccessories.productPath.test(splitUrl(product.url).pathWithQuery)).toBe(true);
      expect(product.observedAt).toBe(observedAt);
      expect(product.siteKey).toBe('ay_accessories');
    }
  });
});
