import React from 'react';
import { StyleSheet } from 'react-native';
import renderer, { act } from 'react-test-renderer';

import { OtherStoresSection } from '../OtherStoresSection';
import { AppText } from '../AppText';
import { PrimaryButton } from '../PrimaryButton';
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
const QUERY = 'Nike air zoom pegasus 41';
const PEGASUS = 'Nike Air Zoom Pegasus 41 Running Shoes';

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

function requestFor(siteKey: SiteKey, query = QUERY) {
  return buildSearchRequests(query).find((request) => request.siteKey === siteKey)!;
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

function snapshotFor(
  product: TrackedProduct,
  candidates: DiscoveryProduct[],
  coverage: TrackedAlternativesSnapshot['coverage']
): TrackedAlternativesSnapshot {
  return {
    version: 3,
    query: buildTrackedSearchQuery(product)!,
    title: product.title,
    brand: resolveTrackedBrand(product),
    candidates,
    coverage,
    observedAt: OBSERVED_AT,
    savedAt: new Date().toISOString()
  };
}

function allSourceResults(status: 'empty' | 'unavailable' | 'loading' = 'empty'): TrackedAlternativesSourceResult[] {
  return buildSearchRequests(QUERY)
    .filter((request) => request.siteKey !== 'noon')
    .map((request) => ({
      request,
      status,
      products: [],
      ...(status !== 'unavailable' ? { observedAt: OBSERVED_AT } : {})
    }));
}

async function flush(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 4; index++) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  });
}

async function renderSection(product: TrackedProduct = tracked()) {
  const onOpenOffer = jest.fn();
  const onTrackOffer = jest.fn();
  let tree: renderer.ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <OtherStoresSection product={product} onOpenOffer={onOpenOffer} onTrackOffer={onTrackOffer} />
    );
    await Promise.resolve();
  });
  await flush();
  return { tree: tree!, onOpenOffer, onTrackOffer };
}

function sectionText(tree: renderer.ReactTestRenderer): string {
  return tree.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
}

function findPrimaryButton(tree: renderer.ReactTestRenderer, label: string) {
  return tree.root.findAllByType(PrimaryButton).find((button) => button.props.label === label);
}

function findPressable(tree: renderer.ReactTestRenderer, accessibilityLabel: string) {
  return tree.root.findAll((node) => node.props.accessibilityLabel === accessibilityLabel && typeof node.props.onPress === 'function')[0];
}

describe('OtherStoresSection', () => {
  beforeEach(() => {
    mockGetSnapshot.mockReset().mockResolvedValue(undefined);
    mockSaveSnapshot.mockReset().mockResolvedValue(undefined);
    mockLoadSearch.mockReset();
  });

  it('renders cached prices and actions without searching, and opens or hands off the offer', async () => {
    const product = tracked();
    const amazon = listing('amazon_ae', {
      id: 'amazon',
      title: "Nike Air Zoom Pegasus 41 Men's Running Shoes",
      priceMinor: 37900
    });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [amazon], { totalStores: 19, checkedStores: 1, unavailableStores: [] }));
    const { tree, onOpenOffer, onTrackOffer } = await renderSection(product);
    const text = sectionText(tree);

    expect(mockLoadSearch).not.toHaveBeenCalled();
    expect(text).toContain('Also available at other places');
    expect(text).toContain('Your tracked price at Noon');
    expect(text).toContain('AED 419');
    expect(text).toContain('AED 40 cheaper at Amazon');
    expect(text).toContain('AED 379 vs your tracked price');
    expect(text).toContain('lowest of 1 compared store');
    expect(text).toContain('Saved prices checked');
    expect(text).toContain('Checked 1 of 19 other stores.');
    expect(text).toContain("Nike Air Zoom Pegasus 41 Men's Running Shoes");
    expect(findPrimaryButton(tree, 'Refresh prices')).toBeDefined();

    act(() => findPressable(tree, 'Open Amazon offer').props.onPress());
    expect(onOpenOffer).toHaveBeenCalledWith(amazon);
    act(() => findPressable(tree, 'Track at Amazon').props.onPress());
    expect(onTrackOffer).toHaveBeenCalledWith(amazon);
    await act(async () => tree.unmount());
  });

  it('starts a search only from the explicit button, streams partial rows and updates the button', async () => {
    const product = tracked();
    let options!: TrackedAlternativesSearchOptions;
    let resolveSearch!: (result: TrackedAlternativesSearchResult) => void;
    mockLoadSearch.mockImplementationOnce((_query: string, searchOptions: TrackedAlternativesSearchOptions) => {
      options = searchOptions;
      return new Promise<TrackedAlternativesSearchResult>((resolve) => { resolveSearch = resolve; });
    });
    const { tree } = await renderSection(product);
    expect(mockLoadSearch).not.toHaveBeenCalled();
    expect(sectionText(tree)).toContain('Check other stores');
    expect(sectionText(tree)).not.toContain('cheaper at');

    const checkButton = findPrimaryButton(tree, 'Check other stores')!;
    expect(checkButton).toBeDefined();
    act(() => checkButton.props.onPress());
    expect(mockLoadSearch).toHaveBeenCalledTimes(1);
    expect(mockLoadSearch.mock.calls[0][0]).toBe(QUERY);
    expect(options.requests?.every((request) => request.siteKey !== 'noon')).toBe(true);
    expect(sectionText(tree)).toContain('Checking other stores… 0 of 19 checked');

    const amazon = listing('amazon_ae', { id: 'amazon', priceMinor: 37900 });
    await act(async () => {
      options.onUpdate?.(searchResult([source('amazon_ae', 'ready', [amazon])]));
      await Promise.resolve();
    });
    await flush();
    expect(sectionText(tree)).toContain('AED 40 cheaper at Amazon');
    expect(sectionText(tree)).toContain('Still checking other stores… 1 of 19 checked');

    const sun = listing('sun_sand_sports', { id: 'sun', priceMinor: 40900 });
    await act(async () => {
      resolveSearch(searchResult([source('amazon_ae', 'ready', [amazon]), source('sun_sand_sports', 'ready', [sun])]));
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const text = sectionText(tree);
    expect(text).toContain('AED 40 cheaper at Amazon');
    expect(text).toContain('lowest of 2 compared stores');
    expect(text).toContain('Prices checked');
    expect(text).toContain('Checked 2 of 19 other stores.');
    expect(findPrimaryButton(tree, 'Refresh prices')).toBeDefined();
    expect(mockSaveSnapshot).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('keeps cached rows while refreshing and reports current-run progress', async () => {
    const product = tracked();
    const amazon = listing('amazon_ae', { id: 'amazon', priceMinor: 37900 });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [amazon], {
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
    const { tree } = await renderSection(product);
    expect(sectionText(tree)).toContain('Checked 19 of 19 other stores.');
    expect(sectionText(tree)).toContain('AED 40 cheaper at Amazon');

    act(() => findPrimaryButton(tree, 'Refresh prices')!.props.onPress());
    let during = sectionText(tree);
    expect(during).toContain('Still checking other stores… 0 of 19 checked');
    expect(during).not.toContain('Still checking other stores… 19 of 19 checked');
    expect(during).toContain('AED 40 cheaper at Amazon');
    expect(findPrimaryButton(tree, 'Checking…')).toBeDefined();

    const sun = listing('sun_sand_sports', { id: 'sun', priceMinor: 40900 });
    await act(async () => {
      options.onUpdate?.(searchResult([source('sun_sand_sports', 'ready', [sun])]));
      await Promise.resolve();
    });
    await flush();
    during = sectionText(tree);
    // Cached row stays until the new run settles; only progress moves.
    expect(during).toContain('Still checking other stores… 1 of 19 checked');
    expect(during).toContain('AED 40 cheaper at Amazon');

    await act(async () => {
      resolveSearch(searchResult([source('amazon_ae', 'ready', [amazon]), source('sun_sand_sports', 'ready', [sun])]));
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const finalText = sectionText(tree);
    expect(finalText).not.toContain('Still checking');
    expect(finalText).toContain('Checked 2 of 19 other stores.');
    expect(finalText).toContain('lowest of 2 compared stores');
    // The check/refresh footer sits above the result rows so it stays clear
    // of the pinned detail action bar.
    expect(finalText.indexOf('Checked 2 of 19 other stores.')).toBeLessThan(finalText.indexOf('AED 40 cheaper at Amazon'));
    expect(findPrimaryButton(tree, 'Refresh prices')).toBeDefined();
    await act(async () => tree.unmount());
  });

  it('shows option-specific variant prices with a caveat and never claims cheaper or lowest', async () => {
    const product = tracked({
      variant: { id: 'size-42', label: 'Size 42', attributes: [{ name: 'Size', value: '42' }] }
    });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [listing('amazon_ae', { id: 'amazon', priceMinor: 34900 })], {
      totalStores: 19,
      checkedStores: 1,
      unavailableStores: []
    }));
    const { tree } = await renderSection(product);
    const text = sectionText(tree);

    expect(text).toContain('Option: Size 42');
    expect(text).toContain('Your option (Size 42) may not match the option other stores list');
    expect(text).toContain('No cheaper or lowest price is claimed');
    expect(text).toContain('Not compared · may be a different option');
    expect(text).toContain('AED 349');
    expect(text).not.toContain('cheaper at');
    expect(text).not.toContain('lower than the lowest other store');
    expect(text).not.toContain('lower than your tracked price');
    await act(async () => tree.unmount());
  });

  it('treats a seller-only Carrefour variant as page-level for comparison', async () => {
    const product = tracked({
      siteKey: 'carrefour_uae',
      title: 'Almarai Full Fat Milk 1 L',
      brand: 'Almarai',
      currentPriceMinor: 1050,
      priceBasis: 'pack:1x1000ml',
      variant: { id: 'seller', label: 'Sold by Carrefour', attributes: [{ name: 'Seller', value: 'Carrefour' }] }
    });
    const offer = listing('noon', {
      id: 'milk',
      title: 'Almarai Full Fat Milk 1 L',
      brand: 'Almarai',
      priceMinor: 900,
      priceBasis: 'pack:1x1000ml'
    });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [offer], { totalStores: 19, checkedStores: 1, unavailableStores: [] }));
    const { tree } = await renderSection(product);
    const text = sectionText(tree);
    expect(text).toContain('AED 10.50 · 1000ml pack');
    expect(text).toContain('AED 9 · 1000ml pack');
    expect(text).toContain('AED 1.50 cheaper at Noon');
    expect(text).toContain('AED 1.50 lower than your tracked price');
    expect(text).toContain('Seller: Carrefour');
    expect(text).not.toContain('Option: Sold by Carrefour');
    expect(text).not.toContain('may not match the option');
    await act(async () => tree.unmount());
  });

  it('keeps unknown-availability rows visible but excludes them from the cheaper claim', async () => {
    const product = tracked();
    const unknown = listing('amazon_ae', { id: 'unknown', availability: 'unknown', priceMinor: 35000 });
    const inStock = listing('sun_sand_sports', { id: 'in-stock', priceMinor: 37900 });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [unknown, inStock], { totalStores: 19, checkedStores: 2, unavailableStores: [] }));
    const { tree } = await renderSection(product);
    const text = sectionText(tree);

    expect(text).toContain('AED 40 cheaper at Sun & Sand');
    expect(text).not.toContain('AED 69 cheaper');
    expect(text).toContain('Availability not confirmed');
    expect(text).toContain('Not directly comparable · availability not confirmed');
    expect(text).toContain('lowest of 1 compared store');
    await act(async () => tree.unmount());
  });

  it('blocks claims for out-of-stock and failed tracked checks while still showing other prices', async () => {
    for (const [overrides, expectedTitle] of [
      [{ lastAvailability: 'out_of_stock' as const }, 'Out of stock at Noon'],
      [{ lastErrorCode: 'network_error' as const }, 'Last check failed at Noon'],
      [{ lastAvailability: 'unknown' as const }, 'Availability not confirmed at Noon']
    ] as const) {
      const product = tracked(overrides);
      mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [listing('amazon_ae', { id: 'amazon', priceMinor: 34900 })], {
        totalStores: 19,
        checkedStores: 1,
        unavailableStores: []
      }));
      const { tree } = await renderSection(product);
      const text = sectionText(tree);
      expect(text).toContain(expectedTitle);
      expect(text).toContain('isn’t used to claim a cheaper or lowest price');
      expect(text).toContain('Not compared · tracked price unavailable');
      expect(text).toContain('AED 349');
      expect(text).not.toContain('cheaper at');
      expect(text).not.toContain('lower than the lowest other store');
      await act(async () => tree.unmount());
      mockGetSnapshot.mockReset().mockResolvedValue(undefined);
    }
  });

  it('distinguishes verified no-match, partial coverage and total search failure', async () => {
    // Every store responded with verified empty results.
    mockLoadSearch.mockResolvedValueOnce(searchResult(allSourceResults('empty')));
    const empty = await renderSection(tracked());
    act(() => findPrimaryButton(empty.tree, 'Check other stores')!.props.onPress());
    await flush();
    expect(sectionText(empty.tree)).toContain('No other store matched this product');
    expect(sectionText(empty.tree)).toContain('Checked 19 of 19 other stores.');
    expect(sectionText(empty.tree)).not.toContain('Some searches failed');
    await act(async () => empty.tree.unmount());

    // No match when a store failed: never claim no other store matched.
    const partialEmptySources = allSourceResults('empty').map((entry) =>
      entry.request.siteKey === 'sun_sand_sports' ? { ...entry, status: 'unavailable' as const } : entry
    );
    mockLoadSearch.mockResolvedValueOnce(searchResult(partialEmptySources));
    const partialEmpty = await renderSection(tracked());
    act(() => findPrimaryButton(partialEmpty.tree, 'Check other stores')!.props.onPress());
    await flush();
    const partialEmptyText = sectionText(partialEmpty.tree);
    expect(partialEmptyText).toContain('No match in the stores checked');
    expect(partialEmptyText).not.toContain('No other store matched this product');
    expect(partialEmptyText).toContain('Some searches failed for Sun & Sand.');
    expect(partialEmptyText).toContain('Checked 18 of 19 other stores.');
    await act(async () => partialEmpty.tree.unmount());

    // One failed audience request must not be hidden by the other audiences.
    const weightedPartialSources = allSourceResults('empty').map((entry) =>
      entry.request.id === 'search-ounass-men' ? { ...entry, status: 'unavailable' as const } : entry
    );
    mockLoadSearch.mockResolvedValueOnce(searchResult(weightedPartialSources));
    const weightedPartial = await renderSection(tracked());
    act(() => findPrimaryButton(weightedPartial.tree, 'Check other stores')!.props.onPress());
    await flush();
    const weightedText = sectionText(weightedPartial.tree);
    expect(weightedText).toContain('No match in the stores checked');
    expect(weightedText).toContain('Some searches failed for Ounass.');
    expect(weightedText).toContain('Checked 19 of 19 other stores.');
    await act(async () => weightedPartial.tree.unmount());

    // Partial coverage: one store returned a match, another failed.
    mockLoadSearch.mockResolvedValueOnce(searchResult([
      source('amazon_ae', 'ready', [listing('amazon_ae', { id: 'amazon', priceMinor: 37900 })]),
      source('sun_sand_sports', 'unavailable')
    ]));
    const partial = await renderSection(tracked());
    act(() => findPrimaryButton(partial.tree, 'Check other stores')!.props.onPress());
    await flush();
    expect(sectionText(partial.tree)).toContain('AED 40 cheaper at Amazon');
    expect(sectionText(partial.tree)).toContain('Some searches failed for Sun & Sand.');
    expect(sectionText(partial.tree)).toContain('Checked 1 of 19 other stores.');
    await act(async () => partial.tree.unmount());

    // Total failure: no store could be checked; never claim there are no matches.
    mockLoadSearch.mockResolvedValueOnce(searchResult([source('amazon_ae', 'unavailable')]));
    const failed = await renderSection(tracked());
    act(() => findPrimaryButton(failed.tree, 'Check other stores')!.props.onPress());
    await flush();
    expect(sectionText(failed.tree)).toContain('Could not check other stores right now');
    expect(sectionText(failed.tree)).not.toContain('No other store matched');
    expect(sectionText(failed.tree)).not.toContain('No match in the stores checked');
    expect(findPrimaryButton(failed.tree, 'Try again')).toBeDefined();
    await act(async () => failed.tree.unmount());
  });

  it('keeps saved rows and says so when a refresh cannot reach any store', async () => {
    const product = tracked();
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [listing('amazon_ae', { id: 'amazon', priceMinor: 37900 })], {
      totalStores: 19,
      checkedStores: 1,
      unavailableStores: []
    }));
    mockLoadSearch.mockResolvedValueOnce(searchResult([source('amazon_ae', 'unavailable')]));
    const { tree } = await renderSection(product);
    act(() => findPrimaryButton(tree, 'Refresh prices')!.props.onPress());
    await flush();
    const text = sectionText(tree);
    expect(text).toContain('Could not refresh prices. Showing saved prices.');
    expect(text).toContain('AED 40 cheaper at Amazon');
    expect(text).toContain('Saved prices checked');
    expect(mockSaveSnapshot).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('does not conclude no match while other stores are still checking', async () => {
    let options!: TrackedAlternativesSearchOptions;
    let resolveSearch!: (result: TrackedAlternativesSearchResult) => void;
    mockLoadSearch.mockImplementationOnce((_query: string, searchOptions: TrackedAlternativesSearchOptions) => {
      options = searchOptions;
      return new Promise<TrackedAlternativesSearchResult>((resolve) => { resolveSearch = resolve; });
    });
    const { tree } = await renderSection(tracked());
    act(() => findPrimaryButton(tree, 'Check other stores')!.props.onPress());
    await act(async () => {
      options.onUpdate?.(searchResult([source('amazon_ae', 'empty')]));
      await Promise.resolve();
    });
    await flush();
    const during = sectionText(tree);
    expect(during).toContain('Still checking other stores… 1 of 19 checked');
    expect(during).not.toContain('No other store matched this product');
    expect(during).not.toContain('No match in the stores checked');

    await act(async () => {
      resolveSearch(searchResult(allSourceResults('empty')));
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(sectionText(tree)).toContain('No other store matched this product');
    await act(async () => tree.unmount());
  });

  it('scopes the tracked-lowest headline to compared stores when a cheaper unconfirmed row is visible', async () => {
    const product = tracked();
    const unknown = listing('amazon_ae', { id: 'unknown', availability: 'unknown', priceMinor: 35000 });
    const inStock = listing('sun_sand_sports', { id: 'in-stock', priceMinor: 43000 });
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [unknown, inStock], {
      totalStores: 19,
      checkedStores: 2,
      unavailableStores: []
    }));
    const { tree } = await renderSection(product);
    const text = sectionText(tree);
    expect(text).toContain('Your tracked price is AED 11 lower than the lowest compared store');
    expect(text).not.toContain('lowest other store');
    expect(text).toContain('1 other listing was not directly comparable');
    expect(text).toContain('AED 350');
    expect(text).toContain('Not directly comparable · availability not confirmed');
    expect(text).toContain('AED 430');
    await act(async () => tree.unmount());
  });

  it('shows stale saved prices with an out-of-date warning and no directional claim', async () => {
    const product = tracked();
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    mockGetSnapshot.mockResolvedValueOnce({
      ...snapshotFor(product, [listing('amazon_ae', { id: 'amazon', priceMinor: 37900 })], {
        totalStores: 19,
        checkedStores: 1,
        unavailableStores: []
      }),
      observedAt: old,
      savedAt: old
    });
    const { tree } = await renderSection(product);
    const text = sectionText(tree);
    expect(text).toContain('Saved prices are out of date');
    expect(text).toContain('Refresh prices before comparing cheaper or lowest offers.');
    expect(text).toContain('Not compared · saved prices are out of date');
    expect(text).toContain('AED 379');
    expect(text).toContain('Saved prices checked');
    expect(text).not.toContain('cheaper at');
    expect(text).not.toContain('lower than your tracked price');
    await act(async () => tree.unmount());
  });

  it('explains when the product name is too ambiguous to search safely', async () => {
    const product = tracked({ title: 'Shoes', brand: 'Nike', currentPriceMinor: 20000 });
    const { tree } = await renderSection(product);
    const text = sectionText(tree);
    expect(text).toContain('can’t safely recognise this product at other stores');
    expect(findPrimaryButton(tree, 'Check other stores')).toBeUndefined();
    expect(mockLoadSearch).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('explains when no brand was captured for an ambiguous product', async () => {
    const product = tracked({ title: 'Shoes', brand: undefined, sourceMetadata: undefined, currentPriceMinor: 20000 });
    const { tree } = await renderSection(product);
    expect(sectionText(tree)).toContain('no brand was captured');
    expect(findPrimaryButton(tree, 'Check other stores')).toBeUndefined();
    await act(async () => tree.unmount());
  });

  it('exposes heading, touch-target and action accessibility labels', async () => {
    const product = tracked();
    mockGetSnapshot.mockResolvedValueOnce(snapshotFor(product, [listing('amazon_ae', { id: 'amazon', priceMinor: 37900 })], {
      totalStores: 19,
      checkedStores: 1,
      unavailableStores: []
    }));
    const { tree } = await renderSection(product);
    const heading = tree.root.findAllByType(AppText).find((node) => node.props.accessibilityRole === 'header' && node.props.children === 'Also available at other places');
    expect(heading).toBeDefined();
    const open = findPressable(tree, 'Open Amazon offer');
    const track = findPressable(tree, 'Track at Amazon');
    expect(open.props.accessibilityRole).toBe('button');
    expect(track.props.accessibilityRole).toBe('button');
    expect(StyleSheet.flatten(open.props.style({ pressed: false })).minHeight).toBe(44);
    expect(StyleSheet.flatten(track.props.style({ pressed: false })).minHeight).toBe(44);
    await act(async () => tree.unmount());
  });
});
