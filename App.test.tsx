import React from 'react';
import { Alert, AppState, Image, Linking, Share, ScrollView, StyleSheet, TextInput } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn()
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('./src/domain/parser', () => ({
  ...jest.requireActual('./src/domain/parser'),
  fetchAndParseProduct: jest.fn()
}));
jest.mock('./src/data/database', () => ({
  ...jest.requireActual('./src/data/database'),
  getProductWithSnapshots: jest.fn(),
  listProductsWithSnapshots: jest.fn()
}));
jest.mock('./src/data/discovery', () => ({
  ...jest.requireActual('./src/data/discovery'),
  dismissDiscoveryProduct: jest.fn(),
  getDiscoveryPreferences: jest.fn(),
  markDiscoveryProductsSeen: jest.fn(),
  saveDiscoveryPreferences: jest.fn()
}));
jest.mock('./src/domain/discoveryCatalog', () => ({
  loadDiscoveryCatalog: jest.fn()
}));
jest.mock('./src/domain/discoverySearchCatalog', () => ({ loadProductSearch: jest.fn() }));
jest.mock('./src/data/trackedAlternativesCache', () => ({
  ...jest.requireActual('./src/data/trackedAlternativesCache'),
  getTrackedAlternativesSnapshot: jest.fn(),
  saveTrackedAlternativesSnapshot: jest.fn(),
  TRACKED_ALTERNATIVES_CACHE_VERSION: 3,
  TRACKED_ALTERNATIVES_CLAIM_MAX_AGE_MS: 24 * 60 * 60 * 1000,
  TRACKED_ALTERNATIVES_CACHE_KEY: 'qeemat.tracked.alternatives.v1'
}));
jest.mock('./src/domain/trackedAlternativesSearch', () => ({ loadTrackedAlternativesSearch: jest.fn() }));
jest.mock('./src/domain/watchedLinksChecker', () => ({
  checkWatchedLinkNow: jest.fn(),
  checkWatchedLinksInBackground: jest.fn(),
  checkAllWatchedLinksInForeground: jest.fn(),
  hasDueWatchedListChecks: jest.fn()
}));

import { AddListScreen, AddScreen, buildProductShareMessage, DetailScreen, getTrackedProductLink, OpportunityScreen, rotateDiscoveryProducts, sameTrackedProducts, TabsScreen, WatchedListDetailScreen, WatchedProductDetailScreen } from './App';
import { AppText } from './src/components/AppText';
import { DiscoveryFilterChip } from './src/components/Discovery';
import { SearchCompareSheet } from './src/components/SearchCompareSheet';
import { SearchProductRow } from './src/components/SearchProductRow';
import { SearchProgress } from './src/components/SearchProgress';
import { DiscoveryBrowseSheet } from './src/components/DiscoveryBrowseSheet';
import { groupDiscoveryProducts } from './src/domain/discoveryGroups';
import { classifyDiscoveryChange, discoveryListingKey } from './src/domain/discoveryChanges';
import { recordDiscoveryObservations } from './src/data/discoveryHistory';
import { getDiscoverySeenBaseline, getDiscoverySeenBaselines, recordDiscoverySeen } from './src/data/discoverySeen';
import { DISCOVERY_SOURCE_MAPS } from './src/domain/discoverySources';
import { ProductCard } from './src/components/ProductCard';
import { SwipeableProductRow } from './src/components/SwipeableProductRow';
import { ProductCategoryPicker } from './src/components/ProductCategoryPicker';
import { SiteIcon } from './src/components/SiteIcon';
import { VariantSelector } from './src/components/VariantSelector';
import { clearDiscoveryData, DISCOVERY_PARSER_VERSION } from './src/data/discovery';
import { saveDiscoveryFeedSnapshot } from './src/data/discoveryFeedSnapshot';
import { getDiscoveryWatch } from './src/data/discoveryWatch';
import { addWatchedLink, listWatchedLinks, markWatchedLinkSeen, saveWatchedLink } from './src/data/watchedLinks';
import { getWatchedListViewMode, saveWatchedListViewMode } from './src/data/watchedListView';
import { getWatchedProductHistory, recordWatchedProductHistory } from './src/data/watchedProductHistory';
import { createTrackedProduct, deleteAllLocalData, getTrackedProduct, recordSuccessfulCheck } from './src/data/database';
import type { DeletedTrackedProduct } from './src/data/database';
import { isDiscoveryForegroundActive } from './src/domain/discoveryForeground';
import { CheckStatus, TrackedProduct } from './src/domain/types';

const mockFetchAndParseProduct = jest.requireMock('./src/domain/parser').fetchAndParseProduct as jest.Mock;
const mockGetProductWithSnapshots = jest.requireMock('./src/data/database').getProductWithSnapshots as jest.Mock;
const mockListProductsWithSnapshots = jest.requireMock('./src/data/database').listProductsWithSnapshots as jest.Mock;
const mockClipboardSetString = jest.requireMock('@react-native-clipboard/clipboard').setString as jest.Mock;
const mockGetDiscoveryPreferences = jest.requireMock('./src/data/discovery').getDiscoveryPreferences as jest.Mock;
const mockMarkDiscoveryProductsSeen = jest.requireMock('./src/data/discovery').markDiscoveryProductsSeen as jest.Mock;
const mockLoadDiscoveryCatalog = jest.requireMock('./src/domain/discoveryCatalog').loadDiscoveryCatalog as jest.Mock;
const mockLoadProductSearch = jest.requireMock('./src/domain/discoverySearchCatalog').loadProductSearch as jest.Mock;
const mockGetTrackedAlternativesSnapshot = jest.requireMock('./src/data/trackedAlternativesCache').getTrackedAlternativesSnapshot as jest.Mock;
const mockSaveTrackedAlternativesSnapshot = jest.requireMock('./src/data/trackedAlternativesCache').saveTrackedAlternativesSnapshot as jest.Mock;
const mockLoadTrackedAlternativesSearch = jest.requireMock('./src/domain/trackedAlternativesSearch').loadTrackedAlternativesSearch as jest.Mock;
const mockCheckWatchedLinkNow = jest.requireMock('./src/domain/watchedLinksChecker').checkWatchedLinkNow as jest.Mock;
const mockCheckAllWatchedLinksInForeground = jest.requireMock('./src/domain/watchedLinksChecker').checkAllWatchedLinksInForeground as jest.Mock;
const FRESH_OBSERVED_AT = new Date(Date.now() - 60 * 60 * 1000).toISOString();

describe('AddScreen', () => {
  beforeEach(() => {
    mockFetchAndParseProduct.mockReset();
    mockFetchAndParseProduct.mockImplementation(() => new Promise(() => undefined));
    mockGetProductWithSnapshots.mockReset();
    mockClipboardSetString.mockReset();
  });

  it('reveals H&M, Zara and Brands For Less behind the supported-stores disclosure before a URL is entered', () => {
    let tree: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<AddScreen navigate={jest.fn()} />); });
    const collapsedLabels = tree!.root.findAllByType(AppText).map((item) => item.props.children);
    expect(collapsedLabels).toEqual(expect.arrayContaining(['Supported stores', [21, ' stores']]));
    expect(collapsedLabels).not.toContain('H&M');

    const disclosure = tree!.root.findAll((node) => node.props.accessibilityState?.expanded === false && typeof node.props.onPress === 'function')[0];
    expect(disclosure).toBeDefined();
    act(() => { disclosure.props.onPress(); });

    const expandedLabels = tree!.root.findAllByType(AppText).map((item) => item.props.children);
    expect(expandedLabels).toEqual(expect.arrayContaining(['H&M', 'Zara', 'BFL']));
  });

  it('labels the header back control and exposes the screen title as a heading', () => {
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<AddScreen navigate={navigate} />); });
    const backButton = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Go back' && typeof node.props.onPress === 'function')[0];
    expect(backButton).toBeDefined();
    expect(backButton.props.accessibilityRole).toBe('button');
    act(() => { backButton.props.onPress(); });
    expect(navigate).toHaveBeenCalledWith({ name: 'tabs', tab: 'watchlist' });
    const headings = tree!.root.findAllByProps({ accessibilityRole: 'header' }).map((node) => node.props.children);
    expect(headings).toEqual(expect.arrayContaining(['Track a product']));
    act(() => tree!.unmount());
  });

  it('saves the selected category when tracking a shared URL', async () => {
    const create = jest.spyOn(require('./src/data/database'), 'createTrackedProductIfMissing').mockResolvedValue({ kind: 'created', id: 22 });
    mockFetchAndParseProduct.mockResolvedValueOnce({ ok: true, product: { siteKey: 'noon', title: 'Shoe', canonicalUrl: 'https://www.noon.com/shoe', priceMinor: 10000, currency: 'AED', availability: 'in_stock' } });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<AddScreen initialUrl="https://www.noon.com/shoe" shareEventId={1} navigate={jest.fn()} />); await Promise.resolve(); });
    act(() => tree!.root.findByType(ProductCategoryPicker).props.onChange('footwear'));
    await act(async () => { await tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress(); });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ category: 'footwear' }));
    create.mockRestore();
  });

  it('auto-starts verification for a Track here offer without a share event', async () => {
    mockFetchAndParseProduct.mockResolvedValueOnce({ ok: true, product: { siteKey: 'amazon_ae', title: 'Sony WH-1000XM5', canonicalUrl: 'https://www.amazon.ae/dp/B0SONY', priceMinor: 119900, currency: 'AED', availability: 'in_stock' } });
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<AddScreen initialUrl="https://www.amazon.ae/dp/B0SONY" autoParse navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(mockFetchAndParseProduct).toHaveBeenCalledWith('https://www.amazon.ae/dp/B0SONY');
    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('Sony WH-1000XM5');
    await act(async () => tree!.unmount());
  });

  it('blocks a duplicate page-level tracker and offers to open the existing one', async () => {
    const navigate = jest.fn();
    const existingProduct = {
      id: 7,
      url: 'https://www.noon.com/shoe',
      canonicalUrl: 'https://www.noon.com/shoe',
      siteKey: 'noon' as const,
      title: 'Shoe',
      currency: 'AED',
      alertMode: 'price_drop' as const,
      checkPreference: 'daily' as const,
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z'
    };
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([existingProduct]);
    const create = jest.spyOn(require('./src/data/database'), 'createTrackedProductIfMissing').mockResolvedValue({ kind: 'created', id: 99 });
    const alert = jest.spyOn(Alert, 'alert');
    mockFetchAndParseProduct.mockResolvedValueOnce({ ok: true, product: { siteKey: 'noon', title: 'Shoe', canonicalUrl: 'https://www.noon.com/shoe', priceMinor: 10000, currency: 'AED', availability: 'in_stock' } });

    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<AddScreen initialUrl="https://www.noon.com/shoe" shareEventId={1} navigate={navigate} />); await Promise.resolve(); });
    await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });
    const addLabels = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(addLabels).toContain('Duplicate product');
    expect(addLabels).toContain('Adding it again would create a duplicate');
    expect(addLabels).toContain('Open product');

    await act(async () => { await tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress(); });

    expect(create).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledTimes(1);
    const [title, , buttons] = alert.mock.calls[0];
    expect(title).toBe('Duplicate product');
    act(() => { (buttons as { text: string; onPress?: () => void }[]).find((button) => button.text === 'Open product')?.onPress?.(); });
    expect(navigate).toHaveBeenCalledWith({ name: 'detail', id: 7 });

    alert.mockRestore();
    create.mockRestore();
    listTracked.mockRestore();
  });

  it('shows an early notice and adds a different option as a separate tracker', async () => {
    const existingProduct = {
      id: 7,
      url: 'https://www.noon.com/shoe',
      canonicalUrl: 'https://www.noon.com/shoe',
      siteKey: 'noon' as const,
      title: 'Shoe',
      currency: 'AED',
      alertMode: 'price_drop' as const,
      checkPreference: 'daily' as const,
      isActive: true,
      variant: { id: 'variant-42', label: 'Size: 42', attributes: [{ name: 'Size', value: '42' }], url: 'https://www.noon.com/shoe?variant=42' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z'
    };
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([existingProduct]);
    const create = jest.spyOn(require('./src/data/database'), 'createTrackedProductIfMissing').mockResolvedValue({ kind: 'created', id: 99 });
    const alert = jest.spyOn(Alert, 'alert');
    mockFetchAndParseProduct.mockResolvedValueOnce({
      ok: true,
      product: {
        siteKey: 'noon',
        title: 'Shoe',
        canonicalUrl: 'https://www.noon.com/shoe',
        priceMinor: 10000,
        currency: 'AED',
        availability: 'in_stock',
        variants: [
          { id: 'variant-42', label: 'Size: 42', attributes: [{ name: 'Size', value: '42' }], priceMinor: 10000, currency: 'AED', availability: 'in_stock', url: 'https://www.noon.com/shoe?variant=42' },
          { id: 'variant-44', label: 'Size: 44', attributes: [{ name: 'Size', value: '44' }], priceMinor: 10000, currency: 'AED', availability: 'in_stock', url: 'https://www.noon.com/shoe?variant=44' }
        ]
      }
    });

    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<AddScreen initialUrl="https://www.noon.com/shoe" shareEventId={1} navigate={jest.fn()} />); await Promise.resolve(); });
    await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });
    const noticeLabels = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(noticeLabels).toContain('Adding another option');
    expect(noticeLabels).toContain('Size: 42');

    act(() => tree!.root.findByType(VariantSelector).props.onSelect('Size', '44'));
    await act(async () => { await tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress(); });

    expect(alert).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);

    alert.mockRestore();
    create.mockRestore();
    listTracked.mockRestore();
  });

  it('uses a retailer category as a suggestion without saving it as a manual choice', async () => {
    const create = jest.spyOn(require('./src/data/database'), 'createTrackedProductIfMissing').mockResolvedValue({ kind: 'created', id: 23 });
    mockFetchAndParseProduct.mockResolvedValueOnce({ ok: true, product: { siteKey: 'noon', title: 'Runner X', canonicalUrl: 'https://www.noon.com/runner', priceMinor: 10000, currency: 'AED', availability: 'in_stock', sourceMetadata: { categoryPath: ['Shoes'] } } });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<AddScreen initialUrl="https://www.noon.com/runner" shareEventId={1} navigate={jest.fn()} />); await Promise.resolve(); });
    expect(tree!.root.findByType(ProductCategoryPicker).props.value).toBe('footwear');
    await act(async () => { await tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress(); });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ category: undefined, parsed: expect.objectContaining({ sourceMetadata: { categoryPath: ['Shoes'] } }) }));
    create.mockRestore();
  });

  it.each([false, true])('tracks an unavailable Salomon size with restock alerts (whole page out of stock: %s)', async (allOutOfStock) => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const create = jest.spyOn(require('./src/data/database'), 'createTrackedProductIfMissing').mockResolvedValue({ kind: 'created', id: 106 });
    const url = 'https://salomongcc.com/products/aero-blaze-2';
    const unavailable = { id: '46178301018368', label: 'Color: White · Size (UK): 8', attributes: [{ name: 'Color', value: 'White' }, { name: 'Size (UK)', value: '8' }], priceMinor: 45500, currency: 'AED', availability: 'out_of_stock' };
    mockFetchAndParseProduct.mockResolvedValueOnce({ ok: true, product: {
      siteKey: 'salomon_gcc', title: 'AERO BLAZE 2', canonicalUrl: url,
      priceMinor: allOutOfStock ? undefined : 45500, currency: 'AED', availability: allOutOfStock ? 'out_of_stock' : 'in_stock',
      variants: [unavailable, { ...unavailable, id: '46178301051136', attributes: [{ name: 'Color', value: 'White' }, { name: 'Size (UK)', value: '8.5' }], availability: allOutOfStock ? 'out_of_stock' : 'in_stock' }]
    } });
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<AddScreen initialUrl={url} shareEventId={1} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(tree!.root.findByProps({ label: 'Confirm Tracking' }).props.disabled).toBe(true);
      const pressOption = (label: string) => tree!.root.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
      act(() => pressOption(allOutOfStock ? 'Color White, out of stock' : 'Color White').props.onPress());
      const size = pressOption('Size (UK) 8, out of stock');
      expect(size.props.disabled).toBe(false);
      act(() => size.props.onPress());
      expect(tree!.root.findByProps({ label: 'Confirm Tracking' }).props.disabled).toBe(false);
      await act(async () => { await tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress(); });
      expect(create).toHaveBeenCalledWith(expect.objectContaining({
        restockAlertEnabled: true, variant: expect.objectContaining({ id: unavailable.id, attributes: unavailable.attributes }),
        parsed: expect.objectContaining({ availability: 'out_of_stock', priceMinor: undefined })
      }));
      expect(navigate).toHaveBeenCalledWith({ name: 'detail', id: 106 });
    } finally {
      await act(async () => tree?.unmount());
      create.mockRestore();
      listTracked.mockRestore();
    }
  });

  it('automatically finds a product when its URL is shared to the app', async () => {
    const navigate = jest.fn();
    mockFetchAndParseProduct.mockResolvedValueOnce({
      ok: true,
      product: {
        siteKey: 'noon',
        title: 'Shared product',
        canonicalUrl: 'https://www.noon.com/shared-product',
        imageUrl: undefined,
        priceMinor: 10000,
        currency: 'AED',
        availability: 'in_stock'
      }
    });

    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <AddScreen
          initialUrl="https://www.noon.com/shared-product"
          shareEventId={1}
          navigate={navigate}
        />
      );
      await Promise.resolve();
    });

    expect(mockFetchAndParseProduct).toHaveBeenCalledWith('https://www.noon.com/shared-product');
    expect(tree!.root.findAllByType(AppText).some((text) => text.props.children === 'Shared product')).toBe(true);
    expect(tree!.root.findAllByType(AppText).some((text) => text.props.children === 'Check preference')).toBe(true);
  });

  it('detects and loads a shared Amazon short link', async () => {
    const navigate = jest.fn();
    mockFetchAndParseProduct.mockResolvedValueOnce({
      ok: true,
      product: {
        siteKey: 'amazon_ae',
        title: 'LG UltraWide Monitor',
        canonicalUrl: 'https://www.amazon.ae/dp/B0GR7QW7MM',
        imageUrl: undefined,
        priceMinor: 199900,
        currency: 'AED',
        availability: 'in_stock'
      }
    });

    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <AddScreen
          initialUrl="https://amzn.eu/d/0hxB9ge3"
          shareEventId={1}
          navigate={navigate}
        />
      );
      await new Promise<void>((resolve) => setImmediate(resolve));
    });

    expect(mockFetchAndParseProduct).toHaveBeenCalledWith('https://amzn.eu/d/0hxB9ge3');
    const labels = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join(''));
    expect(labels).toContain('Amazon link detected');
    expect(labels).toContain('LG UltraWide Monitor');
    await act(async () => tree!.unmount());
  });

  it('does not automatically find a product for an ordinary URL prefill', () => {
    const navigate = jest.fn();

    act(() => {
      renderer.create(
        <AddScreen initialUrl="https://www.noon.com/prefilled-product" navigate={navigate} />
      );
    });

    expect(mockFetchAndParseProduct).not.toHaveBeenCalled();
  });

  it('replaces the entered URL when a new shared URL arrives', () => {
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer;

    act(() => {
      tree = renderer.create(
        <AddScreen initialUrl="https://www.noon.com/first" navigate={navigate} />
      );
    });

    act(() => {
      tree!.update(
        <AddScreen initialUrl="https://www.noon.com/second" navigate={navigate} />
      );
    });

    expect(tree!.root.findByType(TextInput).props.value).toBe('https://www.noon.com/second');
  });

  it('resets the add flow when the same URL is shared again', () => {
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer;

    act(() => {
      tree = renderer.create(
        <AddScreen initialUrl="https://www.noon.com/product" shareEventId={1} navigate={navigate} />
      );
    });

    act(() => {
      tree!.root.findByType(TextInput).props.onChangeText('https://www.noon.com/edited');
    });

    act(() => {
      tree!.update(
        <AddScreen initialUrl="https://www.noon.com/product" shareEventId={2} navigate={navigate} />
      );
    });

    expect(tree!.root.findByType(TextInput).props.value).toBe('https://www.noon.com/product');
  });

  it('ignores a parse result that finishes after a newer share arrives', async () => {
    const navigate = jest.fn();
    let resolveFirstFetch: (value: unknown) => void = () => undefined;
    mockFetchAndParseProduct.mockImplementation((sourceUrl: string) => {
      if (sourceUrl.includes('/first')) {
        return new Promise((resolve) => {
          resolveFirstFetch = resolve;
        });
      }

      return Promise.resolve({
        ok: true,
        product: {
          siteKey: 'noon',
          title: 'Second product',
          canonicalUrl: 'https://www.noon.com/second',
          imageUrl: undefined,
          priceMinor: 12000,
          currency: 'AED',
          availability: 'in_stock'
        }
      });
    });
    let tree: renderer.ReactTestRenderer;

    act(() => {
      tree = renderer.create(
        <AddScreen initialUrl="https://www.noon.com/first" shareEventId={1} navigate={navigate} />
      );
    });

    await act(async () => {
      tree!.update(
        <AddScreen initialUrl="https://www.noon.com/second" shareEventId={2} navigate={navigate} />
      );
      await Promise.resolve();
    });

    await act(async () => {
      resolveFirstFetch({
        ok: true,
        product: {
          siteKey: 'noon',
          title: 'First product',
          canonicalUrl: 'https://www.noon.com/first',
          imageUrl: undefined,
          priceMinor: 10000,
          currency: 'AED',
          availability: 'in_stock'
        }
      });
      await Promise.resolve();
    });

    expect(tree!.root.findAllByType(AppText).some((text) => text.props.children === 'First product')).toBe(false);
    expect(tree!.root.findAllByType(AppText).some((text) => text.props.children === 'Second product')).toBe(true);
  });

  it('recovers from an atomic tracker save failure and allows retry', async () => {
    const database = require('./src/data/database');
    const listTracked = jest.spyOn(database, 'listTrackedProducts').mockResolvedValue([]);
    const create = jest.spyOn(database, 'createTrackedProductIfMissing').mockResolvedValue({ kind: 'created', id: 23 });
    const navigate = jest.fn();
    mockFetchAndParseProduct.mockResolvedValue({ ok: true, product: { siteKey: 'noon', title: 'Recovery shoe', canonicalUrl: 'https://www.noon.com/recovery-shoe', priceMinor: 10000, currency: 'AED', availability: 'in_stock' } });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<AddScreen initialUrl="https://www.noon.com/recovery-shoe" shareEventId={1} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      create.mockRejectedValueOnce(new Error('Storage temporarily unavailable'));
      await act(async () => { await Promise.resolve(tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress()).catch(() => undefined); });

      expect(tree!.root.findByProps({ label: 'Confirm Tracking' }).props.loading).toBe(false);
      const content = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
      expect(content).toContain('Could not save this product');
      expect(create).toHaveBeenCalledTimes(1);
      await act(async () => { await tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress(); });
      expect(navigate).toHaveBeenCalledWith({ name: 'detail', id: 23 });
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
      create.mockRestore();
    }
  }, 20000);

  it('recovers from an exact variant verification rejection and allows retry', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const create = jest.spyOn(require('./src/data/database'), 'createTrackedProductIfMissing').mockResolvedValue({ kind: 'created', id: 24 });
    const variant = { id: 'shoe-42', label: 'Size: 42', attributes: [{ name: 'Size', value: '42' }], priceMinor: 10000, currency: 'AED', availability: 'in_stock' as const };
    const product = { siteKey: 'the_deal' as const, title: 'Recovery variant shoe', canonicalUrl: 'https://www.thedealoutlet.com/ae-en/recovery-shoe.html', priceMinor: 10000, currency: 'AED', availability: 'in_stock' as const, variants: [variant] };
    const verifyVariant = jest.spyOn(require('./src/domain/parser'), 'fetchTheDealVariantForSaving')
      .mockRejectedValueOnce(new Error('Variant request interrupted'))
      .mockResolvedValue({ ok: true, product: { ...product, selectedVariant: variant } });
    const navigate = jest.fn();
    mockFetchAndParseProduct.mockResolvedValue({ ok: true, product });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<AddScreen initialUrl={product.canonicalUrl} shareEventId={1} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await act(async () => { tree!.root.findByType(VariantSelector).props.onSelect('Size', '42'); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await act(async () => { await Promise.resolve(tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress()).catch(() => undefined); });

      expect(tree!.root.findByProps({ label: 'Confirm Tracking' }).props.loading).toBe(false);
      expect(create).not.toHaveBeenCalled();
      const content = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
      expect(content).toContain('Could not save this product');
      await act(async () => { await tree!.root.findByProps({ label: 'Confirm Tracking' }).props.onPress(); });
      expect(navigate).toHaveBeenCalledWith({ name: 'detail', id: 24 });
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
      create.mockRestore();
      verifyVariant.mockRestore();
    }
  }, 20000);
});

describe('DetailScreen', () => {
  beforeEach(() => {
    mockGetTrackedAlternativesSnapshot.mockReset().mockResolvedValue(undefined);
    mockSaveTrackedAlternativesSnapshot.mockReset().mockResolvedValue(undefined);
    mockLoadTrackedAlternativesSearch.mockReset();
  });

  it('collapses product fields behind About this item and expands them on demand', async () => {
    mockGetProductWithSnapshots.mockResolvedValueOnce({ product: { id: 80, url: 'https://www.nike.ae/en/example.html', canonicalUrl: 'https://www.nike.ae/en/example.html', siteKey: 'nike_uae', title: 'Example', currency: 'AED', currentPriceMinor: 10000, alertMode: 'price_drop', checkPreference: 'daily', isActive: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', sourceMetadata: { categoryPath: ['Women', 'Shoes'], productType: 'Running shoes', attributes: { material: 'Mesh' } } }, snapshots: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<DetailScreen productId={80} navigate={jest.fn()} />); await Promise.resolve(); });

    const collapsedLabels = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(collapsedLabels).toContain('About this item');
    expect(collapsedLabels).toContain('Product type: Running shoes');
    expect(collapsedLabels).not.toContain('Material Mesh');
    expect(collapsedLabels.indexOf('Price History')).toBeLessThan(collapsedLabels.indexOf('About this item'));

    const disclosure = tree!.root.findAllByProps({ accessibilityRole: 'button' }).find((node) =>
      typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('About this item')
    );
    act(() => disclosure!.props.onPress());

    const expandedLabels = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(expandedLabels).toContain('Store category Women  ›  Shoes');
    expect(expandedLabels).toContain('Product type Running shoes');
    expect(expandedLabels).toContain('Material Mesh');
    await act(async () => tree!.unmount());
  });
  it('groups consecutive failed checks behind one collapsed row', async () => {
    mockGetProductWithSnapshots.mockResolvedValueOnce({
      product: {
        id: 99,
        url: 'https://www.noon.com/failed',
        canonicalUrl: 'https://www.noon.com/failed',
        siteKey: 'noon',
        title: 'Failed product',
        currency: 'AED',
        currentPriceMinor: 10000,
        alertMode: 'price_drop',
        checkPreference: 'daily',
        isActive: true,
        lastErrorCode: 'price_not_found',
        lastCheckedAt: '2026-11-14T12:00:00.000Z',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-11-14T12:00:00.000Z'
      },
      snapshots: [
        { id: 3, trackedProductId: 99, status: 'price_not_found', errorCode: 'price_not_found', availability: 'unknown', source: 'manual_batch', rawPriceText: 'Qeemat found the product but could not find a current price.', checkedAt: '2026-11-14T12:00:00.000Z' },
        { id: 2, trackedProductId: 99, status: 'price_not_found', errorCode: 'price_not_found', availability: 'unknown', source: 'background', rawPriceText: 'Qeemat found the product but could not find a current price.', checkedAt: '2026-11-14T10:00:00.000Z' },
        { id: 1, trackedProductId: 99, status: 'price_not_found', errorCode: 'price_not_found', availability: 'unknown', source: 'manual_single', rawPriceText: 'Qeemat found the product but could not find a current price.', checkedAt: '2026-11-14T08:00:00.000Z' }
      ]
    });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<DetailScreen productId={99} navigate={jest.fn()} />); await Promise.resolve(); });

    const collapsedText = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(collapsedText).toContain('+2 earlier failed checks');
    expect((collapsedText.match(/could not find a current price/g) ?? []).length).toBe(1);

    act(() => {
      tree!.root.findAllByProps({ accessibilityLabel: 'Show 2 earlier failed checks' })[0].props.onPress();
    });
    const expandedText = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(expandedText).toContain('Collapse');
    expect((expandedText.match(/could not find a current price/g) ?? []).length).toBe(3);
    await act(async () => tree!.unmount());
  });

  it('builds a native share message ending with Tracked with Qeemat', () => {
    const base = {
      title: 'Sony WH-1000XM5',
      currency: 'AED',
      currentPriceMinor: 129900,
      lastPriceChangeMinor: 139900,
      lastAvailability: 'in_stock' as const,
      lastErrorCode: 'price_changed' as const
    };
    expect(buildProductShareMessage(base, 'Amazon', 'https://example.com/sony')).toBe(
      'Sony WH-1000XM5 — AED 1,299 on Amazon (AED 100 lower).\nhttps://example.com/sony\n\nTracked with Qeemat'
    );
    expect(buildProductShareMessage({ ...base, targetPriceMinor: 130000 }, 'Amazon', 'https://example.com/sony')).toContain('hit my target');
    expect(buildProductShareMessage({ ...base, lastAvailability: 'out_of_stock' }, 'Amazon', 'https://example.com/sony')).toContain('out of stock');
    expect(buildProductShareMessage({ ...base, lastErrorCode: 'blocked' }, 'Amazon', 'https://example.com/sony')).toContain('last known');
    for (const message of [
      buildProductShareMessage(base, 'Amazon', 'https://example.com/sony'),
      buildProductShareMessage({ ...base, targetPriceMinor: 130000 }, 'Amazon', 'https://example.com/sony'),
      buildProductShareMessage({ ...base, lastAvailability: 'out_of_stock' }, 'Amazon', 'https://example.com/sony'),
      buildProductShareMessage({ ...base, lastErrorCode: 'blocked' }, 'Amazon', 'https://example.com/sony')
    ]) {
      expect(message.endsWith('Tracked with Qeemat')).toBe(true);
    }
  });

  it('opens the native share sheet without changing copy-link behaviour', async () => {
    mockGetProductWithSnapshots.mockResolvedValueOnce({
      product: {
        id: 97,
        url: 'https://www.amazon.ae/dp/B0SHARE01',
        canonicalUrl: 'https://www.amazon.ae/dp/B0SHARE01',
        siteKey: 'amazon_ae',
        title: 'Shared product',
        currency: 'AED',
        currentPriceMinor: 129900,
        lastPriceChangeMinor: 139900,
        alertMode: 'price_drop',
        checkPreference: 'daily',
        isActive: true,
        lastErrorCode: 'price_changed',
        lastCheckedAt: '2026-11-14T12:00:00.000Z',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-11-14T12:00:00.000Z'
      },
      snapshots: []
    });
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<DetailScreen productId={97} navigate={jest.fn()} />); await Promise.resolve(); });

    await act(async () => {
      tree!.root.findByProps({ accessibilityLabel: 'Share product' }).props.onPress();
      await Promise.resolve();
    });
    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(shareSpy.mock.calls[0][0]).toEqual({ message: expect.stringContaining('Tracked with Qeemat') });

    act(() => {
      tree!.root.findByProps({ accessibilityLabel: 'Copy product link' }).props.onPress();
    });
    expect(mockClipboardSetString).toHaveBeenCalledWith('https://www.amazon.ae/dp/B0SHARE01');
    shareSpy.mockRestore();
    await act(async () => tree!.unmount());
  });
  it('uses The Deal storefront URLs for customer-facing variant links', () => {
    const storefrontUrl = 'https://www.thedealoutlet.com/ae-en/serve-slide-1.0-fabric/0188147CMA0025.html?dwvar_0188147CMA0025_color=blue';
    const variationEndpoint = 'https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?pid=0188147CMA0025';

    expect(getTrackedProductLink({
      url: 'https://www.thedealoutlet.com/ae-en/serve-slide-1.0-fabric/0188147CMA0025.html',
      canonicalUrl: storefrontUrl,
      siteKey: 'the_deal',
      variant: { id: 'blue', label: 'Color: Blue', attributes: [], url: variationEndpoint }
    })).toBe(storefrontUrl);
  });

  it('copies and opens the saved variant URL instead of the parent product URL', async () => {
    const parentUrl = 'https://uae.sharafdg.com/product/parent-configuration/';
    const variantUrl = 'https://uae.sharafdg.com/product/selected-configuration/';
    mockGetProductWithSnapshots.mockResolvedValueOnce({
      product: {
        id: 47,
        url: parentUrl,
        canonicalUrl: parentUrl,
        siteKey: 'sharaf_dg',
        title: 'Selected configuration',
        currency: 'AED',
        currentPriceMinor: 549901,
        alertMode: 'price_drop',
        checkPreference: 'daily',
        isActive: true,
        variant: {
          id: 'selected-configuration',
          label: 'Keyboard: English',
          attributes: [{ name: 'Keyboard', value: 'English' }],
          url: variantUrl
        },
        createdAt: '2026-08-07T00:00:00.000Z',
        updatedAt: '2026-08-07T00:00:00.000Z'
      },
      snapshots: []
    });
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(<DetailScreen productId={47} navigate={jest.fn()} />);
      await Promise.resolve();
    });

    act(() => {
      tree!.root.findByProps({ accessibilityLabel: 'Copy product link' }).props.onPress();
    });
    await act(async () => {
      tree!.root.findByProps({ label: 'Open link' }).props.onPress();
      await Promise.resolve();
    });

    expect(mockClipboardSetString).toHaveBeenCalledWith(variantUrl);
    expect(openUrl).toHaveBeenCalledWith(variantUrl);
    openUrl.mockRestore();
  });

  it('shows other-store prices at the bottom of detail and opens or hands off an offer', async () => {
    const product: TrackedProduct = {
      id: 120,
      url: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
      canonicalUrl: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
      siteKey: 'noon',
      title: 'Nike Air Zoom Pegasus 41 Running Shoes',
      brand: 'Nike',
      currency: 'AED',
      currentPriceMinor: 41900,
      lastAvailability: 'in_stock',
      lastErrorCode: 'ok',
      lastCheckedAt: FRESH_OBSERVED_AT,
      alertMode: 'price_drop',
      checkPreference: 'daily',
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: FRESH_OBSERVED_AT
    };
    const offer = {
      id: 'amazon-pegasus',
      siteKey: 'amazon_ae' as const,
      category: 'footwear' as const,
      brand: 'Nike',
      title: "Nike Air Zoom Pegasus 41 Men's Running Shoes",
      url: 'https://www.amazon.ae/dp/B0PEGASUS1',
      priceMinor: 37900,
      currency: 'AED',
      availability: 'in_stock' as const,
      observedAt: FRESH_OBSERVED_AT
    };
    mockGetProductWithSnapshots.mockResolvedValueOnce({ product, snapshots: [] });
    mockGetTrackedAlternativesSnapshot.mockResolvedValueOnce({
      version: 3,
      query: 'Nike air zoom pegasus 41',
      title: product.title,
      brand: 'Nike',
      candidates: [offer],
      coverage: { totalStores: 19, checkedStores: 1, unavailableStores: [] },
      observedAt: FRESH_OBSERVED_AT,
      savedAt: new Date().toISOString()
    });
    const navigate = jest.fn();
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<DetailScreen productId={120} navigate={navigate} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });

    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('Also available at other places');
    expect(text).toContain('AED 40 cheaper at Amazon');
    expect(text.indexOf('Price Snapshots')).toBeGreaterThan(-1);
    expect(text.indexOf('Price Snapshots')).toBeLessThan(text.indexOf('Also available at other places'));
    expect(mockLoadTrackedAlternativesSearch).not.toHaveBeenCalled();

    const openOffer = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Open Amazon offer' && typeof node.props.onPress === 'function')[0];
    act(() => openOffer.props.onPress());
    expect(openUrl).toHaveBeenCalledWith('https://www.amazon.ae/dp/B0PEGASUS1');

    const trackOffer = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Track at Amazon' && typeof node.props.onPress === 'function')[0];
    act(() => trackOffer.props.onPress());
    expect(navigate).toHaveBeenCalledWith({ name: 'add', initialUrl: 'https://www.amazon.ae/dp/B0PEGASUS1', autoParse: true });
    openUrl.mockRestore();
    await act(async () => tree!.unmount());
  });

  it('searches other stores only from the detail button and shows the matched price', async () => {
    const product: TrackedProduct = {
      id: 121,
      url: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
      canonicalUrl: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
      siteKey: 'noon',
      title: 'Nike Air Zoom Pegasus 41 Running Shoes',
      brand: 'Nike',
      currency: 'AED',
      currentPriceMinor: 41900,
      lastAvailability: 'in_stock',
      lastErrorCode: 'ok',
      lastCheckedAt: FRESH_OBSERVED_AT,
      alertMode: 'price_drop',
      checkPreference: 'daily',
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: FRESH_OBSERVED_AT
    };
    const offer = {
      id: 'amazon-pegasus',
      siteKey: 'amazon_ae' as const,
      category: 'footwear' as const,
      brand: 'Nike',
      title: 'Nike Air Zoom Pegasus 41 Running Shoes',
      url: 'https://www.amazon.ae/dp/B0PEGASUS1',
      priceMinor: 37900,
      currency: 'AED',
      availability: 'in_stock' as const,
      observedAt: FRESH_OBSERVED_AT
    };
    mockGetProductWithSnapshots.mockResolvedValueOnce({ product, snapshots: [] });
    mockLoadTrackedAlternativesSearch.mockResolvedValueOnce({
      query: 'Nike air zoom pegasus 41',
      observedAt: FRESH_OBSERVED_AT,
      sources: [{ request: { siteKey: 'amazon_ae' }, status: 'ready', products: [offer], observedAt: FRESH_OBSERVED_AT }]
    });
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<DetailScreen productId={121} navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(mockLoadTrackedAlternativesSearch).not.toHaveBeenCalled();

    const check = tree!.root.findAll((node) => node.props.label === 'Check other stores' && typeof node.props.onPress === 'function')[0];
    expect(check).toBeDefined();
    await act(async () => {
      check.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });

    expect(mockLoadTrackedAlternativesSearch).toHaveBeenCalledTimes(1);
    expect(mockLoadTrackedAlternativesSearch).toHaveBeenCalledWith('Nike air zoom pegasus 41', expect.objectContaining({
      requests: expect.any(Array),
      isCancelled: expect.any(Function),
      onUpdate: expect.any(Function)
    }));
    expect(mockLoadTrackedAlternativesSearch.mock.calls[0][1].requests.every((request: { siteKey: string }) => request.siteKey !== 'noon')).toBe(true);
    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('AED 40 cheaper at Amazon');
    expect(text).toContain('Checked 1 of 19 other stores.');
    expect(tree!.root.findAll((node) => node.props.label === 'Refresh prices' && typeof node.props.onPress === 'function').length).toBeGreaterThan(0);
    await act(async () => tree!.unmount());
  });
});

describe('Watchlist header', () => {
  const seiko: TrackedProduct = {
    id: 11,
    url: 'https://www.amazon.ae/dp/B0SEIKO01',
    canonicalUrl: 'https://www.amazon.ae/dp/B0SEIKO01',
    siteKey: 'amazon_ae',
    title: 'Seiko 5 Sports Automatic Watch',
    currency: 'AED',
    currentPriceMinor: 165281,
    alertMode: 'price_drop',
    checkPreference: 'daily',
    isActive: true,
    lastCheckedAt: '2026-11-13T09:00:00.000Z',
    lastAvailability: 'in_stock',
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-11-13T09:00:00Z'
  };
  const xiaomi: TrackedProduct = {
    id: 12,
    url: 'https://www.noon.com/xiaomi-redmi-note-15',
    canonicalUrl: 'https://www.noon.com/xiaomi-redmi-note-15',
    siteKey: 'noon',
    title: 'Xiaomi Redmi Note 15 Smartphone',
    currency: 'AED',
    currentPriceMinor: 71900,
    folder: 'Phones',
    alertMode: 'price_drop',
    checkPreference: 'daily',
    isActive: true,
    lastCheckedAt: '2026-11-13T09:00:00.000Z',
    lastAvailability: 'in_stock',
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-11-13T09:00:00Z'
  };

  it('opens the watchlist search and recent price activity from the banner', async () => {
    mockListProductsWithSnapshots.mockResolvedValue([]);
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<TabsScreen tab="watchlist" navigate={navigate} />); await new Promise<void>(resolve => setImmediate(resolve)); });

    const searchToggle = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Search watchlist' && typeof node.props.onPress === 'function')[0];
    expect(searchToggle).toBeDefined();
    act(() => { searchToggle.props.onPress(); });
    expect(tree!.root.findAllByProps({ accessibilityLabel: 'Search watchlist items' }).length).toBeGreaterThan(0);

    act(() => tree!.root.findByProps({ accessibilityLabel: 'Open recent activity' }).props.onPress());
    expect(navigate).toHaveBeenCalledWith({ name: 'tabs', tab: 'activity' });
    const headings = tree!.root.findAllByProps({ accessibilityRole: 'header' }).map((node) => node.props.children);
    expect(headings).toEqual(expect.arrayContaining(['Watchlist']));
    expect(tree!.root.findAllByProps({ accessibilityLabel: 'Filter and sort' }).length).toBeGreaterThan(0);
    await act(async () => tree!.unmount());
  });

  it('reloads watchlist products when the retained tab becomes visible again', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts')
      .mockResolvedValueOnce([seiko])
      .mockResolvedValueOnce([seiko, xiaomi]);
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} refreshKey={0} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    const textBefore = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(textBefore).toContain('Seiko 5 Sports Automatic Watch');
    expect(textBefore).not.toContain('Xiaomi Redmi Note 15 Smartphone');

    await act(async () => { tree!.update(<TabsScreen tab="watchlist" navigate={jest.fn()} refreshKey={1} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    const textAfter = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(textAfter).toContain('Xiaomi Redmi Note 15 Smartphone');

    await act(async () => tree!.unmount());
    listTracked.mockRestore();
  });

  it('filters tracked products from the watchlist search control', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([seiko, xiaomi]);
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>(resolve => setImmediate(resolve)); });

    const labelsText = () => tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(labelsText()).toContain('Seiko 5 Sports Automatic Watch');
    expect(labelsText()).toContain('Xiaomi Redmi Note 15 Smartphone');

    const toggle = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Search watchlist' && typeof node.props.onPress === 'function')[0];
    act(() => { toggle.props.onPress(); });
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search watchlist items' });

    act(() => { input.props.onChangeText('seiko'); });
    expect(labelsText()).toContain('Seiko 5 Sports Automatic Watch');
    expect(labelsText()).not.toContain('Xiaomi Redmi Note 15 Smartphone');

    act(() => { input.props.onChangeText('noon'); });
    expect(labelsText()).not.toContain('Seiko 5 Sports Automatic Watch');
    expect(labelsText()).toContain('Xiaomi Redmi Note 15 Smartphone');

    act(() => { input.props.onChangeText(''); });
    expect(labelsText()).toContain('Seiko 5 Sports Automatic Watch');
    expect(labelsText()).toContain('Xiaomi Redmi Note 15 Smartphone');

    await act(async () => tree!.unmount());
    listTracked.mockRestore();
  });
});

describe('OpportunityScreen', () => {
  type DiscoveryGroup = import('./src/domain/types').DiscoveryProductGroup;
  type DiscoveryItem = import('./src/domain/types').DiscoveryProduct;

  function makeProduct(overrides: Partial<DiscoveryItem> & { id: string; title: string; url: string }): DiscoveryItem {
    return {
      siteKey: 'noon',
      category: 'footwear',
      brand: 'Brand',
      currency: 'AED',
      availability: 'in_stock',
      observedAt: '2026-11-07T00:00:00Z',
      priceMinor: 10000,
      ...overrides
    };
  }

  function makeTrackedProduct(overrides: Partial<TrackedProduct> & { id: number; title: string }): TrackedProduct {
    return {
      url: `https://www.noon.com/product-${overrides.id}`,
      canonicalUrl: `https://www.noon.com/product-${overrides.id}`,
      siteKey: 'noon',
      currency: 'AED',
      alertMode: 'price_drop',
      checkPreference: 'daily',
      isActive: true,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
      ...overrides
    };
  }

  function makeGroup(products: DiscoveryItem[], tracked: TrackedProduct[] = []): DiscoveryGroup {
    const groups = groupDiscoveryProducts(products, { trackedProducts: tracked });
    expect(groups.length).toBeGreaterThan(0);
    return groups[0];
  }

  function rows(tree: renderer.ReactTestRenderer): DiscoveryGroup[] {
    return tree.root.findAllByType(SearchProductRow).map((row) => row.props.group as DiscoveryGroup);
  }

  function screenText(tree: renderer.ReactTestRenderer): string {
    return tree.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
  }

  async function settle(): Promise<void> {
    await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps the search screen mounted when switching tabs', async () => {
    mockListProductsWithSnapshots.mockResolvedValue([]);
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: false, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<TabsScreen tab="opportunities" navigate={navigate} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    const screen = tree!.root.findByType(OpportunityScreen);
    await act(async () => { tree!.update(<TabsScreen tab="watchlist" navigate={navigate} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    expect(tree!.root.findByType(OpportunityScreen)).toBe(screen);
    await act(async () => { tree!.update(<TabsScreen tab="opportunities" navigate={navigate} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    expect(tree!.root.findByType(OpportunityScreen)).toBe(screen);
    await act(async () => tree!.unmount());
  });

  it('varies the first products without losing items or moving later results', () => {
    const products = Array.from({ length: 30 }, (_, index) => index);
    const rotated = rotateDiscoveryProducts(products, 5);
    expect(rotated.slice(0, 3)).toEqual([5, 6, 7]);
    expect(rotated.slice(24)).toEqual(products.slice(24));
    expect([...rotated].sort((a, b) => a - b)).toEqual(products);
    expect(rotateDiscoveryProducts(products, 5)).toEqual(rotated);
  });

  it('shows the price change since the user last saw a listing', () => {
    const product = makeProduct({ id: 'shoe', title: 'Shoe', url: 'https://www.noon.com/shoe', priceMinor: 8000, previousPriceMinor: 10000 });
    const group = makeGroup([product]);
    const change = classifyDiscoveryChange(product, {
      priceMinor: 10000,
      currency: 'AED',
      availability: 'in_stock',
      observedAt: '2026-11-06T00:00:00Z',
      seenAt: '2026-11-06T01:00:00Z'
    });
    let tree: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<SearchProductRow group={group} change={change} onPress={jest.fn()} onTrack={jest.fn()} />); });
    const text = tree!.root.findAllByType(AppText).map(node => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('AED 20 lower since you last saw it');
    expect(text).not.toContain('was AED 100');
  });

  it('does not display a price change when the price is unchanged', () => {
    const product = makeProduct({ id: 'shoe', title: 'Shoe', url: 'https://www.noon.com/shoe', priceMinor: 8000, previousPriceMinor: 8000 });
    const group = makeGroup([product]);
    const change = classifyDiscoveryChange(product, {
      priceMinor: 8000,
      currency: 'AED',
      availability: 'in_stock',
      observedAt: '2026-11-06T00:00:00Z',
      seenAt: '2026-11-06T01:00:00Z'
    });
    let tree: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<SearchProductRow group={group} change={change} onPress={jest.fn()} onTrack={jest.fn()} />); });
    const text = tree!.root.findAllByType(AppText).map(node => [node.props.children].flat().join('')).join(' ');
    expect(text).not.toContain('lower');
    expect(text).not.toContain('higher');
    expect(text).toContain('Same price as when you last saw it');
  });

  it('shows a known brand without an unknown-brand placeholder', () => {
    const unknownBrand = makeGroup([makeProduct({ id: '1', title: 'Shirt', brand: 'Other brands', category: 'clothing', url: 'https://ae.hm.com/en/buy-shirt' })]);
    const knownBrand = makeGroup([makeProduct({ id: '2', title: 'Shoes', brand: 'Puma', url: 'https://www.noon.com/shoes' })]);
    let tree: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<><SearchProductRow group={unknownBrand} onPress={jest.fn()} /><SearchProductRow group={knownBrand} onPress={jest.fn()} /></>); });
    const labels = tree!.root.findAllByType(AppText).map((item) => item.props.children);
    expect(labels).toEqual(expect.arrayContaining([expect.stringContaining('Puma')]));
    expect(JSON.stringify(labels)).not.toContain('Other brands');
  });

  it('uses an existing uncategorised watched product to show related products', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([makeTrackedProduct({ id: 1, title: 'Running sneakers' })]);
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: false, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [
      makeProduct({ id: 'shoe', title: 'Shoe', url: 'https://www.noon.com/shoe' }),
      makeProduct({ id: 'shirt', title: 'Shirt', category: 'clothing', url: 'https://www.noon.com/shirt' })
    ], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    expect(rows(tree!).map((group) => group.title)).toEqual(['Shoe']);
    const text = tree!.root.findAllByType(AppText).map(node => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('Based on your watchlist');
    expect(text).toContain('Footwear');
    expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ scope: expect.objectContaining({ categories: ['footwear'] }) }));
    await act(async () => tree!.unmount());
    listTracked.mockRestore();
  });

  it('ranks watchlist-related products first and explains the match', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([
      makeTrackedProduct({ id: 2, title: 'Nike Air Zoom Pegasus 41 Running Shoes', brand: 'Nike', category: 'footwear', currentPriceMinor: 49900 })
    ]);
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [
      makeProduct({ id: 'puma', title: 'Puma Velocity Nitro 3 Running Shoes', brand: 'Puma', url: 'https://www.noon.com/puma-velocity' }),
      makeProduct({ id: 'nike', siteKey: 'amazon_ae', title: 'Nike Air Zoom Pegasus 41 Road Running Shoes', brand: 'Nike', url: 'https://www.amazon.ae/nike-pegasus', priceMinor: 39900 })
    ], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    const feedRows = rows(tree!);
    expect(feedRows).toHaveLength(2);
    expect(feedRows[0].brand).toBe('Nike');
    expect(feedRows[0].relevance?.reason).toBeTruthy();
    const text = tree!.root.findAllByType(AppText).map(node => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('On your watchlist');
    expect(text).toContain('Because you track Nike Air Zoom Pegasus 41 Running Shoes');
    await act(async () => tree!.unmount());
    listTracked.mockRestore();
  });

  it('clubs the same product across stores and opens one comparison', async () => {
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    const noon = makeProduct({ id: 'noon:air-force', siteKey: 'noon', category: 'general', title: "Nike Air Force 1 '07 Men's Shoes", brand: 'Nike', url: 'https://www.noon.com/air-force', priceMinor: 39900 });
    const amazon = makeProduct({ id: 'amazon:air-force', siteKey: 'amazon_ae', category: 'general', title: 'Nike Air Force 1 07 Shoes', brand: 'Nike', url: 'https://www.amazon.ae/dp/air-force', priceMinor: 34900 });
    mockLoadProductSearch.mockResolvedValue({ query: 'air force 1', products: [noon, amazon], sources: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
    act(() => input.props.onChangeText('air force 1'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const [group] = rows(tree!);
    expect(rows(tree!)).toHaveLength(1);
    expect(group.offers).toHaveLength(2);
    expect(group.bestOffer?.product.siteKey).toBe('amazon_ae');
    const text = tree!.root.findAllByType(AppText).map(node => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('Lowest at Amazon');
    expect(text).toContain('Save AED 50');
    await act(async () => { tree!.root.findAllByProps({ accessibilityLabel: `Compare prices for ${group.title}` })[0].props.onPress(); });
    expect(tree!.root.findByType(SearchCompareSheet).props.visible).toBe(true);
    expect(tree!.root.findByType(SearchCompareSheet).props.group.offers).toHaveLength(2);
    await act(async () => tree!.unmount());
  });

  it('annotates a grouped offer that matches a tracked product', async () => {
    const trackedUrl = 'https://www.noon.com/tracked-air-force';
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([
      makeTrackedProduct({ id: 3, title: "Nike Air Force 1 '07 Shoes", brand: 'Nike', url: trackedUrl, canonicalUrl: trackedUrl, currentPriceMinor: 39900 })
    ]);
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [
      makeProduct({ id: 'noon:tracked', siteKey: 'noon', title: "Nike Air Force 1 '07 Shoes", brand: 'Nike', url: trackedUrl, priceMinor: 39900 }),
      makeProduct({ id: 'amazon:other', siteKey: 'amazon_ae', title: 'Nike Air Force 1 07 Shoes', brand: 'Nike', url: 'https://www.amazon.ae/dp/air-force', priceMinor: 34900 })
    ], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>(resolve => setImmediate(resolve)); });
    const [group] = rows(tree!);
    expect(group.trackedProduct?.id).toBe(3);
    const text = tree!.root.findAllByType(AppText).map(node => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('On your watchlist');
    await act(async () => tree!.unmount());
    listTracked.mockRestore();
  });

  it('retains expanded feed results after searching and clearing', async () => {
    const base = { siteKey: 'noon' as const, category: 'general' as const, brand: 'Apple', currency: 'AED', availability: 'in_stock' as const, observedAt: '2026-10-28T09:00:00Z', priceMinor: 1000 };
    const products = Array.from({ length: 50 }, (_, index) => ({ ...base, id: `item-${index}`, title: `Product ${index}`, url: `https://www.noon.com/item-${index}` }));
    mockLoadDiscoveryCatalog.mockResolvedValue({ products, stale: false, failedCollectionIds: [] });
    mockLoadProductSearch.mockResolvedValue({ query: 'iphone', products, sources: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(rows(tree!)).toHaveLength(12);
    // Reaching the bottom loads the next already-fetched batch automatically.
    act(() => {
      tree!.root.findAllByType(ScrollView)[0].props.onScroll({
        nativeEvent: { contentOffset: { y: 900 }, contentSize: { height: 1800 }, layoutMeasurement: { height: 800 } }
      });
    });
    expect(rows(tree!)).toHaveLength(24);
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
    act(() => input.props.onChangeText('iphone'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(rows(tree!)).toHaveLength(12);
    expect(tree!.root.findAllByType(DiscoveryFilterChip).map((chip) => chip.props.label)).toContain('Noon (50)');
    act(() => tree!.root.findAllByType(DiscoveryFilterChip).find((chip) => chip.props.label === 'Noon (50)')!.props.onPress());
    expect(rows(tree!)).toHaveLength(12);
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Clear product search' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(rows(tree!)).toHaveLength(24);
    await act(async () => tree!.unmount());
  }, 20000);

  it('hides a search result when the matching catalogue product was dismissed', async () => {
    const listing = { id: 'decathlon_uae:123', siteKey: 'decathlon_uae' as const, category: 'footwear' as const, brand: 'Kiprun', title: 'Running shoes', url: 'https://decathlon.ae/products/shoe', priceMinor: 9000, currency: 'AED', availability: 'in_stock' as const, observedAt: '2026-10-28T09:00:00Z' };
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [listing.id], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [listing], stale: false, failedCollectionIds: [] });
    mockLoadProductSearch.mockResolvedValue({ query: 'running shoes', products: [{ ...listing, id: 'decathlon_uae:/products/shoe' }], sources: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
    act(() => input.props.onChangeText('running shoes'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(rows(tree!)).toHaveLength(0);
    await act(async () => tree!.unmount());
  });

  it('browses a department without applying the old personalization budget', async () => {
    const navigate = jest.fn();
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: ['footwear'], favoriteBrands: [], budgetsByCategory: { footwear: 10000 }, dismissedProductIds: [], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [
      makeProduct({ id: 'shoe', title: 'Everyday shoe', url: 'https://www.noon.com/shoe', priceMinor: 9000 }),
      makeProduct({ id: 'expensive-shoe', title: 'Expensive shoe', url: 'https://www.noon.com/expensive-shoe', priceMinor: 20000 })
    ], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Browse Footwear' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ scope: expect.objectContaining({ categories: ['footwear'] }) }));
    expect(rows(tree!).map((group) => group.title)).toEqual(['Everyday shoe', 'Expensive shoe']);
    expect(tree!.root.findByProps({ accessibilityLabel: 'Browse Footwear' }).props.accessibilityState.selected).toBe(true);
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Clear discovery filters' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(tree!.root.findByProps({ accessibilityLabel: 'Browse Footwear' }).props.accessibilityState.selected).toBe(false);
    expect(rows(tree!).map((group) => group.title)).toEqual(['Everyday shoe', 'Expensive shoe']);
    expect(navigate).not.toHaveBeenCalled();
    await act(async () => tree!.unmount());
  });

  it('keeps department choices available when no products have loaded', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(tree!.root.findByProps({ accessibilityLabel: 'Browse Phones' })).toBeDefined();
    expect(tree!.root.findByProps({ accessibilityLabel: 'Browse all departments and retailers' })).toBeDefined();
    await act(async () => tree!.unmount());
  });

  it('only offers search retailers with visible matches and removes an empty active filter', async () => {
    const phone = makeProduct({ id: 'phone', title: 'iPhone 16', siteKey: 'noon', category: 'general', brand: 'Apple', priceMinor: 300000, url: 'https://www.noon.com/phone/p/', availability: 'unknown' });
    mockLoadProductSearch.mockResolvedValue({ query: 'iphone', products: [phone], sources: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
    act(() => input.props.onChangeText('iphone'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const chips = () => tree!.root.findAllByType(DiscoveryFilterChip);
    expect(chips().map((chip) => chip.props.label)).toEqual(['All results (1)', 'Noon (1)']);
    act(() => chips()[1].props.onPress());
    mockLoadProductSearch.mockResolvedValue({ query: 'iphone', products: [], sources: [] });
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(chips().map((chip) => chip.props.label)).toEqual(['All results (0)']);
    expect(rows(tree!)).toHaveLength(0);
    await act(async () => tree!.unmount());
  });

  it('offers a manual refresh that bypasses the daily discovery cache', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Refresh discovery products' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ force: true }));
    await act(async () => tree!.unmount());
  });

  it('ignores an older search response after a new query is submitted', async () => {
    let finishOlder!: (value: unknown) => void;
    mockLoadProductSearch.mockImplementationOnce(() => new Promise((resolve) => { finishOlder = resolve; }));
    mockLoadProductSearch.mockResolvedValueOnce({ query: 'new phone', products: [], sources: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
    act(() => input.props.onChangeText('old phone'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    act(() => input.props.onChangeText('new phone'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await act(async () => { finishOlder({ query: 'old phone', products: [], sources: [] }); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const content = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(content).toContain('new phone');
    expect(content).not.toContain('old phone');
    await act(async () => tree!.unmount());
  });

  it.each(['resolves', 'rejects'] as const)('keeps the current department loading when an obsolete feed request %s', async (outcome) => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    let resolveOlder!: (value: unknown) => void;
    let rejectOlder!: (error: Error) => void;
    const older = new Promise((resolve, reject) => { resolveOlder = resolve; rejectOlder = reject; });
    let resolveCurrent!: (value: unknown) => void;
    const current = new Promise((resolve) => { resolveCurrent = resolve; });
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockReturnValueOnce(older).mockReturnValueOnce(current);
    let tree: renderer.ReactTestRenderer | undefined;
    const empty = { products: [], stale: false, failedCollectionIds: [] };
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Browse Footwear' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(2);
      const content = () => tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
      expect(content()).toContain('Loading matching listings');

      await act(async () => {
        if (outcome === 'resolves') { resolveOlder(empty); }
        else { rejectOlder(new Error('Obsolete retailer load failed')); }
        await new Promise<void>((resolve) => setImmediate(resolve));
      });

      expect(content()).toContain('Loading matching listings');
      expect(content()).not.toContain('No products match these filters');
      expect(content()).not.toContain('Could not refresh products');
      await act(async () => { resolveCurrent(empty); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(content()).not.toContain('Loading matching listings');
      expect(content()).toContain('No products match these filters');
    } finally {
      await act(async () => { resolveOlder(empty); resolveCurrent(empty); await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      listTracked.mockRestore();
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue(empty);
    }
  });

  it.each(['settled', 'pending'] as const)('keeps the %s feed usable when clearing an unsubmitted search input', async (phase) => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    const result = { products: [makeProduct({ id: 'unsent-query-shoe', title: 'Unsent query shoe', url: 'https://www.noon.com/unsent-query-shoe' })], stale: false, failedCollectionIds: [] };
    let finish: ((value: typeof result) => void) | undefined;
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadProductSearch.mockClear();
    if (phase === 'pending') { mockLoadDiscoveryCatalog.mockReturnValue(new Promise((resolve) => { finish = resolve; })); }
    else { mockLoadDiscoveryCatalog.mockResolvedValue(result); }
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      act(() => { tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' }).props.onChangeText('unsent query'); });
      await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Clear product search' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      if (phase === 'pending') {
        await act(async () => { finish!(result); await new Promise<void>((resolve) => setImmediate(resolve)); });
      }

      expect(mockLoadProductSearch).not.toHaveBeenCalled();
      expect(rows(tree!).map((group) => group.title)).toEqual(['Unsent query shoe']);
      expect(tree!.root.findByProps({ accessibilityLabel: 'Refresh discovery products' }).props.disabled).toBe(false);
      expect(tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ')).not.toContain('Loading matching listings');
    } finally {
      await act(async () => { finish?.(result); await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      listTracked.mockRestore();
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false, failedCollectionIds: [] });
    }
  }, 20000);

  it('consumes a new load reservation when the current pending department is selected again', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    const empty = { products: [], stale: false, failedCollectionIds: [] };
    const refreshed = { products: [makeProduct({ id: 'reselected-shoe', title: 'Reselected department shoe', url: 'https://www.noon.com/reselected-shoe' })], stale: false, failedCollectionIds: [] };
    let finishOlder!: (value: typeof empty) => void;
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValueOnce(empty)
      .mockReturnValueOnce(new Promise((resolve) => { finishOlder = resolve; }))
      .mockResolvedValueOnce(refreshed);
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      act(() => { tree!.root.findByProps({ accessibilityLabel: 'Browse all departments and retailers' }).props.onPress(); });
      await act(async () => { tree!.root.findByType(DiscoveryBrowseSheet).props.onCategory('footwear'); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(2);

      act(() => { tree!.root.findByProps({ accessibilityLabel: 'Browse all departments and retailers' }).props.onPress(); });
      await act(async () => { tree!.root.findByType(DiscoveryBrowseSheet).props.onCategory('footwear'); await new Promise<void>((resolve) => setImmediate(resolve)); });

      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(3);
      expect(rows(tree!).map((group) => group.title)).toEqual(['Reselected department shoe']);
      expect(tree!.root.findByProps({ accessibilityLabel: 'Refresh discovery products' }).props.disabled).toBe(false);
    } finally {
      await act(async () => { finishOlder(empty); await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      listTracked.mockRestore();
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue(empty);
    }
  }, 20000);

  it('searches only on submission, counts products and stores, and clears back to the feed', async () => {
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: ['fitness'], favoriteBrands: [], budgetsByCategory: { fitness: 1 }, dismissedProductIds: [], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false, failedCollectionIds: [] });
    const phone = makeProduct({ id: 'phone', title: 'iPhone 16', siteKey: 'noon', category: 'general', brand: 'Apple', priceMinor: 300000, url: 'https://www.noon.com/phone/p/', availability: 'unknown' });
    mockLoadProductSearch.mockResolvedValue({ query: 'iphone 16', products: [phone], sources: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const input = tree!.root.findAllByProps({ accessibilityLabel: 'Search products across stores' })[0];
    expect(input).toBeDefined();
    act(() => input.props.onChangeText('iphone 16'));
    expect(mockLoadProductSearch).not.toHaveBeenCalled();
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(mockLoadProductSearch).toHaveBeenCalledWith('iphone 16', expect.anything());
    expect(rows(tree!)).toHaveLength(1);
    const content = () => tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(content()).toContain('1 product · 1 store');
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Clear product search' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(content()).not.toContain('Results for “iphone 16”');
    await act(async () => tree!.unmount());
  });

  it('shows an active searching state instead of zero results on the first search', async () => {
    let finish!: (value: unknown) => void;
    mockLoadProductSearch.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
    act(() => input.props.onChangeText('airpods pro 2'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const content = () => tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(content()).toContain('Checking 20 stores. Matches appear here as each store responds.');
    expect(content()).not.toContain('No matching product names');
    expect(content()).not.toContain('0 products');
    await act(async () => { finish({ query: 'airpods pro 2', products: [], sources: [] }); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(content()).toContain('No matching product names');
    await act(async () => tree!.unmount());
  });

  it('keeps watchlist duplicates out of Explore unless another store is cheaper', async () => {
    const sambaUrl = 'https://www.noon.com/samba';
    const airForceUrl = 'https://www.noon.com/air-force';
    jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([
      makeTrackedProduct({ id: 1, title: 'Adidas Samba OG Shoes', brand: 'Adidas', url: sambaUrl, canonicalUrl: sambaUrl, currentPriceMinor: 39900 }),
      makeTrackedProduct({ id: 2, title: 'Nike Air Force 1 07 Shoes', brand: 'Nike', url: airForceUrl, canonicalUrl: airForceUrl, currentPriceMinor: 50000 })
    ]);
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [
      makeProduct({ id: 'samba-noon', title: 'Adidas Samba OG Shoes', brand: 'Adidas', url: sambaUrl, priceMinor: 39900 }),
      makeProduct({ id: 'af1-noon', title: 'Nike Air Force 1 07 Shoes', brand: 'Nike', url: airForceUrl, priceMinor: 50000 }),
      makeProduct({ id: 'af1-amazon', siteKey: 'amazon_ae', title: 'Nike Air Force 1 07 Shoes', brand: 'Nike', url: 'https://www.amazon.ae/air-force', priceMinor: 45000 })
    ], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const feedRows = rows(tree!);
    expect(feedRows).toHaveLength(1);
    expect(feedRows[0].trackedProduct?.id).toBe(2);
    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('cheaper at Amazon than your watched price');
    expect(text).not.toContain('Adidas Samba OG Shoes');
    await act(async () => tree!.unmount());
  });

  it('loads the next search page automatically near the bottom', async () => {
    const phone = makeProduct({ id: 'phone', title: 'iPhone 16', siteKey: 'noon', category: 'general', brand: 'Apple', priceMinor: 300000, url: 'https://www.noon.com/phone/p/' });
    const source = {
      request: { id: 'search-noon', siteKey: 'noon' as const, label: 'Product search', category: 'general' as const, provider: 'html' as const, url: 'https://www.noon.com/uae-en/search/?q=iphone' },
      status: 'ready' as const,
      products: [phone],
      observedAt: '2026-11-14T08:00:00Z',
      nextUrl: 'https://www.noon.com/uae-en/search/?q=iphone&page=2'
    };
    mockLoadProductSearch
      .mockResolvedValueOnce({ query: 'iphone', products: [phone], sources: [source] })
      .mockResolvedValueOnce({ query: 'iphone', products: [phone], sources: [{ ...source, nextUrl: undefined }] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
    act(() => input.props.onChangeText('iphone'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(mockLoadProductSearch).toHaveBeenCalledTimes(1);
    await act(async () => {
      tree!.root.findAllByType(ScrollView)[0].props.onScroll({
        nativeEvent: { contentOffset: { y: 900 }, contentSize: { height: 1800 }, layoutMeasurement: { height: 800 } }
      });
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    expect(mockLoadProductSearch).toHaveBeenCalledTimes(2);
    expect(mockLoadProductSearch.mock.calls[1][1]).toEqual(expect.objectContaining({
      loadMore: true,
      previous: expect.objectContaining({ query: 'iphone' })
    }));
    await act(async () => tree!.unmount());
  });

  it('revisits a cached department without loading its catalog again', async () => {
    mockLoadDiscoveryCatalog.mockImplementation((_fetcher, options) => Promise.resolve({
      products: [
        makeProduct({ id: `product-${options?.scope?.categories?.[0] ?? 'all'}`, title: 'Cached product', url: `https://www.noon.com/${options?.scope?.categories?.[0] ?? 'all'}` })
      ],
      stale: false
    }));
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const callsAfterInitial = mockLoadDiscoveryCatalog.mock.calls.length;
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Browse Footwear' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Browse Clothing' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const callsAfterBothDepartments = mockLoadDiscoveryCatalog.mock.calls.length;
    expect(callsAfterBothDepartments).toBeGreaterThan(callsAfterInitial);
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Browse Footwear' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(callsAfterBothDepartments);
    expect(rows(tree!).map((group) => group.title)).toEqual(['Cached product']);
    await act(async () => tree!.unmount());
  });

  it('continues loading more collections inside a selected department', async () => {
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await act(async () => { tree!.root.findByProps({ accessibilityLabel: 'Browse Footwear' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const callsBeforeScroll = mockLoadDiscoveryCatalog.mock.calls.length;
    await act(async () => {
      tree!.root.findAllByType(ScrollView)[0].props.onScroll({
        nativeEvent: { contentOffset: { y: 900 }, contentSize: { height: 1800 }, layoutMeasurement: { height: 800 } }
      });
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    expect(mockLoadDiscoveryCatalog.mock.calls.length).toBeGreaterThan(callsBeforeScroll);
    expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({
      scope: expect.objectContaining({ categories: ['footwear'], limit: 48 })
    }));
    await act(async () => tree!.unmount());
  });

  it('reveals already-fetched feed rows while the catalogue request is still running', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let publish: ((catalog: import('./src/domain/discoveryCatalog').DiscoveryCatalogResult) => void) | undefined;
    let finish: ((catalog: import('./src/domain/discoveryCatalog').DiscoveryCatalogResult) => void) | undefined;
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockImplementation((_fetcher: unknown, options: { onUpdate?: (catalog: import('./src/domain/discoveryCatalog').DiscoveryCatalogResult) => void }) => new Promise<import('./src/domain/discoveryCatalog').DiscoveryCatalogResult>((resolve) => {
      publish = options.onUpdate;
      finish = resolve;
    }));
    const products = Array.from({ length: 30 }, (_, index) => makeProduct({
      id: `pending-${index}`, title: `Running shoe ${index}`, url: `https://www.noon.com/pending-${index}`
    }));
    const catalog = { products, stale: false, failedCollectionIds: [] };
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(publish).toBeDefined();
      await act(async () => { publish!(catalog); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(rows(tree!)).toHaveLength(12);

      await act(async () => {
        tree!.root.findAllByType(ScrollView)[0].props.onScroll({
          nativeEvent: { contentOffset: { y: 900 }, contentSize: { height: 1800 }, layoutMeasurement: { height: 800 } }
        });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });

      expect(rows(tree!)).toHaveLength(24);
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => { finish?.(catalog); await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      listTracked.mockRestore();
    }
  });

  it('reveals already-fetched search groups while the search request is still running', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let publish: ((result: import('./src/domain/discoverySearchCatalog').ProductSearchResult) => void) | undefined;
    let finish: ((result: import('./src/domain/discoverySearchCatalog').ProductSearchResult) => void) | undefined;
    mockLoadProductSearch.mockReset();
    mockLoadProductSearch.mockImplementation((_query: string, options: { onUpdate?: (result: import('./src/domain/discoverySearchCatalog').ProductSearchResult) => void }) => new Promise<import('./src/domain/discoverySearchCatalog').ProductSearchResult>((resolve) => {
      publish = options.onUpdate;
      finish = resolve;
    }));
    const products = Array.from({ length: 30 }, (_, index) => makeProduct({
      id: `search-pending-${index}`, title: `Running shoe ${index}`, url: `https://www.noon.com/search-pending-${index}`
    }));
    const result: import('./src/domain/discoverySearchCatalog').ProductSearchResult = { query: 'running shoes', products, sources: [] };
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
      act(() => input.props.onChangeText('running shoes'));
      await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(publish).toBeDefined();
      await act(async () => { publish!(result); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(rows(tree!)).toHaveLength(12);

      await act(async () => {
        tree!.root.findAllByType(ScrollView)[0].props.onScroll({
          nativeEvent: { contentOffset: { y: 900 }, contentSize: { height: 1800 }, layoutMeasurement: { height: 800 } }
        });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });

      expect(rows(tree!)).toHaveLength(24);
      expect(mockLoadProductSearch).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => { finish?.(result); await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      listTracked.mockRestore();
    }
  });

  it('stops automatic continuation after a no-progress batch while keeping explicit scroll continuation', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
      const scroll = () => tree!.root.findAllByType(ScrollView)[0];
      act(() => { scroll().props.onLayout({ nativeEvent: { layout: { height: 800 } } }); });

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 200);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(2);
      expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ scope: expect.objectContaining({ limit: 48 }) }));

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 220);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(2);

      now += 1000;
      await act(async () => {
        scroll().props.onScroll({
          nativeEvent: { contentOffset: { y: 0 }, contentSize: { height: 220 }, layoutMeasurement: { height: 800 } }
        });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(3);
      expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ scope: expect.objectContaining({ limit: 72 }) }));

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 240);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(3);
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('caps automatic short-list batches even while each batch makes progress', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const product = (index: number) => makeProduct({
      id: `short-${index}`, title: `Running shoe ${index}`, url: `https://www.noon.com/short-${index}`
    });
    const catalog = (...products: DiscoveryItem[]) => ({ products, stale: false, failedCollectionIds: [] });
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog
      .mockResolvedValueOnce(catalog(product(0)))
      .mockResolvedValueOnce(catalog(product(0), product(1)))
      .mockResolvedValueOnce(catalog(product(0), product(1), product(2)))
      .mockResolvedValue(catalog(product(0), product(1), product(2), product(3)));
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
      const scroll = () => tree!.root.findAllByType(ScrollView)[0];
      act(() => { scroll().props.onLayout({ nativeEvent: { layout: { height: 800 } } }); });

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 200);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(2);
      expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ scope: expect.objectContaining({ limit: 48 }) }));

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 220);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(3);
      expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ scope: expect.objectContaining({ limit: 72 }) }));

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 240);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(3);
      const loadMore = tree!.root.findByProps({ label: 'Load more products' });
      now += 1000;
      await act(async () => {
        loadMore.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(4);
      expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ scope: expect.objectContaining({ limit: 96 }) }));
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('caps automatic search pagination for a short result list', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const product = (index: number) => makeProduct({
      id: `search-short-${index}`, title: `Running shoe ${index}`, url: `https://www.noon.com/search-short-${index}`
    });
    const response = (products: DiscoveryItem[]) => ({
      query: 'running shoes',
      products,
      sources: [{
        request: {
          id: 'search-noon', siteKey: 'noon' as const, label: 'Product search', category: 'general' as const,
          provider: 'html' as const, url: 'https://www.noon.com/uae-en/search/?q=running%20shoes'
        },
        status: 'ready' as const,
        products,
        observedAt: '2026-12-14T08:00:00Z',
        nextUrl: 'https://www.noon.com/uae-en/search/?q=running%20shoes&page=2'
      }]
    });
    mockLoadProductSearch.mockReset();
    mockLoadProductSearch
      .mockResolvedValueOnce(response([product(0)]))
      .mockResolvedValueOnce(response([product(0), product(1)]))
      .mockResolvedValueOnce(response([product(0), product(1), product(2)]))
      .mockResolvedValue(response([product(0), product(1), product(2), product(3)]));
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
      act(() => input.props.onChangeText('running shoes'));
      await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadProductSearch).toHaveBeenCalledTimes(1);
      const scroll = () => tree!.root.findAllByType(ScrollView)[0];
      act(() => { scroll().props.onLayout({ nativeEvent: { layout: { height: 800 } } }); });

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 200);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadProductSearch).toHaveBeenCalledTimes(2);
      expect(mockLoadProductSearch.mock.calls[1][1]).toEqual(expect.objectContaining({ loadMore: true }));

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 220);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadProductSearch).toHaveBeenCalledTimes(3);

      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 240);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadProductSearch).toHaveBeenCalledTimes(3);
      const loadMore = tree!.root.findByProps({ label: 'Load more results' });
      now += 1000;
      await act(async () => {
        loadMore.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadProductSearch).toHaveBeenCalledTimes(4);
      expect(mockLoadProductSearch.mock.calls[3][1]).toEqual(expect.objectContaining({ loadMore: true }));
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('keeps the first cached snapshot immediate and coalesces later source updates', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let publish: ((catalog: import('./src/domain/discoveryCatalog').DiscoveryCatalogResult) => void) | undefined;
    let finish: ((catalog: import('./src/domain/discoveryCatalog').DiscoveryCatalogResult) => void) | undefined;
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockImplementation((_fetcher: unknown, options: { onUpdate?: (catalog: import('./src/domain/discoveryCatalog').DiscoveryCatalogResult) => void }) => new Promise<import('./src/domain/discoveryCatalog').DiscoveryCatalogResult>((resolve) => {
      publish = options.onUpdate;
      finish = resolve;
    }));
    const product = (index: number) => makeProduct({
      id: `coalesce-${index}`, title: `Running shoe ${index}`, url: `https://www.noon.com/coalesce-${index}`
    });
    const catalog = (...products: DiscoveryItem[]) => ({ products, stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(publish).toBeDefined();
      await act(async () => { publish!(catalog(product(0))); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Running shoe 0']);

      act(() => {
        publish!(catalog(product(0), product(1)));
        publish!(catalog(product(0), product(1), product(2)));
        publish!(catalog(product(0), product(1), product(2), product(3)));
      });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Running shoe 0']);

      const final = catalog(product(0), product(1), product(2), product(3));
      await act(async () => { finish!(final); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Running shoe 0', 'Running shoe 1', 'Running shoe 2', 'Running shoe 3']);
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => { finish?.(catalog()); await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      listTracked.mockRestore();
    }
  });

  it('waits for trackers and preferences before starting one catalogue load', async () => {
    let resolveTracked!: (tracked: TrackedProduct[]) => void;
    const pendingTracked = new Promise<TrackedProduct[]>((resolve) => { resolveTracked = resolve; });
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockReturnValue(pendingTracked);
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadDiscoveryCatalog).not.toHaveBeenCalled();

      await act(async () => {
        resolveTracked([makeTrackedProduct({ id: 1, title: 'Nike Running Shoes', brand: 'Nike', category: 'footwear' })]);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });

      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
      expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({
        scope: expect.objectContaining({ categories: ['footwear'] })
      }));
      expect(listTracked).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('revalidates once on return without reloading catalogue because trackers are identical', async () => {
    const tracked = [makeTrackedProduct({ id: 1, title: 'Nike Running Shoes', brand: 'Nike', category: 'footwear' })];
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts')
      .mockImplementation(() => Promise.resolve(tracked.map((product) => ({ ...product }))));
    const groupsModule = require('./src/domain/discoveryGroups');
    const groupSpy = jest.spyOn(groupsModule, 'groupDiscoveryProducts');
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} active />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(groupSpy).toHaveBeenCalled();
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
      const groupsBeforeReturn = groupSpy.mock.calls.length;

      await act(async () => { tree!.update(<OpportunityScreen navigate={jest.fn()} active={false} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await act(async () => { tree!.update(<OpportunityScreen navigate={jest.fn()} active />); await new Promise<void>((resolve) => setImmediate(resolve)); });

      expect(listTracked).toHaveBeenCalledTimes(2);
      expect(groupSpy.mock.calls.length).toBe(groupsBeforeReturn);
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(2);
    } finally {
      await act(async () => tree?.unmount());
      groupSpy.mockRestore();
      listTracked.mockRestore();
    }
  });

  it('treats a structurally identical tracker reload as unchanged', () => {
    const tracked = [makeTrackedProduct({ id: 1, title: 'Nike Running Shoes', brand: 'Nike', category: 'footwear' })];
    expect(sameTrackedProducts(tracked, tracked.map((product) => ({ ...product })))).toBe(true);
    expect(sameTrackedProducts(tracked, [{ ...tracked[0], currentPriceMinor: 12345 }])).toBe(false);
  });

  it('does not start automatic continuation while Explore is hidden', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} active />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
      await act(async () => { tree!.update(<OpportunityScreen navigate={jest.fn()} active={false} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const scroll = () => tree!.root.findAllByType(ScrollView)[0];
      act(() => { scroll().props.onLayout({ nativeEvent: { layout: { height: 800 } } }); });
      now += 1000;
      await act(async () => {
        scroll().props.onContentSizeChange(0, 200);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('hides the animated search progress while Explore is hidden', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    mockLoadProductSearch.mockReset();
    mockLoadProductSearch.mockImplementation(() => new Promise<import('./src/domain/discoverySearchCatalog').ProductSearchResult>(() => undefined));
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} active />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
      act(() => input.props.onChangeText('running shoes'));
      await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(tree!.root.findAllByType(SearchProgress)).toHaveLength(1);

      await act(async () => { tree!.update(<OpportunityScreen navigate={jest.fn()} active={false} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(tree!.root.findAllByType(SearchProgress)).toHaveLength(0);
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('does not render tracked price opportunities in the discovery feed', async () => {
    mockListProductsWithSnapshots.mockResolvedValueOnce([{
      product: {
        id: 77,
        url: 'https://www.adidas.ae/product',
        canonicalUrl: 'https://www.adidas.ae/product',
        siteKey: 'adidas',
        title: 'Target running shoes',
        currency: 'AED',
        currentPriceMinor: 8500,
        targetPriceMinor: 9000,
        alertMode: 'target_price',
        checkPreference: 'daily',
        isActive: true,
        lastAvailability: 'in_stock',
        lastCheckedAt: '2026-10-03T09:00:00.000Z',
        lastSuccessAt: '2026-10-03T09:00:00.000Z',
        createdAt: '2026-10-01T09:00:00.000Z',
        updatedAt: '2026-10-03T09:00:00.000Z'
      },
      snapshots: [
        { id: 1, trackedProductId: 77, priceMinor: 10000, currency: 'AED', availability: 'in_stock', status: 'price_changed', source: 'background', checkedAt: '2026-10-01T09:00:00.000Z' },
        { id: 2, trackedProductId: 77, priceMinor: 9000, currency: 'AED', availability: 'in_stock', status: 'price_changed', source: 'background', checkedAt: '2026-10-02T09:00:00.000Z' },
        { id: 3, trackedProductId: 77, priceMinor: 8500, currency: 'AED', availability: 'in_stock', status: 'price_changed', source: 'background', checkedAt: '2026-10-03T09:00:00.000Z' }
      ]
    }]);

    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(() => resolve()));
    });

    const text = tree!.root.findAllByType(AppText).map((node) => node.props.children).flat().join(' ');
    expect(text).not.toContain('Your tracked price opportunities');
    expect(text).not.toContain('Target hit');
    expect(text).not.toContain('Target running shoes');
  });

  it('does not prompt for the old personalization quiz', async () => {
    mockListProductsWithSnapshots.mockResolvedValueOnce([]);
    mockGetDiscoveryPreferences.mockResolvedValueOnce({
      completed: false,
      categories: [],
      favoriteBrands: [],
      budgetsByCategory: {},
      dismissedProductIds: [],
      seenProductIds: []
    });
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(() => resolve()));
    });

    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).not.toContain('Make Search yours');
    expect(tree!.root.findAllByProps({ accessibilityLabel: 'Browse all departments and retailers' }).length).toBeGreaterThan(0);
  });

  it('shows cached discovery products with compare and track actions', async () => {
    const navigate = jest.fn();
    mockListProductsWithSnapshots.mockResolvedValueOnce([]);
    mockGetDiscoveryPreferences.mockResolvedValueOnce({
      completed: true,
      categories: ['fitness'],
      favoriteBrands: ['Domyos'],
      budgetsByCategory: { fitness: 10000 },
      dismissedProductIds: [],
      seenProductIds: []
    });
    mockLoadDiscoveryCatalog.mockResolvedValueOnce({
      products: [{
        id: 'decathlon_uae:mat',
        siteKey: 'decathlon_uae',
        category: 'fitness',
        brand: 'Domyos',
        title: 'Domyos training mat',
        url: 'https://decathlon.ae/products/training-mat',
        imageUrl: undefined,
        priceMinor: 8900,
        currency: 'AED',
        availability: 'in_stock',
        observedAt: '2026-10-25T10:00:00.000Z'
      }],
      refreshedAt: '2026-10-25T10:00:00.000Z',
      stale: false
    });
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(<OpportunityScreen navigate={navigate} />);
      await new Promise<void>((resolve) => setImmediate(() => resolve()));
    });

    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('For you');
    expect(text).toContain('Domyos training mat');
    expect(text).toContain('AED 89');
    expect(text).toContain('Track');
    expect(text).toContain('1 product');

    await act(async () => { tree!.root.findByType(DiscoveryBrowseSheet).props.onCategory('fitness'); await new Promise<void>((resolve) => setImmediate(resolve)); });

    expect(navigate).not.toHaveBeenCalled();
    expect(tree!.root.findByProps({ accessibilityLabel: 'Browse Fitness' }).props.accessibilityState.selected).toBe(true);
    await act(async () => tree!.unmount());
  });

  it('recovers from an Explore tracking save failure and retries atomic creation', async () => {
    jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const create = jest.spyOn(require('./src/data/database'), 'createTrackedProductIfMissing')
      .mockRejectedValueOnce(new Error('Storage unavailable'))
      .mockResolvedValueOnce({ kind: 'created', id: 82 });
    const listing = makeProduct({ id: 'noon:retry-shoe', title: 'Brand Retry Running Shoe', url: 'https://www.noon.com/retry-shoe' });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [listing], stale: false });
    mockFetchAndParseProduct.mockReset();
    mockFetchAndParseProduct.mockResolvedValue({ ok: true, product: {
      siteKey: listing.siteKey, canonicalUrl: listing.url, title: 'Verified Retry Running Shoe',
      priceMinor: 8500, currency: 'AED', availability: 'in_stock'
    } });
    mockMarkDiscoveryProductsSeen.mockClear();
    let tree: renderer.ReactTestRenderer;
    const navigate = jest.fn();
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const text = () => tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');

    await act(async () => { await tree!.root.findByType(SearchProductRow).props.onTrack(); });

    expect(text()).toContain('Could not save this product. Please try again.');
    expect(tree!.root.findByType(SearchProductRow).props.tracking).toBe(false);
    expect(mockMarkDiscoveryProductsSeen).not.toHaveBeenCalled();

    await act(async () => { await tree!.root.findByType(SearchProductRow).props.onTrack(); });

    expect(create).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({
      sourceUrl: listing.url,
      alertMode: 'price_drop',
      restockAlertEnabled: true,
      parsed: expect.objectContaining({ title: 'Verified Retry Running Shoe', priceMinor: 8500 })
    }));
    expect(text()).toContain('Tracking Verified Retry Running Shoe');
    expect(text()).not.toContain('Could not save this product. Please try again.');
    expect(mockMarkDiscoveryProductsSeen).toHaveBeenCalledWith([listing.id]);
    expect(navigate).not.toHaveBeenCalled();
    await act(async () => tree!.unmount());
  });

  it.each([
    ['created', 'decathlon_uae', 'in_stock'], ['existing', 'decathlon_uae', 'in_stock'],
    ['created', 'salomon_gcc', 'out_of_stock'], ['existing', 'salomon_gcc', 'out_of_stock']
  ] as const)('tracks the selected Explore source option with its exact identity and a friendly label (%s, %s, %s)', async (outcome, siteKey, availability) => {
    jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const url = siteKey === 'salomon_gcc' ? 'https://salomongcc.com/products/source-shoe' : 'https://decathlon.ae/products/source-shoe';
    const listing = makeProduct({ id: `${siteKey}:option-shoe`, siteKey, title: 'Brand Source Running Shoe', url });
    const variantUrl = `${url}?variant=source-43`;
    const selected = { id: 'source-43', label: 'EU 43', url: variantUrl, attributes: [{ name: 'Model code', value: 'M43' }, { name: 'Size', value: 'EU 43' }] };
    const existing = makeTrackedProduct({ id: 83, title: listing.title, siteKey: listing.siteKey, url: listing.url, canonicalUrl: listing.url, currentPriceMinor: 9900, variant: selected });
    const create = jest.spyOn(require('./src/data/database'), 'createTrackedProductIfMissing')
      .mockResolvedValue(outcome === 'created' ? { kind: 'created', id: 83 } : { kind: 'existing', product: existing });
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [listing], stale: false });
    mockFetchAndParseProduct.mockReset();
    mockFetchAndParseProduct.mockResolvedValue({ ok: true, product: {
      siteKey: listing.siteKey, canonicalUrl: listing.url, title: listing.title,
      priceMinor: 7000, currency: 'AED', availability: 'in_stock', variants: [
        { id: 'source-42', label: 'Model code: M42 · Size: EU 42', attributes: [{ name: 'Model code', value: 'M42' }, { name: 'Size', value: 'EU 42' }], priceMinor: 8900, currency: 'AED', availability: 'in_stock' },
        { ...selected, label: 'Model code: M43 · Size: EU 43', priceMinor: 9900, currency: 'AED', availability }
      ]
    } });
    mockMarkDiscoveryProductsSeen.mockClear();
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });

    await act(async () => { await tree!.root.findByType(SearchProductRow).props.onTrack(); });

    expect(tree!.root.findByProps({ label: 'Track this option' }).props.disabled).toBe(true);
    expect(create).not.toHaveBeenCalled();
    act(() => { tree!.root.findByType(VariantSelector).props.onSelect('Size', 'EU 43'); });
    expect(tree!.root.findByProps({ label: 'Track this option' }).props.disabled).toBe(false);
    await act(async () => { await tree!.root.findByProps({ label: 'Track this option' }).props.onPress(); });

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      sourceUrl: listing.url,
      restockAlertEnabled: true,
      variant: expect.objectContaining({ id: 'source-43', url: variantUrl, label: 'EU 43', attributes: selected.attributes }),
      parsed: expect.objectContaining({
        priceMinor: availability === 'out_of_stock' ? undefined : 9900,
        availability,
        selectedVariant: expect.objectContaining({ id: 'source-43', url: variantUrl, label: 'EU 43' })
      })
    }));
    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain(outcome === 'created' ? 'Tracking EU 43' : 'You are already tracking this option.');
    expect(mockMarkDiscoveryProductsSeen).toHaveBeenCalledWith([listing.id]);
    await act(async () => tree!.unmount());
  });

  it('browses explicit categories independently of saved quiz interests', async () => {
    const navigate = jest.fn();
    const initial = { completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] };
    mockGetDiscoveryPreferences.mockResolvedValueOnce(initial);
    const base = { siteKey: 'faces_uae' as const, category: 'skincare' as const, brand: 'Dior', currency: 'AED', availability: 'in_stock' as const, observedAt: '2026-10-25T10:00:00Z' };
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [
      { ...base, id: 'serum', title: 'Affordable serum', url: 'https://www.faces.ae/en/serum', priceMinor: 9000 },
      { ...base, id: 'premium-serum', title: 'Premium serum', url: 'https://www.faces.ae/en/premium-serum', priceMinor: 25000 },
      { ...base, id: 'shoes', title: 'Running shoes', category: 'footwear', url: 'https://decathlon.ae/products/shoes', siteKey: 'decathlon_uae', priceMinor: 8000 }
    ], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<OpportunityScreen navigate={navigate} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    expect(rows(tree!)).toHaveLength(3);
    await act(async () => tree!.root.findByType(DiscoveryBrowseSheet).props.onCategory('footwear'));
    expect(rows(tree!).map((group) => group.title)).toEqual(['Running shoes']);
    expect(navigate).not.toHaveBeenCalled();
    const source = DISCOVERY_SOURCE_MAPS.find((item) => item.siteKey === 'carrefour_uae' && item.category === 'fresh_food')!;
    await act(async () => tree!.root.findByType(DiscoveryBrowseSheet).props.onCollection(source));
    expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ scope: expect.objectContaining({ collectionId: source.id, siteKey: 'carrefour_uae' }) }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the change since the user last saw a listing after a background refresh', async () => {
    const listing = makeProduct({ id: 'shoe', title: 'Shoe', url: 'https://www.noon.com/shoe', priceMinor: 10000, observedAt: '2026-11-01T00:00:00Z' });
    await recordDiscoverySeen([listing], { seenAt: '2026-11-01T01:00:00Z' });
    // A background run observed 100 -> 90 and another observed 90 -> 90, so the
    // previous-observation helper alone would show no change.
    const backgroundUpdated = {
      ...listing,
      priceMinor: 9000,
      previousPriceMinor: 9000,
      previousObservedAt: '2026-11-02T00:00:00Z',
      observedAt: '2026-11-02T00:00:00Z'
    };
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [backgroundUpdated], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await settle();

    expect(rows(tree!).map((group) => group.title)).toEqual(['Shoe']);
    expect(tree!.root.findByType(SearchProductRow).props.change).toMatchObject({ status: 'down', deltaMinor: -1000 });
    expect(screenText(tree!)).toContain('AED 10 lower since you last saw it');
    expect(screenText(tree!)).toContain('AED 100');
    expect(tree!.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.includes('AED 10 lower since you last saw it')
    ).length).toBeGreaterThan(0);
    await expect(getDiscoverySeenBaseline(backgroundUpdated)).resolves.toMatchObject({ priceMinor: 9000, observedAt: '2026-11-02T00:00:00Z' });
    await act(async () => tree!.unmount());

    // Reopening with the same background-updated cache compares with what the user saw.
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await settle();
    expect(screenText(tree!)).toContain('Same price as when you last saw it');
    expect(screenText(tree!)).not.toContain('lower since you last saw it');
    await act(async () => tree!.unmount());

    // A later background change compares with the last-seen AED 90, not the background-only previous value.
    const secondUpdate = { ...backgroundUpdated, priceMinor: 8000, previousPriceMinor: 8000, observedAt: '2026-11-03T00:00:00Z' };
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [secondUpdate], stale: false });
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await settle();
    expect(screenText(tree!)).toContain('AED 10 lower since you last saw it');
    expect(screenText(tree!)).toContain('AED 90');
    await act(async () => tree!.unmount());
  });

  it('does not record a seen baseline from a superseded search response', async () => {
    const oldProduct = makeProduct({ id: 'old-phone', title: 'Old phone', url: 'https://www.noon.com/old-phone', priceMinor: 50000 });
    const newProduct = makeProduct({ id: 'new-phone', title: 'New phone', url: 'https://www.noon.com/new-phone', priceMinor: 60000 });
    let finishOld!: (value: unknown) => void;
    mockLoadProductSearch
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }))
      .mockResolvedValueOnce({ query: 'new phone', products: [newProduct], sources: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
    act(() => input.props.onChangeText('old phone'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    act(() => input.props.onChangeText('new phone'));
    await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await act(async () => { finishOld({ query: 'old phone', products: [oldProduct], sources: [] }); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await settle();

    expect(rows(tree!).map((group) => group.title)).toEqual(['New phone']);
    await expect(getDiscoverySeenBaseline(oldProduct)).resolves.toBeUndefined();
    await expect(getDiscoverySeenBaseline(newProduct)).resolves.toMatchObject({ priceMinor: 60000 });
    await act(async () => tree!.unmount());
  });

  it('shows recent local observations in the compare sheet from stored history', async () => {
    const first = makeProduct({ id: 'history-shoe', title: 'History shoe', url: 'https://www.noon.com/history-shoe', priceMinor: 12000, observedAt: '2026-11-01T00:00:00Z' });
    const current = { ...first, priceMinor: 10000, observedAt: '2026-11-02T00:00:00Z' };
    await recordDiscoveryObservations([first]);
    await recordDiscoveryObservations([current]);
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [current], stale: false });
    let tree: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await settle();
    await act(async () => { tree!.root.findAllByProps({ accessibilityLabel: 'Compare prices for History shoe' })[0].props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
    await settle();

    expect(tree!.root.findByType(SearchCompareSheet).props.visible).toBe(true);
    expect(tree!.root.findByType(SearchCompareSheet).props.histories).toEqual(expect.objectContaining({
      [discoveryListingKey(current)]: expect.any(Array)
    }));
    expect(screenText(tree!)).toContain('Recent local observations');
    expect(screenText(tree!)).toContain('AED 20 lower');
    expect(screenText(tree!)).toContain('First observation');
    await act(async () => tree!.unmount());
  });

  it('renders a saved default Explore feed immediately, then replaces it with fresh rows', async () => {
    const preferences = { completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] };
    mockGetDiscoveryPreferences.mockResolvedValue(preferences);
    const saved = makeProduct({ id: 'saved-shoe', title: 'Saved shoe', url: 'https://www.noon.com/saved-shoe' });
    const refreshed = makeProduct({ id: 'fresh-shoe', title: 'Fresh shoe', url: 'https://www.noon.com/fresh-shoe' });
    const staleDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    await saveDiscoveryFeedSnapshot({ products: [saved], parserVersion: DISCOVERY_PARSER_VERSION, refreshedAt: staleDate, stale: false });
    let finish!: (value: unknown) => void;
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Saved shoe']);
      const savedText = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
      expect(savedText).toContain('Showing saved prices');
      expect(savedText).toContain('3d ago');
      expect(savedText).toContain('Checking saved prices for updates');
      expect(savedText).not.toContain('Loading matching listings');

      await act(async () => {
        finish({ products: [refreshed], refreshedAt: new Date().toISOString(), stale: false, failedCollectionIds: [] });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Fresh shoe']);
      expect(tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ')).toContain('Prices last checked');
    } finally {
      finish?.({ products: [], stale: false, failedCollectionIds: [] });
      await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('keeps the saved feed after seen/dismissed preferences change and filters dismissed rows', async () => {
    const savedPreferences = { completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] };
    const changedPreferences = { ...savedPreferences, dismissedProductIds: ['other'], seenProductIds: ['saved-shoe'] };
    mockGetDiscoveryPreferences.mockResolvedValue(changedPreferences);
    const staleDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    await saveDiscoveryFeedSnapshot({
      products: [
        makeProduct({ id: 'saved-shoe', title: 'Saved shoe', url: 'https://www.noon.com/saved-shoe' }),
        makeProduct({ id: 'other', title: 'Dismissed shoe', url: 'https://www.noon.com/other' })
      ],
      parserVersion: DISCOVERY_PARSER_VERSION,
      refreshedAt: staleDate,
      stale: false
    });
    let finish!: (value: unknown) => void;
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Saved shoe']);
      const savedText = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
      expect(savedText).toContain('Showing saved prices');
      expect(savedText).toContain('Checking saved prices for updates');
      await act(async () => {
        finish({ products: [makeProduct({ id: 'fresh-shoe', title: 'Fresh shoe', url: 'https://www.noon.com/fresh-shoe' })], stale: false, failedCollectionIds: [] });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Fresh shoe']);
    } finally {
      finish?.({ products: [], stale: false, failedCollectionIds: [] });
      await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('keeps the saved feed through an empty coalesced catalogue snapshot and reads the snapshot once', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const snapshotModule = require('./src/data/discoveryFeedSnapshot');
    const getSnapshot = jest.spyOn(snapshotModule, 'getDiscoveryFeedSnapshot');
    const preferences = { completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] };
    mockGetDiscoveryPreferences.mockResolvedValue(preferences);
    const saved = makeProduct({ id: 'saved-through-empty', title: 'Saved through empty', url: 'https://www.noon.com/saved-through-empty' });
    const fresh = makeProduct({ id: 'fresh-after-empty', title: 'Fresh after empty', url: 'https://www.noon.com/fresh-after-empty' });
    const staleDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    await saveDiscoveryFeedSnapshot({ products: [saved], parserVersion: DISCOVERY_PARSER_VERSION, refreshedAt: staleDate, stale: false });
    let onUpdate!: (catalog: import('./src/domain/discoveryCatalog').DiscoveryCatalogResult) => void;
    let finish!: (catalog: import('./src/domain/discoveryCatalog').DiscoveryCatalogResult) => void;
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockImplementation((_fetcher: unknown, options: { onUpdate?: typeof onUpdate }) => new Promise((resolve) => {
      onUpdate = options.onUpdate!;
      finish = resolve;
    }));
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(getSnapshot).toHaveBeenCalledTimes(1);
      expect(rows(tree!).map((group) => group.title)).toEqual(['Saved through empty']);
      await act(async () => {
        onUpdate({ products: [], stale: false, failedCollectionIds: [] });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Saved through empty']);
      expect(screenText(tree!)).toContain('Showing saved prices');
      await act(async () => {
        finish({ products: [fresh], stale: false, failedCollectionIds: [] });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(rows(tree!).map((group) => group.title)).toEqual(['Fresh after empty']);
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(1);
    } finally {
      finish?.({ products: [], stale: false, failedCollectionIds: [] });
      await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); tree?.unmount(); });
      getSnapshot.mockRestore();
      listTracked.mockRestore();
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('re-reads catalogue data when returning to an already-mounted Explore tab', async () => {
    const oldProduct = makeProduct({ id: 'return-shoe', title: 'Returning shoe', url: 'https://www.noon.com/return-shoe', priceMinor: 12000 });
    const newProduct = { ...oldProduct, priceMinor: 9000, observedAt: '2026-12-02T10:00:00.000Z' };
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog
      .mockResolvedValueOnce({ products: [oldProduct], stale: false, failedCollectionIds: [] })
      .mockResolvedValueOnce({ products: [newProduct], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<TabsScreen tab="opportunities" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(rows(tree!).map((group) => group.offers[0].product.priceMinor)).toEqual([12000]);
      await act(async () => { tree!.update(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await act(async () => { tree!.update(<TabsScreen tab="opportunities" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(2);
      expect(rows(tree!).map((group) => group.offers[0].product.priceMinor)).toEqual([9000]);
    } finally {
      await act(async () => { tree?.unmount(); });
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('re-reads catalogue data when the app returns to the foreground on Explore', async () => {
    const oldProduct = makeProduct({ id: 'foreground-shoe', title: 'Foreground shoe', url: 'https://www.noon.com/foreground-shoe', priceMinor: 12000 });
    const newProduct = { ...oldProduct, priceMinor: 9500, observedAt: '2026-12-02T10:00:00.000Z' };
    const handlers: ((state: string) => void)[] = [];
    const addEventListenerMock = AppState.addEventListener as unknown as jest.Mock;
    const originalAddEventListener = addEventListenerMock.getMockImplementation();
    addEventListenerMock.mockImplementation((_type: string, handler: (state: string) => void) => {
      handlers.push(handler);
      return { remove: jest.fn() };
    });
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog
      .mockResolvedValueOnce({ products: [oldProduct], stale: false, failedCollectionIds: [] })
      .mockResolvedValueOnce({ products: [newProduct], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(rows(tree!).map((group) => group.offers[0].product.priceMinor)).toEqual([12000]);
      await act(async () => {
        handlers.forEach((handler) => handler('background'));
        handlers.forEach((handler) => handler('active'));
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(2);
      expect(rows(tree!).map((group) => group.offers[0].product.priceMinor)).toEqual([9500]);
    } finally {
      if (originalAddEventListener) {
        addEventListenerMock.mockImplementation(originalAddEventListener);
      }
      await act(async () => { tree?.unmount(); });
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('shows cached Explore prices with stale age and failed-refresh context', async () => {
    const staleDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({
      products: [makeProduct({ id: 'saved', title: 'Saved shoe', url: 'https://www.noon.com/saved' })],
      refreshedAt: staleDate,
      stale: true,
      failedCollectionIds: ['collection-a']
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
      expect(text).toContain('Showing saved prices');
      expect(text).toContain('2d ago');
      expect(text).toContain('collections could not refresh');
      expect(text).toContain('Showing saved prices where available');
    } finally {
      await act(async () => { tree?.unmount(); });
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('shows an explicit offline/retry state when Explore has no cached feed', async () => {
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog
      .mockResolvedValueOnce({
        products: [],
        stale: false,
        failedCollectionIds: ['collection-a', 'collection-b'],
        sources: [{ id: 'collection-a', count: 0, failed: true }, { id: 'collection-b', count: 0, failed: true }]
      })
      .mockResolvedValueOnce({ products: [makeProduct({ id: 'recovered', title: 'Recovered shoe', url: 'https://www.noon.com/recovered' })], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const text = () => tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
      expect(text()).toContain('Could not reach the stores');
      expect(text()).toContain('No saved prices are available yet');
      expect(text()).not.toContain('Find a better price');
      await act(async () => { await tree!.root.findByProps({ label: 'Try again' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadDiscoveryCatalog).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ force: true }));
      expect(rows(tree!).map((group) => group.title)).toEqual(['Recovered shoe']);
    } finally {
      await act(async () => { tree?.unmount(); });
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('records default and seen Explore sources for background refresh priority', async () => {
    const listing = makeProduct({
      id: 'decathlon_uae:mat',
      siteKey: 'decathlon_uae',
      title: 'Training mat',
      url: 'https://decathlon.ae/products/training-mat',
      collectionIds: ['decathlon-fitness']
    });
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({
      products: [listing],
      stale: false,
      failedCollectionIds: [],
      sources: [{ id: 'decathlon-fitness', count: 1, fetchedAt: '2026-12-01T10:00:00.000Z', failed: false }]
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      const watch = await getDiscoveryWatch();
      expect(watch.defaultCollectionIds).toEqual(['decathlon-fitness']);
      expect(watch.seenCollectionSources.map((source) => source.id)).toContain('decathlon-fitness');
    } finally {
      await act(async () => { tree?.unmount(); });
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('shows an explicit offline/retry state for a search with no cached matches', async () => {
    const request = { id: 'search-noon', siteKey: 'noon' as const, label: 'Product search', category: 'general' as const, provider: 'html' as const, url: 'https://www.noon.com/uae-en/search/?q=shoes' };
    mockLoadProductSearch.mockReset();
    mockLoadProductSearch
      .mockResolvedValueOnce({ query: 'shoes', products: [], sources: [{ request, status: 'unavailable', products: [] }] })
      .mockResolvedValueOnce({ query: 'shoes', products: [makeProduct({ id: 'search-shoe', title: 'Search shoe', url: 'https://www.noon.com/search-shoe' })], sources: [{ request, status: 'ready', products: [] }] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
      act(() => input.props.onChangeText('shoes'));
      await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const text = () => tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
      expect(text()).toContain('Could not reach the stores');
      expect(text()).toContain('No saved matches for this search');
      await act(async () => { await tree!.root.findByProps({ label: 'Try again' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(mockLoadProductSearch).toHaveBeenLastCalledWith('shoes', expect.objectContaining({ force: true }));
      expect(rows(tree!).map((group) => group.title)).toEqual(['Search shoe']);
    } finally {
      await act(async () => { tree?.unmount(); });
      mockLoadProductSearch.mockReset();
    }
  });

  it('records search sources whose results were shown', async () => {
    const request = { id: 'search-noon', siteKey: 'noon' as const, label: 'Product search', category: 'general' as const, provider: 'html' as const, url: 'https://www.noon.com/uae-en/search/?q=shoes' };
    const listing = makeProduct({ id: 'search-shoe', title: 'Search shoe', url: 'https://www.noon.com/search-shoe' });
    mockLoadProductSearch.mockReset();
    mockLoadProductSearch.mockResolvedValue({ query: 'shoes', products: [listing], sources: [{ request, status: 'ready', products: [listing], observedAt: '2026-12-01T10:00:00.000Z' }] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
      act(() => input.props.onChangeText('shoes'));
      await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      const watch = await getDiscoveryWatch();
      expect(watch.seenSearchSources).toContainEqual(expect.objectContaining({ query: 'shoes', sourceId: 'search-noon' }));
    } finally {
      await act(async () => { tree?.unmount(); });
      mockLoadProductSearch.mockReset();
    }
  });

  it('revalidates an active search on return while keeping loaded rows', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const products = Array.from({ length: 30 }, (_, index) => makeProduct({
      id: `search-return-${index}`,
      brand: `Brand ${index}`,
      title: `Running shoe ${index}`,
      url: `https://www.noon.com/search-return-${index}`
    }));
    const result = { query: 'running shoes', products, sources: [] };
    mockLoadProductSearch.mockReset();
    mockLoadProductSearch.mockResolvedValue(result);
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<TabsScreen tab="opportunities" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const input = tree!.root.findByProps({ accessibilityLabel: 'Search products across stores' });
      act(() => input.props.onChangeText('running shoes'));
      await act(async () => { input.props.onSubmitEditing(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const scroll = () => tree!.root.findAllByType(ScrollView)[0];
      act(() => { scroll().props.onLayout({ nativeEvent: { layout: { height: 800 } } }); });
      await act(async () => {
        scroll().props.onScroll({ nativeEvent: { contentOffset: { y: 900 }, contentSize: { height: 1800 }, layoutMeasurement: { height: 800 } } });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(rows(tree!)).toHaveLength(24);
      const callsBeforeReturn = mockLoadProductSearch.mock.calls.length;

      await act(async () => { tree!.update(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await act(async () => { tree!.update(<TabsScreen tab="opportunities" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();

      expect(mockLoadProductSearch.mock.calls.length).toBe(callsBeforeReturn + 1);
      expect(mockLoadProductSearch.mock.calls[callsBeforeReturn][1]).toEqual(expect.objectContaining({
        revalidate: true,
        loadMore: false,
        previous: expect.objectContaining({ query: 'running shoes' })
      }));
      expect(rows(tree!)).toHaveLength(24);
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  }, 20000);

  it('does not start two loads when the scope changes after the batch limit was expanded', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const product = (index: number) => makeProduct({
      id: `scope-${index}`,
      title: `Running shoe ${index}`,
      url: `https://www.noon.com/scope-${index}`
    });
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog
      .mockResolvedValueOnce({ products: [], stale: false, failedCollectionIds: [] })
      .mockResolvedValueOnce({ products: [product(0)], stale: false, failedCollectionIds: [] })
      .mockResolvedValueOnce({ products: [product(0), product(1)], stale: false, failedCollectionIds: [] })
      .mockResolvedValue({ products: [product(0), product(1), product(2)], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      const scroll = () => tree!.root.findAllByType(ScrollView)[0];
      act(() => { scroll().props.onLayout({ nativeEvent: { layout: { height: 800 } } }); });
      for (const height of [200, 220]) {
        now += 1000;
        await act(async () => {
          scroll().props.onContentSizeChange(0, height);
          await new Promise<void>((resolve) => setImmediate(resolve));
        });
      }
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(3);
      expect(mockLoadDiscoveryCatalog.mock.calls.map(([, options]) => options.scope.limit)).toEqual([24, 48, 72]);

      await act(async () => {
        tree!.root.findByType(DiscoveryBrowseSheet).props.onCategory('footwear');
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await settle();
      const footwearCalls = mockLoadDiscoveryCatalog.mock.calls.filter(([, options]) => options.scope.categories?.join(',') === 'footwear');
      expect(footwearCalls).toHaveLength(1);
      expect(footwearCalls[0][1].scope.limit).toBe(24);
      expect(mockLoadDiscoveryCatalog).toHaveBeenCalledTimes(4);
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('records background source priority only for sources behind displayed rows', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const products = Array.from({ length: 18 }, (_, index) => makeProduct({
      id: `row-${index}`,
      brand: `Brand ${index}`,
      title: `Running shoe ${index}`,
      url: `https://www.noon.com/row-${index}`,
      collectionIds: [`collection-${index}`]
    }));
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({
      products,
      stale: false,
      failedCollectionIds: [],
      sources: products.map((product, index) => ({ id: `collection-${index}`, count: 1, failed: false }))
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      await settle();
      const watch = await getDiscoveryWatch();
      expect(watch.defaultCollectionIds).toHaveLength(18);
      const seen = watch.seenCollectionSources.map((source) => source.id).sort();
      expect(seen).toEqual(Array.from({ length: 12 }, (_, index) => `collection-${index}`).sort());
      expect(seen).not.toContain('collection-12');
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('does not infer collection priority for snapshot rows without collection ids', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const saved = makeProduct({ id: 'snapshot-source-shoe', title: 'Snapshot source shoe', url: 'https://www.noon.com/snapshot-source-shoe' });
    await saveDiscoveryFeedSnapshot({ products: [saved], parserVersion: DISCOVERY_PARSER_VERSION, refreshedAt: new Date().toISOString(), stale: false });
    let finish!: (value: unknown) => void;
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(rows(tree!).map((group) => group.title)).toEqual(['Snapshot source shoe']);
      expect((await getDiscoveryWatch()).seenCollectionSources).toEqual([]);
      const live = { ...saved, collectionIds: ['live-collection'] };
      await act(async () => {
        finish({ products: [live], stale: false, failedCollectionIds: [], sources: [{ id: 'live-collection', count: 1, failed: false }] });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await settle();
      await settle();
      const watch = await getDiscoveryWatch();
      expect(watch.seenCollectionSources.map((source) => source.id)).toContain('live-collection');
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
      mockLoadDiscoveryCatalog.mockReset();
      mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    }
  });

  it('clears seen changes and re-records baselines after local discovery data is deleted', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const initial = makeProduct({ id: 'cleared-shoe', title: 'Cleared shoe', url: 'https://www.noon.com/cleared-shoe', priceMinor: 10000, observedAt: '2026-11-01T00:00:00Z' });
    const updated = { ...initial, priceMinor: 9000, observedAt: '2026-11-02T00:00:00Z' };
    await recordDiscoverySeen([initial], { seenAt: '2026-11-01T01:00:00Z' });
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [updated], stale: false, failedCollectionIds: [] });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(screenText(tree!)).toContain('AED 10 lower since you last saw it');
      await expect(getDiscoverySeenBaseline(updated)).resolves.toMatchObject({ priceMinor: 9000, observedAt: '2026-11-02T00:00:00Z' });

      await act(async () => { tree!.update(<OpportunityScreen navigate={jest.fn()} active={false} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await act(async () => { await clearDiscoveryData(); });
      await expect(getDiscoverySeenBaseline(updated)).resolves.toBeUndefined();

      await act(async () => { tree!.update(<OpportunityScreen navigate={jest.fn()} active />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      await settle();
      expect(screenText(tree!)).not.toContain('lower since you last saw it');
      await expect(getDiscoverySeenBaseline(updated)).resolves.toMatchObject({ priceMinor: 9000, observedAt: '2026-11-02T00:00:00Z' });
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  it('passes focused visibility to Explore and marks it foreground for background yielding', async () => {
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    mockLoadDiscoveryCatalog.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<TabsScreen tab="opportunities" focused={false} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(tree!.root.findByType(OpportunityScreen).props.active).toBe(false);
      expect(isDiscoveryForegroundActive()).toBe(false);

      await act(async () => { tree!.update(<TabsScreen tab="opportunities" focused navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(tree!.root.findByType(OpportunityScreen).props.active).toBe(true);
      expect(isDiscoveryForegroundActive()).toBe(true);

      await act(async () => { tree?.unmount(); tree = undefined; });
      expect(isDiscoveryForegroundActive()).toBe(false);
    } finally {
      await act(async () => tree?.unmount());
      listTracked.mockRestore();
    }
  });

  beforeEach(async () => {
    await getDiscoverySeenBaselines([]);
    await AsyncStorage.clear();
    mockGetDiscoveryPreferences.mockResolvedValue({
      completed: true,
      categories: [],
      favoriteBrands: [],
      budgetsByCategory: {},
      dismissedProductIds: [],
      seenProductIds: []
    });
    mockMarkDiscoveryProductsSeen.mockResolvedValue(undefined);
    mockLoadProductSearch.mockReset();
    mockLoadDiscoveryCatalog.mockResolvedValue({ products: [], stale: false });
  });
});
describe('saved price freshness', () => {
  const product: TrackedProduct = {
    id: 53,
    url: 'https://www.adidas.ae/en/adizero-adios-pro-4-shoes/JR1267.html',
    canonicalUrl: 'https://www.adidas.ae/en/adizero-adios-pro-4-shoes/JR1267.html',
    siteKey: 'adidas',
    title: 'Adizero Adios Pro 4 Shoes',
    currency: 'AED',
    currentPriceMinor: 71940,
    alertMode: 'price_drop',
    checkPreference: 'daily',
    isActive: true,
    lastCheckedAt: '2026-10-20T06:35:00.000Z',
    lastSuccessAt: '2026-10-19T06:40:00.000Z',
    lastAvailability: 'in_stock',
    createdAt: '2026-10-19T06:40:00.000Z',
    updatedAt: '2026-10-20T06:35:00.000Z'
  };

  beforeEach(() => {
    mockGetProductWithSnapshots.mockReset();
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-10-20T06:40:00.000Z').getTime());
  });

  afterEach(() => jest.restoreAllMocks());

  it('prioritizes the price while retaining the selected variant and folder', () => {
    const item = { ...product, folder: 'Running', variant: { id: 'size-40', label: 'Size: 40', attributes: [{ name: 'Size', value: '40' }] } };
    let tree: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<ProductCard product={item} onPress={jest.fn()} />); });
    const labels = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join(''));
    expect(labels.join(' ')).toContain('Size: 40');
    expect(labels.join(' ')).toContain('Running');
    expect(labels.indexOf('AED 719.40')).toBeLessThan(labels.findIndex((label) => label.includes('Size: 40')));
  });

  it('shows a fallback for missing or failed product images and retries a changed image', () => {
    let tree: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<ProductCard product={product} onPress={jest.fn()} />); });
    expect(tree!.root.findAllByProps({ accessibilityLabel: 'Product image unavailable' }).length).toBeGreaterThan(0);
    act(() => { tree!.update(<ProductCard product={{ ...product, imageUrl: 'https://example.com/a.jpg' }} onPress={jest.fn()} />); });
    act(() => { tree!.root.findAllByType(Image).find((image) => image.props.onError)!.props.onError(); });
    expect(tree!.root.findAllByProps({ accessibilityLabel: 'Product image unavailable' }).length).toBeGreaterThan(0);
    act(() => { tree!.update(<ProductCard product={{ ...product, imageUrl: 'https://example.com/b.jpg' }} onPress={jest.fn()} />); });
    expect(tree!.root.findAllByType(Image).find((image) => image.props.onError)!.props.source.uri).toBe('https://example.com/b.jpg');
    act(() => tree!.unmount());
  });

  it.each<CheckStatus>(['site_parser_failed', 'blocked', 'network_error'])('labels the saved price and last successful check after %s', async (status) => {
    const failedProduct = { ...product, lastErrorCode: status };
    mockGetProductWithSnapshots.mockResolvedValueOnce({ product: failedProduct, snapshots: [] });
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<DetailScreen productId={53} navigate={jest.fn()} />);
    });

    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('Last known price');
    expect(text).toContain('AED 719.40');
    expect(text).toContain('Check failed 5m ago');
    expect(text).toContain('Last successful check: Yesterday');
    expect(text).not.toContain('Current price');
    expect(text).not.toContain('Checked 5m ago');

    act(() => {
      tree = renderer.create(<ProductCard product={failedProduct} onPress={jest.fn()} />);
    });
    const cardText = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(cardText).toContain('Last known price');
    expect(cardText).toContain('Last attempt: 5m ago');
  });

  it('shows a current price again after a successful check', async () => {
    mockGetProductWithSnapshots.mockResolvedValueOnce({
      product: { ...product, lastErrorCode: 'ok', lastSuccessAt: product.lastCheckedAt },
      snapshots: []
    });
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<DetailScreen productId={53} navigate={jest.fn()} />);
    });

    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('Current price');
    expect(text).toContain('Checked 5m ago');
    expect(text).not.toContain('Last known price');
  });

  it('shows an out-of-stock snapshot without a price as a stock result', async () => {
    mockGetProductWithSnapshots.mockResolvedValueOnce({
      product: { ...product, siteKey: 'namshi', lastErrorCode: 'ok', lastAvailability: 'out_of_stock' },
      snapshots: [{
        id: 1, trackedProductId: 53, status: 'ok', availability: 'out_of_stock',
        currency: 'AED', source: 'background', checkedAt: product.lastCheckedAt
      }]
    });
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<DetailScreen productId={53} navigate={jest.fn()} />);
    });

    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('Last known price');
    expect(text).toContain('Out of stock');
    expect(text).not.toContain('Failed');
    expect(text).not.toContain('Current price');
  });
});

describe('Watchlist watched lists', () => {
  const watchedUrl = 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes';
  const productUrl = 'https://www.brandsforless.com/en-ae/men-fade-nitro-ls-y2k-lace-up-outdoor-shoes-black/2094948/p/';
  const watchedProduct = (id: string, title: string, overrides: Record<string, unknown> = {}) => ({
    id: `brands_for_less:${id}`,
    title,
    url: `https://www.brandsforless.com/en-ae/${id}/p/`,
    brand: 'Puma',
    imageUrl: `https://f.bflcdn.com/${id}.jpg`,
    priceMinor: 15900,
    currency: 'AED',
    ...overrides
  });
  const flush = async () => {
    await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });
  };
  const settle = async () => {
    for (let index = 0; index < 5; index += 1) { await flush(); }
  };
  const textOf = (tree: renderer.ReactTestRenderer) =>
    tree.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');

  beforeEach(async () => {
    await AsyncStorage.clear();
    mockCheckWatchedLinkNow.mockReset();
    mockCheckAllWatchedLinksInForeground.mockReset();
  });

  it('shows watched-list tiles with a new-product preview, opens the list and uses the plus chooser', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('101', 'Shoe old', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const newProduct = watchedProduct('102', 'Shoe two', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, newProduct.id],
      products: [oldProduct, newProduct],
      newProductIds: [newProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z'
    });
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<TabsScreen tab="watchlist" navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      expect(tree!.root.findAllByProps({ testID: 'watched-list-dot' }).length).toBeGreaterThan(0);
      expect(textOf(tree!)).toContain('1 list · 0 items');
      expect(tree!.root.findAllByProps({ testID: `watched-list-logo-${added.link.id}` }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByProps({ testID: `watched-list-new-image-${added.link.id}-${newProduct.id}` }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByProps({ testID: `watched-list-new-more-${added.link.id}` })).toHaveLength(0);
      expect(textOf(tree!)).toContain('1 new');
      expect(textOf(tree!)).not.toContain('BFL · 2 products');
      expect(textOf(tree!)).not.toContain('New: ');
      expect(textOf(tree!)).not.toContain('Last checked');
      expect(tree!.root.findAllByProps({ testID: `watched-list-tile-dot-${added.link.id}` }).length).toBeGreaterThan(0);

      const tile = tree!.root.findAllByProps({ testID: `watched-list-tile-${added.link.id}` })[0];
      act(() => tile.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'watchedList', id: added.link.id });

      await act(async () => { await markWatchedLinkSeen(added.link.id); await tree!.unmount(); tree = renderer.create(<TabsScreen tab="watchlist" navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      expect(tree!.root.findAllByProps({ testID: 'watched-list-dot' })).toHaveLength(0);
      expect(tree!.root.findAllByProps({ testID: `watched-list-tile-dot-${added.link.id}` })).toHaveLength(0);
      expect(textOf(tree!)).toContain('1 new');
      // Acknowledging only clears the dot; the new-product images stay until
      // the next successful check replaces or clears newProductIds.
      expect(tree!.root.findAllByProps({ testID: `watched-list-new-image-${added.link.id}-${newProduct.id}` }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByProps({ testID: `watched-list-logo-${added.link.id}` }).length).toBeGreaterThan(0);

      const fab = tree!.root.findAllByProps({ accessibilityLabel: 'Add a product or list' })[0];
      act(() => fab.props.onPress());
      expect(tree!.root.findAllByProps({ testID: 'track-chooser-sheet' }).length).toBeGreaterThan(0);
      const chooser = tree!.root.findAllByProps({ testID: 'track-chooser-sheet' })[0];
      const trackList = chooser.findAllByProps({ accessibilityLabel: 'Track a list' }).find((node) => typeof node.props.onPress === 'function' && node.props.accessibilityRole === 'button');
      expect(trackList).toBeDefined();
      act(() => trackList!.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'addList' });
    } finally {
      listTracked.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('shows up to four new-product images with a +N overflow and falls back to meta text when none are new', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const products = ['301', '302', '303', '304', '305', '306'].map((id, index) => watchedProduct(id, `Shoe ${index + 1}`, {
      firstSeenAt: `2026-12-${String(16 - index).padStart(2, '0')}T10:00:00.000Z`
    }));
    const newIds = products.map((product) => product.id);
    const linkBase = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: newIds,
      products,
      newProductIds: newIds,
      newDetectedAt: '2026-12-16T10:00:00.000Z',
      newAcknowledgedAt: undefined,
      ignoredProductIds: []
    };
    await saveWatchedLink(linkBase);
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const imageTileIds = () => Array.from(new Set(tree!.root
        .findAll((node) => typeof node.props.testID === 'string' && node.props.testID.startsWith(`watched-list-new-image-${added.link.id}-`))
        .map((node) => node.props.testID as string)));
      expect(imageTileIds()).toHaveLength(4);
      // New-first order (most recent firstSeenAt): the first four new items.
      expect(imageTileIds()).toEqual(products.slice(0, 4).map((product) => `watched-list-new-image-${added.link.id}-${product.id}`));
      expect(tree!.root.findAllByProps({ testID: `watched-list-new-more-${added.link.id}` }).length).toBeGreaterThan(0);
      expect(textOf(tree!)).toContain('+2');
      expect(textOf(tree!)).toContain('6 new');
      expect(textOf(tree!)).not.toContain('BFL · 6 products');
      expect(textOf(tree!)).not.toContain('Shoe 1');
      expect(tree!.root.findAllByProps({ testID: `watched-list-logo-${added.link.id}` }).length).toBeGreaterThan(0);

      await markWatchedLinkSeen(added.link.id);
      await act(async () => { await tree!.unmount(); tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      expect(tree!.root.findAllByProps({ testID: `watched-list-tile-dot-${added.link.id}` })).toHaveLength(0);
      expect(imageTileIds()).toHaveLength(4);
      expect(textOf(tree!)).toContain('6 new');

      // A later successful check with no additions clears newProductIds.
      await saveWatchedLink({ ...linkBase, newProductIds: [], newDetectedAt: undefined });
      await act(async () => { await tree!.unmount(); tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      expect(imageTileIds()).toHaveLength(0);
      expect(tree!.root.findAllByProps({ testID: `watched-list-new-more-${added.link.id}` })).toHaveLength(0);
      expect(textOf(tree!)).not.toContain('6 new');
      expect(textOf(tree!)).toContain('BFL · 6 products');
      expect(textOf(tree!)).toContain('Last checked:');
      expect(tree!.root.findAllByProps({ testID: `watched-list-logo-${added.link.id}` }).length).toBeGreaterThan(0);
    } finally {
      listTracked.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('shows usage, confirms inline removal at capacity and keeps the draft for the freed slot', async () => {
    const navigate = jest.fn();
    mockCheckWatchedLinkNow.mockResolvedValue(undefined);
    for (let index = 0; index < 50; index += 1) {
      const saved = await addWatchedLink(watchedUrl.replace('min=125', `min=${126 + index}`));
      expect(saved.ok).toBe(true);
    }
    const original = await listWatchedLinks();
    const target = original[25];
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<AddListScreen initialUrl={watchedUrl} navigate={navigate} />); });
      await flush();
      const press = async (label: string) => {
        await act(async () => { await tree!.root.findByProps({ label }).props.onPress(); });
      };
      const choose = () => act(() => {
        tree!.root.findAllByProps({ accessibilityLabel: `Review removal of ${target.url}` })[0].props.onPress();
      });
      expect(textOf(tree!)).toContain('50 of 50 lists used');
      await press('Track list');
      expect(textOf(tree!)).toContain('You can watch up to 50 links.');
      await press('Choose a list to remove');
      choose();
      expect(textOf(tree!)).toContain(target.url);
      await press('Cancel');
      expect(await listWatchedLinks()).toEqual(original);
      choose();
      await press('Remove list');
      expect(await listWatchedLinks()).toEqual(original.filter(list => list.id !== target.id));
      expect(textOf(tree!)).toContain('49 of 50 lists used');
      expect(textOf(tree!)).not.toContain('You can watch up to 50 links.');
      expect(tree!.root.findAllByProps({ accessibilityLabel: 'List link' })[0].props.value).toBe(watchedUrl);
      expect(navigate).not.toHaveBeenCalled();
      await press('Track list');
      const updated = await listWatchedLinks();
      expect(updated).toHaveLength(50);
      expect(updated.slice(1)).toEqual(original.filter(list => list.id !== target.id));
      expect(navigate).toHaveBeenCalledWith({ name: 'watchedList', id: updated[0].id });
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('validates AddList input, saves a ninth query, runs the first check and opens its detail', async () => {
    const products = [
      watchedProduct('2094948', 'Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black', { firstSeenAt: '2026-12-16T10:00:00.000Z' }),
      watchedProduct('2094169', 'Men Hommes Lace Up Training Shoes, Navy', { firstSeenAt: '2026-12-16T10:00:00.000Z' })
    ];
    mockCheckWatchedLinkNow.mockImplementation(async (id: string) => {
      const links = await listWatchedLinks();
      const link = links.find((entry) => entry.id === id);
      if (!link) { throw new Error('missing link'); }
      const updated = {
        ...link,
        lastCheckedAt: '2026-12-16T10:00:00.000Z',
        lastSuccessAt: '2026-12-16T10:00:00.000Z',
        knownProductIds: products.map((product) => product.id),
        products,
        newProductIds: [],
        newDetectedAt: undefined
      };
      await saveWatchedLink(updated);
      return { ok: true, link: updated, products, newProducts: [], firstCheck: true, notified: false };
    });
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<AddListScreen navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const input = () => tree!.root.findAllByProps({ accessibilityLabel: 'List link' })[0];
      act(() => input().props.onChangeText('https://www.example.com/en-ae/new-arrivals/'));
      await act(async () => { await tree!.root.findByProps({ label: 'Track list' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(textOf(tree!)).toContain('Only supported store links can be watched right now.');
      expect(await listWatchedLinks()).toHaveLength(0);

      act(() => input().props.onChangeText(productUrl));
      await act(async () => { await tree!.root.findByProps({ label: 'Track list' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(textOf(tree!)).toContain('That is a product link.');
      const asProduct = tree!.root.findAllByProps({ accessibilityLabel: 'Track it as a product instead' })[0];
      act(() => asProduct.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'add', initialUrl: productUrl, autoParse: true });

      for (let index = 0; index < 8; index += 1) {
        const existing = await addWatchedLink(watchedUrl.replace('min=125', `min=${126 + index}`));
        expect(existing.ok).toBe(true);
      }
      act(() => input().props.onChangeText(watchedUrl));
      await act(async () => { await tree!.root.findByProps({ label: 'Track list' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const links = await listWatchedLinks();
      expect(links).toHaveLength(9);
      expect(links.every((link) => link.siteKey === 'brands_for_less')).toBe(true);
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledWith(links[0].id);
      expect(navigate).toHaveBeenCalledWith({ name: 'watchedList', id: links[0].id });
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('shows mixed examples without a store wall, explores examples per store and detects a pasted store', async () => {
    const navigate = jest.fn();
    mockCheckWatchedLinkNow.mockResolvedValue(undefined);
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<AddListScreen navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      // The store wall is gone: no store chips until the disclosure is opened.
      const storeChips = () => tree!.root.findAll((node) => typeof node.props.testID === 'string' && node.props.testID.startsWith('add-list-source-') && typeof node.props.onPress === 'function');
      expect(storeChips()).toHaveLength(0);
      const initialText = textOf(tree!);
      expect(initialText).toContain('Example watch lists');
      expect(initialText).not.toContain('Examples from Brands For Less');
      const mixedIds = new Set(tree!.root
        .findAll((node) => typeof node.props.testID === 'string' && node.props.testID.startsWith('add-list-mixed-example-') && typeof node.props.onPress === 'function')
        .map((node) => node.props.testID));
      expect(mixedIds.size).toBe(10);
      // Mixed examples cover several stores and every listing kind.
      for (const expected of ['Noon', 'Zara', 'Amazon', 'Carrefour', 'H&M', 'Sephora', 'Nike', 'BFL', 'AYM', 'Category', 'New arrivals', 'Sale', 'Filtered', 'Search', 'Brand']) {
        expect(initialText).toContain(expected);
      }
      const input = () => tree!.root.findAllByProps({ accessibilityLabel: 'List link' })[0];

      // Tapping a mixed example fills it, detects that store and narrows the examples to it.
      const mixedZara = tree!.root.findAll((node) => node.props.testID === 'add-list-mixed-example-zara_uae-new_arrivals' && typeof node.props.onPress === 'function')[0];
      expect(mixedZara).toBeDefined();
      act(() => mixedZara.props.onPress());
      await flush();
      expect(input().props.value).toBe('https://www.zara.com/ae/en/man-new-in-l711.html?v1=2627676');
      expect(textOf(tree!)).toContain('Examples from Zara UAE');
      expect(textOf(tree!)).toContain('Zara UAE link detected');
      expect(textOf(tree!)).toContain('Men — New In');

      // Clearing the link keeps the chosen store's examples and reveals the collapsed store browser.
      act(() => input().props.onChangeText(''));
      await flush();
      expect(textOf(tree!)).toContain('Examples from Zara UAE');
      expect(storeChips()).toHaveLength(0);
      const storesDisclosure = () => tree!.root.findAll((node) => node.props.testID === 'add-list-supported-stores' && typeof node.props.onPress === 'function')[0];
      expect(storesDisclosure()).toBeDefined();
      act(() => storesDisclosure().props.onPress());
      await flush();
      expect(new Set(storeChips().map((node) => node.props.testID)).size).toBe(21);

      const noonButton = tree!.root.findAll((node) => node.props.testID === 'add-list-source-noon' && typeof node.props.onPress === 'function')[0];
      expect(noonButton).toBeDefined();
      act(() => noonButton.props.onPress());
      await flush();
      expect(textOf(tree!)).toContain('Examples from Noon UAE');
      expect(textOf(tree!)).toContain('Deals');
      expect(textOf(tree!)).toContain('Search: shoes');
      expect(storeChips()).toHaveLength(0);
      const noonExampleIds = new Set(tree!.root
        .findAll((node) => typeof node.props.testID === 'string' && node.props.testID.startsWith('add-list-example-noon-') && typeof node.props.onPress === 'function')
        .map((node) => node.props.testID));
      expect(noonExampleIds.size).toBe(4);

      const searchExample = tree!.root.findAll((node) => (
        typeof node.props.testID === 'string'
        && node.props.testID.startsWith('add-list-example-noon-')
        && typeof node.props.onPress === 'function'
        && String(node.props.accessibilityLabel).includes('search')
      ))[0];
      expect(searchExample).toBeDefined();
      act(() => searchExample.props.onPress());
      await flush();
      expect(input().props.value).toBe('https://www.noon.com/uae-en/search/?q=shoes');

      await act(async () => {
        await tree!.root.findByProps({ label: 'Track list' }).props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      const links = await listWatchedLinks();
      expect(links).toHaveLength(1);
      expect(links[0]).toEqual(expect.objectContaining({
        siteKey: 'noon',
        url: 'https://www.noon.com/uae-en/search/?q=shoes',
        label: 'Search: shoes'
      }));
      expect(navigate).toHaveBeenCalledWith({ name: 'watchedList', id: links[0].id });

      act(() => input().props.onChangeText('https://www.adidas.ae/en/men-shoes'));
      await flush();
      expect(textOf(tree!)).toContain('Examples from Adidas UAE');
      expect(textOf(tree!)).toContain('Adidas UAE link detected');
      expect(textOf(tree!)).toContain('New Arrivals');
      expect(input().props.placeholder).toBe('https://www.adidas.ae/en/...');
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('offers Open list when the AddList URL is already watched', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<AddListScreen navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const input = tree!.root.findAllByProps({ accessibilityLabel: 'List link' })[0];
      act(() => input.props.onChangeText(watchedUrl));
      await act(async () => { await tree!.root.findByProps({ label: 'Track list' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      expect(textOf(tree!)).toContain('This link is already being watched.');
      const openList = tree!.root.findAllByProps({ accessibilityLabel: 'Open list' })[0];
      act(() => openList.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'watchedList', id: added.link.id });
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('orders new products first, keeps earlier products, acknowledges unread state and flags new items from Check now', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('101', 'Shoe old', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const recentProduct = watchedProduct('102', 'Shoe recent', { firstSeenAt: '2026-12-15T10:00:00.000Z' });
    const freshProduct = watchedProduct('103', 'Shoe fresh', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, recentProduct.id, freshProduct.id],
      products: [oldProduct, recentProduct, freshProduct],
      newProductIds: [freshProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z'
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const initialText = textOf(tree!);
      expect(initialText).toContain('New since last check');
      expect(initialText).toContain('Earlier products');
      expect(initialText.indexOf('Shoe fresh')).toBeGreaterThan(-1);
      expect(initialText.indexOf('Shoe fresh')).toBeLessThan(initialText.indexOf('Shoe recent'));
      expect(initialText.indexOf('Shoe recent')).toBeLessThan(initialText.indexOf('Shoe old'));
      expect(tree!.root.findAllByProps({ testID: 'watched-new-pill' }).length).toBeGreaterThan(0);
      const afterOpen = (await listWatchedLinks())[0];
      expect(afterOpen.newProductIds).toEqual([freshProduct.id]);
      expect(afterOpen.newAcknowledgedAt).toBeDefined();
      expect(tree!.root.findAllByProps({ testID: 'watched-list-unread-dot' })).toHaveLength(0);

      const newestProduct = watchedProduct('104', 'Shoe newest', { firstSeenAt: '2026-12-16T12:00:00.000Z' });
      mockCheckWatchedLinkNow.mockImplementation(async (id: string) => {
        const links = await listWatchedLinks();
        const link = links.find((entry) => entry.id === id);
        if (!link) { throw new Error('missing link'); }
        const updated = {
          ...link,
          lastCheckedAt: '2026-12-16T12:00:00.000Z',
          lastSuccessAt: '2026-12-16T12:00:00.000Z',
          knownProductIds: [oldProduct.id, recentProduct.id, freshProduct.id, newestProduct.id],
          products: [oldProduct, recentProduct, freshProduct, newestProduct],
          newProductIds: [newestProduct.id],
          newDetectedAt: '2026-12-16T12:00:00.000Z',
          newAcknowledgedAt: undefined
        };
        await saveWatchedLink(updated);
        return { ok: true, link: updated, products: updated.products, newProducts: [newestProduct], firstCheck: false, notified: false };
      });
      await act(async () => { await tree!.root.findByProps({ label: 'Check now' }).props.onPress(); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const updatedText = textOf(tree!);
      expect(updatedText).toContain('1 new product found in');
      expect(updatedText).toContain('Shoe newest');
      expect(updatedText).toContain('NEW');
      expect(updatedText.indexOf('Shoe newest')).toBeLessThan(updatedText.indexOf('Shoe fresh'));
      const afterCheck = (await listWatchedLinks())[0];
      expect(afterCheck.newProductIds).toEqual([newestProduct.id]);
      expect(afterCheck.newAcknowledgedAt).toBeDefined();
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('does not carry the old watched-links entry in the Explore header', async () => {
    mockGetDiscoveryPreferences.mockResolvedValue({ completed: true, categories: [], favoriteBrands: [], budgetsByCategory: {}, dismissedProductIds: [], seenProductIds: [] });
    mockLoadDiscoveryCatalog.mockReset().mockResolvedValue({ products: [], stale: false, failedCollectionIds: [] });
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([]);
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<OpportunityScreen navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const watchedButtons = tree!.root.findAll((node) => typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('Watched links'));
      expect(watchedButtons).toHaveLength(0);
      expect(tree!.root.findAllByProps({ testID: 'watched-links-dot' })).toHaveLength(0);
    } finally {
      listTracked.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('mixes watched-list cards into the product list and filters by item type and store', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const listProducts = [
      watchedProduct('101', 'List one', { firstSeenAt: '2026-12-10T10:00:00.000Z' }),
      watchedProduct('102', 'List two', { firstSeenAt: '2026-12-12T10:00:00.000Z' })
    ];
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: listProducts.map((product) => product.id),
      products: listProducts,
      newProductIds: [],
      newDetectedAt: undefined,
      ignoredProductIds: []
    });
    const seiko = {
      id: 11,
      url: 'https://www.noon.com/seiko-watch',
      canonicalUrl: 'https://www.noon.com/seiko-watch',
      siteKey: 'noon' as const,
      title: 'Seiko Watch',
      currency: 'AED',
      currentPriceMinor: 50000,
      alertMode: 'price_drop' as const,
      checkPreference: 'daily' as const,
      isActive: true,
      lastCheckedAt: '2026-12-16T09:00:00.000Z',
      lastAvailability: 'in_stock' as const,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-12-16T09:00:00.000Z'
    };
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([seiko]);
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const initial = textOf(tree!);
      expect(initial).toContain('Seiko Watch');
      expect(initial).toContain('New Arrivals');
      expect(initial).toContain('BFL · 2 products');
      expect(initial).toContain('1 list · 1 item');
      expect(initial.indexOf('New Arrivals')).toBeLessThan(initial.indexOf('Seiko Watch'));

      const filterButton = tree!.root.findAll((node) => typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('Filter and sort') && typeof node.props.onPress === 'function')[0];
      act(() => filterButton.props.onPress());
      const sheet = tree!.root.findAllByProps({ testID: 'watchlist-controls-sheet' })[0];
      expect(sheet).toBeDefined();
      expect(sheet.findAll((node) => node.props.accessibilityLabel === 'Show All').length).toBeGreaterThan(0);
      expect(sheet.findAll((node) => node.props.accessibilityLabel === 'Show Products').length).toBeGreaterThan(0);
      expect(sheet.findAll((node) => node.props.accessibilityLabel === 'Show Watched lists').length).toBeGreaterThan(0);
      expect(sheet.findAll((node) => node.props.accessibilityLabel === 'Filter by BFL').length).toBeGreaterThan(0);
      expect(sheet.findAll((node) => node.props.accessibilityLabel === 'Filter by Noon').length).toBeGreaterThan(0);
      expect(sheet.findAllByType(SiteIcon).length).toBeGreaterThanOrEqual(2);
      expect(sheet.findAll((node) => node.props.accessibilityLabel === 'Sort by Recent').length).toBeGreaterThan(0);

      const pressInSheet = (label: string) => {
        const button = sheet.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
        expect(button).toBeDefined();
        act(() => button.props.onPress());
      };

      pressInSheet('Show Watched lists');
      await flush();
      expect(textOf(tree!)).not.toContain('Seiko Watch');
      expect(textOf(tree!)).toContain('BFL · 2 products');
      expect(textOf(tree!)).toContain('1 list');

      pressInSheet('Show Products');
      await flush();
      expect(textOf(tree!)).toContain('Seiko Watch');
      expect(textOf(tree!)).not.toContain('BFL · 2 products');

      pressInSheet('Show All');
      pressInSheet('Filter by BFL');
      await flush();
      expect(textOf(tree!)).toContain('BFL · 2 products');
      expect(textOf(tree!)).not.toContain('Seiko Watch');
    } finally {
      listTracked.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('sorts products, removes a watched product with Undo, and keeps restore-all for removed items', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('201', 'Shoe old', { priceMinor: 30000, firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const freshProduct = watchedProduct('202', 'Shoe fresh', { priceMinor: 20000, firstSeenAt: '2026-12-16T10:00:00.000Z' });
    const cheapProduct = watchedProduct('203', 'Shoe cheap', { priceMinor: 10000, firstSeenAt: '2026-12-12T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, freshProduct.id, cheapProduct.id],
      products: [oldProduct, freshProduct, cheapProduct],
      newProductIds: [freshProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z',
      newAcknowledgedAt: undefined,
      ignoredProductIds: []
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      expect(textOf(tree!)).toContain('New since last check');
      expect(textOf(tree!).indexOf('Shoe fresh')).toBeLessThan(textOf(tree!).indexOf('Shoe cheap'));

      const priceSort = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Sort by Price: low to high' && typeof node.props.onPress === 'function')[0];
      act(() => priceSort.props.onPress());
      await flush();
      let sortedText = textOf(tree!);
      expect(sortedText).toContain('Products (3)');
      expect(sortedText).not.toContain('New since last check');
      expect(sortedText.indexOf('Shoe cheap')).toBeLessThan(sortedText.indexOf('Shoe fresh'));
      expect(sortedText.indexOf('Shoe fresh')).toBeLessThan(sortedText.indexOf('Shoe old'));

      const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === freshProduct.id)!;
      await act(async () => {
        row.props.onDelete();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      let afterRemove = (await listWatchedLinks())[0];
      expect(afterRemove.ignoredProductIds).toEqual([freshProduct.id]);
      expect(afterRemove.newProductIds).toEqual([]);
      expect(tree!.root.findAllByType(SwipeableProductRow).map((node) => node.props.productId)).not.toContain(freshProduct.id);
      expect(textOf(tree!)).toContain('Restore 1 removed product');
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' }).length).toBeGreaterThan(0);

      const undo = tree!.root.findAll((node) =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith('Undo removing') &&
        typeof node.props.onPress === 'function'
      )[0];
      await act(async () => {
        undo.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      const afterUndo = (await listWatchedLinks())[0];
      expect(afterUndo.ignoredProductIds).toEqual([]);
      expect(afterUndo.newProductIds).toEqual([freshProduct.id]);
      expect(afterUndo.newDetectedAt).toBe('2026-12-16T10:00:00.000Z');
      expect(textOf(tree!)).toContain('Shoe fresh');
      expect(textOf(tree!)).toContain('NEW');
      expect(textOf(tree!)).not.toContain('Restore 1 removed product');
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' })).toHaveLength(0);

      // The overflow sheet's Remove uses the same undoable removal path.
      const more = tree!.root.findAll((node) => node.props.testID === `watched-more-${freshProduct.id}` && typeof node.props.onPress === 'function')[0];
      expect(more).toBeDefined();
      act(() => more.props.onPress());
      const sheetRemove = tree!.root.findAllByProps({ testID: 'watched-action-remove' })
        .find((node) => typeof node.props.onPress === 'function')!;
      expect(sheetRemove).toBeDefined();
      await act(async () => {
        sheetRemove.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      afterRemove = (await listWatchedLinks())[0];
      expect(afterRemove.ignoredProductIds).toEqual([freshProduct.id]);
      expect(afterRemove.newProductIds).toEqual([]);
      expect(tree!.root.findAllByType(SwipeableProductRow).map((node) => node.props.productId)).not.toContain(freshProduct.id);
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' }).length).toBeGreaterThan(0);

      // Restore-all still restores ignored products as earlier items and clears the Undo bar.
      const restore = tree!.root.findAll((node) => node.props.testID === 'watched-restore-removed' && typeof node.props.onPress === 'function')[0];
      await act(async () => {
        await restore.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(textOf(tree!)).toContain('Shoe fresh');
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([]);
      expect((await listWatchedLinks())[0].newProductIds).toEqual([]);
      expect(textOf(tree!)).not.toContain('Restore 1 removed product');
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' })).toHaveLength(0);
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('toggles per-list new-product notifications and persists the preference', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('101', 'Shoe old', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const newProduct = watchedProduct('102', 'Shoe new', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, newProduct.id],
      products: [oldProduct, newProduct],
      newProductIds: [newProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z'
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const switchNode = () => tree!.root.findAllByProps({ testID: 'watched-notify-switch' })[0];
      expect(switchNode().props.value).toBe(true);
      expect(textOf(tree!)).toContain('Notify me about new products');

      await act(async () => {
        switchNode().props.onValueChange(false);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].notifyNewProducts).toBe(false);
      expect(switchNode().props.value).toBe(false);
      expect(textOf(tree!)).toContain('New-product notifications are off for this list');

      await act(async () => {
        switchNode().props.onValueChange(true);
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].notifyNewProducts).toBe(true);
      expect(switchNode().props.value).toBe(true);
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('offers Track from every watched product row with its product URL for Add verification', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('101', 'Shoe old', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const newProduct = watchedProduct('102', 'Shoe new', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, newProduct.id],
      products: [oldProduct, newProduct],
      newProductIds: [newProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z'
    });
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const trackNew = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Track Shoe new as a product' && typeof node.props.onPress === 'function')[0];
      expect(trackNew).toBeDefined();
      const trackOld = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Track Shoe old as a product' && typeof node.props.onPress === 'function')[0];
      expect(trackOld).toBeDefined();
      act(() => trackNew.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'add', initialUrl: newProduct.url, autoParse: true, returnTab: 'watchlist' });
      navigate.mockClear();
      act(() => trackOld.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'add', initialUrl: oldProduct.url, autoParse: true, returnTab: 'watchlist' });
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('checks watched lists from the single Check all button with progress and an honest summary', async () => {
    await addWatchedLink(watchedUrl);
    mockCheckAllWatchedLinksInForeground.mockImplementation(async (options: { onProgress?: (done: number, total: number) => void }) => {
      options.onProgress?.(0, 1);
      options.onProgress?.(1, 1);
      return { total: 1, checked: 1, failed: 0, newProducts: 2, results: [] };
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const checkAll = tree!.root.findAll((node) => node.props.testID === 'watchlist-check-all' && typeof node.props.onPress === 'function')[0];
      expect(checkAll).toBeDefined();
      expect(checkAll.props.accessibilityLabel).toBe('Check all prices and watched lists');
      // There is exactly one top-level check action, not a separate lists button.
      expect(tree!.root.findAll((node) => node.props.testID === 'check-all-watched-lists')).toHaveLength(0);
      await act(async () => {
        await checkAll.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(mockCheckAllWatchedLinksInForeground).toHaveBeenCalledTimes(1);
      expect(textOf(tree!)).toContain('Checked 1 list with no errors. 2 new products found.');
      expect(tree!.root.findAllByProps({ testID: 'watchlist-check-notice' }).length).toBeGreaterThan(0);
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('checks prices and watched lists together from the one Check all action', async () => {
    await addWatchedLink(watchedUrl);
    mockCheckAllWatchedLinksInForeground.mockResolvedValue({ total: 1, checked: 1, failed: 0, newProducts: 2, results: [] });
    const trackedProduct = {
      id: 77,
      url: 'https://www.noon.com/uae-en/example/N77/p/',
      canonicalUrl: 'https://www.noon.com/uae-en/example/N77/p/',
      siteKey: 'noon' as const,
      title: 'Example headphones',
      currency: 'AED',
      currentPriceMinor: 19900,
      alertMode: 'price_drop' as const,
      checkPreference: 'daily' as const,
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z'
    };
    const listTracked = jest.spyOn(require('./src/data/database'), 'listTrackedProducts').mockResolvedValue([trackedProduct]);
    const checkPrices = jest.spyOn(require('./src/domain/checker'), 'checkAllActiveProducts').mockResolvedValue(undefined);
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const checkAll = tree!.root.findAll((node) => node.props.testID === 'watchlist-check-all' && typeof node.props.onPress === 'function')[0];
      expect(checkAll).toBeDefined();
      await act(async () => {
        await checkAll.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(checkPrices).toHaveBeenCalledWith(1);
      expect(mockCheckAllWatchedLinksInForeground).toHaveBeenCalledTimes(1);
      expect(textOf(tree!)).toContain('Checked 1 price. Checked 1 list with no errors. 2 new products found.');
      expect(textOf(tree!)).toContain('Check all');
    } finally {
      checkPrices.mockRestore();
      listTracked.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('rechecks the watched list from a row swipe with inline progress and updated price in place', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const product = watchedProduct('301', 'Shoe checked', { priceMinor: 15900, firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const baseLink = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [product.id],
      products: [product],
      newProductIds: [],
      ignoredProductIds: []
    };
    await saveWatchedLink(baseLink);
    let releaseCheck!: () => void;
    const checkGate = new Promise<void>((resolve) => { releaseCheck = resolve; });
    const updatedLink = {
      ...baseLink,
      lastCheckedAt: '2026-12-17T10:00:00.000Z',
      lastSuccessAt: '2026-12-17T10:00:00.000Z',
      products: [{ ...product, priceMinor: 14900 }]
    };
    mockCheckWatchedLinkNow.mockImplementation(async () => {
      await checkGate;
      await saveWatchedLink(updatedLink);
      return { ok: true, link: updatedLink, products: updatedLink.products, newProducts: [], firstCheck: false, notified: false };
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      expect(textOf(tree!)).toContain('AED 159');
      const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === product.id)!;
      await act(async () => {
        row.props.onRecheck();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledTimes(1);
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledWith(added.link.id);
      expect(textOf(tree!)).toContain('Checking list…');
      expect(textOf(tree!)).toContain('AED 159');

      await act(async () => {
        releaseCheck();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(textOf(tree!)).toContain('AED 149');
      expect(textOf(tree!)).not.toContain('Checking list…');
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('offers check, track and open product from the watched product overflow sheet', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const product = watchedProduct('302', 'Shoe actions', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const savedLink = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [product.id],
      products: [product],
      newProductIds: [],
      ignoredProductIds: []
    };
    await saveWatchedLink(savedLink);
    mockCheckWatchedLinkNow.mockImplementation(async () => ({
      ok: true,
      link: savedLink,
      products: savedLink.products,
      newProducts: [],
      firstCheck: false,
      notified: false
    }));
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const openMore = () => {
        const button = tree!.root.findAll((node) => node.props.testID === `watched-more-${product.id}` && typeof node.props.onPress === 'function')[0];
        act(() => button.props.onPress());
      };
      openMore();
      let sheetText = textOf(tree!);
      expect(sheetText).toContain('Product actions');
      expect(sheetText).toContain('Check list prices');
      expect(sheetText).toContain('Track this product');
      expect(sheetText).toContain('Open product link');
      expect(sheetText).toContain('Remove from this list');

      const trackAction = tree!.root.findAllByProps({ testID: 'watched-action-track' })
        .find((node) => typeof node.props.onPress === 'function')!;
      expect(trackAction).toBeDefined();
      act(() => trackAction.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'add', initialUrl: product.url, autoParse: true, returnTab: 'watchlist' });
      await flush();

      openMore();
      const openAction = tree!.root.findAllByProps({ testID: 'watched-action-open' })
        .find((node) => typeof node.props.onPress === 'function')!;
      act(() => openAction.props.onPress());
      expect(openUrl).toHaveBeenCalledWith(product.url);
      await flush();

      openMore();
      const checkAction = tree!.root.findAllByProps({ testID: 'watched-action-check' })
        .find((node) => typeof node.props.onPress === 'function')!;
      await act(async () => {
        checkAction.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledTimes(1);
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledWith(added.link.id);
    } finally {
      openUrl.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('exposes custom accessibility actions for check, track, open, and undoable remove on rows and grid cards', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('351', 'Shoe accessible old', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const newProduct = watchedProduct('352', 'Shoe accessible new', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    const savedLink = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, newProduct.id],
      products: [oldProduct, newProduct],
      newProductIds: [newProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z',
      newAcknowledgedAt: undefined,
      ignoredProductIds: []
    };
    await saveWatchedLink(savedLink);
    mockCheckWatchedLinkNow.mockImplementation(async () => ({
      ok: true,
      link: savedLink,
      products: savedLink.products,
      newProducts: [],
      firstCheck: false,
      notified: false
    }));
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const findLink = (title: string) => tree!.root.findAll((node) =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith(title) &&
        typeof node.props.onAccessibilityAction === 'function'
      )[0];
      const newRowLink = findLink('New: Shoe accessible new');
      expect(newRowLink).toBeDefined();
      expect(newRowLink.props.accessibilityActions.map((action: { name: string }) => action.name)).toEqual([
        'checkWatchedList', 'trackProduct', 'openProductLink', 'removeFromList'
      ]);
      act(() => newRowLink.props.onAccessibilityAction({ nativeEvent: { actionName: 'trackProduct' } }));
      expect(navigate).toHaveBeenCalledWith({ name: 'add', initialUrl: newProduct.url, autoParse: true, returnTab: 'watchlist' });
      act(() => newRowLink.props.onAccessibilityAction({ nativeEvent: { actionName: 'openProductLink' } }));
      expect(openUrl).toHaveBeenCalledWith(newProduct.url);
      await act(async () => {
        newRowLink.props.onAccessibilityAction({ nativeEvent: { actionName: 'checkWatchedList' } });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledWith(added.link.id);

      const rowLinkAfterCheck = findLink('New: Shoe accessible new');
      await act(async () => {
        rowLinkAfterCheck.props.onAccessibilityAction({ nativeEvent: { actionName: 'removeFromList' } });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([newProduct.id]);
      const undo = tree!.root.findAll((node) =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith('Undo removing') &&
        typeof node.props.onPress === 'function'
      )[0];
      await act(async () => {
        undo.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([]);

      const gridButton = tree!.root.findAll((node) => node.props.testID === 'watched-view-grid' && typeof node.props.onPress === 'function')[0];
      await act(async () => {
        gridButton.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      const oldGridLink = findLink('Shoe accessible old');
      expect(oldGridLink).toBeDefined();
      act(() => oldGridLink.props.onAccessibilityAction({ nativeEvent: { actionName: 'openProductLink' } }));
      expect(openUrl).toHaveBeenCalledWith(oldProduct.url);
      await act(async () => {
        oldGridLink.props.onAccessibilityAction({ nativeEvent: { actionName: 'removeFromList' } });
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([oldProduct.id]);
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' }).length).toBeGreaterThan(0);
    } finally {
      openUrl.mockRestore();
      await act(async () => tree?.unmount());
      await AsyncStorage.removeItem('qeemat.watched.list-view.v1');
    }
  });

  it('keeps a failed watched-list Undo recoverable and restores NEW state on Retry', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('401', 'Shoe old', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const newProduct = watchedProduct('402', 'Shoe undo', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, newProduct.id],
      products: [oldProduct, newProduct],
      newProductIds: [newProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z',
      newAcknowledgedAt: undefined,
      ignoredProductIds: []
    });
    let tree: renderer.ReactTestRenderer | undefined;
    const restoreSpy = jest.spyOn(require('./src/data/watchedLinks'), 'restoreWatchedLinkProductWithRecovery')
      .mockRejectedValueOnce(new Error('storage unavailable'));
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === newProduct.id)!;
      await act(async () => {
        row.props.onDelete();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([newProduct.id]);
      expect(tree!.root.findAllByType(SwipeableProductRow).map((node) => node.props.productId)).not.toContain(newProduct.id);
      const undo = tree!.root.findAll((node) =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith('Undo removing') &&
        typeof node.props.onPress === 'function'
      )[0];
      await act(async () => {
        undo.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(restoreSpy).toHaveBeenCalledTimes(1);
      expect(textOf(tree!)).toContain("Couldn't restore. Tap Retry.");
      expect(tree!.root.findAllByType(SwipeableProductRow).map((node) => node.props.productId)).not.toContain(newProduct.id);
      const retry = tree!.root.findAll((node) =>
        node.props.accessibilityLabel === 'Retry restoring Shoe undo' && typeof node.props.onPress === 'function'
      )[0];
      expect(retry).toBeDefined();
      await act(async () => {
        retry.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(restoreSpy).toHaveBeenCalledTimes(2);
      const restoredLink = (await listWatchedLinks())[0];
      expect(restoredLink.ignoredProductIds).toEqual([]);
      expect(restoredLink.newProductIds).toEqual([newProduct.id]);
      expect(restoredLink.newDetectedAt).toBe('2026-12-16T10:00:00.000Z');
      expect(textOf(tree!)).toContain('Shoe undo');
      expect(textOf(tree!)).toContain('NEW');
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' })).toHaveLength(0);
    } finally {
      restoreSpy.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('rolls back a watched-list removal that finishes while an earlier Undo is in flight', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const firstProduct = watchedProduct('451', 'Shoe undo one', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const secondProduct = watchedProduct('452', 'Shoe undo two', { firstSeenAt: '2026-12-12T10:00:00.000Z' });
    const savedLink = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [firstProduct.id, secondProduct.id],
      products: [firstProduct, secondProduct],
      newProductIds: [],
      ignoredProductIds: []
    };
    await saveWatchedLink(savedLink);
    const watchedData = require('./src/data/watchedLinks');
    const originalIgnore = watchedData.ignoreWatchedLinkProduct;
    const originalRestore = watchedData.restoreWatchedLinkProductWithRecovery;
    let releaseIgnore!: () => void;
    const ignoreGate = new Promise<void>((resolve) => { releaseIgnore = resolve; });
    const ignoreSpy = jest.spyOn(watchedData, 'ignoreWatchedLinkProduct').mockImplementation(async (linkId, productId) => {
      if (productId === secondProduct.id) {
        await ignoreGate;
      }
      return originalIgnore(linkId as string, productId as string);
    });
    let releaseRestore!: () => void;
    const restoreGate = new Promise<void>((resolve) => { releaseRestore = resolve; });
    const restoreSpy = jest.spyOn(watchedData, 'restoreWatchedLinkProductWithRecovery').mockImplementation(async (linkId, recovery) => {
      const typedRecovery = recovery as { productId: string };
      if (typedRecovery.productId === firstProduct.id) {
        await restoreGate;
      }
      return originalRestore(linkId as string, typedRecovery);
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const firstRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === firstProduct.id)!;
      await act(async () => {
        firstRow.props.onDelete();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      const secondRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === secondProduct.id)!;
      await act(async () => {
        secondRow.props.onDelete();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(ignoreSpy).toHaveBeenCalledWith(added.link.id, secondProduct.id);
      const undoA = tree!.root.findAll((node) =>
        node.props.accessibilityLabel === 'Undo removing Shoe undo one' && typeof node.props.onPress === 'function'
      )[0];
      await act(async () => {
        undoA.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await act(async () => {
        releaseIgnore();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      // The second ignore was rolled back while A's restore is still pending.
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([firstProduct.id]);
      await act(async () => {
        releaseRestore();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      const finalLink = (await listWatchedLinks())[0];
      expect(finalLink.ignoredProductIds).toEqual([]);
      expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(2);
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' })).toHaveLength(0);
      expect(textOf(tree!)).not.toContain('Restore 1 removed product');
    } finally {
      ignoreSpy.mockRestore();
      restoreSpy.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('offers a persistent list/grid toggle and renders photo grid cards with track and overflow actions', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('501', 'Shoe old grid', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const newProduct = watchedProduct('502', 'Shoe new grid', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, newProduct.id],
      products: [oldProduct, newProduct],
      newProductIds: [newProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z',
      newAcknowledgedAt: undefined,
      ignoredProductIds: []
    });
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      expect(tree!.root.findAllByProps({ testID: 'watched-product-grid' })).toHaveLength(0);
      expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(2);

      const gridButton = tree!.root.findAll((node) => node.props.testID === 'watched-view-grid' && typeof node.props.onPress === 'function')[0];
      expect(gridButton).toBeDefined();
      await act(async () => {
        gridButton.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(await getWatchedListViewMode()).toBe('grid');
      expect(tree!.root.findAllByProps({ testID: 'watched-product-grid' }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(0);
      expect(tree!.root.findAllByProps({ testID: `watched-grid-card-${oldProduct.id}` }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByProps({ testID: `watched-grid-card-${newProduct.id}` }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByType(Image).some((node) => node.props.resizeMode === 'cover')).toBe(true);
      expect(textOf(tree!)).toContain('New since last check');
      expect(textOf(tree!)).toContain('Earlier products');
      expect(tree!.root.findAllByProps({ testID: 'watched-new-pill' }).length).toBeGreaterThan(0);
      const trackOld = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Track Shoe old grid as a product' && typeof node.props.onPress === 'function')[0];
      expect(trackOld).toBeDefined();
      act(() => trackOld.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'add', initialUrl: oldProduct.url, autoParse: true, returnTab: 'watchlist' });

      const oldCardLink = tree!.root.findAll((node) =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith('Shoe old grid') &&
        typeof node.props.onPress === 'function'
      )[0];
      expect(oldCardLink).toBeDefined();
      act(() => oldCardLink.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'watchedProduct', linkId: added.link.id, productId: oldProduct.id });

      const moreOld = tree!.root.findAll((node) => node.props.testID === `watched-more-${oldProduct.id}` && typeof node.props.onPress === 'function')[0];
      act(() => moreOld.props.onPress());
      expect(tree!.root.findAllByProps({ testID: 'watched-item-actions-sheet' }).length).toBeGreaterThan(0);
      const closeSheet = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Close actions' && typeof node.props.onPress === 'function')[0];
      act(() => closeSheet.props.onPress());
      await flush();

      const listButton = tree!.root.findAll((node) => node.props.testID === 'watched-view-list' && typeof node.props.onPress === 'function')[0];
      await act(async () => {
        listButton.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(2);
      expect(await getWatchedListViewMode()).toBe('list');

      // A saved grid preference is picked up on the next visit.
      await saveWatchedListViewMode('grid');
      await act(async () => tree?.unmount());
      tree = undefined;
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      expect(tree!.root.findAllByProps({ testID: 'watched-product-grid' }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(0);
    } finally {
      openUrl.mockRestore();
      await act(async () => tree?.unmount());
      await AsyncStorage.removeItem('qeemat.watched.list-view.v1');
    }
  });

  it('does not resurrect NEW state or keep a stale check notice when Undo follows a newer check', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('601', 'Shoe old snapshot', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const newProduct = watchedProduct('602', 'Shoe undo removed', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    const otherProduct = watchedProduct('603', 'Shoe other', { firstSeenAt: '2026-12-12T10:00:00.000Z' });
    const savedLink = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, newProduct.id, otherProduct.id],
      products: [oldProduct, newProduct, otherProduct],
      newProductIds: [newProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z',
      newAcknowledgedAt: undefined,
      ignoredProductIds: []
    };
    await saveWatchedLink(savedLink);
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === newProduct.id)!;
      await act(async () => {
        row.props.onDelete();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([newProduct.id]);

      // A newer successful snapshot no longer lists the removed product.
      const newerProduct = watchedProduct('604', 'Shoe arrived later', { firstSeenAt: '2026-12-17T10:00:00.000Z' });
      const newerLink = {
        ...savedLink,
        lastCheckedAt: '2026-12-17T10:00:00.000Z',
        lastSuccessAt: '2026-12-17T10:00:00.000Z',
        knownProductIds: [oldProduct.id, otherProduct.id, newerProduct.id],
        products: [oldProduct, otherProduct, newerProduct],
        newProductIds: [],
        newDetectedAt: undefined,
        newAcknowledgedAt: undefined,
        ignoredProductIds: [newProduct.id]
      };
      mockCheckWatchedLinkNow.mockImplementation(async () => {
        await saveWatchedLink(newerLink);
        return { ok: true, link: newerLink, products: newerLink.products, newProducts: [], firstCheck: false, notified: false };
      });
      const checkButton = tree!.root.findByProps({ label: 'Check now' });
      await act(async () => {
        await checkButton.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(textOf(tree!)).toContain('No new products. 3 products are currently listed.');

      const undo = tree!.root.findAll((node) =>
        node.props.accessibilityLabel === 'Undo removing Shoe undo removed' && typeof node.props.onPress === 'function'
      )[0];
      expect(undo).toBeDefined();
      await act(async () => {
        undo.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      const finalLink = (await listWatchedLinks())[0];
      expect(finalLink.ignoredProductIds).toEqual([]);
      expect(finalLink.newProductIds).toEqual([]);
      expect(finalLink.newDetectedAt).toBeUndefined();
      expect(finalLink.products.map((product) => product.id)).not.toContain(newProduct.id);
      expect(textOf(tree!)).not.toContain('No new products');
      expect(textOf(tree!)).toContain('This product is no longer in the latest snapshot.');
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' })).toHaveLength(0);
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('does not start a list check while a removal write is in flight', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const firstProduct = watchedProduct('611', 'Shoe first in flight', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const secondProduct = watchedProduct('612', 'Shoe removing slowly', { firstSeenAt: '2026-12-12T10:00:00.000Z' });
    const savedLink = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [firstProduct.id, secondProduct.id],
      products: [firstProduct, secondProduct],
      newProductIds: [],
      ignoredProductIds: []
    };
    await saveWatchedLink(savedLink);
    const watchedData = require('./src/data/watchedLinks');
    const originalIgnore = watchedData.ignoreWatchedLinkProduct;
    let releaseIgnore!: () => void;
    const ignoreGate = new Promise<void>((resolve) => { releaseIgnore = resolve; });
    const ignoreSpy = jest.spyOn(watchedData, 'ignoreWatchedLinkProduct').mockImplementation(async (linkId, productId) => {
      if (productId === secondProduct.id) {
        await ignoreGate;
      }
      return originalIgnore(linkId as string, productId as string);
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === secondProduct.id)!;
      await act(async () => {
        row.props.onDelete();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(ignoreSpy).toHaveBeenCalledWith(added.link.id, secondProduct.id);

      const checkButton = tree!.root.findByProps({ label: 'Check now' });
      await act(async () => {
        await checkButton.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(mockCheckWatchedLinkNow).not.toHaveBeenCalled();

      await act(async () => {
        releaseIgnore();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([secondProduct.id]);
      expect(mockCheckWatchedLinkNow).not.toHaveBeenCalled();

      mockCheckWatchedLinkNow.mockImplementation(async () => {
        const current = (await listWatchedLinks())[0];
        return { ok: true, link: current, products: current.products, newProducts: [], firstCheck: false, notified: false };
      });
      const checkButtonAfter = tree!.root.findByProps({ label: 'Check now' });
      await act(async () => {
        await checkButtonAfter.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledTimes(1);
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledWith(added.link.id);
    } finally {
      ignoreSpy.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('keeps a failed watched-list rollback recoverable and surfaces its Undo after the active Undo settles', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const firstProduct = watchedProduct('621', 'Shoe active undo', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const secondProduct = watchedProduct('622', 'Shoe pending undo', { firstSeenAt: '2026-12-12T10:00:00.000Z' });
    const savedLink = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [firstProduct.id, secondProduct.id],
      products: [firstProduct, secondProduct],
      newProductIds: [],
      ignoredProductIds: []
    };
    await saveWatchedLink(savedLink);
    const watchedData = require('./src/data/watchedLinks');
    const originalIgnore = watchedData.ignoreWatchedLinkProduct;
    const originalRestore = watchedData.restoreWatchedLinkProductWithRecovery;
    let releaseIgnore!: () => void;
    const ignoreGate = new Promise<void>((resolve) => { releaseIgnore = resolve; });
    const ignoreSpy = jest.spyOn(watchedData, 'ignoreWatchedLinkProduct').mockImplementation(async (linkId, productId) => {
      if (productId === secondProduct.id) {
        await ignoreGate;
      }
      return originalIgnore(linkId as string, productId as string);
    });
    let releaseRestore!: () => void;
    const restoreGate = new Promise<void>((resolve) => { releaseRestore = resolve; });
    let secondRestoreAttempts = 0;
    const restoreSpy = jest.spyOn(watchedData, 'restoreWatchedLinkProductWithRecovery').mockImplementation(async (linkId, recovery) => {
      const typedRecovery = recovery as { productId: string };
      if (typedRecovery.productId === firstProduct.id) {
        await restoreGate;
        return originalRestore(linkId as string, typedRecovery);
      }
      if (typedRecovery.productId === secondProduct.id) {
        secondRestoreAttempts += 1;
        if (secondRestoreAttempts === 1) {
          throw new Error('storage unavailable');
        }
      }
      return originalRestore(linkId as string, typedRecovery);
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      const firstRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === firstProduct.id)!;
      await act(async () => {
        firstRow.props.onDelete();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      const secondRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === secondProduct.id)!;
      await act(async () => {
        secondRow.props.onDelete();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      const undoA = tree!.root.findAll((node) =>
        node.props.accessibilityLabel === 'Undo removing Shoe active undo' && typeof node.props.onPress === 'function'
      )[0];
      await act(async () => {
        undoA.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await act(async () => {
        releaseIgnore();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(secondRestoreAttempts).toBe(1);
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([firstProduct.id, secondProduct.id]);

      await act(async () => {
        releaseRestore();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      const afterActiveUndo = (await listWatchedLinks())[0];
      expect(afterActiveUndo.ignoredProductIds).toEqual([secondProduct.id]);
      expect(tree!.root.findAllByType(SwipeableProductRow).map((node) => node.props.productId)).toEqual([firstProduct.id]);
      const undoB = tree!.root.findAll((node) =>
        node.props.accessibilityLabel === 'Undo removing Shoe pending undo' && typeof node.props.onPress === 'function'
      )[0];
      expect(undoB).toBeDefined();
      await act(async () => {
        undoB.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(secondRestoreAttempts).toBe(2);
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([]);
      expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(2);
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' })).toHaveLength(0);
    } finally {
      ignoreSpy.mockRestore();
      restoreSpy.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('keeps Undo recovery when Restore removed products only partially succeeds', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const firstProduct = watchedProduct('631', 'Shoe restore one', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const secondProduct = watchedProduct('632', 'Shoe restore two', { firstSeenAt: '2026-12-12T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [firstProduct.id, secondProduct.id],
      products: [firstProduct, secondProduct],
      newProductIds: [],
      ignoredProductIds: []
    });
    const watchedData = require('./src/data/watchedLinks');
    const originalRestoreAll = watchedData.restoreWatchedLinkProduct;
    let failFirst = true;
    const restoreAllSpy = jest.spyOn(watchedData, 'restoreWatchedLinkProduct').mockImplementation(async (linkId, productId) => {
      if (failFirst && productId === firstProduct.id) {
        failFirst = false;
        throw new Error('storage unavailable');
      }
      return originalRestoreAll(linkId as string, productId as string);
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await flush();
      for (const product of [firstProduct, secondProduct]) {
        const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === product.id)!;
        await act(async () => {
          row.props.onDelete();
          await new Promise<void>((resolve) => setImmediate(resolve));
        });
        await flush();
      }
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([firstProduct.id, secondProduct.id]);

      const restoreRow = tree!.root.findAll((node) => node.props.testID === 'watched-restore-removed' && typeof node.props.onPress === 'function')[0];
      await act(async () => {
        await restoreRow.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect(textOf(tree!)).toContain('Could not restore 1 removed product. Try again.');
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' }).length).toBeGreaterThan(0);
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([firstProduct.id]);
      expect(tree!.root.findAllByType(SwipeableProductRow).map((node) => node.props.productId)).toEqual([secondProduct.id]);
      expect(textOf(tree!)).toContain('Restore 1 removed product');

      const restoreRowAgain = tree!.root.findAll((node) => node.props.testID === 'watched-restore-removed' && typeof node.props.onPress === 'function')[0];
      await act(async () => {
        await restoreRowAgain.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await flush();
      expect((await listWatchedLinks())[0].ignoredProductIds).toEqual([]);
      expect(textOf(tree!)).toContain('Restored removed products to this list.');
      expect(tree!.root.findAllByProps({ testID: 'watched-list-undo-bar' })).toHaveLength(0);
      expect(tree!.root.findAllByType(SwipeableProductRow).map((node) => node.props.productId).sort()).toEqual([firstProduct.id, secondProduct.id].sort());
    } finally {
      restoreAllSpy.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('opens a watched product page from a row and shows snapshot, list-check history and opt-in Track', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const oldProduct = watchedProduct('701', 'Shoe page old', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    const newProduct = watchedProduct('702', 'Shoe page new', { firstSeenAt: '2026-12-16T10:00:00.000Z' });
    const savedLink = {
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [oldProduct.id, newProduct.id],
      products: [oldProduct, newProduct],
      newProductIds: [newProduct.id],
      newDetectedAt: '2026-12-16T10:00:00.000Z',
      ignoredProductIds: []
    };
    await saveWatchedLink(savedLink);
    await recordWatchedProductHistory(added.link.id, [oldProduct, newProduct], '2026-12-16T10:00:00.000Z');
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      const row = tree!.root.findAll((node) =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith('New: Shoe page new') &&
        typeof node.props.onPress === 'function'
      )[0];
      expect(row).toBeDefined();
      act(() => row.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'watchedProduct', linkId: added.link.id, productId: newProduct.id });
      expect(openUrl).not.toHaveBeenCalled();

      await act(async () => tree?.unmount());
      tree = undefined;
      navigate.mockClear();
      await act(async () => { tree = renderer.create(<WatchedProductDetailScreen linkId={added.link.id} productId={newProduct.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(tree!.root.findAllByProps({ testID: 'watched-product-screen' }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByProps({ testID: 'watched-new-pill' }).length).toBeGreaterThan(0);
      expect(textOf(tree!)).toContain('Shoe page new');
      expect(textOf(tree!)).toContain('Puma');
      expect(textOf(tree!)).toContain('Price from watched list');
      expect(textOf(tree!)).toContain('AED 159');
      expect(textOf(tree!)).toContain('From “');
      expect(textOf(tree!)).toContain('List checked');
      expect(textOf(tree!)).toContain('First seen');
      expect(textOf(tree!)).toContain('Recorded from a watched-list check');
      expect(textOf(tree!)).toContain('1 recorded price');
      expect(textOf(tree!)).toContain('Lowest price');
      expect(textOf(tree!)).toContain('Track price');
      expect(tree!.root.findAllByProps({ testID: 'watched-product-tracked-card' })).toHaveLength(0);
      const findProductImage = () => tree!.root.findAllByType(Image).find((node) => node.props.resizeMode === 'contain' && typeof node.props.onError === 'function');
      expect(findProductImage()).toBeDefined();
      act(() => findProductImage()!.props.onError());
      expect(findProductImage()).toBeUndefined();

      const trackButton = tree!.root.findAll((node) => node.props.label === 'Track price' && typeof node.props.onPress === 'function')[0];
      expect(trackButton).toBeDefined();
      act(() => trackButton.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'add', initialUrl: newProduct.url, autoParse: true, returnTab: 'watchlist' });
      navigate.mockClear();

      const openButtons = tree!.root.findAll((node) => node.props.label === 'Open in store' && typeof node.props.onPress === 'function');
      expect(openButtons.length).toBeGreaterThan(0);
      act(() => openButtons[0].props.onPress());
      expect(openUrl).toHaveBeenCalledWith(newProduct.url);

      const updatedNew = { ...newProduct, priceMinor: 14900, imageUrl: 'https://f.bflcdn.com/702-updated.jpg' };
      const updatedLink = {
        ...savedLink,
        lastCheckedAt: '2026-12-16T12:00:00.000Z',
        lastSuccessAt: '2026-12-16T12:00:00.000Z',
        products: [oldProduct, updatedNew],
        newProductIds: [],
        newDetectedAt: undefined,
        newAcknowledgedAt: undefined
      };
      mockCheckWatchedLinkNow.mockImplementation(async () => {
        await saveWatchedLink(updatedLink);
        await recordWatchedProductHistory(added.link.id, updatedLink.products, updatedLink.lastCheckedAt);
        return { ok: true, link: updatedLink, products: updatedLink.products, newProducts: [], firstCheck: false, notified: false };
      });
      const checkButton = tree!.root.findAll((node) => node.props.label === 'Check list now' && typeof node.props.onPress === 'function')[0];
      expect(checkButton).toBeDefined();
      await act(async () => {
        await checkButton.props.onPress();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      await settle();
      expect(mockCheckWatchedLinkNow).toHaveBeenCalledWith(added.link.id);
      expect(textOf(tree!)).toContain('No new products. 2 products are currently listed.');
      expect(textOf(tree!)).toContain('AED 149');
      expect(textOf(tree!)).toContain('lower');
      expect(textOf(tree!)).toContain('2 recorded prices');
      expect(tree!.root.findAllByProps({ testID: 'watched-new-pill' })).toHaveLength(0);
      // A successful check with a fresh image URL clears the old ImageOff fallback.
      expect(findProductImage()).toBeDefined();
      expect((await getWatchedProductHistory(added.link.id))[newProduct.id].map((point) => point.priceMinor)).toEqual([15900, 14900]);
    } finally {
      openUrl.mockRestore();
      await act(async () => tree?.unmount());
    }
  });

  it('shows tracked status with View tracked product when the watched product is already tracked', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const product = watchedProduct('711', 'Shoe tracked match', {
      url: 'https://www.brandsforless.com/en-ae/711/p/',
      firstSeenAt: '2026-12-10T10:00:00.000Z'
    });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [product.id],
      products: [product],
      newProductIds: []
    });
    const trackedId = await createTrackedProduct({
      sourceUrl: product.url,
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: {
        siteKey: 'brands_for_less',
        canonicalUrl: product.url,
        title: 'Shoe tracked match',
        priceMinor: 14900,
        currency: 'AED',
        availability: 'in_stock'
      }
    });
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedProductDetailScreen linkId={added.link.id} productId={product.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(tree!.root.findAllByProps({ testID: 'watched-product-tracked-card' }).length).toBeGreaterThan(0);
      expect(tree!.root.findAllByProps({ testID: 'watched-product-track-card' })).toHaveLength(0);
      expect(textOf(tree!)).toContain('Tracked individually');
      expect(textOf(tree!)).toContain('Tracked separately at');
      expect(textOf(tree!)).toContain('View tracked product');
      expect(textOf(tree!)).not.toContain('Track this product’s price');
      const viewButton = tree!.root.findAll((node) => node.props.label === 'View tracked product' && typeof node.props.onPress === 'function')[0];
      expect(viewButton).toBeDefined();
      act(() => viewButton.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'detail', id: trackedId });
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('shows a missing state when a watched product is hidden or no longer in the snapshot', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const product = watchedProduct('721', 'Shoe hidden product', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [product.id],
      products: [product],
      newProductIds: [],
      ignoredProductIds: [product.id]
    });
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedProductDetailScreen linkId={added.link.id} productId={product.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(tree!.root.findAllByProps({ testID: 'watched-product-missing' }).length).toBeGreaterThan(0);
      expect(textOf(tree!)).toContain('This product is no longer in the watched list');
      expect(textOf(tree!)).toContain('It is hidden from this list');
      await act(async () => tree?.unmount());
      tree = undefined;
      await act(async () => { tree = renderer.create(<WatchedProductDetailScreen linkId={added.link.id} productId="brands_for_less:missing" navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(tree!.root.findAllByProps({ testID: 'watched-product-missing' }).length).toBeGreaterThan(0);
      expect(textOf(tree!)).toContain('The latest list snapshot no longer includes it.');
      const backButton = tree!.root.findAll((node) => node.props.label === 'Back to watched list' && typeof node.props.onPress === 'function')[0];
      expect(backButton).toBeDefined();
      act(() => backButton.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'watchedList', id: added.link.id });
      await act(async () => tree?.unmount());
      tree = undefined;
      navigate.mockClear();
      await act(async () => { tree = renderer.create(<WatchedProductDetailScreen linkId="removed-list-id" productId={product.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(tree!.root.findAllByProps({ testID: 'watched-product-missing-list' }).length).toBeGreaterThan(0);
      expect(textOf(tree!)).toContain('This watched list no longer exists');
      const watchlistButton = tree!.root.findAll((node) => node.props.label === 'Back to Watchlist' && typeof node.props.onPress === 'function')[0];
      expect(watchlistButton).toBeDefined();
      act(() => watchlistButton.props.onPress());
      expect(navigate).toHaveBeenCalledWith({ name: 'tabs', tab: 'watchlist' });
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('shows the verified scan depth and truncation hint from the last check', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const product = watchedProduct('731', 'Shoe scanned page', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [product.id],
      products: [product],
      newProductIds: [],
      scanPages: 3,
      scanTruncated: true
    });
    const navigate = jest.fn();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={navigate} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(tree!.root.findAllByProps({ testID: 'watched-scan-info' }).length).toBeGreaterThan(0);
      expect(textOf(tree!)).toContain('Scanned 3 pages · more may be available');
      expect(textOf(tree!)).toContain('Qeemat scanned 3 pages on the last check; more products may be available. Scan depth is capped at 150 products.');
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('labels a failed attempt honestly and qualifies the last successful scan metadata', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const product = watchedProduct('741', 'Shoe failed attempt', { firstSeenAt: '2026-12-10T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T12:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      lastError: 'Could not read page 2 of this BFL listing. Try again later.',
      knownProductIds: [product.id],
      products: [product],
      newProductIds: [],
      scanPages: 3,
      scanTruncated: true
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(textOf(tree!)).toContain('Last attempt');
      expect(textOf(tree!)).not.toContain('Checked Just now');
      expect(textOf(tree!)).toContain('Last successful scan 3 pages · more may be available');
      expect(textOf(tree!)).toContain('The last successful scan read 3 pages; more products may be available. The latest check failed, so the previous snapshot is kept.');
      expect(textOf(tree!)).not.toContain('Qeemat scanned 3 pages on the last check');
      expect(textOf(tree!)).toContain('Last successful check:');
      await act(async () => tree?.unmount());
      tree = undefined;
      await act(async () => { tree = renderer.create(<WatchedProductDetailScreen linkId={added.link.id} productId={product.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(textOf(tree!)).toContain('Last attempt');
      expect(textOf(tree!)).toContain('Last successful check');
      expect(textOf(tree!)).not.toContain('List checked');
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('keeps watched-product insights and chart to the current currency after a currency switch', async () => {
    const added = await addWatchedLink(watchedUrl);
    if (!added.ok) { throw new Error(added.message); }
    const product = watchedProduct('751', 'Shoe currency switch', { priceMinor: 10000, currency: 'AED', firstSeenAt: '2026-12-10T10:00:00.000Z' });
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T12:00:00.000Z',
      lastSuccessAt: '2026-12-16T12:00:00.000Z',
      knownProductIds: [product.id],
      products: [product],
      newProductIds: []
    });
    await recordWatchedProductHistory(added.link.id, [product], '2026-12-16T10:00:00.000Z');
    await recordWatchedProductHistory(added.link.id, [{ ...product, currency: 'USD' }], '2026-12-16T12:00:00.000Z');
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedProductDetailScreen linkId={added.link.id} productId={product.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(textOf(tree!)).toContain('1 recorded price');
      expect(textOf(tree!)).toContain('AED 100');
      expect(textOf(tree!)).not.toContain('2 recorded prices');
      expect(textOf(tree!)).toContain('1 observation in another currency is kept separately and not mixed into these insights.');
    } finally {
      await act(async () => tree?.unmount());
    }
  });

  it('keeps first-page wording for a legacy search link whose source paginates other URL kinds', async () => {
    const added = await addWatchedLink('https://www.nike.ae/en/search?q=shoes');
    if (!added.ok) { throw new Error(added.message); }
    const product = { ...watchedProduct('761', 'Nike search shoe'), id: 'nike_uae:search-test', url: 'https://www.nike.ae/en/search-shoe/NK123456-001.html' };
    await saveWatchedLink({
      ...added.link,
      lastCheckedAt: '2026-12-16T10:00:00.000Z',
      lastSuccessAt: '2026-12-16T10:00:00.000Z',
      knownProductIds: [product.id],
      products: [product],
      newProductIds: []
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<WatchedListDetailScreen linkId={added.link.id} navigate={jest.fn()} />); await new Promise<void>((resolve) => setImmediate(resolve)); });
      await settle();
      expect(textOf(tree!)).toContain('is read from its first page only; Qeemat does not follow pagination for this link.');
      expect(textOf(tree!)).not.toContain('supports verified pagination');
    } finally {
      await act(async () => tree?.unmount());
    }
  });
});

describe('Watchlist product swipe and menu actions', () => {
  const flush = async (rounds = 3) => {
    for (let index = 0; index < rounds; index += 1) {
      await act(async () => { await new Promise<void>((resolve) => setImmediate(resolve)); });
    }
  };
  const textOf = (tree: renderer.ReactTestRenderer) =>
    tree.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
  let tree: renderer.ReactTestRenderer | undefined;

  async function seedProduct(title: string, priceMinor: number, slug: string): Promise<number> {
    return createTrackedProduct({
      sourceUrl: `https://www.noon.com/uae-en/example/${slug}/p/`,
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: {
        siteKey: 'noon',
        canonicalUrl: `https://www.noon.com/uae-en/example/${slug}/p/`,
        title,
        priceMinor,
        currency: 'AED',
        availability: 'in_stock'
      }
    });
  }

  beforeEach(async () => {
    await deleteAllLocalData();
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => { tree?.unmount(); });
      tree = undefined;
    }
    jest.restoreAllMocks();
  });

  it('rechecks one product from the overflow sheet, shows inline progress and updates in place', async () => {
    const firstId = await seedProduct('Example headphones', 19900, 'N77');
    const secondId = await seedProduct('Second headphones', 25000, 'N88');
    let releaseCheck!: () => void;
    const checkGate = new Promise<void>((resolve) => { releaseCheck = resolve; });
    const checkSpy = jest.spyOn(require('./src/domain/checker'), 'checkProductById').mockImplementation(async (productId) => {
      const id = Number(productId);
      await checkGate;
      const product = await getTrackedProduct(id);
      if (!product) { return; }
      await recordSuccessfulCheck(product, {
        siteKey: product.siteKey,
        canonicalUrl: product.canonicalUrl || product.url,
        title: product.title,
        priceMinor: 14900,
        currency: 'AED',
        availability: 'in_stock'
      }, 'manual_single');
    });

    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(2);

    const more = tree!.root.findAll((node) =>
      node.props.accessibilityLabel === 'More actions for Example headphones' && typeof node.props.onPress === 'function'
    )[0];
    expect(more).toBeDefined();
    await act(async () => { more.props.onPress(); });
    expect(tree!.root.findAllByProps({ testID: 'watchlist-item-actions-sheet' }).length).toBeGreaterThan(0);

    const recheck = tree!.root.findAllByProps({ testID: 'watchlist-action-recheck' })
      .find((node) => typeof node.props.onPress === 'function');
    expect(recheck).toBeDefined();
    await act(async () => {
      recheck!.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });

    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(checkSpy).toHaveBeenCalledWith(firstId);
    const checkingCard = tree!.root.findAllByProps({ testID: `product-card-${firstId}` })[0];
    expect(checkingCard.props.accessibilityState).toMatchObject({ busy: true });
    expect(textOf(tree!)).toContain('Checking price');
    const checkAll = tree!.root.findAll((node) => node.props.testID === 'watchlist-check-all' && typeof node.props.onPress === 'function')[0];
    expect(checkAll.props.disabled).toBe(true);

    await act(async () => {
      releaseCheck();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);

    expect(textOf(tree!)).toContain('AED 149');
    expect(textOf(tree!)).toContain('Second headphones');
    expect(textOf(tree!)).not.toContain('Checking price');
    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(checkSpy).not.toHaveBeenCalledWith(secondId);
    expect(tree!.root.findAllByProps({ testID: `product-card-${firstId}` })[0].props.accessibilityState.busy).toBe(false);
  }, 20000);

  it('removes a product via the swipe row action and restores it with Undo', async () => {
    const id = await seedProduct('Swipe remove product', 19900, 'N77');
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();

    const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === id)!;
    expect(row.props.disabled).toBe(false);
    await act(async () => {
      row.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);

    expect(await getTrackedProduct(id)).toBeUndefined();
    expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(0);
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' }).length).toBeGreaterThan(0);
    const undo = tree!.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string' &&
      node.props.accessibilityLabel.startsWith('Undo removing') &&
      typeof node.props.onPress === 'function'
    )[0];
    expect(undo).toBeDefined();

    await act(async () => {
      undo.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);

    expect(await getTrackedProduct(id)).toBeDefined();
    expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(1);
    expect(textOf(tree!)).toContain('Swipe remove product');
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' })).toHaveLength(0);
  }, 20000);

  it('keeps a failed Undo recoverable so Retry can restore the product', async () => {
    const id = await seedProduct('Retry product', 19900, 'N77');
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === id)!;
    await act(async () => {
      row.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(await getTrackedProduct(id)).toBeUndefined();
    const restoreSpy = jest.spyOn(require('./src/data/database'), 'restoreDeletedTrackedProduct')
      .mockRejectedValueOnce(new Error('storage unavailable'));

    const undo = tree!.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string' &&
      node.props.accessibilityLabel.startsWith('Undo removing') &&
      typeof node.props.onPress === 'function'
    )[0];
    await act(async () => {
      undo.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(4);
    expect(restoreSpy).toHaveBeenCalledTimes(1);
    expect(await getTrackedProduct(id)).toBeUndefined();
    expect(textOf(tree!)).toContain("Couldn't restore. Tap Retry.");
    const retry = tree!.root.findAll((node) =>
      node.props.accessibilityLabel === 'Retry restoring Retry product' && typeof node.props.onPress === 'function'
    )[0];
    expect(retry).toBeDefined();

    await act(async () => {
      retry.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(restoreSpy).toHaveBeenCalledTimes(2);
    expect(await getTrackedProduct(id)).toBeDefined();
    expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(1);
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' })).toHaveLength(0);
  }, 20000);

  it('clears a per-item check error on removal so Undo does not restore stale error text', async () => {
    const id = await seedProduct('Error product', 19900, 'N77');
    const checkSpy = jest.spyOn(require('./src/domain/checker'), 'checkProductById').mockRejectedValue(new Error('network down'));
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === id)!;
    await act(async () => {
      row.props.onRecheck();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(4);
    expect(checkSpy).toHaveBeenCalledWith(id);
    expect(textOf(tree!)).toContain("Couldn't check price. Try again.");

    const rowAfterError = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === id)!;
    await act(async () => {
      rowAfterError.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    const undo = tree!.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string' &&
      node.props.accessibilityLabel.startsWith('Undo removing') &&
      typeof node.props.onPress === 'function'
    )[0];
    await act(async () => {
      undo.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(textOf(tree!)).toContain('Error product');
    expect(textOf(tree!)).not.toContain("Couldn't check price. Try again.");
  }, 20000);

  it('blocks a new removal while an Undo is restoring so neither recovery is lost', async () => {
    const firstId = await seedProduct('First racing product', 19900, 'N77');
    const secondId = await seedProduct('Second racing product', 25000, 'N88');
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const firstRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === firstId)!;
    await act(async () => {
      firstRow.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);

    let releaseRestore!: () => void;
    const restoreGate = new Promise<void>((resolve) => { releaseRestore = resolve; });
    const databaseModule = require('./src/data/database');
    const originalRestore = databaseModule.restoreDeletedTrackedProduct;
    jest.spyOn(databaseModule, 'restoreDeletedTrackedProduct').mockImplementation(async (record) => {
      await restoreGate;
      return originalRestore(record as DeletedTrackedProduct);
    });
    const undo = tree!.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string' &&
      node.props.accessibilityLabel.startsWith('Undo removing') &&
      typeof node.props.onPress === 'function'
    )[0];
    await act(async () => {
      undo.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    const secondRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === secondId)!;
    await act(async () => {
      secondRow.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    expect(await getTrackedProduct(secondId)).toBeDefined();

    await act(async () => {
      releaseRestore();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(await getTrackedProduct(firstId)).toBeDefined();
    expect(await getTrackedProduct(secondId)).toBeDefined();
    expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(2);
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' })).toHaveLength(0);
  }, 20000);

  it('rolls back a removal that finishes while an earlier Undo is still in flight', async () => {
    const firstId = await seedProduct('Paused undo product', 19900, 'N77');
    const secondId = await seedProduct('Slow delete product', 25000, 'N88');
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const firstRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === firstId)!;
    await act(async () => {
      firstRow.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);

    const databaseModule = require('./src/data/database');
    const originalDelete = databaseModule.deleteTrackedProductWithRecovery;
    const originalRestore = databaseModule.restoreDeletedTrackedProduct;
    let releaseDelete!: () => void;
    const deleteGate = new Promise<void>((resolve) => { releaseDelete = resolve; });
    const deleteSpy = jest.spyOn(databaseModule, 'deleteTrackedProductWithRecovery').mockImplementationOnce(async (id) => {
      await deleteGate;
      return originalDelete(id);
    });
    let releaseRestore!: () => void;
    const restoreGate = new Promise<void>((resolve) => { releaseRestore = resolve; });
    jest.spyOn(databaseModule, 'restoreDeletedTrackedProduct').mockImplementation(async (record) => {
      const deleted = record as DeletedTrackedProduct;
      if (deleted.product.id === firstId) {
        await restoreGate;
      }
      return originalRestore(deleted);
    });

    const secondRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === secondId)!;
    await act(async () => {
      secondRow.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    expect(deleteSpy).toHaveBeenCalledWith(secondId);

    const undo = tree!.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string' &&
      node.props.accessibilityLabel.startsWith('Undo removing') &&
      typeof node.props.onPress === 'function'
    )[0];
    await act(async () => {
      undo.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    // Let the slow delete finish while Undo is still waiting to restore.
    await act(async () => {
      releaseDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(4);
    expect(await getTrackedProduct(secondId)).toBeDefined();
    expect(await getTrackedProduct(firstId)).toBeUndefined();
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' }).length).toBeGreaterThan(0);

    await act(async () => {
      releaseRestore();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(await getTrackedProduct(firstId)).toBeDefined();
    expect(await getTrackedProduct(secondId)).toBeDefined();
    expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(2);
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' })).toHaveLength(0);
  }, 20000);

  it('does not silently clear Undo when restore returns false without the exact product', async () => {
    const id = await seedProduct('Collision product', 19900, 'N77');
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const row = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === id)!;
    await act(async () => {
      row.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    jest.spyOn(require('./src/data/database'), 'restoreDeletedTrackedProduct').mockResolvedValue(false);
    const undo = tree!.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string' &&
      node.props.accessibilityLabel.startsWith('Undo removing') &&
      typeof node.props.onPress === 'function'
    )[0];
    await act(async () => {
      undo.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(await getTrackedProduct(id)).toBeUndefined();
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' }).length).toBeGreaterThan(0);
    expect(textOf(tree!)).toContain("Couldn't restore: that product ID is already in use.");
    expect(tree!.root.findAll((node) =>
      node.props.accessibilityLabel === 'Retry restoring Collision product' && typeof node.props.onPress === 'function'
    )[0]).toBeDefined();
  }, 20000);

  it('preserves an active Undo when another product removal fails', async () => {
    const firstId = await seedProduct('Undo kept product', 19900, 'N77');
    const secondId = await seedProduct('Failed remove product', 25000, 'N88');
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const firstRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === firstId)!;
    await act(async () => {
      firstRow.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(await getTrackedProduct(firstId)).toBeUndefined();
    const deleteSpy = jest.spyOn(require('./src/data/database'), 'deleteTrackedProductWithRecovery').mockRejectedValueOnce(new Error('storage full'));
    const secondRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === secondId)!;
    await act(async () => {
      secondRow.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(4);
    expect(deleteSpy).toHaveBeenCalledWith(secondId);
    expect(await getTrackedProduct(secondId)).toBeDefined();
    expect(await getTrackedProduct(firstId)).toBeUndefined();
    expect(textOf(tree!)).toContain('Could not remove the product. Try again.');
    const undo = tree!.root.findAll((node) =>
      node.props.accessibilityLabel === 'Undo removing Undo kept product' && typeof node.props.onPress === 'function'
    )[0];
    expect(undo).toBeDefined();
    await act(async () => {
      undo.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(await getTrackedProduct(firstId)).toBeDefined();
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' })).toHaveLength(0);
  }, 20000);

  it('retains a queued recovery when rolling back an overlapping removal fails, then offers its Undo', async () => {
    const firstId = await seedProduct('First undo queued', 19900, 'N77');
    const secondId = await seedProduct('Queued remove', 25000, 'N88');
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const firstRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === firstId)!;
    await act(async () => {
      firstRow.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);

    const databaseModule = require('./src/data/database');
    const originalDelete = databaseModule.deleteTrackedProductWithRecovery;
    const originalRestore = databaseModule.restoreDeletedTrackedProduct;
    let releaseDelete!: () => void;
    const deleteGate = new Promise<void>((resolve) => { releaseDelete = resolve; });
    jest.spyOn(databaseModule, 'deleteTrackedProductWithRecovery').mockImplementationOnce(async (id) => {
      await deleteGate;
      return originalDelete(id);
    });
    let releaseRestore!: () => void;
    const restoreGate = new Promise<void>((resolve) => { releaseRestore = resolve; });
    let secondRestoreAttempts = 0;
    jest.spyOn(databaseModule, 'restoreDeletedTrackedProduct').mockImplementation(async (record) => {
      const deleted = record as DeletedTrackedProduct;
      if (deleted.product.id === firstId) {
        await restoreGate;
        return originalRestore(deleted);
      }
      if (deleted.product.id === secondId) {
        secondRestoreAttempts += 1;
        if (secondRestoreAttempts === 1) {
          throw new Error('storage unavailable');
        }
      }
      return originalRestore(deleted);
    });

    const secondRow = tree!.root.findAllByType(SwipeableProductRow).find((node) => node.props.productId === secondId)!;
    await act(async () => {
      secondRow.props.onDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    const undoA = tree!.root.findAll((node) =>
      node.props.accessibilityLabel === 'Undo removing First undo queued' && typeof node.props.onPress === 'function'
    )[0];
    await act(async () => {
      undoA.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await act(async () => {
      releaseDelete();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(4);
    expect(await getTrackedProduct(secondId)).toBeUndefined();
    expect(secondRestoreAttempts).toBe(1);
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' }).length).toBeGreaterThan(0);

    await act(async () => {
      releaseRestore();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(await getTrackedProduct(firstId)).toBeDefined();
    expect(await getTrackedProduct(secondId)).toBeUndefined();
    const undoB = tree!.root.findAll((node) =>
      node.props.accessibilityLabel === 'Undo removing Queued remove' && typeof node.props.onPress === 'function'
    )[0];
    expect(undoB).toBeDefined();
    await act(async () => {
      undoB.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush(6);
    expect(await getTrackedProduct(secondId)).toBeDefined();
    expect(tree!.root.findAllByType(SwipeableProductRow)).toHaveLength(2);
    expect(tree!.root.findAllByProps({ testID: 'watchlist-undo-bar' })).toHaveLength(0);
    expect(secondRestoreAttempts).toBe(2);
  }, 20000);

  it('keeps long-press selection and disables swipe and overflow actions while selecting', async () => {
    const id = await seedProduct('Selection product', 19900, 'N77');
    await act(async () => {
      tree = renderer.create(<TabsScreen tab="watchlist" navigate={jest.fn()} />);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    const card = tree!.root.findAllByProps({ testID: `product-card-${id}` })[0];
    await act(async () => {
      card.props.onLongPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });

    expect(tree!.root.findAllByType(SwipeableProductRow)[0].props.disabled).toBe(true);
    expect(tree!.root.findAll((node) => node.props.accessibilityLabel === 'More actions for Selection product')).toHaveLength(0);
    expect(textOf(tree!)).toContain('1 selected');
    expect(card.props.onAccessibilityAction).toBeUndefined();
  });
});

describe('Detail layout spacing', () => {
  it('keeps a gap between the mobile detail sections and between the detail columns', async () => {
    mockGetTrackedAlternativesSnapshot.mockResolvedValue(undefined);
    mockGetProductWithSnapshots.mockResolvedValueOnce({
      product: {
        id: 53,
        url: 'https://www.noon.com/uae-en/example/N1/p/',
        canonicalUrl: 'https://www.noon.com/uae-en/example/N1/p/',
        siteKey: 'noon',
        title: 'Example phone',
        currency: 'AED',
        currentPriceMinor: 100000,
        alertMode: 'price_drop',
        checkPreference: 'daily',
        isActive: true,
        lastCheckedAt: '2026-12-16T10:00:00.000Z',
        lastAvailability: 'in_stock',
        createdAt: '2026-12-16T09:00:00.000Z',
        updatedAt: '2026-12-16T10:00:00.000Z'
      },
      snapshots: []
    });
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = renderer.create(<DetailScreen productId={53} navigate={jest.fn()} />); });
      const primary = tree!.root.findAllByProps({ testID: 'detail-primary-column' })[0];
      const side = tree!.root.findAllByProps({ testID: 'detail-side-column' })[0];
      expect(StyleSheet.flatten(primary.props.style).gap).toBe(16);
      expect(StyleSheet.flatten(side.props.style).gap).toBe(16);
    } finally {
      await act(async () => tree?.unmount());
    }
  });
});
