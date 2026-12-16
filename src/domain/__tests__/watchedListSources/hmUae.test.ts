import { buildSearchRequests } from '../../discoverySearch';
import hm from '../../watchedListSources/hmUae';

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

describe('H&M UAE watched-list source', () => {
  it('registers the supported-site names, canonical host and WebView-first HTML provider', () => {
    expect(hm).toMatchObject({
      siteKey: 'hm_uae',
      displayName: 'H&M UAE',
      shortName: 'H&M',
      notificationLabel: 'H&M',
      host: 'ae.hm.com',
      provider: 'html',
      fetchMode: 'webview_first'
    });
    expect(hm.placeholder).toBe('https://ae.hm.com/en/shop-women/...');
  });

  it('ships category, new-arrivals and search examples with exampleUrl first', () => {
    expect(hm.examples).toHaveLength(3);
    expect(hm.examples[0].url).toBe(hm.exampleUrl);
    expect(hm.examples.map((example) => example.kind)).toEqual(['category', 'new_arrivals', 'search']);
    expect(hm.examples.map((example) => example.url)).toEqual([
      'https://ae.hm.com/en/shop-women/shop-product/dresses',
      'https://ae.hm.com/en/shop-kids/boys-2-8y/new-arrivals',
      'https://ae.hm.com/en/search?q=shoes'
    ]);

    for (const example of hm.examples) {
      const { host, pathname, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('ae.hm.com');
      expect(example.url.startsWith('https://')).toBe(true);
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      if (example.kind === 'search') {
        expect(pathname).toBe('/en/search');
        expect(queryParam(example.url, 'q')).toBe('shoes');
        expect(hm.listingPath.test(pathWithQuery)).toBe(false);
        expect(hm.productPath.test(pathname)).toBe(false);
      } else {
        expect(hm.listingPath.test(pathWithQuery)).toBe(true);
        expect(hm.productPath.test(pathname)).toBe(false);
      }
    }
  });

  it('keeps the search example aligned with the shared H&M search request', () => {
    const searchExample = hm.examples.find((example) => example.kind === 'search')!;
    const request = buildSearchRequests('shoes').find((entry) => entry.siteKey === 'hm_uae');
    expect(request?.url).toBe(searchExample.url);
  });

  it('accepts the Android-validated H&M listing shapes and new-arrivals path', () => {
    for (const pathWithQuery of [
      '/en/shop-women/shop-product/dresses',
      '/en/shop-women/shop-product/accessories/bags',
      '/en/shop-men/shop-product/shoes/trainers',
      '/en/shop-kids/boys-2-8y/clothing',
      '/en/shop-kids/boys-2-8y/new-arrivals',
      '/en/shop-kids/girls-9-14y/shoes',
      '/en/shop-home/shop-product/vases-decorations',
      '/en/shop-beauty/beauty-products/makeup',
      '/en/shop-women/shop-product/dresses?page=2'
    ]) {
      expect(hm.listingPath.test(pathWithQuery)).toBe(true);
    }
  });

  it('rejects home, department landing, search, account, cart and product routes', () => {
    for (const pathWithQuery of [
      '/',
      '/en',
      '/en/',
      '/en/shop-women',
      '/en/shop-women/',
      '/en/shop-home',
      '/en/shop-women/shop-product/',
      '/en/search?q=shoes',
      '/en/account',
      '/en/login',
      '/en/cart',
      '/en/help',
      '/en/buy-puma-smash',
      '/en/buy-printed-brushed-inside-sweatshirt-light-grey-marl-chelsea',
      '/women/shop-product/dresses'
    ]) {
      expect(hm.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(hm.listingPath.test('https://ae.hm.com/en/shop-women/shop-product/dresses')).toBe(false);
  });

  it('matches real H&M product URLs only', () => {
    for (const pathname of [
      '/en/buy-puma-smash',
      '/en/buy-printed-brushed-inside-sweatshirt-light-grey-marl-chelsea',
      '/en/buy-rhinestone-embellished-boots-beige'
    ]) {
      expect(hm.productPath.test(pathname)).toBe(true);
    }

    for (const pathname of [
      '/',
      '/en/',
      '/en/shop-women/shop-product/dresses',
      '/en/shop-kids/boys-2-8y/new-arrivals',
      '/en/search',
      '/en/buy-',
      '/en/buy-puma-smash/',
      '/buy-puma-smash'
    ]) {
      expect(hm.productPath.test(pathname)).toBe(false);
    }
    expect(hm.productPath.test('https://ae.hm.com/en/buy-puma-smash')).toBe(false);
  });
});
