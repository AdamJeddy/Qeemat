import { buildSearchRequests } from '../../discoverySearch';
import zara from '../../watchedListSources/zaraUae';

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

describe('Zara UAE watched-list source', () => {
  it('registers the supported-site names, canonical host and WebView-first HTML provider', () => {
    expect(zara).toMatchObject({
      siteKey: 'zara_uae',
      displayName: 'Zara UAE',
      shortName: 'Zara',
      notificationLabel: 'Zara',
      host: 'www.zara.com',
      provider: 'html',
      fetchMode: 'webview_first'
    });
    expect(zara.placeholder).toBe('https://www.zara.com/ae/en/...');
  });

  it('ships verified category, new-in, special-prices (sale) and search examples with exampleUrl first', () => {
    expect(zara.examples).toHaveLength(4);
    expect(zara.examples[0].url).toBe(zara.exampleUrl);
    expect(zara.examples.map((example) => example.kind)).toEqual(['category', 'new_arrivals', 'sale', 'search']);
    expect(zara.examples.map((example) => example.url)).toEqual([
      'https://www.zara.com/ae/en/woman-dresses-l1066.html',
      'https://www.zara.com/ae/en/man-new-in-l711.html?v1=2627676',
      'https://www.zara.com/ae/en/man-special-prices-l806.html',
      'https://www.zara.com/ae/en/search?searchTerm=shoes&section=WOMAN'
    ]);

    for (const example of zara.examples) {
      const { host, pathname, pathWithQuery } = splitUrl(example.url);
      expect(host).toBe('www.zara.com');
      expect(example.url.startsWith('https://')).toBe(true);
      expect(example.url).not.toMatch(/[?&](?:utm_|gclid|fbclid|msclkid|ref=|origin=)/);
      if (example.kind === 'search') {
        expect(pathname).toBe('/ae/en/search');
        expect(queryParam(example.url, 'searchTerm')).toBe('shoes');
        expect(queryParam(example.url, 'section')).toBe('WOMAN');
        expect(zara.listingPath.test(pathWithQuery)).toBe(false);
        expect(zara.productPath.test(pathname)).toBe(false);
      } else {
        expect(zara.listingPath.test(pathWithQuery)).toBe(true);
        expect(zara.productPath.test(pathname)).toBe(false);
      }
    }
  });

  it('keeps the search example aligned with the shared Zara woman search request', () => {
    const searchExample = zara.examples.find((example) => example.kind === 'search')!;
    const request = buildSearchRequests('shoes').find((entry) => entry.siteKey === 'zara_uae' && entry.url.includes('section=WOMAN'));
    expect(request?.url).toBe(searchExample.url);
  });

  it('accepts the Android-validated Zara categories plus sitemap new-in and special-prices pages', () => {
    for (const pathWithQuery of [
      '/ae/en/woman-dresses-l1066.html',
      '/ae/en/man-shirts-l737.html',
      '/ae/en/woman-shoes-l1251.html',
      '/ae/en/kids-girl-shoes-l404.html',
      '/ae/en/home-living-room-pets-l4102.html',
      '/ae/en/woman-new-in-l1180.html',
      '/ae/en/man-new-in-l711.html',
      '/ae/en/kids-girl-new-in-l391.html',
      '/ae/en/man-special-prices-l806.html',
      '/ae/en/woman-shirts-special-prices-l1245.html',
      '/ae/en/kids-babygirl-sweatshirts-sweatshirts-l6127.html?v1=2426329'
    ]) {
      expect(zara.listingPath.test(pathWithQuery)).toBe(true);
    }
  });

  it('rejects home, search, account, cart, help and product routes', () => {
    for (const pathWithQuery of [
      '/',
      '/ae/en',
      '/ae/en/',
      '/ae/en/search?searchTerm=shoes&section=WOMAN',
      '/ae/en/account',
      '/ae/en/cart',
      '/ae/en/help',
      '/ae/en/linen-shirt-p123.html',
      '/ae/en/strappy-maxi-dress-p02488721.html',
      '/ae/en/woman-dresses-l1066',
      '/ae/en/woman-dresses.html',
      '/en/woman-dresses-l1066.html'
    ]) {
      expect(zara.listingPath.test(pathWithQuery)).toBe(false);
    }
    expect(zara.listingPath.test('https://www.zara.com/ae/en/woman-dresses-l1066.html')).toBe(false);
  });

  it('matches real Zara product URLs only', () => {
    for (const pathname of [
      '/ae/en/linen-shirt-p123.html',
      '/ae/en/strappy-maxi-dress-p02488721.html',
      '/ae/en/zw-collection-velvet-trousers-p02054071.html',
      '/ae/en/strpd-tshrt-crds-p06722001.html'
    ]) {
      expect(zara.productPath.test(pathname)).toBe(true);
    }

    for (const pathname of [
      '/',
      '/ae/en/',
      '/ae/en/woman-dresses-l1066.html',
      '/ae/en/woman-new-in-l1180.html',
      '/ae/en/man-special-prices-l806.html',
      '/ae/en/search',
      '/ae/en/linen-shirt-l123.html',
      '/ae/en/linen-shirt-p123',
      '/product/p123.html'
    ]) {
      expect(zara.productPath.test(pathname)).toBe(false);
    }
    expect(zara.productPath.test('https://www.zara.com/ae/en/strappy-maxi-dress-p02488721.html?v1=566273592')).toBe(false);
  });
});
