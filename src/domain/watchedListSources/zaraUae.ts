import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';

/**
 * Zara UAE storefront. Listing pages answer plain HTTP with an Akamai
 * interstitial challenge (`bm-verify`), and the reachable search shell loads
 * its product grid on the client, so listings rely on the native Android
 * WebView first. Search follows the shared Zara pattern.
 *
 * Android WebView verification (16 Dec 2026): Women — Dresses parsed 26
 * products, Men — Special Prices 40, Men — New In (`man-new-in-l711.html?v1=2627676`)
 * 40, and search 14. The sitemap's `woman-new-in-l1180` timed out once in the
 * WebView and is not shipped; the generic `-l<id>.html` listing rule still
 * accepts valid Zara listing shapes.
 */
const source: WatchedListSource = {
  siteKey: 'zara_uae',
  displayName: 'Zara UAE',
  shortName: 'Zara',
  notificationLabel: 'Zara',
  host: 'www.zara.com',
  exampleUrl: 'https://www.zara.com/ae/en/woman-dresses-l1066.html',
  placeholder: 'https://www.zara.com/ae/en/...',
  provider: 'html',
  fetchMode: 'webview_first',
  // Listing pages end in `-l<id>.html` (optionally with `?v1=`); product pages
  // end in `-p<id>.html`, search is `/ae/en/search?...`, and home/account/cart
  // must not match.
  listingPath: /^\/ae\/en\/[a-z0-9][a-z0-9-]*-l\d+\.html(?:\?[^#]*)?$/,
  // /ae/en/<product-slug>-p<id>.html (colour/size selections live in the query)
  productPath: /^\/ae\/en\/[a-z0-9][a-z0-9-]*-p\d+\.html$/,
  pagination: {
    maxPages: 3,
    // Listing pagination verified live; Zara search paging was not verified.
    search: false,
    pageUrl: (url, page) => page <= 1 ? stripWatchedListQueryParams(url, ['page']) : replaceWatchedListQueryParams(url, [['page', page]])
  },
  examples: [
    { kind: 'category', label: 'Women — Dresses', url: 'https://www.zara.com/ae/en/woman-dresses-l1066.html' },
    { kind: 'new_arrivals', label: 'Men — New In', url: 'https://www.zara.com/ae/en/man-new-in-l711.html?v1=2627676' },
    { kind: 'sale', label: 'Men — Special Prices', url: 'https://www.zara.com/ae/en/man-special-prices-l806.html' },
    { kind: 'search', label: 'Search: shoes — Woman', url: 'https://www.zara.com/ae/en/search?searchTerm=shoes&section=WOMAN' }
  ]
};

export default source;
