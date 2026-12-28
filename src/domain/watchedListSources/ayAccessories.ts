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
 * AYM's navigation also exposes top-level WordPress landing pages (for example
 * `/protector/`), which are not WooCommerce category archives and whose slugs
 * are not reliable category identifiers. Only verified landing pages are
 * accepted, through the alias table below; a wildcard top-level path would
 * silently accept unknown pages or track the wrong category.
 *
 * Query-bearing listing URLs are rejected: the storefront's price-filter
 * (`?min_price=...`) and category-filter (`?filter_cat[]=...`) links either
 * 404 or use semantics the Store API cannot reproduce, so silently dropping
 * them would track a different set of products. Pagination paths are rejected
 * for the same reason. Search URLs are handled by the shared search path (which
 * builds the `search=` feed), but `fetchUrl` also resolves a clean search URL
 * defensively to the same Store API search endpoint.
 */
const HOST = 'ay-accessories.com';
const STORE_API = 'https://ay-accessories.com/wp-json/wc/store/v1/products';

type LandingPageAlias = {
  categorySlug: string;
  canonicalPath: string;
  /** Accepted non-canonical paths for this category, without trailing slash. */
  paths: readonly string[];
};

/**
 * Verified against the live site on 18 Dec 2026. `/protector/` is WordPress
 * page 18098; its product grid has taxonomy `100` (category slug `protector`),
 * and the Store API `category=protector` returns the same 8 products in the
 * same order. Only the landing-page form is canonicalized, to the nested
 * archive (the discovery map's canonical page URL). Existing category archive
 * URLs keep their pre-existing normalization and list ids: re-keying them
 * would break saved links, Activity and notifications.
 *
 * Add entries only after checking the page's product grid against the mapped
 * Store API feed; page slugs such as `/helmets/` do not match their category.
 */
const LANDING_PAGE_ALIASES: Record<string, LandingPageAlias> = {
  protector: {
    categorySlug: 'protector',
    canonicalPath: '/product-category/on-road/safety-gear/protector/',
    paths: ['/protector']
  }
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeAliasPath(path: string): string {
  return path.replace(/\/+$/, '').toLowerCase();
}

const aliasesByPath = new Map<string, LandingPageAlias>();
for (const alias of Object.values(LANDING_PAGE_ALIASES)) {
  for (const path of alias.paths) {
    aliasesByPath.set(normalizeAliasPath(path), alias);
  }
}
const LANDING_PAGE_KEYS = Object.keys(LANDING_PAGE_ALIASES).map(escapeRegExp).join('|');
const LISTING_PATH = new RegExp(
  `^\\/(?:product-category\\/[a-z][a-z0-9-]*(?:\\/[a-z][a-z0-9-]*)*|shop|${LANDING_PAGE_KEYS})\\/?$`,
  'i'
);
const CATEGORY_PATH = /^\/product-category\/(?:[a-z][a-z0-9-]*\/)*([a-z][a-z0-9-]*)$/i;

function landingAliasForPath(path: string): LandingPageAlias | undefined {
  return aliasesByPath.get(normalizeAliasPath(path));
}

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
  host: HOST,
  exampleUrl: 'https://ay-accessories.com/product-category/on-road/helmets/',
  placeholder: 'https://ay-accessories.com/product-category/...',
  provider: 'woocommerce',
  fetchMode: 'api',
  listingPath: LISTING_PATH,
  productPath: /^\/product\/[^/?#]+\/?$/i,
  canonicalListingUrl: (normalizedUrl) => {
    const parsed = /^https?:\/\/[^/?#]+([^?#]*)(?:\?[^#]*)?$/i.exec(normalizedUrl.trim());
    if (!parsed || normalizedUrl.includes('?')) {
      return normalizedUrl;
    }
    const alias = landingAliasForPath(parsed[1] || '/');
    return alias ? `https://${HOST}${alias.canonicalPath}` : normalizedUrl;
  },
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
      const alias = landingAliasForPath(path);
      if (alias) {
        return `${STORE_API}?per_page=100&category=${encodeURIComponent(alias.categorySlug)}`;
      }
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
