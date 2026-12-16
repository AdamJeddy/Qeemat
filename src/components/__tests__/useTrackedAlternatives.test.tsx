import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import renderer, { act } from 'react-test-renderer';

import { useTrackedAlternatives, type TrackedAlternativesViewState } from '../useTrackedAlternatives';
import { buildTrackedSearchQuery, resolveTrackedBrand } from '../../domain/trackedAlternatives';
import { buildSearchRequests } from '../../domain/discoverySearch';
import type {
  TrackedAlternativesSearchOptions,
  TrackedAlternativesSearchResult,
  TrackedAlternativesSourceResult
} from '../../domain/trackedAlternativesSearch';
import type { TrackedAlternativesSnapshot } from '../../data/trackedAlternativesCache';
import type { DiscoveryProduct, SiteKey, TrackedProduct } from '../../domain/types';

jest.mock('../../data/trackedAlternativesCache', () => ({
  getTrackedAlternativesSnapshot: jest.fn(),
  saveTrackedAlternativesSnapshot: jest.fn(),
  TRACKED_ALTERNATIVES_CACHE_VERSION: 3,
  TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS: 24 * 60 * 60 * 1000
}));
jest.mock('../../domain/trackedAlternativesSearch', () => ({
  loadTrackedAlternativesSearch: jest.fn()
}));

const mockGetSnapshot = jest.requireMock('../../data/trackedAlternativesCache').getTrackedAlternativesSnapshot as jest.Mock;
const mockSaveSnapshot = jest.requireMock('../../data/trackedAlternativesCache').saveTrackedAlternativesSnapshot as jest.Mock;
const mockLoadSearch = jest.requireMock('../../domain/trackedAlternativesSearch').loadTrackedAlternativesSearch as jest.Mock;

const OBSERVED_AT = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const SAVED_AT = new Date().toISOString();
const QUERY = 'Nike air zoom pegasus 41';
const PEGASUS = 'Nike Air Zoom Pegasus 41 Running Shoes';
const CLAIM_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function listing(siteKey: SiteKey, overrides: Partial<DiscoveryProduct> = {}): DiscoveryProduct {
  const id = overrides.id ?? `${siteKey}-pegasus`;
  return {
    id,
    siteKey,
    category: 'footwear',
    brand: 'Nike',
    title: PEGASUS,
    url: `https://www.${siteKey.replace(/_/g, '')}.com/products/${id}`,
    priceMinor: 37900,
    currency: 'AED',
    availability: 'in_stock',
    observedAt: OBSERVED_AT,
    ...overrides
  };
}

function tracked(overrides: Partial<TrackedProduct> = {}): TrackedProduct {
  return {
    id: 1,
    url: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
    canonicalUrl: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
    siteKey: 'noon',
    title: PEGASUS,
    brand: 'Nike',
    currency: 'AED',
    currentPriceMinor: 41900,
    lastAvailability: 'in_stock',
    lastErrorCode: 'ok',
    lastCheckedAt: OBSERVED_AT,
    alertMode: 'price_drop',
    checkPreference: 'daily',
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: OBSERVED_AT,
    ...overrides
  };
}

function requestFor(siteKey: SiteKey) {
  return buildSearchRequests(QUERY).find((request) => request.siteKey === siteKey)!;
}

function source(
  siteKey: SiteKey,
  status: TrackedAlternativesSourceResult['status'],
  products: DiscoveryProduct[] = []
): TrackedAlternativesSourceResult {
  return { request: requestFor(siteKey), status, products, ...(status !== 'unavailable' ? { observedAt: OBSERVED_AT } : {}) };
}

function searchResult(sources: TrackedAlternativesSourceResult[]): TrackedAlternativesSearchResult {
  return { query: QUERY, observedAt: OBSERVED_AT, sources };
}

function snapshotFor(product: TrackedProduct, candidates: DiscoveryProduct[], coverage: TrackedAlternativesSnapshot['coverage']): TrackedAlternativesSnapshot {
  return {
    version: 3,
    query: buildTrackedSearchQuery(product)!,
    title: product.title,
    brand: resolveTrackedBrand(product),
    candidates,
    coverage,
    observedAt: OBSERVED_AT,
    savedAt: SAVED_AT
  };
}

let latestState!: TrackedAlternativesViewState;
let check!: () => void;

function Harness({ product }: { product: TrackedProduct }) {
  const hook = useTrackedAlternatives(product);
  latestState = hook.state;
  check = hook.check;
  return null;
}

async function flush(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 4; index++) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  });
}

async function mount(product: TrackedProduct = tracked()): Promise<renderer.ReactTestRenderer> {
  let tree: renderer.ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<Harness product={product} />);
    await Promise.resolve();
  });
  await flush();
  return tree!;
}

describe('useTrackedAlternatives', () => {
  beforeEach(() => {
    mockGetSnapshot.mockReset().mockResolvedValue(undefined);
    mockSaveSnapshot.mockReset().mockResolvedValue(undefined);
    mockLoadSearch.mockReset();
    latestState = undefined as unknown as TrackedAlternativesViewState;
    check = () => undefined;
  });

  it('reads only the local snapshot on mount and never searches automatically', async () => {
    const product = tracked();
    const candidate = listing('amazon_ae', { id: 'amazon', priceMinor: 37900 });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [candidate], { totalStores: 19, checkedStores: 1, unavailableStores: [] }));
    const tree = await mount(product);

    expect(mockGetSnapshot).toHaveBeenCalledWith(product.id);
    expect(mockLoadSearch).not.toHaveBeenCalled();
    expect(latestState).toMatchObject({
      hasData: true,
      fromCache: true,
      searching: false,
      query: QUERY,
      coverage: { totalStores: 19, checkedStores: 1, unavailableStores: [] }
    });
    expect(latestState.offers.map((offer) => offer.product.id)).toEqual(['amazon']);
    expect(latestState.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 4000 });
    expect(latestState.reference).toMatchObject({ claimable: true, priceMinor: 41900 });
    expect(latestState.canCheck).toBe(true);
    await act(async () => tree.unmount());
  });

  it('ignores a cached snapshot whose tracked title, brand or query changed', async () => {
    const product = tracked();
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [listing('amazon_ae')], { totalStores: 19, checkedStores: 1, unavailableStores: [] }));
    const tree = await mount({ ...product, title: 'Nike Air Force 1 07 Shoes' });
    expect(latestState.hasData).toBe(false);
    expect(latestState.offers).toEqual([]);
    expect(mockLoadSearch).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('keeps saved rows but suppresses claims when the cached snapshot is older than the claim window', async () => {
    const product = tracked();
    const candidate = listing('amazon_ae', { id: 'amazon', priceMinor: 37900 });
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    mockGetSnapshot.mockResolvedValueOnce({
      ...snapshotFor(product, [candidate], { totalStores: 19, checkedStores: 1, unavailableStores: [] }),
      observedAt: old,
      savedAt: old
    });
    const tree = await mount(product);
    expect(latestState).toMatchObject({ hasData: true, fromCache: true });
    expect(latestState.offers).toHaveLength(1);
    expect(latestState.offers[0]).toMatchObject({ claimEligible: false, reason: 'prices_stale' });
    expect(latestState.reference).toMatchObject({ claimable: false, reason: 'prices_stale' });
    expect(latestState.summary).toMatchObject({ kind: 'reference-unavailable' });
    expect(latestState.summary?.savingMinor).toBeUndefined();
    expect(mockLoadSearch).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('ignores a cached snapshot from an older cache version', async () => {
    const product = tracked();
    mockGetSnapshot.mockResolvedValueOnce({
      ...snapshotFor(product, [listing('amazon_ae')], { totalStores: 19, checkedStores: 1, unavailableStores: [] }),
      version: 1
    });
    const tree = await mount(product);
    expect(latestState.hasData).toBe(false);
    expect(latestState.offers).toEqual([]);
    expect(mockLoadSearch).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('searches only when check is called, streams partial rows and saves the final snapshot', async () => {
    const product = tracked();
    let options!: TrackedAlternativesSearchOptions;
    let resolveSearch!: (result: TrackedAlternativesSearchResult) => void;
    mockLoadSearch.mockImplementationOnce((_query: string, searchOptions: TrackedAlternativesSearchOptions) => {
      options = searchOptions;
      return new Promise<TrackedAlternativesSearchResult>((resolve) => { resolveSearch = resolve; });
    });
    const tree = await mount(product);

    act(() => check());
    expect(latestState.searching).toBe(true);
    expect(mockLoadSearch).toHaveBeenCalledTimes(1);
    expect(mockLoadSearch.mock.calls[0][0]).toBe(QUERY);
    expect(options.requests?.every((request) => request.siteKey !== 'noon')).toBe(true);
    expect(options.requests?.length).toBe(26);
    expect(latestState.coverage.totalStores).toBe(19);

    const amazon = listing('amazon_ae', { id: 'amazon', title: "Nike Air Zoom Pegasus 41 Men's Running Shoes", priceMinor: 37900 });
    act(() => options.onUpdate?.(searchResult([source('amazon_ae', 'ready', [amazon])])));
    expect(latestState.offers.map((offer) => offer.product.id)).toEqual(['amazon']);
    expect(latestState.summary?.kind).toBe('cheaper-elsewhere');
    expect(latestState.searching).toBe(true);

    const sun = listing('sun_sand_sports', { id: 'sun', priceMinor: 40900 });
    await act(async () => {
      resolveSearch(searchResult([source('amazon_ae', 'ready', [amazon]), source('sun_sand_sports', 'ready', [sun])]));
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(latestState.searching).toBe(false);
    expect(latestState.fromCache).toBe(false);
    expect(latestState.offers.map((offer) => offer.product.siteKey)).toEqual(['amazon_ae', 'sun_sand_sports']);
    expect(latestState.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 4000, comparedOfferCount: 2 });
    expect(mockSaveSnapshot).toHaveBeenCalledTimes(1);
    expect(mockSaveSnapshot.mock.calls[0][0]).toBe(product.id);
    expect(mockSaveSnapshot.mock.calls[0][1]).toMatchObject({
      query: QUERY,
      title: product.title,
      brand: 'Nike',
      coverage: { totalStores: 19, checkedStores: 2, unavailableStores: [] },
      candidates: expect.arrayContaining([expect.objectContaining({ id: 'amazon' }), expect.objectContaining({ id: 'sun' })])
    });
    await act(async () => tree.unmount());
  });

  it('cancels an in-flight search on unmount and never saves or publishes its result', async () => {
    const product = tracked();
    let options!: TrackedAlternativesSearchOptions;
    let resolveSearch!: (result: TrackedAlternativesSearchResult) => void;
    mockLoadSearch.mockImplementationOnce((_query: string, searchOptions: TrackedAlternativesSearchOptions) => {
      options = searchOptions;
      return new Promise<TrackedAlternativesSearchResult>((resolve) => { resolveSearch = resolve; });
    });
    const tree = await mount(product);
    act(() => check());
    expect(options.isCancelled?.()).toBe(false);
    await act(async () => tree.unmount());
    expect(options.isCancelled?.()).toBe(true);
    await act(async () => {
      resolveSearch(searchResult([source('amazon_ae', 'ready', [listing('amazon_ae')])]));
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    expect(mockSaveSnapshot).not.toHaveBeenCalled();
  });

  it('cancels and ignores stale results when the tracked product identity changes', async () => {
    const product = tracked();
    const otherProduct = tracked({ id: 2, title: 'Nike Air Force 1 07 Shoes', currentPriceMinor: 39900 });
    let options!: TrackedAlternativesSearchOptions;
    let resolveSearch!: (result: TrackedAlternativesSearchResult) => void;
    mockLoadSearch.mockImplementationOnce((_query: string, searchOptions: TrackedAlternativesSearchOptions) => {
      options = searchOptions;
      return new Promise<TrackedAlternativesSearchResult>((resolve) => { resolveSearch = resolve; });
    });
    const tree = await mount(product);
    act(() => check());

    await act(async () => {
      tree.update(<Harness product={otherProduct} />);
      await Promise.resolve();
    });
    await flush();
    expect(options.isCancelled?.()).toBe(true);
    expect(latestState.hasData).toBe(false);
    expect(latestState.query).toBe('Nike air force 1 7');

    // Late callbacks from the superseded query must not publish or save.
    act(() => options.onUpdate?.(searchResult([source('amazon_ae', 'ready', [listing('amazon_ae')])])));
    await act(async () => {
      resolveSearch(searchResult([source('amazon_ae', 'ready', [listing('amazon_ae')])]));
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(latestState.offers).toEqual([]);
    expect(mockSaveSnapshot).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('keeps cached rows when a refresh cannot reach any store', async () => {
    const product = tracked();
    const candidate = listing('amazon_ae', { id: 'amazon', priceMinor: 37900 });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [candidate], { totalStores: 19, checkedStores: 1, unavailableStores: [] }));
    mockLoadSearch.mockResolvedValueOnce(searchResult([source('amazon_ae', 'unavailable')]));
    const tree = await mount(product);
    expect(latestState.fromCache).toBe(true);

    await act(async () => {
      check();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(latestState).toMatchObject({
      searching: false,
      hasData: true,
      fromCache: true,
      searchIssue: 'failed'
    });
    expect(latestState.offers.map((offer) => offer.product.id)).toEqual(['amazon']);
    expect(mockSaveSnapshot).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('saves partial coverage and reports unavailable stores when some sources fail', async () => {
    const product = tracked();
    const amazon = listing('amazon_ae', { id: 'amazon', priceMinor: 37900 });
    mockLoadSearch.mockResolvedValueOnce(searchResult([
      source('amazon_ae', 'ready', [amazon]),
      source('sun_sand_sports', 'unavailable')
    ]));
    const tree = await mount(product);
    await act(async () => {
      check();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(latestState).toMatchObject({
      searchIssue: 'partial',
      searching: false,
      hasData: true,
      coverage: { totalStores: 19, checkedStores: 1, unavailableStores: ['sun_sand_sports'] }
    });
    expect(mockSaveSnapshot).toHaveBeenCalledWith(product.id, expect.objectContaining({
      coverage: { totalStores: 19, checkedStores: 1, unavailableStores: ['sun_sand_sports'] }
    }));
    await act(async () => tree.unmount());
  });

  it('reports failure without saving when the first search cannot reach any store', async () => {
    const product = tracked();
    mockLoadSearch.mockResolvedValueOnce(searchResult([source('amazon_ae', 'unavailable')]));
    const tree = await mount(product);
    await act(async () => {
      check();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(latestState).toMatchObject({ searching: false, hasData: false, fromCache: false, searchIssue: 'failed' });
    expect(latestState.offers).toEqual([]);
    expect(mockSaveSnapshot).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('can search for a tracked store that is not part of product search', async () => {
    const product = tracked({ id: 3, siteKey: 'sharaf_dg', title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', currentPriceMinor: 450000 });
    mockLoadSearch.mockResolvedValueOnce(searchResult([source('amazon_ae', 'ready', [
      listing('amazon_ae', { id: 'iphone', title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', priceMinor: 420000 })
    ])]));
    const tree = await mount(product);
    expect(latestState.coverage.totalStores).toBe(20);
    expect(latestState.query).toBe('Apple 16 pro 128gb');
    await act(async () => {
      check();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(mockLoadSearch).toHaveBeenCalledTimes(1);
    expect(mockSaveSnapshot).toHaveBeenCalledTimes(1);
    expect(latestState.summary?.kind).toBe('cheaper-elsewhere');
    await act(async () => tree.unmount());
  });

  it('suppresses claims when a retained live result becomes stale on foregrounding', async () => {
    const product = tracked();
    const liveObservedAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const amazon = listing('amazon_ae', { id: 'amazon', priceMinor: 37900, observedAt: liveObservedAt });
    const liveResult: TrackedAlternativesSearchResult = {
      query: QUERY,
      observedAt: liveObservedAt,
      sources: [{ request: requestFor('amazon_ae'), status: 'ready', products: [amazon], observedAt: liveObservedAt }]
    };
    const handlers: ((state: AppStateStatus) => void)[] = [];
    const remove = jest.fn();
    (AppState.addEventListener as unknown as jest.Mock).mockImplementationOnce((_type: string, handler: (state: AppStateStatus) => void) => {
      handlers.push(handler);
      return { remove };
    });
    const now = jest.spyOn(Date, 'now');
    try {
      mockLoadSearch.mockResolvedValueOnce(liveResult);
      const tree = await mount(product);
      await act(async () => {
        check();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(latestState.fromCache).toBe(false);
      expect(latestState.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 4000 });

      const staleNow = Date.parse(liveObservedAt) + CLAIM_MAX_AGE_MS + 60 * 60 * 1000;
      now.mockReturnValue(staleNow);
      await act(async () => {
        for (const handler of handlers) {
          handler('active');
        }
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(latestState.fromCache).toBe(false);
      expect(latestState.offers[0]).toMatchObject({ claimEligible: false, reason: 'prices_stale' });
      expect(latestState.summary).toMatchObject({ kind: 'reference-unavailable' });
      expect(latestState.summary?.savingMinor).toBeUndefined();
      await act(async () => tree.unmount());
    } finally {
      now.mockRestore();
    }
  });

  it('expires claims for a retained live result when the claim window elapses without a remount', async () => {
    const product = tracked();
    const liveObservedAt = new Date(Date.now() - CLAIM_MAX_AGE_MS + 1500).toISOString();
    const amazon = listing('amazon_ae', { id: 'amazon', priceMinor: 37900, observedAt: liveObservedAt });
    mockLoadSearch.mockResolvedValueOnce({
      query: QUERY,
      observedAt: liveObservedAt,
      sources: [{ request: requestFor('amazon_ae'), status: 'ready', products: [amazon], observedAt: liveObservedAt }]
    });
    const tree = await mount(product);
    await act(async () => {
      check();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(latestState.offers[0]).toMatchObject({ claimEligible: true });
    expect(latestState.summary).toMatchObject({ kind: 'cheaper-elsewhere' });

    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 1900));
    });
    expect(latestState.offers[0]).toMatchObject({ claimEligible: false, reason: 'prices_stale' });
    expect(latestState.summary).toMatchObject({ kind: 'reference-unavailable' });
    expect(latestState.summary?.savingMinor).toBeUndefined();
    await act(async () => tree.unmount());
  });

  it('expires claims for a displayed cached snapshot when the claim window elapses without a remount', async () => {
    const product = tracked();
    const savedAt = new Date(Date.now() - CLAIM_MAX_AGE_MS + 1500).toISOString();
    mockGetSnapshot.mockResolvedValueOnce({
      ...snapshotFor(product, [listing('amazon_ae', { id: 'amazon', priceMinor: 37900 })], {
        totalStores: 19,
        checkedStores: 1,
        unavailableStores: []
      }),
      observedAt: savedAt,
      savedAt
    });
    const tree = await mount(product);
    expect(latestState.fromCache).toBe(true);
    expect(latestState.offers[0]).toMatchObject({ claimEligible: true });
    expect(latestState.summary).toMatchObject({ kind: 'cheaper-elsewhere' });

    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 1900));
    });
    expect(latestState.offers[0]).toMatchObject({ claimEligible: false, reason: 'prices_stale' });
    expect(latestState.summary).toMatchObject({ kind: 'reference-unavailable' });
    expect(latestState.summary?.savingMinor).toBeUndefined();
    await act(async () => tree.unmount());
  });

  it('does not offer or start a search when the product name is too ambiguous', async () => {
    const product = tracked({ title: 'Shoes', brand: 'Nike', currentPriceMinor: 20000 });
    const tree = await mount(product);
    expect(latestState.query).toBeUndefined();
    expect(latestState.canCheck).toBe(false);
    act(() => check());
    expect(mockLoadSearch).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('keeps cached rows visible while refreshing and reports current-run progress', async () => {
    const product = tracked();
    const cachedAmazon = listing('amazon_ae', {
      id: 'cached-amazon',
      title: "Nike Air Zoom Pegasus 41 Men's Running Shoes",
      priceMinor: 37900
    });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [cachedAmazon], {
      totalStores: 19,
      checkedStores: 19,
      unavailableStores: []
    }));
    let options!: TrackedAlternativesSearchOptions;
    let resolveSearch!: (result: TrackedAlternativesSearchResult) => void;
    mockLoadSearch.mockImplementationOnce((_query: string, searchOptions: TrackedAlternativesSearchOptions) => {
      options = searchOptions;
      return new Promise<TrackedAlternativesSearchResult>((resolve) => { resolveSearch = resolve; });
    });
    const tree = await mount(product);
    expect(latestState).toMatchObject({ searching: false, fromCache: true, hasData: true });
    expect(latestState.offers.map((offer) => offer.product.id)).toEqual(['cached-amazon']);
    expect(latestState.coverage).toMatchObject({ totalStores: 19, checkedStores: 19 });

    act(() => check());
    expect(latestState).toMatchObject({ searching: true, fromCache: true, hasData: true });
    expect(latestState.offers.map((offer) => offer.product.id)).toEqual(['cached-amazon']);
    expect(latestState.coverage).toMatchObject({ totalStores: 19, checkedStores: 19 });
    expect(latestState.progressCoverage).toMatchObject({ totalStores: 19, checkedStores: 0 });

    const sun = listing('sun_sand_sports', { id: 'sun', priceMinor: 40900 });
    act(() => options.onUpdate?.(searchResult([source('sun_sand_sports', 'ready', [sun])])));
    expect(latestState.searching).toBe(true);
    // The cached Carrefour/Amazon row must not disappear when the first new
    // store completes; only the progress count moves.
    expect(latestState.offers.map((offer) => offer.product.id)).toEqual(['cached-amazon']);
    expect(latestState.progressCoverage).toMatchObject({ totalStores: 19, checkedStores: 1 });

    await act(async () => {
      resolveSearch(searchResult([source('sun_sand_sports', 'ready', [sun])]));
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(latestState).toMatchObject({ searching: false, fromCache: false, hasData: true });
    expect(latestState.offers.map((offer) => offer.product.id)).toEqual(['sun']);
    expect(latestState.coverage).toMatchObject({ totalStores: 19, checkedStores: 1 });
    expect(latestState.progressCoverage).toBeUndefined();
    await act(async () => tree.unmount());
  });
});
