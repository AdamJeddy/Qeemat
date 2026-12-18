import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';

/**
 * Noon UAE storefront. Desktop/Android-UA HTTP responses include both the
 * rendered `data-qa="plp-product-box"` cards and the storefront's inline
 * `{offer_code:"..."}` listing literals, so the existing Noon parser extracts
 * 49–50 products from plain HTTP. Probed 2026-12-16: category, search,
 * brand, filtered (sort) and Deals pages all returned HTTP 200 and parsed.
 *
 * Listing shapes:
 *   /uae-en/<category path>/                       e.g. headphones-24056
 *   /uae-en/noon-deals-ae/                         Deals
 *   /uae-en/~<brand>/                              brand landing
 *   /uae-en/<any listing>/?sort%5Bby%5D=...        filters/sort preserved
 * Products are `/uae-en/<slug>/<SKU>/p/` and are rejected as listings.
 * `/uae-en/search/`, account, cart, wishlist, help, checkout, orders and
 * product routes are not accepted by `listingPath`; searches are recognized
 * centrally from `/uae-en/search/?q=`.
 */
const source: WatchedListSource = {
  siteKey: 'noon',
  displayName: 'Noon UAE',
  shortName: 'Noon',
  notificationLabel: 'Noon',
  host: 'www.noon.com',
  exampleUrl: 'https://www.noon.com/uae-en/electronics-and-mobiles/portable-audio-and-video/headphones-24056/',
  placeholder: 'https://www.noon.com/uae-en/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/uae-en\/(?!.*\/p(?:\/|$))(?!search(?:\/|$)|account(?:_mobile)?(?:\/|$)|cart(?:\/|$)|wishlist(?:\/|$)|checkout(?:\/|$)|login(?:\/|$)|register(?:\/|$)|orders?(?:\/|$)|help(?:center)?(?:\/|$)|customer-service(?:\/|$)|returns?(?:\/|$)|track(?:_order)?(?:\/|$)|product(?:\/|$))[A-Za-z0-9~][A-Za-z0-9_~-]*(?:\/[A-Za-z0-9~][A-Za-z0-9_~-]*)*\/?(?:\?[^#]*)?$/,
  productPath: /^\/uae-en\/[a-z0-9][a-z0-9-]*\/[A-Z0-9]{4,}\/p\/?(?:\?[^#]*)?$/,
  pagination: {
    maxPages: 3,
    search: true,
    pageUrl: (url, page) => page <= 1 ? stripWatchedListQueryParams(url, ['page']) : replaceWatchedListQueryParams(url, [['page', page]])
  },
  examples: [
    {
      kind: 'category',
      label: 'Headphones & Earphones',
      url: 'https://www.noon.com/uae-en/electronics-and-mobiles/portable-audio-and-video/headphones-24056/'
    },
    { kind: 'search', label: 'Search: shoes', url: 'https://www.noon.com/uae-en/search/?q=shoes' },
    { kind: 'sale', label: 'Deals', url: 'https://www.noon.com/uae-en/noon-deals-ae/' },
    {
      kind: 'filtered',
      label: 'Apple laptops · Popularity',
      url: 'https://www.noon.com/uae-en/electronics-and-mobiles/computers-and-accessories/laptops/apple/?sort%5Bby%5D=popularity&sort%5Bdir%5D=desc'
    }
  ]
};

export default source;
