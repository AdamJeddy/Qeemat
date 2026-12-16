import type { WatchedListSource } from './types';

/**
 * Salomon GCC is a Shopify storefront with collection pages under
 * `/collections/<handle>` and product feeds at
 * `/collections/<handle>/products.json?limit=100`. The named lines
 * (`sale`, `newest-products`, `salomon-shoes`, ...) are all real collection
 * handles, so one mapping covers categories, sales and new arrivals.
 *
 * Only a bare collection path is accepted. Query-bearing collection URLs
 * (`?sort_by=...`, `?filter...`) are rejected rather than mapped to the
 * unfiltered feed, since `products.json` cannot reproduce those filters.
 * Search (`/search?type=product&q=...`) is HTML and handled by the shared
 * search path; it is validated centrally and never reaches `fetchUrl`.
 */
const COLLECTION_PATH = /^\/collections\/([a-z0-9][a-z0-9-]*)\/?$/i;

const source: WatchedListSource = {
  siteKey: 'salomon_gcc',
  displayName: 'Salomon GCC',
  shortName: 'Salomon',
  notificationLabel: 'Salomon',
  host: 'salomongcc.com',
  exampleUrl: 'https://salomongcc.com/collections/salomon-shoes',
  placeholder: 'https://salomongcc.com/collections/...',
  provider: 'shopify',
  fetchMode: 'api',
  listingPath: COLLECTION_PATH,
  productPath: /^\/products\/[^/?#]+\/?$/i,
  fetchUrl: (normalizedUrl) => {
    // React Native's URL global is not a full WHATWG implementation; parse the
    // clean collection shape directly. Query strings and fragments are rejected.
    const match = /^https?:\/\/[^/?#]+(\/collections\/([a-z0-9][a-z0-9-]*))\/?$/i.exec(normalizedUrl.trim());
    if (!match) {
      throw new Error('Unsupported Salomon GCC collection link');
    }
    return `https://salomongcc.com/collections/${match[2].toLowerCase()}/products.json?limit=100`;
  },
  pagination: { maxPages: 2 },
  examples: [
    { kind: 'category', label: 'Shoes', url: 'https://salomongcc.com/collections/salomon-shoes' },
    { kind: 'sale', label: 'Sale', url: 'https://salomongcc.com/collections/sale' },
    { kind: 'new_arrivals', label: 'Newest Products', url: 'https://salomongcc.com/collections/newest-products' },
    { kind: 'search', label: 'Search: shoes', url: 'https://salomongcc.com/search?type=product&q=shoes' }
  ]
};

export default source;
