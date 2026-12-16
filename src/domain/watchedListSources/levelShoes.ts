import type { WatchedListSource } from './types';

/**
 * Level Shoes storefront pages are HTTP-accessible (verified 2026-12-16:
 * category, New In, brand and search URLs returned HTTP 200 and parsed via the
 * shared Level __NEXT_DATA__ product-list branch).
 *
 * Listing pages live under `/women`, `/men` and `/kids`, including
 * `/women/new-in`, `/women/brands/<designer>.html` and `/men/shoes.html`.
 * The `/women/brands` designers directory (0 products in the live probe) is
 * rejected. Product pages are single-segment slugs ending in a six-character
 * code. `/search` is recognised by the shared search rules instead of
 * `listingPath`.
 */
const source: WatchedListSource = {
  siteKey: 'level_shoes',
  displayName: 'Level Shoes',
  shortName: 'Level Shoes',
  notificationLabel: 'Level Shoes',
  host: 'www.levelshoes.com',
  exampleUrl: 'https://www.levelshoes.com/women/shoes/sneakers',
  placeholder: 'https://www.levelshoes.com/women/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/(?:women|men|kids)\/(?!brands(?:\.html)?(?:[?#]|$))[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*(?:\.html)?(?:\?[^#]*)?$/i,
  productPath: /^\/[a-z0-9][a-z0-9-]*-[a-z0-9]{6}\.html$/i,
  examples: [
    { kind: 'category', label: 'Women · Sneakers', url: 'https://www.levelshoes.com/women/shoes/sneakers' },
    { kind: 'brand', label: 'Nike · Women', url: 'https://www.levelshoes.com/women/brands/nike.html' },
    { kind: 'new_arrivals', label: 'New In · Women', url: 'https://www.levelshoes.com/women/new-in' },
    { kind: 'search', label: 'Search: shoes', url: 'https://www.levelshoes.com/search?gender=women&term=shoes' }
  ]
};

export default source;
