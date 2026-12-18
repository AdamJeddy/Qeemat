import type { WatchedListSource } from './types';

/**
 * Al Yousuf Accessories runs WooCommerce. Discovery uses the public Store API
 * feed (`/wp-json/wc/store/v1/products?per_page=100&category=<id>`); pasted
 * links are the human-facing `/product-category/<parent>/<slug>/`, `/shop/`
 * and `/?s=<query>&post_type=product` pages.
 *
 * The Store API accepts the category slug (`category=<slug>`) as well as its
 * numeric id and returns the same products. Every category permalink on the
 * site ends with its unique slug (all 297 categories checked), so `fetchUrl`
 * derives `category=<last path segment>` without a static id table and works
 * for nested categories too (e.g. `/product-category/on-road/helmets/` ->
 * `category=helmets`).
 *
 * Query-bearing listing URLs are rejected: the storefront's price-filter
 * (`?min_price=...`) and category-filter (`?filter_cat[]=...`) links either
 * 404 or use semantics the Store API cannot reproduce, so silently dropping
 * them would track a different set of products. Pagination paths are rejected
 * for the same reason. Search URLs are handled by the shared search path (which
 * builds the `search=` feed), but `fetchUrl` also resolves a clean search URL
 * defensively to the same Store API search endpoint.
 */
const STORE_API = 'https://ay-accessories.com/wp-json/wc/store/v1/products';
const LISTING_PATH = /^\/(?:product-category\/[a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)*|shop)\/?$/i;
const CATEGORY_PATH = /^\/product-category\/(?:[a-z][a-z0-9-]*\/)*([a-z][a-z0-9-]*)$/i;

function decodeQueryValue(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value.replace(/\+/g, ' ');
  }
}

function queryParam(search: string, name: string): string | undefined {
  for (const pair of search.split('&')) {
    if (!pair) { continue; }
    const separator = pair.indexOf('=');
    const key = separator >= 0 ? pair.slice(0, separator) : pair;
    if (decodeQueryValue(key) !== name) { continue; }
    return decodeQueryValue(separator >= 0 ? pair.slice(separator + 1) : '');
  }
  return undefined;
}

const source: WatchedListSource = {
  siteKey: 'ay_accessories',
  displayName: 'Al Yousuf Accessories',
  shortName: 'AYM',
  notificationLabel: 'AYM',
  host: 'ay-accessories.com',
  exampleUrl: 'https://ay-accessories.com/product-category/on-road/helmets/',
  placeholder: 'https://ay-accessories.com/product-category/...',
  provider: 'woocommerce',
  fetchMode: 'api',
  listingPath: LISTING_PATH,
  productPath: /^\/product\/[^/?#]+\/?$/i,
  fetchUrl: (normalizedUrl) => {
    // React Native's URL global is not a full WHATWG implementation; read the
    // few fields we need directly (same shape the shared normalizer emits).
    const trimmed = normalizedUrl.trim();
    if (trimmed.includes('#')) {
      throw new Error('Unsupported Al Yousuf Accessories listing link');
    }
    const parsed = /^https?:\/\/[^/?#]+([^?#]*)(?:\?([^#]*))?$/i.exec(trimmed);
    if (!parsed) {
      throw new Error('Unsupported Al Yousuf Accessories listing link');
    }
    const path = (parsed[1] || '/').replace(/\/+$/, '');
    const query = parsed[2] ?? '';
    if (!query) {
      if (path === '/shop') {
        return `${STORE_API}?per_page=100`;
      }
      const category = CATEGORY_PATH.exec(path);
      if (!category) {
        throw new Error('Unsupported Al Yousuf Accessories listing link');
      }
      return `${STORE_API}?per_page=100&category=${encodeURIComponent(category[1].toLowerCase())}`;
    }
    // Defensive only: the shared search path resolves AY search URLs before
    // fetchUrl is consulted. Support the storefront's `/?s=...&post_type=product`.
    const search = queryParam(query, 's') ?? queryParam(query, 'search');
    const postType = queryParam(query, 'post_type');
    if (path === '' && search && (!postType || postType === 'product')) {
      return `${STORE_API}?per_page=100&search=${encodeURIComponent(search)}`;
    }
    throw new Error('Unsupported Al Yousuf Accessories listing link');
  },
  // WooCommerce's per_page ceiling is 100. Search accepted 100/page too, which
  // takes the helmet search from 40 to 196 parsed products across two pages.
  pagination: { maxPages: 2, search: true },
  examples: [
    { kind: 'category', label: 'Helmets', url: 'https://ay-accessories.com/product-category/on-road/helmets/' },
    { kind: 'sale', label: 'Big Deals', url: 'https://ay-accessories.com/product-category/big-deals/' },
    { kind: 'collection', label: 'Shop All', url: 'https://ay-accessories.com/shop/' },
    { kind: 'search', label: 'Search: helmet', url: 'https://ay-accessories.com/?s=helmet&post_type=product' }
  ]
};

export default source;
