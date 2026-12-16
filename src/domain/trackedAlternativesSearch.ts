/**
 * Search runner for the product-detail other-store section.
 *
 * This intentionally does not reuse `loadProductSearch`'s storage side effects:
 * detail searches must not overwrite Explore's shared search cache, register
 * background saved-search sources, or pollute discovery history. It reuses the
 * same request builder and conservative page parsers, keeps every observed
 * listing card (so identity matching is not limited to query-token matches),
 * and returns a progressive per-source snapshot.
 */

import { buildSearchRequests, normalizeSearchQuery, parseSearchPage, SearchPage, SearchRequest } from './discoverySearch';
import { DiscoveryFetcher, fetchDiscoveryHtmlViaWebView } from './discoveryCatalog';
import type { DiscoveryProduct } from './types';

export type TrackedAlternativesSourceResult = {
  request: SearchRequest;
  status: 'loading' | 'ready' | 'empty' | 'unavailable';
  /** Every readable listing card from this source, before identity matching. */
  products: DiscoveryProduct[];
  observedAt?: string;
};

export type TrackedAlternativesSearchResult = {
  query: string;
  observedAt: string;
  sources: TrackedAlternativesSourceResult[];
};

export type TrackedAlternativesSearchOptions = {
  requests?: SearchRequest[];
  fetcher?: DiscoveryFetcher;
  htmlFetcher?: (url: string, isCancelled?: () => boolean) => Promise<string | null>;
  isCancelled?: () => boolean;
  onUpdate?: (result: TrackedAlternativesSearchResult) => void;
};

const SEARCH_WORKERS = 3;
const SEARCH_TIMEOUT_MS = 18000;

export async function loadTrackedAlternativesSearch(
  input: string,
  options: TrackedAlternativesSearchOptions = {}
): Promise<TrackedAlternativesSearchResult> {
  const query = normalizeSearchQuery(input);
  const requests = options.requests ?? buildSearchRequests(query);
  const observedAt = new Date().toISOString();
  const entries: TrackedAlternativesSourceResult[] = requests.map((request) => ({
    request,
    status: 'loading',
    products: []
  }));
  const snapshot = (): TrackedAlternativesSearchResult => ({
    query,
    observedAt,
    sources: entries.map((entry) => ({ ...entry, products: [...entry.products] }))
  });
  const publish = () => {
    if (!options.isCancelled?.()) {
      options.onUpdate?.(snapshot());
    }
  };
  const browserFallbacks: { entry: TrackedAlternativesSourceResult; request: SearchRequest; observedAt: string }[] = [];
  const finish = (entry: TrackedAlternativesSourceResult, page: SearchPage | undefined, at: string) => {
    if (page) {
      const observed = page.observedProducts ?? page.products;
      entry.products = observed;
      entry.observedAt = at;
      entry.status = observed.length ? 'ready' : 'empty';
    } else {
      entry.status = 'unavailable';
    }
    publish();
  };
  publish();
  let index = 0;
  await Promise.all(Array.from({ length: SEARCH_WORKERS }, async () => {
    while (index < entries.length && !options.isCancelled?.()) {
      const entry = entries[index++];
      const at = new Date().toISOString();
      const page = await fetchSearchPage(entry.request, query, at, options.fetcher ?? fetch, options.isCancelled);
      if (options.isCancelled?.()) {
        return;
      }
      if (!page && entry.request.provider === 'html') {
        browserFallbacks.push({ entry, request: entry.request, observedAt: at });
      } else {
        finish(entry, page, at);
      }
    }
  }));
  const htmlFetcher = options.htmlFetcher ?? fetchDiscoveryHtmlViaWebView;
  // Slow browser challenges must not occupy HTTP workers and delay other stores.
  for (const fallback of browserFallbacks) {
    if (options.isCancelled?.()) {
      break;
    }
    const body = await htmlFetcher(fallback.request.url, options.isCancelled);
    if (options.isCancelled?.()) {
      break;
    }
    await finish(
      fallback.entry,
      body ? parseSearchPage(body, fallback.request, query, fallback.observedAt) : undefined,
      fallback.observedAt
    );
  }
  return snapshot();
}

async function fetchSearchPage(
  request: SearchRequest,
  query: string,
  observedAt: string,
  fetcher: DiscoveryFetcher,
  isCancelled?: () => boolean
): Promise<SearchPage | undefined> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  try {
    const response = await fetcher(request.url, {
      signal: controller.signal,
      headers: {
        Accept: request.provider === 'woocommerce' ? 'application/json' : 'text/html',
        'Accept-Language': 'en-AE,en;q=0.9'
      }
    });
    if (isCancelled?.()) {
      return undefined;
    }
    if (response.text) {
      const body = await response.text();
      // Genuine no-result responses can use 404; challenge shells can use 200.
      const parsed = parseSearchPage(body, request, query, observedAt);
      if (parsed && (response.ok || (!parsed.products.length && (response as { status?: number }).status === 404))) {
        return parsed;
      }
    }
  } catch {
    /* Keep source failure independent and try the existing native path. */
  } finally {
    clearTimeout(timeout);
  }
  return undefined;
}
