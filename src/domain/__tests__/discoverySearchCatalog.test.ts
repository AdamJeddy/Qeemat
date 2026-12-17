jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../webViewFetcher', () => ({ fetchPageHtmlViaWebView: jest.fn().mockResolvedValue(null) }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadProductSearch, refreshSavedSearchSource } from '../discoverySearchCatalog';
import { buildSearchRequests } from '../discoverySearch';
import { fetchPageHtmlViaWebView } from '../webViewFetcher';
import { DISCOVERY_HISTORY_PREFIX } from '../../data/discoveryHistory';
import { getProductSearchCache, listSavedSearchSources, rememberSearchSource } from '../../data/discoverySearch';
import type { DiscoveryFetcher } from '../discoveryCatalog';

const hostOf = (value: string) => /^https?:\/\/([^/?#]+)/i.exec(value)?.[1]?.toLowerCase() ?? '';
const response = (name: string, price = 100) => ({ ok: true, json: async () => ({}), text: async () => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name, url: '/shoe.html', offers: { price } })}</script>` });

describe('progressive retailer search', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });
  it('refreshes a saved search source without discarding other retailer results', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T00:00:00Z'));
    try {
      const requests = buildSearchRequests('shoes').filter((request) => ['nike_uae', 'faces_uae'].includes(request.siteKey));
      await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => response('Running shoes')) });
      expect(await listSavedSearchSources()).toEqual(expect.arrayContaining([{ query: 'shoes', sourceId: 'search-nike_uae' }]));
      jest.setSystemTime(new Date('2026-11-02T00:00:00Z'));
      const cheaper = jest.fn(async () => ({ ...response('Running shoes'), text: async () => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Running shoes', url: '/shoe.html', offers: { price: 80 } })}</script>` }));
      await refreshSavedSearchSource('shoes', 'search-nike_uae', cheaper);
      const cached = await getProductSearchCache('shoes');
      expect(cached?.sources).toHaveLength(2);
      expect(cached?.sources.find(source => source.request.siteKey === 'nike_uae')?.products[0]).toEqual(expect.objectContaining({ priceMinor: 8000, previousPriceMinor: 10000 }));
      expect(cached?.sources.find(source => source.request.siteKey === 'faces_uae')?.products).toHaveLength(1);
    } finally { jest.useRealTimers(); }
  });
  it('does not expose a saved source after its search cache is removed', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'nike_uae');
    await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => response('Running shoes')) });
    await AsyncStorage.removeItem('qeemat.discovery.search.sources.v1');
    await rememberSearchSource('shoes', 'search-nike_uae');
    await AsyncStorage.removeItem('qeemat.discovery.search.v1');
    expect(await listSavedSearchSources()).toEqual([]);
  });
  it('records observed listings even when they do not match the search', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'nike_uae');
    const result = await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => response('Cotton shirt')) });
    expect(result.products).toEqual([]);
    expect((await AsyncStorage.getAllKeys()).some(key => key.startsWith(DISCOVERY_HISTORY_PREFIX))).toBe(true);
  });
  it('keeps primary products ahead of accessories across different retailers', async () => {
    const requests = buildSearchRequests('iphone 16').filter((request) => ['namshi', 'noon'].includes(request.siteKey));
    const fetcher = jest.fn(async (url: string) => ({ ...response(''), text: async () => `<script type="application/ld+json">${JSON.stringify({ '@type': 'ItemList', itemListElement: [0, 1].map((index) => ({ '@type': 'Product', name: hostOf(url) === 'www.noon.com' ? `iPhone 16 ${index ? '256GB White' : '128GB Black'} International Version` : `iPhone 16 clear case with magnetic compatibility ${index}`, url: `/product-${index}`, offers: { price: 100 } })) })}</script>` }));
    const result = await loadProductSearch('iphone 16', { requests, fetcher });
    expect(result.products).toHaveLength(4);
    expect(result.products.slice(0, 2).map((item) => item.siteKey)).toEqual(['noon', 'noon']);
  });
  it('does not make fast HTTP stores wait behind browser-only stores', async () => {
    let release!: () => void;
    (fetchPageHtmlViaWebView as jest.Mock).mockImplementationOnce(() => new Promise<null>((resolve) => { release = () => resolve(null); }));
    let fastProductShown = false;
    const pending = loadProductSearch('shoes', { requests: buildSearchRequests('shoes').filter((request) => ['nike_uae', 'sun_sand_sports', 'adidas', 'puma_uae'].includes(request.siteKey)), fetcher: jest.fn(async (url: string) => hostOf(url) === 'ae.puma.com' ? response('Running shoes') : { ...response(''), ok: false, text: async () => 'Blocked' }), onUpdate: (value) => { if (value.products.some((item) => item.siteKey === 'puma_uae')) { fastProductShown = true; } } });
    await new Promise<void>((resolve) => setImmediate(resolve));
    const shownBeforeBrowserFinishes = fastProductShown;
    release(); await pending;
    expect(shownBeforeBrowserFinishes).toBe(true);
  });
  it('streams matches while other sources fail and distinguishes verified empty results', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => ['nike_uae', 'sun_sand_sports', 'faces_uae'].includes(request.siteKey));
    const fetcher = jest.fn(async (url: string) => {
      if (url.includes('nike.ae')) { return response('Running shoes'); }
      if (url.includes('sssports')) { return { ...response(''), text: async () => '<h1>No results for shoes</h1>' }; }
      throw new Error('offline');
    });
    const updates: number[] = [];
    const result = await loadProductSearch('shoes', { requests, fetcher, onUpdate: (value) => updates.push(value.products.length) });
    expect(result.products).toHaveLength(1);
    expect(updates).toContain(1);
    expect(result.sources.map((source) => source.status)).toEqual(['ready', 'empty', 'unavailable']);
    const offline = await loadProductSearch('shoes', { requests, fetcher: jest.fn().mockRejectedValue(new Error('offline')), force: true });
    expect(offline.products).toHaveLength(1);
    expect(offline.sources[0]).toEqual(expect.objectContaining({ status: 'unavailable', observedAt: expect.any(String) }));
    expect((await loadProductSearch('different', { requests: [], fetcher })).products).toEqual([]);
  });
  it('does not publish or save an obsolete query after cancellation', async () => {
    let cancelled = false;
    const requests = buildSearchRequests('shoes').slice(0, 1);
    const updates: number[] = [];
    await loadProductSearch('shoes', { requests, isCancelled: () => cancelled, fetcher: jest.fn(async () => { cancelled = true; return response('shoes'); }), onUpdate: (value) => updates.push(value.products.length) });
    expect(updates).toEqual([0]);
    expect(await AsyncStorage.getItem('qeemat.discovery.search.v1')).toBeNull();
  });
  it('merges additional pages without dropping earlier products or making duplicate trackers', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'sun_sand_sports');
    const first = response('shoes');
    const nextUrl = 'https://en-ae.sssports.com/on/demandware.store/Sites-UAE-Site/en_AE/Search-UpdateGrid?q=shoes&start=24&sz=24';
    const result = await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => ({ ...first, text: async () => `${await first.text()}<button data-url="${nextUrl}">More</button>` })) });
    const more = await loadProductSearch('shoes', { previous: result, loadMore: true, fetcher: jest.fn(async () => ({ ...response('Other shoes'), text: async () => (await response('Other shoes').text()).replace('/shoe.html', '/other.html') })) });
    expect(more.products.map((item) => item.title)).toEqual(['shoes', 'Other shoes']);
    expect(more.sources[0].nextUrl).toBeUndefined();
  });
  it('preserves products loaded from later search pages when background refresh re-reads page one', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T00:00:00Z'));
    try {
      const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'sun_sand_sports');
      const nextUrl = 'https://en-ae.sssports.com/on/demandware.store/Sites-UAE-Site/en_AE/Search-UpdateGrid?q=shoes&start=24&sz=24';
      const first = response('Page one shoe');
      const firstPage = { ...first, text: async () => `${await first.text()}<button data-url="${nextUrl}">More</button>` };
      const initial = await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => firstPage) });
      const second = response('Page two shoe');
      const secondPage = { ...second, text: async () => (await second.text()).replace('/shoe.html', '/page-two.html') };
      const more = await loadProductSearch('shoes', { previous: initial, loadMore: true, fetcher: jest.fn(async () => secondPage) });
      expect(more.sources[0].products.map((item) => item.title)).toEqual(['Page one shoe', 'Page two shoe']);
      expect(more.sources[0].pagesLoaded).toBe(2);

      jest.setSystemTime(new Date('2026-11-02T00:00:00Z'));
      await refreshSavedSearchSource('shoes', 'search-sun_sand_sports', jest.fn(async () => response('Page one shoe refreshed', 80)));

      const cached = await getProductSearchCache('shoes');
      const source = cached?.sources.find((entry) => entry.request.id === 'search-sun_sand_sports');
      expect(source?.products.map((item) => item.title).sort()).toEqual(['Page one shoe refreshed', 'Page two shoe']);
      expect(source?.products.find((item) => item.title === 'Page one shoe refreshed')).toEqual(expect.objectContaining({ priceMinor: 8000 }));
      expect(source?.products.find((item) => item.title === 'Page two shoe')).toEqual(expect.objectContaining({ priceMinor: 10000 }));
      expect(source?.pagesLoaded).toBe(2);
      expect(source?.nextUrl).toBeUndefined();
      expect(cached?.products.map((item) => item.title).sort()).toEqual(['Page one shoe refreshed', 'Page two shoe']);
    } finally {
      jest.useRealTimers();
    }
  });
  it('does not fetch when the query cache or source is missing', async () => {
    const evictedFetcher = jest.fn();
    await refreshSavedSearchSource('missing query', 'search-noon', evictedFetcher);
    expect(evictedFetcher).not.toHaveBeenCalled();

    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'nike_uae');
    await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => response('Running shoes')) });
    const missingSourceFetcher = jest.fn();
    await refreshSavedSearchSource('shoes', 'search-faces_uae', missingSourceFetcher);
    expect(missingSourceFetcher).not.toHaveBeenCalled();
  });
  it('revalidates page one while retaining later pages and their continuation cursor', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T00:00:00Z'));
    try {
      const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'sun_sand_sports');
      const page2Url = 'https://en-ae.sssports.com/on/demandware.store/Sites-UAE-Site/en_AE/Search-UpdateGrid?q=shoes&start=24&sz=24';
      const page3Url = 'https://en-ae.sssports.com/on/demandware.store/Sites-UAE-Site/en_AE/Search-UpdateGrid?q=shoes&start=48&sz=24';
      const page1 = response('Page one shoe', 100);
      const page1WithMore = { ...page1, text: async () => `${await page1.text()}<button data-url="${page2Url}">More</button>` };
      const initial = await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => page1WithMore) });
      const page2 = { ...response('Page two shoe', 100), text: async () => (await response('Page two shoe', 100).text()).replace('/shoe.html', '/page-two.html') };
      const page2WithMore = { ...page2, text: async () => `${await page2.text()}<button data-url="${page3Url}">More</button>` };
      const more = await loadProductSearch('shoes', { previous: initial, loadMore: true, fetcher: jest.fn(async () => page2WithMore) });
      expect(more.sources[0]).toEqual(expect.objectContaining({ pagesLoaded: 2, nextUrl: page3Url }));

      jest.setSystemTime(new Date('2026-11-02T00:00:00Z'));
      const refreshed = await loadProductSearch('shoes', {
        previous: more,
        revalidate: true,
        fetcher: jest.fn(async () => response('Page one shoe refreshed', 80))
      });
      expect(refreshed.products.map((item) => item.title).sort()).toEqual(['Page one shoe refreshed', 'Page two shoe']);
      expect(refreshed.sources[0]).toEqual(expect.objectContaining({ pagesLoaded: 2, nextUrl: page3Url }));
      const cached = await getProductSearchCache('shoes');
      expect(cached?.sources[0].products.map((item) => item.title).sort()).toEqual(['Page one shoe refreshed', 'Page two shoe']);
      expect(cached?.sources[0]).toEqual(expect.objectContaining({ pagesLoaded: 2, nextUrl: page3Url }));
    } finally {
      jest.useRealTimers();
    }
  });
  it('merges a background page-one refresh into current foreground pagination', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T00:00:00Z'));
    try {
      const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'sun_sand_sports');
      const nextUrl = 'https://en-ae.sssports.com/on/demandware.store/Sites-UAE-Site/en_AE/Search-UpdateGrid?q=shoes&start=24&sz=24';
      const first = response('Page one shoe', 100);
      const firstPage = { ...first, text: async () => `${await first.text()}<button data-url="${nextUrl}">More</button>` };
      const initial = await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => firstPage) });
      jest.setSystemTime(new Date('2026-11-02T00:00:00Z'));

      let releaseForeground!: () => void;
      let markForegroundStarted!: () => void;
      const foregroundStarted = new Promise<void>((resolve) => { markForegroundStarted = resolve; });
      const foregroundFetcher = jest.fn(() => new Promise((resolve) => {
        markForegroundStarted();
        releaseForeground = () => resolve({ ...response('Page two shoe'), text: async () => (await response('Page two shoe').text()).replace('/shoe.html', '/page-two.html') });
      }));
      const foreground = loadProductSearch('shoes', { previous: initial, loadMore: true, fetcher: foregroundFetcher as DiscoveryFetcher });
      await foregroundStarted;

      let releaseBackground!: () => void;
      let markBackgroundStarted!: () => void;
      const backgroundStarted = new Promise<void>((resolve) => { markBackgroundStarted = resolve; });
      const backgroundFetcher = jest.fn(() => new Promise((resolve) => {
        markBackgroundStarted();
        releaseBackground = () => resolve(response('Page one shoe refreshed', 80));
      }));
      const background = refreshSavedSearchSource('shoes', 'search-sun_sand_sports', backgroundFetcher as DiscoveryFetcher);
      await backgroundStarted;

      releaseForeground();
      await foreground;
      releaseBackground();
      expect(await background).toBe('ok');

      const cached = await getProductSearchCache('shoes');
      const source = cached?.sources.find((entry) => entry.request.id === 'search-sun_sand_sports');
      expect(source?.products.map((item) => item.title).sort()).toEqual(['Page one shoe refreshed', 'Page two shoe']);
      expect(source?.pagesLoaded).toBe(2);
      expect(source?.nextUrl).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });
  it('reports failed and cancelled background refreshes', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'nike_uae');
    await loadProductSearch('shoes', { requests, fetcher: jest.fn(async () => response('Running shoes')) });
    await expect(refreshSavedSearchSource('shoes', 'search-nike_uae', jest.fn().mockRejectedValue(new Error('offline')))).resolves.toBe('failed');
    await expect(refreshSavedSearchSource('shoes', 'search-nike_uae', jest.fn(), () => true)).resolves.toBe('cancelled');
  });

  it('uses newer persisted search observations when a return revalidation fails', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T00:00:00Z'));
    try {
      const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'nike_uae');
      const mounted = await loadProductSearch('shoes', {
        requests,
        fetcher: jest.fn(async () => response('Running shoes', 100))
      });
      jest.setSystemTime(new Date('2026-11-01T01:00:00Z'));
      await refreshSavedSearchSource('shoes', 'search-nike_uae', jest.fn(async () => response('Running shoes', 90)));

      jest.setSystemTime(new Date('2026-11-01T02:00:00Z'));
      const fetcher = jest.fn().mockRejectedValue(new Error('offline'));
      const revalidated = await loadProductSearch('shoes', {
        previous: mounted,
        revalidate: true,
        fetcher
      });
      expect(fetcher).toHaveBeenCalled();
      expect(revalidated.products.find((item) => item.siteKey === 'nike_uae')?.priceMinor).toBe(9000);
      const cached = await getProductSearchCache('shoes');
      expect(cached?.sources.find((source) => source.request.siteKey === 'nike_uae')?.products[0]?.priceMinor).toBe(9000);
    } finally {
      jest.useRealTimers();
    }
  });
});
