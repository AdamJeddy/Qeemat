import { getProductSearchCache, rememberSearchSource, saveProductSearchCache, updateProductSearchCache } from '../data/discoverySearch';
import { buildSearchRequests, normalizeSearchQuery, parseSearchPage, rankSearchMatches, SearchPage, SearchRequest } from './discoverySearch';
import { DiscoveryFetcher, fetchDiscoveryHtmlViaWebView, mergeDiscoveryProducts } from './discoveryCatalog';
import type { DiscoveryProduct } from './types';
import { recordDiscoveryObservations } from '../data/discoveryHistory';

export type SearchSourceResult = {
  request: SearchRequest;
  status: 'loading' | 'ready' | 'empty' | 'unavailable';
  products: DiscoveryProduct[];
  observedAt?: string;
  nextUrl?: string;
  /** Number of pages loaded for this source so background refreshes can preserve pagination. */
  pagesLoaded?: number;
};
export type ProductSearchResult = { query: string; products: DiscoveryProduct[]; sources: SearchSourceResult[]; historyUnavailable?: boolean };
export const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
type SearchOptions = {
  requests?: SearchRequest[];
  fetcher?: DiscoveryFetcher;
  force?: boolean;
  loadMore?: boolean;
  /** Refresh page one while retaining already-loaded later pages and display state. */
  revalidate?: boolean;
  previous?: ProductSearchResult;
  isCancelled?: () => boolean;
  onUpdate?: (result: ProductSearchResult) => void;
};

function isNewerSearchSource(
  candidate: SearchSourceResult | undefined,
  current: SearchSourceResult | undefined
): candidate is SearchSourceResult {
  if (!candidate) { return false; }
  if (!current) { return true; }
  const candidateTime = candidate.observedAt ? Date.parse(candidate.observedAt) : 0;
  const currentTime = current.observedAt ? Date.parse(current.observedAt) : 0;
  return candidateTime > currentTime;
}

/**
 * A background refresh can update the persisted query cache while Explore is
 * hidden. Merge those newer page-one observations into the mounted result
 * (preserving its loaded later pages and continuation cursor) before a return
 * revalidation can overwrite them with the older mounted copy.
 */
function reconcileSearchRevalidation(
  previous: ProductSearchResult,
  stored: ProductSearchResult | undefined
): ProductSearchResult {
  if (!stored) { return previous; }
  const sources = previous.sources.map((previousSource) => {
    const storedSource = stored.sources.find((entry) => entry.request.id === previousSource.request.id);
    if (!isNewerSearchSource(storedSource, previousSource)) { return previousSource; }
    const pagesLoaded = Math.max(storedSource.pagesLoaded ?? 0, previousSource.pagesLoaded ?? 0);
    const nextUrl = previousSource.nextUrl ?? storedSource.nextUrl;
    return {
      ...previousSource,
      products: mergeDiscoveryProducts([...storedSource.products, ...previousSource.products]),
      observedAt: storedSource.observedAt ?? previousSource.observedAt,
      ...(nextUrl ? { nextUrl } : {}),
      ...(pagesLoaded > 0 ? { pagesLoaded } : {}),
      status: storedSource.status
    };
  });
  return {
    ...previous,
    sources,
    products: rankSearchMatches(mergeDiscoveryProducts(sources.flatMap((source) => source.products)), previous.query)
  };
}

export async function loadProductSearch(input: string, options: SearchOptions = {}): Promise<ProductSearchResult> {
  const query = normalizeSearchQuery(input);
  const previous = options.previous?.query.toLowerCase() === query.toLowerCase() ? options.previous : undefined;
  // A revalidation must fetch the same source set that is already displayed,
  // not every search request in the registry.
  const requests = options.requests ?? (options.revalidate && previous ? previous.sources.map((source) => source.request) : buildSearchRequests(query));
  const cache = options.revalidate && previous
    ? reconcileSearchRevalidation(previous, await getProductSearchCache(query))
    : previous ?? await getProductSearchCache(query);
  const entries: SearchSourceResult[] = requests.map((request) => {
    const saved = cache?.sources.find((entry) => entry.request.id === request.id);
    return { ...saved, request, products: saved?.products ?? [], status: 'loading' };
  });
  // A continuation retains the exact request set and per-source cursor.
  if (options.loadMore && previous) { entries.splice(0, entries.length, ...previous.sources.map((entry) => ({ ...entry, status: entry.nextUrl ? 'loading' as const : entry.status }))); }
  let historyUnavailable = false;
  const snapshot = (): ProductSearchResult => ({ query, sources: entries.map((entry) => ({ ...entry })), products: rankSearchMatches(mergeDiscoveryProducts(entries.flatMap((entry) => entry.products)), query), ...(historyUnavailable ? { historyUnavailable: true } : {}) });
  const publish = () => { if (!options.isCancelled?.()) { options.onUpdate?.(snapshot()); } };
  const browserFallbacks: { entry: SearchSourceResult; request: SearchRequest; observedAt: string }[] = [];
  async function finish(entry: SearchSourceResult, page: SearchPage | undefined, observedAt: string) {
    if (page) {
      if (entry.products.length && !options.loadMore) { await recordDiscoveryObservations(entry.products).catch(() => { historyUnavailable = true; }); }
      if (options.isCancelled?.()) { return; }
      const observed = page.observedProducts ?? page.products;
      const recorded = await recordDiscoveryObservations(observed).catch(() => { historyUnavailable = true; return observed; });
      if (observed.length) { await rememberSearchSource(query, entry.request.id).catch(() => { historyUnavailable = true; }); }
      const pageProducts = page.observedProducts ? rankSearchMatches(recorded, query) : recorded;
      if (options.isCancelled?.()) { return; }
      // A background/foreground revalidation only fetches page one. Retain
      // already-loaded later pages and their continuation cursor so the
      // refresh cannot silently discard pagination.
      const preserveLaterPages = options.revalidate === true && (entry.pagesLoaded !== undefined ? entry.pagesLoaded > 1 : Boolean(entry.nextUrl));
      const merged = options.loadMore || preserveLaterPages
        ? mergeDiscoveryProducts([...entry.products, ...pageProducts])
        : pageProducts;
      if (options.loadMore) {
        entry.pagesLoaded = (entry.pagesLoaded ?? 1) + 1;
        entry.nextUrl = page.nextUrl;
      } else if (options.revalidate) {
        entry.pagesLoaded = entry.pagesLoaded ?? (preserveLaterPages ? undefined : 1);
        if (!preserveLaterPages) { entry.nextUrl = page.nextUrl; }
      } else {
        entry.pagesLoaded = 1;
        entry.nextUrl = page.nextUrl;
      }
      entry.products = merged;
      entry.observedAt = observedAt;
      entry.status = entry.products.length ? 'ready' : 'empty';
    } else { entry.status = 'unavailable'; }
    publish();
  }
  publish();
  let index = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (index < entries.length && !options.isCancelled?.()) {
      const entry = entries[index++];
      if (options.loadMore && !entry.nextUrl) { continue; }
      if (!options.force && !options.loadMore && entry.observedAt && Date.now() - Date.parse(entry.observedAt) < SEARCH_CACHE_TTL_MS && cache?.sources.find((saved) => saved.request.id === entry.request.id)?.status !== 'unavailable') {
        entry.status = entry.products.length ? 'ready' : 'empty'; publish(); continue;
      }
      const request = options.loadMore ? { ...entry.request, url: entry.nextUrl! } : entry.request;
      const observedAt = new Date().toISOString();
      const page = await fetchSearchPage(request, query, observedAt, options.fetcher ?? fetch, options.isCancelled);
      if (options.isCancelled?.()) { return; }
      if (!page && request.provider === 'html') { browserFallbacks.push({ entry, request, observedAt }); }
      else { await finish(entry, page, observedAt); }
    }
  }));
  // Slow browser challenges must not occupy HTTP workers and delay other stores.
  for (const fallback of browserFallbacks) {
    if (options.isCancelled?.()) { break; }
    const body = await fetchDiscoveryHtmlViaWebView(fallback.request.url, options.isCancelled);
    if (options.isCancelled?.()) { break; }
    await finish(fallback.entry, body ? parseSearchPage(body, fallback.request, query, fallback.observedAt) : undefined, fallback.observedAt);
  }
  const result = snapshot();
  if (!options.isCancelled?.()) { await saveProductSearchCache(result); }
  return result;
}

export type RefreshSearchOutcome = 'ok' | 'failed' | 'cancelled';

/**
 * Revisit one previously productive search source without replacing other
 * cached stores or any later pages already loaded for that source. The merge
 * is computed from the current cache entry inside the serialized write queue,
 * so a concurrent foreground pagination save is never overwritten by a stale
 * pre-fetch snapshot.
 */
export async function refreshSavedSearchSource(
  query: string,
  sourceId: string,
  fetcher: DiscoveryFetcher = fetch,
  isCancelled?: () => boolean
): Promise<RefreshSearchOutcome> {
  if (isCancelled?.()) { return 'cancelled'; }
  const request = buildSearchRequests(query).find((item) => item.id === sourceId);
  if (!request) { return 'failed'; }
  const saved = await getProductSearchCache(query);
  if (isCancelled?.()) { return 'cancelled'; }
  const old = saved?.sources.find((source) => source.request.id === sourceId);
  // An evicted query (or a source no longer in its cache) has nowhere to store
  // the refreshed page, so fetching it would only append unproductive observations.
  if (!saved || !old) {
    console.info('[Discovery refresh] Skipping uncached search source');
    return 'failed';
  }
  const observedAt = new Date().toISOString();
  let page = await fetchSearchPage(request, query, observedAt, fetcher, isCancelled);
  if (isCancelled?.()) { return 'cancelled'; }
  if (!page && request.provider === 'html') {
    if (isCancelled?.()) { return 'cancelled'; }
    const html = await fetchDiscoveryHtmlViaWebView(request.url, isCancelled);
    if (isCancelled?.()) { return 'cancelled'; }
    page = html ? parseSearchPage(html, request, query, observedAt) : undefined;
  }
  if (!page) { return 'failed'; }
  console.info('[Discovery refresh] Search listing received');
  if (old?.products.length) { await recordDiscoveryObservations(old.products); }
  console.info('[Discovery refresh] Saving search observations');
  const observed = await recordDiscoveryObservations(page.observedProducts ?? page.products);
  const firstPageProducts = page.observedProducts ? rankSearchMatches(observed, query) : observed;
  if (isCancelled?.()) { return 'cancelled'; }
  let outcome: RefreshSearchOutcome = 'failed';
  await updateProductSearchCache(query, (current) => {
    const existing = current.sources.find((source) => source.request.id === sourceId);
    if (!existing) { return current; }
    if (existing.observedAt && existing.observedAt > observedAt) {
      // A foreground load saved newer data while this refresh was in flight.
      outcome = 'ok';
      return current;
    }
    // Derive pagination from the current entry (not the pre-fetch snapshot):
    // a foreground page-2 save can land while the background fetch is running.
    // Legacy cache entries without pagesLoaded fall back to a next-page cursor.
    const hadMorePages = existing.pagesLoaded !== undefined ? existing.pagesLoaded > 1 : Boolean(existing.nextUrl);
    const products = hadMorePages ? mergeDiscoveryProducts([...existing.products, ...firstPageProducts]) : firstPageProducts;
    const nextUrl = hadMorePages ? existing.nextUrl : page.nextUrl;
    const pagesLoaded = existing.pagesLoaded ?? (hadMorePages ? undefined : 1);
    const sources = current.sources.map((source) => source.request.id === sourceId
      ? {
          ...source, request, products, observedAt, nextUrl,
          ...(pagesLoaded !== undefined ? { pagesLoaded } : {}),
          status: products.length ? 'ready' as const : 'empty' as const
        } : source);
    outcome = 'ok';
    return { ...current, sources, products: rankSearchMatches(mergeDiscoveryProducts(sources.flatMap((source) => source.products)), query) };
  });
  return outcome;
}

async function fetchSearchPage(request: SearchRequest, query: string, observedAt: string, fetcher: DiscoveryFetcher, isCancelled?: () => boolean) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetcher(request.url, { signal: controller.signal, headers: { Accept: request.provider === 'woocommerce' ? 'application/json' : 'text/html', 'Accept-Language': 'en-AE,en;q=0.9' } });
    if (isCancelled?.()) { return undefined; }
    if (response.text) {
      const body = await response.text();
      // Genuine no-result responses can use 404; challenge shells can use 200.
      const parsed = parseSearchPage(body, request, query, observedAt);
      if (parsed && (response.ok || !parsed.products.length && (response as { status?: number }).status === 404)) { return parsed; }
    }
  } catch { /* Keep source failure independent and try the existing native path. */ }
  finally { clearTimeout(timeout); }
  return undefined;
}
