import type { SiteKey } from '../types';

/**
 * A watched list is a retailer listing page (category, brand, sale, filtered
 * listing) or a store search URL. These source entries describe how to
 * validate, fetch and parse one store's listing links.
 */
export type WatchedListExampleKind =
  | 'category'
  | 'brand'
  | 'sale'
  | 'new_arrivals'
  | 'filtered'
  | 'search'
  | 'collection';

export type WatchedListExample = {
  kind: WatchedListExampleKind;
  label: string;
  url: string;
};

export type WatchedListProvider = 'html' | 'shopify' | 'woocommerce';

/**
 * http_first     Plain HTTP first; if the fetch or parse fails, retry through
 *                the native Android WebView (the same fallback Explore uses).
 * webview_first  Native WebView first, then HTTP (used for Cloudflare-protected
 *                storefronts such as BFL).
 * api            Plain HTTP to the provider endpoint returned by fetchUrl
 *                (Shopify products.json / WooCommerce Store API JSON). No HTML
 *                or WebView parsing is attempted for listing URLs.
 */
export type WatchedListFetchMode = 'http_first' | 'webview_first' | 'api';

export type WatchedListSource = {
  siteKey: SiteKey;
  displayName: string;
  shortName: string;
  notificationLabel: string;
  /** Canonical host used for normalized URLs and parser origins, e.g. www.noon.com. */
  host: string;
  /** Extra accepted hostnames; supported-site hostnames are accepted by default. */
  hosts?: string[];
  /** First example; shown as the Add-list placeholder/example for this store. */
  exampleUrl: string;
  placeholder: string;
  provider: WatchedListProvider;
  fetchMode: WatchedListFetchMode;
  /** Matches the normalized pathname (+ query) of accepted listing pages. */
  listingPath: RegExp;
  /** Matches single-product URLs so they receive product-link guidance. */
  productPath: RegExp;
  /**
   * Canonicalizes an accepted listing URL before its label and watched-list id
   * are computed (e.g. a verified storefront landing page alias that maps to a
   * canonical category archive). Search URLs are left untouched by callers.
   */
  canonicalListingUrl?: (normalizedUrl: string) => string;
  /** Maps a normalized listing URL to the provider request URL for api sources. */
  fetchUrl?: (normalizedUrl: string) => string;
  /**
   * Provider feeds can expose subsequent pages deterministically (`&page=N`).
   * Only set this for sources whose first-page parser also understands the
   * feed responses; HTML storefronts remain first-page unless they declare it.
   */
  pagination?: { maxPages: number };
  /**
   * 2–4 verified examples of different kinds where possible. The first entry
   * must equal exampleUrl. Search URLs are parsed by the shared search path;
   * they still need to be real, verified store search URLs.
   */
  examples: WatchedListExample[];
};
