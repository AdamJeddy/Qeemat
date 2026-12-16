jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DISCOVERY_BACKGROUND_STATUS_KEY,
  DISCOVERY_WATCH_KEY,
  clearDiscoveryBackgroundStatus,
  clearDiscoveryWatch,
  getDiscoveryBackgroundRun,
  getDiscoveryWatch,
  recordDefaultExploreSources,
  recordSeenExploreSources,
  saveDiscoveryBackgroundRun
} from '../discoveryWatch';
import { clearDiscoveryData } from '../discovery';

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('persists the default Explore source set and seen collection/search sources for background priority', async () => {
  await recordDefaultExploreSources(['collection-b', 'collection-a', 'collection-a']);
  await recordSeenExploreSources({
    collectionIds: ['seen-collection', 'seen-collection'],
    searchSources: [{ query: 'Running Shoes', sourceId: 'search-nike_uae' }]
  });
  await recordSeenExploreSources({
    collectionIds: ['newer-seen'],
    searchSources: [{ query: 'running shoes', sourceId: 'search-nike_uae' }, { query: 'bags', sourceId: 'search-noon' }]
  });

  const watch = await getDiscoveryWatch();
  expect(watch.defaultCollectionIds).toEqual(['collection-b', 'collection-a']);
  expect(watch.seenCollectionSources.map((source) => source.id)).toEqual(['newer-seen', 'seen-collection']);
  expect(watch.seenSearchSources.map((source) => `${source.query.toLowerCase()}:${source.sourceId}`))
    .toEqual(['running shoes:search-nike_uae', 'bags:search-noon']);
});

test('caps watch lists to a bounded number of recent sources', async () => {
  await recordSeenExploreSources({ collectionIds: Array.from({ length: 80 }, (_, index) => `old-collection-${index}`) });
  await recordSeenExploreSources({ collectionIds: ['new-collection-0', 'new-collection-1'] });
  await recordSeenExploreSources({ searchSources: Array.from({ length: 40 }, (_, index) => ({ query: `old-query-${index}`, sourceId: 'search-noon' })) });
  await recordSeenExploreSources({ searchSources: [{ query: 'new-query', sourceId: 'search-noon' }] });
  const watch = await getDiscoveryWatch();
  expect(watch.seenCollectionSources).toHaveLength(80);
  expect(watch.seenSearchSources).toHaveLength(40);
  expect(watch.seenCollectionSources.slice(0, 2).map((source) => source.id)).toEqual(['new-collection-0', 'new-collection-1']);
  expect(watch.seenCollectionSources[79].id).toBe('old-collection-77');
  expect(watch.seenSearchSources[0].query).toBe('new-query');
  expect(watch.seenSearchSources[39].query).toBe('old-query-38');
});

test('stores and clears the diagnostic background run status', async () => {
  await saveDiscoveryBackgroundRun({
    lastStartedAt: '2026-12-01T10:00:00.000Z',
    lastCompletedAt: '2026-12-01T10:01:00.000Z',
    stopReason: 'budget',
    attemptedKeys: ['["collection","a"]'],
    failedCount: 0,
    skippedSourceCount: 2
  });

  expect(await getDiscoveryBackgroundRun()).toEqual({
    version: 1,
    lastStartedAt: '2026-12-01T10:00:00.000Z',
    lastCompletedAt: '2026-12-01T10:01:00.000Z',
    stopReason: 'budget',
    attemptedKeys: ['["collection","a"]'],
    failedCount: 0,
    skippedSourceCount: 2
  });

  await clearDiscoveryBackgroundStatus();
  expect(await getDiscoveryBackgroundRun()).toBeUndefined();
});

test('clearing discovery data removes the saved watch and background status', async () => {
  await recordDefaultExploreSources(['collection-a']);
  await recordSeenExploreSources({ collectionIds: ['collection-a'] });
  await saveDiscoveryBackgroundRun({
    lastStartedAt: '2026-12-01T10:00:00.000Z',
    lastCompletedAt: '2026-12-01T10:01:00.000Z',
    stopReason: 'no-work',
    attemptedKeys: [],
    failedCount: 0,
    skippedSourceCount: 0
  });

  await clearDiscoveryData();

  expect(await AsyncStorage.getItem(DISCOVERY_WATCH_KEY)).toBeNull();
  expect(await AsyncStorage.getItem(DISCOVERY_BACKGROUND_STATUS_KEY)).toBeNull();
  expect(await getDiscoveryWatch()).toEqual({
    version: 1,
    defaultCollectionIds: [],
    seenCollectionSources: [],
    seenSearchSources: []
  });
  await clearDiscoveryWatch();
});
