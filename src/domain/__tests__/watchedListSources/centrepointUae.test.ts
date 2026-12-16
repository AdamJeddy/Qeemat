// @ts-nocheck -- Jest environment: Node URL helpers for canonical path assertions.
import type { DiscoveryCollection } from '../../discovery';
import { parseDiscoveryListing } from '../../discoveryListings';
import { parseSearchPage } from '../../discoverySearch';
import { getSiteByKey } from '../../sites';
import source from '../../watchedListSources/centrepointUae';

const observedAt = '2026-12-16T12:00:00.000Z';
const collectionFor = (url: string): DiscoveryCollection => ({
  id: 'watched-test',
  label: 'Watched test',
  category: 'general',
  siteKey: source.siteKey,
  url,
  provider: 'html'
});
const searchExample = () => source.examples.find((entry) => entry.kind === 'search');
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

describe('Centrepoint UAE watched-list source', () => {
  it('publishes verified category, new-arrivals, filtered and search examples', () => {
    const site = getSiteByKey('centrepoint_uae');
    expect(source.siteKey).toBe('centrepoint_uae');
    expect(source.displayName).toBe(site.displayName);
    expect(source.shortName).toBe(site.shortName);
    expect(source.notificationLabel).toBe(site.shortName);
    expect(site.hostnames).toContain(source.host);
    expect(source.provider).toBe('html');
    expect(source.fetchMode).toBe('webview_first');
    expect(source.placeholder.startsWith(`https://${source.host}/`)).toBe(true);
    expect(source.examples.length).toBeGreaterThanOrEqual(2);
    expect(source.examples.length).toBeLessThanOrEqual(4);
    expect(source.examples[0].kind).toBe('category');
    expect(source.examples[0].url).toBe(source.exampleUrl);
    expect(source.examples.map((entry) => entry.kind)).toEqual(['category', 'new_arrivals', 'filtered', 'search']);
    expect(new Set(source.examples.map((entry) => entry.url)).size).toBe(source.examples.length);

    for (const example of source.examples) {
      expect(example.label.trim().length).toBeGreaterThan(0);
      expect(example.url.startsWith('https://')).toBe(true);
      expect(new URL(example.url).hostname).toBe(source.host);
      const { pathAndSearch } = canonical(example.url);
      // Query params are sorted/encoded canonically; the filtered example is
      // asserted by its decoded values below.
      if (example.kind !== 'filtered') {
        expect(`https://${source.host}${pathAndSearch}`).toBe(example.url);
      }
      for (const key of new URL(example.url).searchParams.keys()) {
        expect(TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')).toBe(false);
      }
    }

    const search = searchExample();
    expect(search.url).toBe('https://www.centrepointstores.com/ae/en/search?q=shoes');
    const { parsed } = canonical(search.url);
    expect(parsed.pathname).toBe('/ae/en/search');
    expect(parsed.searchParams.get('q')).toBe('shoes');

    const newArrivals = source.examples.find((entry) => entry.kind === 'new_arrivals');
    expect(newArrivals.url).toBe('https://www.centrepointstores.com/ae/en/c/men-newarrivals');
    expect(source.listingPath.test(canonical(newArrivals.url).pathAndSearch)).toBe(true);

    const filtered = source.examples.find((entry) => entry.kind === 'filtered');
    expect(filtered.url).toBe('https://www.centrepointstores.com/ae/en/c/men?q=%3Aindex%3Arecent-products&price=,200&range=2,629');
    const filteredUrl = canonical(filtered.url);
    expect(filteredUrl.parsed.pathname).toBe('/ae/en/c/men');
    expect(filteredUrl.parsed.searchParams.get('q')).toBe(':index:recent-products');
    expect(filteredUrl.parsed.searchParams.get('price')).toBe(',200');
    expect(filteredUrl.parsed.searchParams.get('range')).toBe('2,629');
    expect(source.listingPath.test(filteredUrl.pathAndSearch)).toBe(true);
  });

  it('accepts Centrepoint category listings while rejecting products and unrelated paths', () => {
    for (const example of source.examples.filter((entry) => entry.kind !== 'search')) {
      const { parsed, pathAndSearch } = canonical(example.url);
      expect(source.listingPath.test(pathAndSearch)).toBe(true);
      expect(source.productPath.test(parsed.pathname)).toBe(false);
    }
    for (const listing of [
      '/ae/en/c/women',
      '/ae/en/c/women-shoes-sneakers',
      '/ae/en/c/brg_dyn_9wow6psj2h',
      '/ae/en/c/men-clothing-hoodiesandsweatshirts?discount=8%2C100'
    ]) {
      expect(source.listingPath.test(listing)).toBe(true);
    }
    const products = [
      '/ae/en/buy-splash-basics-plain-regular-fit-crew-neck-tshirt-with-short-sleeves/p/8600471',
      '/ae/en/buy-le-confort-men-slipon-ankle-sneakers/p/24SS220-DBLACK',
      '/ae/en/Women/Clothing/Shirts-and-Blouses/Blouses/SPLASH-Shirt-with-Embellishment-and-Long-Sleeves/p/7409876',
      '/ae/en/buy-samsung-27-inch-uhd-4k-wi-fi-bluetooth-built-in-speaker-ua27lsm7faxxzn-2026-2026-uae-version/p/170431238'
    ];
    for (const product of products) {
      expect(source.productPath.test(product)).toBe(true);
      expect(source.listingPath.test(product)).toBe(false);
    }
    for (const unrelated of [
      '/',
      '/ae/en',
      '/ae/en/search?q=shoes',
      '/account',
      '/cart',
      '/help',
      '/ae/en/c/'
    ]) {
      expect(source.listingPath.test(unrelated)).toBe(false);
      expect(source.productPath.test(unrelated)).toBe(false);
    }
  });

  it('does not turn the Cloudflare challenge the host returned into products', () => {
    // Plain HTTP to category and search URLs returned this 403 challenge shape
    // on 2026-12-16; the Android WebView parser fixture lives in
    // watchedListAndroidFixtures.test.ts.
    const challenge = [
      '<!DOCTYPE html><html lang="en-US"><head><title>Just a moment...</title>',
      '<meta http-equiv="refresh" content="390"></head><body>',
      '<noscript>Enable JavaScript and cookies to continue</noscript>',
      '<script>window._cf_chl_opt = { cType: "managed" };</script>',
      '</body></html>'
    ].join('');
    const listing = parseDiscoveryListing(challenge, collectionFor(source.exampleUrl), observedAt);
    expect(listing).toEqual([]);
    const page = parseSearchPage(challenge, {
      id: `search-${source.siteKey}`,
      label: 'Product search',
      category: 'general',
      siteKey: source.siteKey,
      provider: 'html',
      url: searchExample().url
    }, 'shoes', observedAt);
    expect(page).toBeUndefined();
  });
});
