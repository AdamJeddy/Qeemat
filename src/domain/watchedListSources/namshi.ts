import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';

/**
 * Namshi UAE storefront. Live probes on 2026-12-16 fetched the category,
 * sale, new-arrivals and brand listings over plain HTTP (200) and the shared
 * Next.js flight decoder extracted 69-70 products, so HTTP-first is enough.
 * Search works over HTTP too (`/uae-en/search/?q=...`).
 */
const source: WatchedListSource = {
  siteKey: 'namshi',
  displayName: 'Namshi UAE',
  shortName: 'Namshi',
  notificationLabel: 'Namshi',
  host: 'www.namshi.com',
  exampleUrl: 'https://www.namshi.com/uae-en/women-clothing-dresses/',
  placeholder: 'https://www.namshi.com/uae-en/...',
  provider: 'html',
  fetchMode: 'http_first',
  // A UAE listing ends in `/`; product paths (`/buy-.../<SKU>/p/`), search
  // routes, the brand directory and account/cart/help pages must not match.
  listingPath: /^\/uae-en\/(?!search\/)(?!.*\/search\/)(?!(?:buy-|brands\/|account\/|wishlist\/|about\/|privacy-policy\/|cart\/|checkout\/|help\/|login\/|register\/|orders\/|returns\/))[a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*\/(?:\?[^#]*)?$/,
  // /uae-en/buy-<slug>/<22-char SKU>/p/
  productPath: /^\/uae-en\/buy-[a-z0-9-]+\/[A-Z0-9]{20,24}\/p\/$/,
  pagination: {
    // Two pages of 68–70 items fit the ~100–150 target without requesting the
    // 207-item third page. Search pagination was not re-verified live.
    maxPages: 2,
    search: false,
    pageUrl: (url, page) => page <= 1 ? stripWatchedListQueryParams(url, ['page']) : replaceWatchedListQueryParams(url, [['page', page]])
  },
  examples: [
    { kind: 'category', label: 'Women — Dresses', url: 'https://www.namshi.com/uae-en/women-clothing-dresses/' },
    { kind: 'sale', label: 'Women — Sale', url: 'https://www.namshi.com/uae-en/women/all-sale/' },
    { kind: 'new_arrivals', label: 'Women — New Arrivals', url: 'https://www.namshi.com/uae-en/women/womens-new-arrivals/' },
    { kind: 'search', label: 'Search: sneakers', url: 'https://www.namshi.com/uae-en/search/?q=sneakers' }
  ]
};

export default source;
