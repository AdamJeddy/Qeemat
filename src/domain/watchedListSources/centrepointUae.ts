import type { WatchedListSource } from './types';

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
 * Android WebView verification on 16 December 2026: the category
 * (`/c/women-shoes`) and search (`/search?q=shoes`) examples parsed 48
 * products each. Candidate new-arrivals (`/c/women-newarrivals`) and filtered
 * (`/c/women-clothing-dresses?q=...`) links from the site navigation returned
 * the store's 404 page through the WebView, so they were removed from the
 * shipped examples instead of being advertised as watchable. Category and
 * search remain two distinct verified kinds.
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
  examples: [
    { kind: 'category', label: 'Women · Shoes', url: 'https://www.centrepointstores.com/ae/en/c/women-shoes' },
    { kind: 'search', label: 'Search: shoes', url: 'https://www.centrepointstores.com/ae/en/search?q=shoes' }
  ]
};

export default source;
