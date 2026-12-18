import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';

/**
 * Centrepoint UAE category and New Arrivals pages live under
 * `/ae/en/c/<category>` (including dynamic category ids such as
 * `brg_dyn_9wow6psj2h`) and accept query filters. Product pages are
 * `/ae/en/.../p/<productId>` and are rejected.
 *
 * The host answered plain HTTP with a Cloudflare challenge (HTTP 403,
 * "Just a moment...") on 2026-12-16; the discovery map's Centrepoint listings
 * were previously loaded on Android. Watched lists therefore fetch through
 * the native WebView first and fall back to HTTP.
 *
 * Android WebView verification on 16 December 2026: category
 * (`/c/women-shoes`), search (`/search?q=shoes`), men's new arrivals
 * (`/c/men-newarrivals`) and the filtered men's recent-products listing
 * (`/c/men?q=:index:recent-products&price=,200&range=2,629`, all returned
 * prices AED 29–199) each parsed 48 products. Earlier candidate URLs
 * (`/c/women-newarrivals` and `/c/women-clothing-dresses?q=...`) returned the
 * store's 404 page through the WebView and are not shipped.
 */
const source: WatchedListSource = {
  siteKey: 'centrepoint_uae',
  displayName: 'Centrepoint UAE',
  shortName: 'Centrepoint',
  notificationLabel: 'Centrepoint',
  host: 'www.centrepointstores.com',
  exampleUrl: 'https://www.centrepointstores.com/ae/en/c/women-shoes',
  placeholder: 'https://www.centrepointstores.com/ae/en/c/...',
  provider: 'html',
  fetchMode: 'webview_first',
  listingPath: /^\/ae\/en\/c\/[a-z0-9][a-z0-9_-]*(?:\?[^#]*)?$/i,
  productPath: /^\/ae\/en\/.+\/p\/[a-z0-9_-]+$/i,
  pagination: {
    maxPages: 3,
    search: true,
    // Centrepoint uses `p=N`; `page=N` is silently ignored on search.
    pageUrl: (url, page) => page <= 1 ? stripWatchedListQueryParams(url, ['p', 'page']) : replaceWatchedListQueryParams(url, [['p', page]]),
    // Beyond the last page Centrepoint returns an empty grid (zero /p/ product
    // links) while the header still shows the total product count.
    isEmptyPageHtml: (html) => /__NEXT_DATA__/.test(html) &&
      !/href=["'][^"']*\/p\//i.test(html) &&
      !/just a moment|cf-browser-verify|performing security verification|attention required|access denied/i.test(html)
  },
  examples: [
    { kind: 'category', label: 'Women · Shoes', url: 'https://www.centrepointstores.com/ae/en/c/women-shoes' },
    { kind: 'new_arrivals', label: 'Men · New Arrivals', url: 'https://www.centrepointstores.com/ae/en/c/men-newarrivals' },
    { kind: 'filtered', label: 'Men · Recent products · Under AED 200', url: 'https://www.centrepointstores.com/ae/en/c/men?q=%3Aindex%3Arecent-products&price=,200&range=2,629' },
    { kind: 'search', label: 'Search: shoes', url: 'https://www.centrepointstores.com/ae/en/search?q=shoes' }
  ]
};

export default source;
