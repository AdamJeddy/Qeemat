import React from 'react';
import renderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../../domain/webViewFetcher', () => ({ fetchPageHtmlViaWebView: jest.fn().mockResolvedValue(null) }));

import AsyncStorage from '@react-native-async-storage/async-storage';

import { OtherStoresSection } from '../OtherStoresSection';
import { AppText } from '../AppText';
import { getTrackedAlternativesSnapshot, TRACKED_ALTERNATIVES_CACHE_KEY } from '../../data/trackedAlternativesCache';
import { DISCOVERY_HISTORY_PREFIX } from '../../data/discoveryHistory';
import type { TrackedProduct } from '../../domain/types';

const SHARED_SEARCH_CACHE_KEY = 'qeemat.discovery.search.v1';
const SAVED_SOURCES_KEY = 'qeemat.discovery.search.sources.v1';
const OBSERVED_AT = '2026-12-14T08:00:00.000Z';

const product: TrackedProduct = {
  id: 1,
  url: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
  canonicalUrl: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
  siteKey: 'noon',
  title: 'Nike Air Zoom Pegasus 41 Running Shoes',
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
  updatedAt: OBSERVED_AT
};

const searchBody = `<script type="application/ld+json">${JSON.stringify({
  '@type': 'Product',
  name: 'Nike Air Zoom Pegasus 41 Running Shoes',
  url: '/shoe.html',
  offers: { price: 379, availability: 'https://schema.org/InStock' }
})}</script>`;

async function flush(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 4; index++) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  });
}

describe('OtherStoresSection storage isolation', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('uses a dedicated cache and never writes the shared Explore cache or background saved sources', async () => {
    const sharedCache = JSON.stringify({ other: { query: 'other', products: [], sources: [] } });
    const savedSources = JSON.stringify([{ query: 'other', sourceId: 'search-noon' }]);
    await AsyncStorage.setItem(SHARED_SEARCH_CACHE_KEY, sharedCache);
    await AsyncStorage.setItem(SAVED_SOURCES_KEY, savedSources);

    const fetchMock = jest.fn(async (_url: string, _options?: unknown) => ({
      ok: true,
      json: async () => ({}),
      text: async () => searchBody
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <OtherStoresSection product={product} onOpenOffer={jest.fn()} onTrackOffer={jest.fn()} />
      );
      await Promise.resolve();
    });
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();

    const check = tree!.root.findAll((node) => node.props.label === 'Check other stores' && typeof node.props.onPress === 'function')[0];
    expect(check).toBeDefined();
    await act(async () => {
      check.props.onPress();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
    await flush();
    await flush();

    // The search ran against the other stores only.
    expect(fetchMock).toHaveBeenCalledTimes(26);
    expect(fetchMock.mock.calls.every(([url]) => {
      const host = /^https?:\/\/([^/?#]+)/i.exec(String(url))?.[1]?.toLowerCase() ?? '';
      return host !== 'noon.com' && host !== 'www.noon.com';
    })).toBe(true);

    // Shared Explore state and background saved sources are untouched.
    expect(await AsyncStorage.getItem(SHARED_SEARCH_CACHE_KEY)).toBe(sharedCache);
    expect(await AsyncStorage.getItem(SAVED_SOURCES_KEY)).toBe(savedSources);
    const keys = await AsyncStorage.getAllKeys();
    expect(keys.some((key) => key.startsWith(DISCOVERY_HISTORY_PREFIX))).toBe(false);
    expect(keys).toContain(TRACKED_ALTERNATIVES_CACHE_KEY);

    const snapshot = await getTrackedAlternativesSnapshot(product.id);
    expect(snapshot).toBeDefined();
    expect(snapshot!.query).toBe('Nike air zoom pegasus 41');
    expect(snapshot!.candidates.length).toBeGreaterThan(0);
    expect(snapshot!.coverage.checkedStores).toBeGreaterThan(0);
    expect(snapshot!.coverage.unavailableStores).toContain('zara_uae');

    const text = tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
    expect(text).toContain('Also available at other places');
    expect(text).toContain('Your tracked price at Noon');
    expect(text).toContain('AED 40 cheaper at');
    await act(async () => tree!.unmount());
  }, 20000);
});
