import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ProductSearchResult } from '../domain/discoverySearchCatalog';

const CACHE_KEY = 'qeemat.discovery.search.v1';
export const SEARCH_SOURCE_KEY = 'qeemat.discovery.search.sources.v1';
export const MAX_SAVED_SEARCH_SOURCES = 48;
let writes: Promise<unknown> = Promise.resolve();
type SearchCache = Record<string, ProductSearchResult>;
export type SavedSearchSource = { query: string; sourceId: string };

async function read(): Promise<SearchCache> {
  try {
    const value = JSON.parse(await AsyncStorage.getItem(CACHE_KEY) ?? '{}');
    return value && !Array.isArray(value) && typeof value === 'object' ? value : {};
  } catch { return {}; }
}

async function readProductSearchCache(query: string): Promise<ProductSearchResult | undefined> {
  const entry = (await read())[query.toLowerCase()];
  return entry?.query && Array.isArray(entry.sources) && Array.isArray(entry.products) ? entry : undefined;
}

/** Wait for queued writes before reading so callers never merge against a stale cache. */
export function getProductSearchCache(query: string): Promise<ProductSearchResult | undefined> {
  return writes.then(() => readProductSearchCache(query)).catch(() => undefined);
}

async function readSavedSourceRegistry(): Promise<SavedSearchSource[]> {
  let stored: SavedSearchSource[] = [];
  try {
    const value = JSON.parse(await AsyncStorage.getItem(SEARCH_SOURCE_KEY) ?? '[]');
    if (Array.isArray(value)) { stored = value.filter((item) => typeof item?.query === 'string' && typeof item?.sourceId === 'string'); }
  } catch { /* Fall back to current cached searches. */ }
  return stored;
}

export async function listSavedSearchSources(): Promise<SavedSearchSource[]> {
  await writes;
  const cache = await read();
  const cachedQueries = new Set(Object.keys(cache));
  // Registry entries for cancelled or evicted queries cannot be refreshed
  // productively and must not consume the background search budget.
  const stored = (await readSavedSourceRegistry()).filter((item) => cachedQueries.has(item.query.toLowerCase()));
  const cached = Object.values(cache).flatMap((entry) => typeof entry?.query === 'string' && Array.isArray(entry.sources)
    ? entry.sources.filter((source) => source?.request?.id && source.products?.length).map((source) => ({ query: entry.query, sourceId: source.request.id })) : []);
  return [...new Map([...stored, ...cached].map((item) => [JSON.stringify([item.query.toLowerCase(), item.sourceId]), item])).values()];
}

export function rememberSearchSource(query: string, sourceId: string): Promise<unknown> {
  const write = writes.then(async () => {
    const sources = await readSavedSourceRegistry();
    const key = JSON.stringify([query.toLowerCase(), sourceId]);
    const existingIndex = sources.findIndex((item) => JSON.stringify([item.query.toLowerCase(), item.sourceId]) === key);
    if (existingIndex >= 0) {
      const [existing] = sources.splice(existingIndex, 1);
      sources.push(existing);
    } else {
      sources.push({ query, sourceId });
    }
    await AsyncStorage.setItem(SEARCH_SOURCE_KEY, JSON.stringify(sources.slice(-MAX_SAVED_SEARCH_SOURCES)));
  });
  writes = write.catch(() => undefined);
  return write;
}

export function updateProductSearchCache(query: string, update: (current: ProductSearchResult) => ProductSearchResult): Promise<unknown> {
  const write = writes.then(async () => {
    const cache = await read();
    const current = cache[query.toLowerCase()];
    if (current && Array.isArray(current.sources) && Array.isArray(current.products)) {
      cache[query.toLowerCase()] = update(current);
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    }
  });
  writes = write.catch(() => undefined);
  return write;
}

export function saveProductSearchCache(result: ProductSearchResult): Promise<unknown> {
  const write = writes.then(async () => {
    const cache = await read();
    delete cache[result.query.toLowerCase()];
    const entries = Object.entries(cache).slice(-7);
    entries.push([result.query.toLowerCase(), result]);
    const kept = Object.fromEntries(entries);
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(kept));
    // Only searches still present in the 8-query cache can be refreshed productively.
    const keptQueries = new Set(Object.keys(kept));
    const sources = await readSavedSourceRegistry();
    const pruned = sources
      .filter((item) => keptQueries.has(item.query.toLowerCase()))
      .slice(-MAX_SAVED_SEARCH_SOURCES);
    if (pruned.length !== sources.length || pruned.some((item, index) => item.query !== sources[index]?.query || item.sourceId !== sources[index]?.sourceId)) {
      await AsyncStorage.setItem(SEARCH_SOURCE_KEY, JSON.stringify(pruned));
    }
  });
  writes = write.catch(() => undefined);
  return write;
}
