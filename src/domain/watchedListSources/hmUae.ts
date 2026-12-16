import type { WatchedListSource } from './types';

/**
 * H&M UAE storefront. Plain host requests return Cloudflare "Attention
 * Required!" (403) for listings and search, so the native Android WebView is
 * tried first. Listing shapes come from the Android-validated discovery map;
 * the kids new-arrivals path is indexed by H&M UAE and still needs on-device
 * confirmation (the host blocks capture).
 */
const source: WatchedListSource = {
  siteKey: 'hm_uae',
  displayName: 'H&M UAE',
  shortName: 'H&M',
  notificationLabel: 'H&M',
  host: 'ae.hm.com',
  exampleUrl: 'https://ae.hm.com/en/shop-women/shop-product/dresses',
  placeholder: 'https://ae.hm.com/en/shop-women/...',
  provider: 'html',
  fetchMode: 'webview_first',
  // `/en/shop-<department>/<category>[/<subcategory>]`, e.g.
  // `/en/shop-women/shop-product/dresses` or
  // `/en/shop-kids/boys-2-8y/new-arrivals`. Department landing pages,
  // `/en/search`, products (`/en/buy-...`), account and cart do not match.
  listingPath: /^\/en\/shop-(?:women|men|kids|home|beauty)\/[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)+(?:\?[^#]*)?$/,
  // /en/buy-<product-slug>
  productPath: /^\/en\/buy-[a-z0-9][a-z0-9-]*$/,
  examples: [
    { kind: 'category', label: 'Women — Dresses', url: 'https://ae.hm.com/en/shop-women/shop-product/dresses' },
    { kind: 'new_arrivals', label: 'Kids — New Arrivals', url: 'https://ae.hm.com/en/shop-kids/boys-2-8y/new-arrivals' },
    { kind: 'search', label: 'Search: shoes', url: 'https://ae.hm.com/en/search?q=shoes' }
  ]
};

export default source;
