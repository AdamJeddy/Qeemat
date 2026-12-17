jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../webViewFetcher', () => ({ fetchPageHtmlViaWebView: jest.fn().mockResolvedValue(null) }));

import AsyncStorage from '@react-native-async-storage/async-storage';

import { loadTrackedAlternativesSearch, TrackedAlternativesSearchResult } from '../trackedAlternativesSearch';
import { buildSearchRequests } from '../discoverySearch';

const hostOf = (value: string) => /^https?:\/\/([^/?#]+)/i.exec(value)?.[1]?.toLowerCase() ?? '';
const response = (name: string) => ({
  ok: true,
  json: async () => ({}),
  text: async () => `<script type="application/ld+json">${JSON.stringify({
    '@type': 'Product',
    name,
    url: '/shoe.html',
    offers: { price: 100 }
  })}</script>`
});

describe('tracked alternatives search runner', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('keeps every observed listing card so conservative matching is not limited to query-token matches', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'nike_uae');
    const result = await loadTrackedAlternativesSearch('shoes', {
      requests,
      fetcher: jest.fn(async () => response('Cotton shirt'))
    });
    expect(result.query).toBe('shoes');
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({ status: 'ready' });
    expect(result.sources[0].products.map((product) => product.title)).toEqual(['Cotton shirt']);
  });

  it('distinguishes ready, verified empty and unavailable sources while streaming updates', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => ['nike_uae', 'sun_sand_sports', 'faces_uae'].includes(request.siteKey));
    const updates: TrackedAlternativesSearchResult[] = [];
    const fetcher = jest.fn(async (url: string) => {
      if (url.includes('nike.ae')) {
        return response('Running shoes');
      }
      if (url.includes('sssports')) {
        return { ...response(''), text: async () => '<h1>No results for shoes</h1>' };
      }
      throw new Error('offline');
    });
    const result = await loadTrackedAlternativesSearch('shoes', {
      requests,
      fetcher,
      htmlFetcher: jest.fn().mockResolvedValue(null),
      onUpdate: (value) => updates.push(value)
    });
    expect(updates.length).toBeGreaterThan(1);
    expect(updates[0].sources.every((source) => source.status === 'loading')).toBe(true);
    expect(result.sources.map((source) => source.status)).toEqual(['ready', 'empty', 'unavailable']);
    expect(result.sources[0].products[0].title).toBe('Running shoes');
    expect(result.sources[1].products).toEqual([]);
  });

  it('publishes fast HTTP stores without waiting for browser-only stores', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => ['nike_uae', 'sun_sand_sports', 'adidas', 'puma_uae'].includes(request.siteKey));
    let fallbackStarted!: () => void;
    const started = new Promise<void>((resolve) => { fallbackStarted = resolve; });
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => { releaseGate = resolve; });
    let fastProductShown = false;
    const htmlFetcher = jest.fn(async () => {
      fallbackStarted();
      await gate;
      return null;
    });
    const pending = loadTrackedAlternativesSearch('shoes', {
      requests,
      htmlFetcher,
      fetcher: jest.fn(async (url: string) => hostOf(url) === 'ae.puma.com'
        ? response('Running shoes')
        : { ...response(''), ok: false, text: async () => 'Blocked' }),
      onUpdate: (value) => {
        if (value.sources.some((source) => source.request.siteKey === 'puma_uae' && source.status === 'ready')) {
          fastProductShown = true;
        }
      }
    });
    await started;
    expect(fastProductShown).toBe(true);
    releaseGate();
    const result = await pending;
    expect(result.sources.find((source) => source.request.siteKey === 'puma_uae')?.status).toBe('ready');
    expect(result.sources.find((source) => source.request.siteKey === 'nike_uae')?.status).toBe('unavailable');
  });

  it('recovers a browser-protected store through the WebView fallback', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'adidas');
    const htmlFetcher = jest.fn().mockResolvedValue(await response('Running shoes').text());
    const result = await loadTrackedAlternativesSearch('shoes', {
      requests,
      fetcher: jest.fn(async () => ({ ...response(''), ok: true, text: async () => '<html>challenge shell</html>' })),
      htmlFetcher
    });
    expect(htmlFetcher).toHaveBeenCalledWith(requests[0].url, undefined);
    expect(result.sources[0].status).toBe('ready');
    expect(result.sources[0].products[0].title).toBe('Running shoes');
  });

  it('stops publishing and does not keep working after cancellation', async () => {
    let cancelled = false;
    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'nike_uae');
    const updates: TrackedAlternativesSearchResult[] = [];
    const htmlFetcher = jest.fn().mockResolvedValue(null);
    const result = await loadTrackedAlternativesSearch('shoes', {
      requests,
      htmlFetcher,
      isCancelled: () => cancelled,
      fetcher: jest.fn(async () => {
        cancelled = true;
        return response('Running shoes');
      }),
      onUpdate: (value) => updates.push(value)
    });
    expect(updates).toHaveLength(1);
    expect(updates[0].sources[0].status).toBe('loading');
    expect(result.sources[0].status).toBe('loading');
    expect(htmlFetcher).not.toHaveBeenCalled();
  });

  it('does not write Explore search cache, saved sources, observations or detail cache', async () => {
    const requests = buildSearchRequests('shoes').filter((request) => request.siteKey === 'nike_uae');
    await loadTrackedAlternativesSearch('shoes', {
      requests,
      fetcher: jest.fn(async () => response('Running shoes'))
    });
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
    expect(await AsyncStorage.getItem('qeemat.discovery.search.v1')).toBeNull();
    expect(await AsyncStorage.getItem('qeemat.discovery.search.sources.v1')).toBeNull();
    expect(await AsyncStorage.getItem('qeemat.tracked.alternatives.v1')).toBeNull();
  });

  it('returns an empty result for an empty request list', async () => {
    const result = await loadTrackedAlternativesSearch('  ', { requests: [] });
    expect(result).toEqual({ query: '', observedAt: expect.any(String), sources: [] });
  });
});
