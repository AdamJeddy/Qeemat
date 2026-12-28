import type { WatchedListSource } from './types';

/**
 * Decathlon UAE is a Shopify storefront. Collection pages live under
 * `/collections/<handle>` and the real product feed is the public collection
 * endpoint `/collections/<handle>/products.json?limit=100` (the same feed
 * Explore already uses). Only a bare collection path is accepted: sorted or
 * filtered collection URLs (`?sort_by=...`, `?filter...`) are rejected instead
 * of being mapped to the unfiltered feed, because dropping filters would
 * silently widen the watched list.
 *
 * Store search (`/search?type=product&q=...` and the current Wizzy
 * `/pages/search?q=...`) is an HTML page handled by the shared search path;
 * it is validated centrally and never reaches `fetchUrl`.
 */
const COLLECTION_PATH = /^\/collections\/([a-z0-9][a-z0-9-]*)\/?$/i;

const source: WatchedListSource = {
  siteKey: 'decathlon_uae',
  displayName: 'Decathlon UAE',
  shortName: 'Decathlon',
  notificationLabel: 'Decathlon',
  host: 'decathlon.ae',
  exampleUrl: 'https://decathlon.ae/collections/hike-camp',
  placeholder: 'https://decathlon.ae/collections/...',
  provider: 'shopify',
  fetchMode: 'api',
  listingPath: COLLECTION_PATH,
  productPath: /^\/products\/[^/?#]+\/?$/i,
  fetchUrl: (normalizedUrl) => {
    // React Native's URL global is not a full WHATWG implementation; parse the
    // clean collection shape directly. Query strings and fragments are rejected.
    const match = /^https?:\/\/[^/?#]+(\/collections\/([a-z0-9][a-z0-9-]*))\/?$/i.exec(normalizedUrl.trim());
    if (!match) {
      throw new Error('Unsupported Decathlon UAE collection link');
    }
    return `https://decathlon.ae/collections/${match[2].toLowerCase()}/products.json?limit=100`;
  },
  pagination: { maxPages: 2 },
  examples: [
    { kind: 'category', label: 'Hike & Camp', url: 'https://decathlon.ae/collections/hike-camp' },
    { kind: 'category', label: "Men's Footwear", url: 'https://decathlon.ae/collections/men-footwear' },
    { kind: 'brand', label: 'Nabaiji', url: 'https://decathlon.ae/collections/nabaiji' },
    { kind: 'search', label: 'Search: shoes', url: 'https://decathlon.ae/search?type=product&q=shoes' }
  ]
};

export default source;
