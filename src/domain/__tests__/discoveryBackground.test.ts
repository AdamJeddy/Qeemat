jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveDiscoveryAttempt, saveDiscoveryCache } from '../../data/discovery';
import { saveProductSearchCache } from '../../data/discoverySearch';
import { getDiscoveryBackgroundRun } from '../../data/discoveryWatch';
import { runDiscoveryBackgroundRefresh } from '../discoveryBackground';
import { setDiscoveryForegroundActive } from '../discoveryForeground';

const collectionProduct = {
  id: 'noon:1', siteKey: 'noon' as const, category: 'footwear' as const, brand: 'Nike', title: 'Shoe',
  url: 'https://www.noon.com/shoe', priceMinor: 10000, currency: 'AED', availability: 'in_stock' as const,
  observedAt: '2026-12-01T10:00:00.000Z'
};

const searchRequest = (id: string) => ({
  id, siteKey: 'noon' as const, label: 'Product search', category: 'general' as const,
  provider: 'html' as const, url: `https://www.noon.com/uae-en/search/?q=${id}`
});

beforeEach(async () => { await AsyncStorage.clear(); });

test('rotates bounded background work across cached collections and saved searches', async () => {
  const collections = jest.fn().mockResolvedValue(['a', 'b', 'c', 'd']);
  const searches = jest.fn().mockResolvedValue([{ query: 'sneakers', sourceId: 'search-nike_uae' }, { query: 'jeans', sourceId: 'search-zara_uae-woman' }]);
  const refreshCollection = jest.fn().mockResolvedValue(undefined);
  const refreshSearch = jest.fn().mockResolvedValue(undefined);
  const dependencies = {
    collections, searches, refreshCollection, refreshSearch,
    // Existing rotation contract: rotate saved sources regardless of cache freshness.
    isCollectionEligible: async () => true,
    isSearchEligible: async () => true
  };
  await runDiscoveryBackgroundRefresh(dependencies);
  expect(refreshCollection.mock.calls.length + refreshSearch.mock.calls.length).toBe(3);
  expect(refreshCollection).toHaveBeenCalled();
  expect(refreshSearch).toHaveBeenCalled();
  await runDiscoveryBackgroundRefresh(dependencies);
  expect(refreshCollection.mock.calls.length + refreshSearch.mock.calls.length).toBe(6);
  expect(new Set(refreshCollection.mock.calls.map(([id]) => id))).toEqual(new Set(['a', 'b', 'c', 'd']));
});

test('continues to other sources when a retailer fails', async () => {
  const refreshCollection = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await runDiscoveryBackgroundRefresh({ collections: async () => ['a', 'b'], searches: async () => [], refreshCollection, refreshSearch: jest.fn() });
  expect(refreshCollection).toHaveBeenCalledTimes(2);
  expect(await getDiscoveryBackgroundRun()).toEqual(expect.objectContaining({ failedCount: 1 }));
});

test('keeps rotating past fresh sources instead of restarting at the first eligible source', async () => {
  const ids = Array.from({ length: 20 }, (_value, index) => `c${String(index + 1).padStart(2, '0')}`);
  let clock = 0;
  const refreshedAt = new Map<string, number>();
  const refreshCollection = jest.fn(async (id: string) => {
    refreshedAt.set(id, clock);
  });
  const dependencies = {
    collections: async () => ids,
    searches: async () => [],
    watch: async () => ({ version: 1 as const, defaultCollectionIds: [], seenCollectionSources: [], seenSearchSources: [] }),
    refreshCollection,
    refreshSearch: jest.fn(),
    isCollectionEligible: async (id: string) => {
      const last = refreshedAt.get(id);
      return last === undefined || clock - last >= 24 * 60 * 60 * 1000;
    },
    isSearchEligible: async () => false,
    shouldYield: () => false,
    now: () => clock,
    budgetMs: 60_000
  };

  for (let run = 0; run < 8; run += 1) {
    clock = run * 6 * 60 * 60 * 1000;
    await runDiscoveryBackgroundRefresh(dependencies);
  }

  expect(new Set(refreshCollection.mock.calls.map(([id]) => id))).toEqual(new Set(ids));
});

test('prioritises default Explore feed and seen sources before cached fallback sources', async () => {
  const calls: string[] = [];
  const dependencies = {
    collections: async () => ['cached-a'],
    searches: async () => [{ query: 'saved', sourceId: 'search-saved' }],
    watch: async () => ({
      version: 1 as const,
      defaultCollectionIds: ['default-uncached'],
      seenCollectionSources: [{ id: 'seen-a', seenAt: '2026-12-01T10:00:00.000Z' }],
      seenSearchSources: [{ query: 'seen', sourceId: 'search-seen', seenAt: '2026-12-01T10:00:00.000Z' }]
    }),
    isCollectionEligible: async () => true,
    isSearchEligible: async () => true,
    refreshCollection: async (id: string) => { calls.push(`collection:${id}`); },
    refreshSearch: async (query: string, sourceId: string) => { calls.push(`search:${query}:${sourceId}`); },
    saveRun: async () => undefined
  };
  await runDiscoveryBackgroundRefresh(dependencies);
  expect(calls).toEqual(['collection:default-uncached', 'collection:seen-a', 'search:seen:search-seen']);
});

test('returns to eligible default/seen sources even when the rotation cursor sits in the fallback list', async () => {
  await AsyncStorage.setItem('qeemat.discovery.background.cursor.v1', JSON.stringify(['collection', 'fallback-b']));
  const calls: string[] = [];
  await runDiscoveryBackgroundRefresh({
    collections: async () => ['fallback-a', 'fallback-b', 'fallback-c'],
    searches: async () => [],
    watch: async () => ({
      version: 1 as const,
      defaultCollectionIds: ['default-a'],
      seenCollectionSources: [],
      seenSearchSources: []
    }),
    isCollectionEligible: async () => true,
    isSearchEligible: async () => true,
    refreshCollection: async (id: string) => { calls.push(id); },
    refreshSearch: jest.fn(),
    saveRun: async () => undefined
  });
  expect(calls).toEqual(['default-a', 'fallback-a', 'fallback-b']);
});

test('skips fresh and recently failed collections before consuming batch slots', async () => {
  const now = Date.parse('2026-12-01T10:00:00.000Z');
  const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
  try {
    await saveDiscoveryCache('fresh', [collectionProduct], new Date(now).toISOString());
    await saveDiscoveryAttempt('failed', true);
    const refreshCollection = jest.fn().mockResolvedValue(undefined);
    await runDiscoveryBackgroundRefresh({
      collections: async () => ['fresh', 'failed', 'stale-1', 'stale-2', 'stale-3'],
      searches: async () => [],
      refreshCollection,
      refreshSearch: jest.fn()
    });
    expect(refreshCollection.mock.calls.map(([id]) => id)).toEqual(['stale-1', 'stale-2', 'stale-3']);
    expect(await getDiscoveryBackgroundRun()).toEqual(expect.objectContaining({
      stopReason: 'batch-complete',
      skippedSourceCount: 2,
      attemptedKeys: [JSON.stringify(['collection', 'stale-1']), JSON.stringify(['collection', 'stale-2']), JSON.stringify(['collection', 'stale-3'])]
    }));
  } finally {
    nowSpy.mockRestore();
  }
});

test('skips evicted and recently refreshed search sources before fetching', async () => {
  const now = Date.parse('2026-12-01T10:00:00.000Z');
  const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
  try {
    await saveProductSearchCache({
      query: 'shoes',
      products: [],
      sources: [
        { request: searchRequest('search-fresh'), status: 'ready', products: [], observedAt: new Date(now).toISOString() },
        { request: searchRequest('search-old'), status: 'ready', products: [], observedAt: '2026-11-30T10:00:00.000Z' }
      ]
    });
    const refreshSearch = jest.fn().mockResolvedValue(undefined);
    await runDiscoveryBackgroundRefresh({
      collections: async () => [],
      searches: async () => [
        { query: 'shoes', sourceId: 'search-fresh' },
        { query: 'shoes', sourceId: 'search-old' },
        { query: 'evicted-query', sourceId: 'search-noon' }
      ],
      refreshCollection: jest.fn(),
      refreshSearch
    });
    expect(refreshSearch.mock.calls).toEqual([['shoes', 'search-old']]);
  } finally {
    nowSpy.mockRestore();
  }
});

test('keeps saved search work bounded across runs', async () => {
  const searches = Array.from({ length: 60 }, (_, index) => ({ query: `query-${index}`, sourceId: 'search-noon' }));
  const seen = new Set<string>();
  const refreshSearch = jest.fn(async (query: string, sourceId: string) => { seen.add(`${query}:${sourceId}`); });
  for (let run = 0; run < 16; run++) {
    await runDiscoveryBackgroundRefresh({
      collections: async () => [],
      searches: async () => searches,
      refreshCollection: jest.fn(),
      refreshSearch,
      isSearchEligible: async () => true,
      saveRun: async () => undefined
    });
  }
  expect(seen.size).toBe(48);
  expect(seen.has('query-0:search-noon')).toBe(true);
  expect(seen.has('query-59:search-noon')).toBe(false);
});

test('applies the search cap to eligible fallback sources, not ineligible seen entries', async () => {
  const seenSearchSources = Array.from({ length: 40 }, (_, index) => ({
    query: `a-seen-${index}`, sourceId: 'search-seen', seenAt: '2026-12-01T10:00:00.000Z'
  }));
  const fallback = Array.from({ length: 10 }, (_, index) => ({ query: `z-fallback-${index}`, sourceId: 'search-fallback' }));
  const refreshed: string[] = [];
  for (let run = 0; run < 5; run++) {
    await runDiscoveryBackgroundRefresh({
      collections: async () => [],
      searches: async () => fallback,
      watch: async () => ({ version: 1 as const, defaultCollectionIds: [], seenCollectionSources: [], seenSearchSources }),
      refreshCollection: jest.fn(),
      refreshSearch: async (query: string) => { refreshed.push(query); },
      isSearchEligible: async (query: string) => query.startsWith('z-fallback-'),
      saveRun: async () => undefined
    });
  }
  expect(new Set(refreshed)).toEqual(new Set(fallback.map((source) => source.query)));
});

test('reports returned refresh failures instead of counting only thrown jobs', async () => {
  await runDiscoveryBackgroundRefresh({
    collections: async () => ['failed-collection', 'ok-collection'],
    searches: async () => [{ query: 'shoes', sourceId: 'search-failed' }],
    refreshCollection: async (id: string) => id === 'failed-collection' ? 'failed' : 'ok',
    refreshSearch: async () => 'failed',
    isCollectionEligible: async () => true,
    isSearchEligible: async () => true
  });
  const status = await getDiscoveryBackgroundRun();
  expect(status).toEqual(expect.objectContaining({
    failedCount: 2,
    stopReason: 'batch-complete',
    attemptedKeys: [JSON.stringify(['collection', 'failed-collection']), JSON.stringify(['search', 'shoes', 'search-failed']), JSON.stringify(['collection', 'ok-collection'])]
  }));
});

test('counts a real failed collection refresh from the default refresh path', async () => {
  const originalFetch = globalThis.fetch;
  const waitSpy = jest.spyOn(require('../backgroundScheduler'), 'waitForDiscoveryTimeout').mockResolvedValue(undefined);
  globalThis.fetch = jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
  try {
    await runDiscoveryBackgroundRefresh({
      collections: async () => ['decathlon-fitness'],
      searches: async () => [],
      watch: async () => ({ version: 1 as const, defaultCollectionIds: [], seenCollectionSources: [], seenSearchSources: [] }),
      refreshSearch: jest.fn()
    });
    expect(await getDiscoveryBackgroundRun()).toEqual(expect.objectContaining({
      failedCount: 1,
      stopReason: 'batch-complete',
      attemptedKeys: [JSON.stringify(['collection', 'decathlon-fitness'])]
    }));
  } finally {
    globalThis.fetch = originalFetch;
    waitSpy.mockRestore();
  }
});

test('stops cleanly when a background job is cancelled by foreground activity', async () => {
  await runDiscoveryBackgroundRefresh({
    collections: async () => ['a', 'b'],
    searches: async () => [],
    refreshCollection: async () => 'cancelled',
    refreshSearch: jest.fn(),
    isCollectionEligible: async () => true
  });
  expect(await getDiscoveryBackgroundRun()).toEqual(expect.objectContaining({
    stopReason: 'yield',
    failedCount: 0,
    attemptedKeys: [JSON.stringify(['collection', 'a'])]
  }));
});

test('yields when Explore is foregrounded without an explicit shouldYield override', async () => {
  const refreshCollection = jest.fn();
  setDiscoveryForegroundActive(true);
  try {
    await runDiscoveryBackgroundRefresh({
      collections: async () => ['a'],
      searches: async () => [],
      refreshCollection,
      refreshSearch: jest.fn(),
      isCollectionEligible: async () => true
    });
    expect(refreshCollection).not.toHaveBeenCalled();
    expect(await getDiscoveryBackgroundRun()).toEqual(expect.objectContaining({ stopReason: 'yield' }));
  } finally {
    setDiscoveryForegroundActive(false);
  }
});

test('captures the real run start before loading sources and eligibility', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-15T10:00:00.000Z'));
  let releaseCollections!: (ids: string[]) => void;
  let savedRun: Record<string, unknown> | undefined;
  try {
    const pending = runDiscoveryBackgroundRefresh({
      collections: () => new Promise<string[]>((resolve) => { releaseCollections = resolve; }),
      searches: async () => [],
      watch: async () => ({ version: 1 as const, defaultCollectionIds: [], seenCollectionSources: [], seenSearchSources: [] }),
      refreshCollection: jest.fn(),
      refreshSearch: jest.fn(),
      isCollectionEligible: async () => false,
      saveRun: async (run) => { savedRun = run; }
    });
    await Promise.resolve();
    jest.setSystemTime(new Date('2026-12-15T10:00:07.000Z'));
    releaseCollections(['a']);
    await pending;
    expect(savedRun).toEqual(expect.objectContaining({
      lastStartedAt: '2026-12-15T10:00:00.000Z',
      lastCompletedAt: '2026-12-15T10:00:07.000Z'
    }));
  } finally {
    jest.useRealTimers();
  }
});

test('stops cleanly when the wall-clock budget is exhausted', async () => {
  const times = [1000, 1200, 1500, 1500, 1500];
  const now = jest.fn(() => times.shift() ?? 99999);
  const refreshCollection = jest.fn().mockResolvedValue(undefined);
  await runDiscoveryBackgroundRefresh({
    collections: async () => ['a', 'b', 'c'],
    searches: async () => [],
    refreshCollection,
    refreshSearch: jest.fn(),
    isCollectionEligible: async () => true,
    shouldYield: () => false,
    now,
    budgetMs: 400
  });
  expect(refreshCollection.mock.calls.map(([id]) => id)).toEqual(['a']);
  expect(await getDiscoveryBackgroundRun()).toEqual(expect.objectContaining({
    stopReason: 'budget',
    attemptedKeys: [JSON.stringify(['collection', 'a'])]
  }));
});

test('yields cleanly without starting work while foreground Explore is active', async () => {
  const refreshCollection = jest.fn().mockResolvedValue(undefined);
  const refreshSearch = jest.fn();
  await runDiscoveryBackgroundRefresh({
    collections: async () => ['a', 'b'],
    searches: async () => [{ query: 'shoes', sourceId: 'search-noon' }],
    refreshCollection,
    refreshSearch,
    isCollectionEligible: async () => true,
    isSearchEligible: async () => true,
    shouldYield: () => true
  });
  expect(refreshCollection).not.toHaveBeenCalled();
  expect(refreshSearch).not.toHaveBeenCalled();
  expect(await getDiscoveryBackgroundRun()).toEqual(expect.objectContaining({ stopReason: 'yield', attemptedKeys: [] }));
});

test('native deadline aborts a stalled request even without JavaScript timers', async () => {
  let expire!: () => void;
  const wait = jest.fn(() => new Promise<void>((resolve) => { expire = resolve; }));
  const fetcher = jest.fn((_url, options) => new Promise<any>((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  const { createBackgroundFetcher } = require('../discoveryBackground');
  const pending = createBackgroundFetcher(fetcher, wait)('https://example.test');
  expire();
  await expect(pending).rejects.toThrow();
  expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
});

test('native deadline also covers a stalled response body', async () => {
  let expire!: () => void;
  const wait = () => new Promise<void>((resolve) => { expire = resolve; });
  const { createBackgroundFetcher } = require('../discoveryBackground');
  const response = await createBackgroundFetcher(async () => ({ ok: true, json: () => new Promise(() => {}) }), wait)('https://example.test');
  const body = response.json();
  expire();
  await expect(body).rejects.toThrow('timed out');
});
