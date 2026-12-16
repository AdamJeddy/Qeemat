import type { WatchedListSource } from './types';

/**
 * Sephora UAE storefront. The host answers plain HTTP with Akamai "Access
 * Denied" (403) for category, bestseller, new-arrivals and search URLs, so
 * listings are fetched through the native Android WebView first. Rendered
 * search markup is parsed by the shared Sephora search branch.
 */
const source: WatchedListSource = {
  siteKey: 'sephora_uae',
  displayName: 'Sephora UAE',
  shortName: 'Sephora',
  notificationLabel: 'Sephora',
  host: 'www.sephora.me',
  exampleUrl: 'https://www.sephora.me/ae-en/shop/makeup/C302',
  placeholder: 'https://www.sephora.me/ae-en/shop/...',
  provider: 'html',
  fetchMode: 'webview_first',
  // Listings live under `/ae-en/shop/<department>/.../<slug-or-code>`.
  // Products (`/ae-en/p/<slug>/P<id>`), `/ae-en/search`, basket, account and
  // brand landing pages (`/ae-en/brands/...`) are not listings.
  listingPath: /^\/ae-en\/shop\/(?:[A-Za-z0-9-]|%[0-9A-Fa-f]{2})+(?:\/(?:[A-Za-z0-9-]|%[0-9A-Fa-f]{2})+)+(?:\?[^#]*)?$/,
  // Canonical storefront links are `/ae-en/p/<slug>/P<id>`; the flight payload
  // used by the listing parser stores `/ae-en/<slug>/P<id>`. Accept both.
  productPath: /^\/ae-en\/(?:p\/)?[A-Za-z0-9][A-Za-z0-9._-]*\/P\d+\/?$/,
  examples: [
    { kind: 'category', label: 'Makeup', url: 'https://www.sephora.me/ae-en/shop/makeup/C302' },
    { kind: 'new_arrivals', label: 'New Arrivals — Hair', url: 'https://www.sephora.me/ae-en/shop/hair/new-arrivals/shop-new-hair' },
    { kind: 'brand', label: 'Fenty Beauty — Makeup', url: 'https://www.sephora.me/ae-en/shop/makeup/by-brands/fenty-beauty/brands-fenty' },
    { kind: 'search', label: 'Search: perfume', url: 'https://www.sephora.me/ae-en/search?q=perfume' }
  ]
};

export default source;
