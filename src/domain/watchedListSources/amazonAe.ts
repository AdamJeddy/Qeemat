import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';

/**
 * Amazon UAE watched lists. Only `www.amazon.ae` and `amazon.ae` are accepted:
 * the explicit `hosts` allowlist overrides the wider Amazon-domain hostnames
 * that product tracking supports, so `.com`, `.eg`, `.sa`, `.co.uk`, etc. are
 * rejected for watched lists.
 *
 * Probed 2026-12-16 with the Android-UA HTTP request: Mobile Phones listing
 * (`/s?rh=n%3A15415001031`), search (`/s?k=shoes`), Deals (`/deals`) and
 * New Launches (`/s?rh=n%3A206848282031`) all returned HTTP 200 and parsed
 * (18 / 26 / 30 / 14 products respectively). `/s?rh=n...` pages use the
 * `data-asin` result cards; `/deals` uses the `a-carousel-card` tiles.
 *
 * `listingPath` accepts only Amazon `/s` result pages that carry a browse
 * node (`rh=`, `node=` or `i=`) and the Deals page. Search `/s?k=` is handled
 * by the shared search rule, not as a generic listing; `/dp/...` and
 * `/gp/product/...` products, home, account, cart and help pages are rejected.
 *
 * Known limitation (shared parser, not changed here): on category/New pages
 * `parseDiscoveryListing`'s Amazon branch also reads `AdHolder` sponsored
 * cards as "Sponsored Ad – ..." products; the shared search path already
 * filters `AdHolder`. Watched-list fixtures use organic cards only.
 */
const source: WatchedListSource = {
  siteKey: 'amazon_ae',
  displayName: 'Amazon',
  shortName: 'Amazon',
  notificationLabel: 'Amazon',
  host: 'www.amazon.ae',
  hosts: ['amazon.ae'],
  exampleUrl: 'https://www.amazon.ae/s?fs=true&rh=n%3A15415001031',
  placeholder: 'https://www.amazon.ae/s?...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^(?:\/deals\/?(?:\?[^#]*)?|\/s\?(?=(?:[^#]*[?&])?(?:rh|node|i)=)[^#]*)$/,
  productPath: /^(?:\/[^/]+)?\/(?:dp|gp\/product)\/[A-Z0-9]{10}\/?(?:\?[^#]*)?$/,
  pagination: {
    maxPages: 3,
    search: true,
    // Amazon /deals?page=2 returns the same deals page, so only /s result
    // pages are paged. Search pages accept `&page=N` (one duplicate filtered).
    supports: (url) => /^https?:\/\/[^/]+\/s(?:\?|$|\/)/i.test(url),
    pageUrl: (url, page) => page <= 1 ? stripWatchedListQueryParams(url, ['page']) : replaceWatchedListQueryParams(url, [['page', page]]),
    isEmptyPageHtml: (html) => /(?:amazon\.ae|s-result-list|s-search-result)/i.test(html) && !/s-search-result/.test(html)
  },
  examples: [
    {
      kind: 'category',
      label: 'Mobile Phones',
      url: 'https://www.amazon.ae/s?fs=true&rh=n%3A15415001031'
    },
    { kind: 'search', label: 'Search: shoes', url: 'https://www.amazon.ae/s?k=shoes' },
    { kind: 'sale', label: 'Deals', url: 'https://www.amazon.ae/deals' },
    {
      kind: 'new_arrivals',
      label: 'New Launches',
      url: 'https://www.amazon.ae/s?fs=true&rh=n%3A206848282031'
    }
  ]
};

export default source;
