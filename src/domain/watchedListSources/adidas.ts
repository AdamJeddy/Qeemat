import type { WatchedListSource } from './types';

/**
 * Adidas UAE listing pages live directly under `/en/<category-or-collection>`
 * (sale, new arrivals, brand collections); products add a second path segment
 * ending in the six-character article id. The `/en/search` route is validated
 * by the shared search path instead of `listingPath`.
 */
const source: WatchedListSource = {
  siteKey: 'adidas',
  displayName: 'Adidas UAE',
  shortName: 'Adidas',
  notificationLabel: 'Adidas',
  host: 'www.adidas.ae',
  exampleUrl: 'https://www.adidas.ae/en/men-shoes',
  placeholder: 'https://www.adidas.ae/en/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/en\/(?!(?:search|account|wishlist|cart|checkout|login|register|storefinder|stores?|brands|collections|order-tracker|adiclub|contactus|help)(?:\/|\?|$))[a-z0-9][a-z0-9_-]*\/?(?:\?[^#]*)?$/i,
  productPath: /^\/en\/[a-z0-9][a-z0-9._-]*\/[A-Z0-9]{6}\.html(?:\?[^#]*)?$/i,
  examples: [
    { kind: 'category', label: "Men's Shoes", url: 'https://www.adidas.ae/en/men-shoes' },
    { kind: 'sale', label: "Men's Shoes Sale", url: 'https://www.adidas.ae/en/men-shoes-sale' },
    { kind: 'new_arrivals', label: "Men's New Arrivals", url: 'https://www.adidas.ae/en/new-arrivals-men' },
    { kind: 'search', label: 'Search: shoes', url: 'https://www.adidas.ae/en/search?q=shoes' }
  ]
};

export default source;
