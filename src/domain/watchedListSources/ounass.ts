import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';

/**
 * Ounass UAE listing pages render product data as JSON-LD ItemLists plus
 * product tiles. Verified 2026-12-16: category, New In, Sale and search URLs
 * all returned HTTP 200 with 24 products from the host, so HTTP is tried first
 * with the shared WebView fallback if protection appears.
 *
 * Product pages are `/shop-<slug>-<productId>_<categoryId>.html`; the
 * `/women`, `/men` and `/kids` department roots and their sub-listings are
 * accepted. Search URLs keep Ounass' `fh_location=/$s=<query>` parameter and
 * are recognised by the shared search rules.
 */
const source: WatchedListSource = {
  siteKey: 'ounass',
  displayName: 'Ounass UAE',
  shortName: 'Ounass',
  notificationLabel: 'Ounass',
  host: 'www.ounass.ae',
  exampleUrl: 'https://www.ounass.ae/women/shoes',
  placeholder: 'https://www.ounass.ae/women/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/(?:women|men|kids)(?:\/[a-z0-9][a-z0-9-]*)*(?:\?[^#]*)?$/i,
  productPath: /^\/shop-[a-z0-9][a-z0-9-]*-\d+_\d+\.html$/i,
  pagination: {
    // Ounass fixes the view size at 24; its next links use fh_start_index.
    maxPages: 3,
    search: true,
    pageUrl: (url, page) => page <= 1 ? stripWatchedListQueryParams(url, ['fh_start_index']) : replaceWatchedListQueryParams(url, [['fh_start_index', (page - 1) * 24]])
  },
  examples: [
    { kind: 'category', label: 'Women · Shoes', url: 'https://www.ounass.ae/women/shoes' },
    { kind: 'new_arrivals', label: 'New In · Women', url: 'https://www.ounass.ae/women/new-in' },
    { kind: 'sale', label: 'Sale · Women', url: 'https://www.ounass.ae/women/sale' },
    { kind: 'search', label: 'Search: shoes', url: 'https://www.ounass.ae/women?fh_location=%2F%24s%3Dshoes' }
  ]
};

export default source;
