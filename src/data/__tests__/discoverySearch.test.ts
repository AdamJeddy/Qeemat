jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  listSavedSearchSources,
  MAX_SAVED_SEARCH_SOURCES,
  rememberSearchSource,
  saveProductSearchCache
} from '../discoverySearch';

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('prunes saved search sources when their query falls out of the eight-query cache', async () => {
  for (let index = 0; index < 9; index++) {
    const query = `query-${index}`;
    await rememberSearchSource(query, 'search-noon');
    await saveProductSearchCache({ query, products: [], sources: [] });
  }
  const saved = await listSavedSearchSources();
  expect(saved.map((source) => source.query).sort()).toEqual(
    Array.from({ length: 8 }, (_, index) => `query-${index + 1}`).sort()
  );
  expect(saved).not.toContainEqual(expect.objectContaining({ query: 'query-0' }));
});

test('caps remembered saved search sources to the most recent entries', async () => {
  for (let index = 0; index < MAX_SAVED_SEARCH_SOURCES + 12; index++) {
    await rememberSearchSource('shoes', `search-source-${index}`);
  }
  await saveProductSearchCache({ query: 'shoes', products: [], sources: [] });
  const saved = await listSavedSearchSources();
  expect(saved).toHaveLength(MAX_SAVED_SEARCH_SOURCES);
  expect(saved).toContainEqual({ query: 'shoes', sourceId: `search-source-${MAX_SAVED_SEARCH_SOURCES + 11}` });
  expect(saved).not.toContainEqual({ query: 'shoes', sourceId: 'search-source-0' });
});

test('does not expose remembered sources for cancelled or uncached queries', async () => {
  await rememberSearchSource('ghost query', 'search-ghost');
  await rememberSearchSource('shoes', 'search-shoes');
  expect(await listSavedSearchSources()).toEqual([]);

  await saveProductSearchCache({
    query: 'shoes',
    products: [],
    sources: [{ request: searchRequest('search-shoes'), status: 'ready', products: [] }]
  });
  expect((await listSavedSearchSources()).map((source) => `${source.query}:${source.sourceId}`)).toEqual(['shoes:search-shoes']);
});

const searchRequest = (id: string) => ({
  id, siteKey: 'noon' as const, label: 'Product search', category: 'general' as const,
  provider: 'html' as const, url: `https://www.noon.com/uae-en/search/?q=${id}`
});
