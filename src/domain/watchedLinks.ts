/* eslint-disable no-bitwise -- FNV-1a hash for stable link and notification IDs. */
import type { DiscoveryCollection } from './discovery';
import { DISCOVERY_SOURCE_MAPS } from './discoverySources';
import { parseDiscoveryListing } from './discoveryListings';
import { normalizeSearchQuery, parseSearchPage, type SearchRequest } from './discoverySearch';
import { parseRenderedSearch } from './searchRenderedListings';
import { getSiteByKey } from './sites';
import type { SiteKey } from './types';
import { WATCHED_LIST_SOURCES } from './watchedListSources';
import { bflListingCount, isBflBrandUrl } from './watchedListSources/brandsForLess';
import type { WatchedListSource } from './watchedListSources';

export { WATCHED_LIST_SOURCES } from './watchedListSources';
export type { WatchedListExample, WatchedListExampleKind, WatchedListSource } from './watchedListSources';

export const MAX_WATCHED_LINKS = 50;
/** Storage/parser ceiling for one watched snapshot (scan cap is 150, see checker). */
export const MAX_WATCHED_LINK_PRODUCTS = 240;
export const MAX_IGNORED_WATCHED_PRODUCTS = 500;
export const DEFAULT_WATCHED_LIST_SITE_KEY: SiteKey = 'brands_for_less';

export type WatchedProductSort = 'new_first' | 'price_asc' | 'price_desc' | 'added_newest' | 'added_oldest';

export function getWatchedListSource(siteKey: SiteKey | string | undefined): WatchedListSource | undefined {
  return WATCHED_LIST_SOURCES.find((source) => source.siteKey === siteKey);
}

export type WatchedLinkProduct = {
  id: string;
  title: string;
  url: string;
  brand?: string;
  imageUrl?: string;
  priceMinor?: number;
  currency: string;
  /** When this product first appeared in a successful snapshot. */
  firstSeenAt?: string;
};

export type WatchedLink = {
  id: string;
  siteKey: SiteKey;
  url: string;
  label: string;
  createdAt: string;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  /** IDs seen on the most recent successful check, used for the next diff. */
  knownProductIds: string[];
  /** Product IDs hidden from this list until restored; never treated as new again. */
  ignoredProductIds: string[];
  /** Current products from the most recent successful check. */
  products: WatchedLinkProduct[];
  /** IDs that appeared since the previous successful check. */
  newProductIds: string[];
  newDetectedAt?: string;
  /**
   * When the user acknowledged the new items. `newProductIds` and
   * `newDetectedAt` stay until the next successful check so NEW badges survive
   * acknowledging the unread dot.
   */
  newAcknowledgedAt?: string;
  /**
   * Per-list notification preference for newly found products. Undefined or
   * true sends Android notifications; false keeps NEW badges/unread state and
   * Activity events but skips the local system notification.
   */
  notifyNewProducts?: boolean;
  /** Pages that contributed products in the latest successful scan (1 when first-page only). */
  scanPages?: number;
  /** True when the latest successful scan stopped at a page/item cap; more products may be available. */
  scanTruncated?: boolean;
};

export type WatchedLinkValidation =
  | { ok: true; url: string; id: string; label: string; siteKey: SiteKey }
  | { ok: false; message: string };

export type WatchedLinkNotification = {
  title: string;
  message: string;
  notificationId: number;
  /** Watched list the notification is about; used for the notification tap deep link. */
  watchedListId?: string;
};

export class WatchedLinkCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WatchedLinkCheckError';
  }
}

const TRACKING_PARAMS = new Set([
  'origin',
  'queryid',
  'gclid',
  'fbclid',
  'msclkid',
  '_gl',
  'igshid',
  'ref',
  'referrer',
  'srsltid',
  'yclid',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'spm',
  'sc_uid'
]);

const UPPERCASE_TOKENS = new Set(['eu', 'uk', 'us', 'aed', 'bfl']);

function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function titleCase(value: string): string {
  return value
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (UPPERCASE_TOKENS.has(lower)) {
        return lower.toUpperCase();
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function watchedLinkId(normalizedUrl: string, siteKey: SiteKey = DEFAULT_WATCHED_LIST_SITE_KEY): string {
  const hash = hashString(normalizedUrl).toString(36);
  // Keep the historical `bfl-` prefix for BFL so existing stored IDs stay stable.
  return siteKey === DEFAULT_WATCHED_LIST_SITE_KEY ? `bfl-${hash}` : `${siteKey}-${hash}`;
}

export function watchedLinkNotificationId(linkId: string): number {
  // Negative IDs avoid colliding with tracked product IDs.
  return -(3000 + (hashString(linkId) % 100000));
}

type ParsedLink = {
  protocol: 'http:' | 'https:';
  host: string;
  pathname: string;
  params: [string, string][];
};

function decodeQueryPart(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value.replace(/\+/g, ' ');
  }
}

function encodeQueryPart(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, '+');
}

/**
 * Small parser for BFL links. React Native's global URL implementation is not
 * a full WHATWG URL, so the few fields we need are parsed directly.
 */
function parseLink(raw: string): ParsedLink | undefined {
  const match = /^(https?):\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?(?:#.*)?$/i.exec(raw.trim());
  if (!match) {
    return undefined;
  }
  const authority = match[2];
  if (!authority || !/^[a-z0-9.-]+$/i.test(authority) || authority.includes('@') || authority.includes(':')) {
    return undefined;
  }
  const protocol = `${match[1].toLowerCase()}:` as ParsedLink['protocol'];
  const pathname = match[3] || '/';
  const params: [string, string][] = [];
  if (match[4]) {
    for (const pair of match[4].split('&')) {
      if (!pair) { continue; }
      const separator = pair.indexOf('=');
      const key = separator >= 0 ? pair.slice(0, separator) : pair;
      const value = separator >= 0 ? pair.slice(separator + 1) : '';
      params.push([decodeQueryPart(key), decodeQueryPart(value)]);
    }
  }
  return { protocol, host: authority.toLowerCase(), pathname, params };
}

function paramValue(link: ParsedLink, name: string): string | undefined {
  const entry = link.params.find(([key]) => key === name);
  return entry?.[1];
}

function formatSizeFilter(rawSize: string): string {
  const match = /(?:shoe-size|size)\s+([a-z]{2})\s+(\d{2,3})/i.exec(rawSize);
  if (!match) {
    return `Size: ${titleCase(rawSize)}`;
  }
  const [, system, rawValue] = match;
  // BFL filter IDs compact half sizes (44.5 -> 445).
  const value = rawValue.length === 3 && rawValue.endsWith('5')
    ? `${rawValue.slice(0, 2)}.${rawValue.slice(2)}`
    : rawValue;
  return `Size: ${system.toUpperCase()} ${value}`;
}

type WatchedSearchRule = {
  path: RegExp;
  param?: string;
  extract?: (parsed: ParsedLink) => string | undefined;
};

/**
 * Search URLs are recognized per store using the same patterns Explore uses.
 * A query is required: a bare /search page is not a watchable search list.
 */
const WATCHED_SEARCH_RULES: Partial<Record<SiteKey, WatchedSearchRule>> = {
  noon: { path: /^\/uae-en\/search\/?$/i, param: 'q' },
  carrefour_uae: { path: /^\/mafuae\/en\/search\/?$/i, param: 'keyword' },
  nike_uae: { path: /^\/en\/search\/?$/i, param: 'q' },
  sun_sand_sports: { path: /^\/search\/?$/i, param: 'q' },
  level_shoes: { path: /^\/search\/?$/i, param: 'term' },
  ounass: {
    path: /^\/(?:women|men|kids)\/?$/i,
    extract: (parsed) => {
      const location = paramValue(parsed, 'fh_location');
      return location ? /\$s=([^/$]+)/i.exec(location)?.[1] : undefined;
    }
  },
  amazon_ae: { path: /^\/s\/?$/i, param: 'k' },
  adidas: { path: /^\/en\/search\/?$/i, param: 'q' },
  puma_uae: { path: /^\/ae\/en\/search\/?$/i, param: 'q' },
  decathlon_uae: { path: /^\/(?:pages\/)?search\/?$/i, param: 'q' },
  salomon_gcc: { path: /^\/search\/?$/i, param: 'q' },
  sephora_uae: { path: /^\/ae-en\/search\/?$/i, param: 'q' },
  faces_uae: { path: /^\/en\/search\/?$/i, param: 'q' },
  centrepoint_uae: { path: /^\/ae\/en\/search\/?$/i, param: 'q' },
  namshi: { path: /^\/uae-en\/search\/?$/i, param: 'q' },
  the_deal: { path: /^\/ae-en\/search\/?$/i, param: 'q' },
  hm_uae: { path: /^\/en\/search\/?$/i, param: 'q' },
  zara_uae: { path: /^\/ae\/en\/search\/?$/i, param: 'searchTerm' },
  ay_accessories: {
    path: /^(?:\/|\/shop\/?|\/wp-json\/wc\/store\/v1\/products\/?)$/i,
    extract: (parsed) => paramValue(parsed, 's') ?? paramValue(parsed, 'search')
  },
  sharaf_dg: {
    path: /^(?:\/search\/?|\/?)$/i,
    extract: (parsed) => paramValue(parsed, 'q') ?? paramValue(parsed, 's')
  }
};

function watchedSearchQuery(parsed: ParsedLink, source: WatchedListSource): string | undefined {
  const rule = WATCHED_SEARCH_RULES[source.siteKey];
  if (!rule || !rule.path.test(parsed.pathname)) {
    return undefined;
  }
  const raw = rule.extract ? rule.extract(parsed) : rule.param ? paramValue(parsed, rule.param) : undefined;
  if (!raw) {
    return undefined;
  }
  const query = normalizeSearchQuery(raw);
  return query.length >= 2 ? query : undefined;
}

function watchedSourceHostnames(source: WatchedListSource): string[] {
  if (source.hosts?.length) {
    return [source.host, ...source.hosts];
  }
  return [source.host, ...(getSiteByKey(source.siteKey)?.hostnames ?? [])];
}

function watchedSourceForHost(host: string): WatchedListSource | undefined {
  const normalized = host.toLowerCase();
  return WATCHED_LIST_SOURCES.find((source) => watchedSourceHostnames(source).some((candidate) => candidate.toLowerCase() === normalized));
}

function normalizeListingPath(pathname: string): string {
  const collapsed = pathname.replace(/\/{2,}/g, '/');
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

function discoveryParamKey(params: [string, string][]): string {
  return [...params]
    .filter(([key]) => {
      const lower = key.toLowerCase();
      return !TRACKING_PARAMS.has(lower) && !lower.startsWith('utm_');
    })
    .sort(([left], [right]) => left.toLowerCase().localeCompare(right.toLowerCase()))
    .map(([key, value]) => `${key.toLowerCase()}=${value}`)
    .join('&');
}

/** Reuse the curated label from the discovery source map when this exact listing is mapped. */
function discoveryLabelFor(source: WatchedListSource, parsed: ParsedLink): string | undefined {
  const targetPath = normalizeListingPath(parsed.pathname).replace(/\/+$/, '');
  const targetParams = discoveryParamKey(parsed.params);
  for (const collection of DISCOVERY_SOURCE_MAPS) {
    if (collection.siteKey !== source.siteKey || !collection.url) { continue; }
    const candidate = parseLink(collection.url);
    if (!candidate) { continue; }
    if (normalizeListingPath(candidate.pathname).replace(/\/+$/, '') !== targetPath) { continue; }
    if (discoveryParamKey(candidate.params) === targetParams) { return collection.label; }
  }
  return undefined;
}

const LISTING_PATH_NOISE = new Set(['shop', 'collections', 'collection', 'product-category', 'category', 'categories', 'c', 'p', 'products', 'store', 'en', 'ae', 'uae-en', 'en-ae', 'ae-en', 'mafuae', 'me-en']);

function humanizeListingPath(source: WatchedListSource, pathname: string): string {
  const segments = normalizeListingPath(pathname)
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try { return decodeURIComponent(segment); } catch { return segment; }
    })
    .map((segment) => segment
      .replace(/\.html?$/i, '')
      .replace(/-l\d+$/i, '')
      .replace(/-\d{4,}$/i, '')
      .replace(/[_+]+/g, '-'))
    .filter((segment) => !LISTING_PATH_NOISE.has(segment.toLowerCase()))
    .filter((segment) => /[a-z]{2,}/i.test(segment) && !/^\d+$/.test(segment) && !/^[a-z]?\d{3,}$/i.test(segment));
  const last = segments.slice(-2).join(' ');
  return last ? titleCase(last) : `${source.displayName} listing`;
}

function exampleLabelFor(source: WatchedListSource, parsed: ParsedLink): string | undefined {
  const targetPath = normalizeListingPath(parsed.pathname).replace(/\/+$/, '');
  const targetParams = discoveryParamKey(parsed.params);
  for (const example of source.examples) {
    if (example.kind === 'search') { continue; }
    const candidate = parseLink(example.url);
    if (!candidate) { continue; }
    if (normalizeListingPath(candidate.pathname).replace(/\/+$/, '') === targetPath && discoveryParamKey(candidate.params) === targetParams) {
      return example.label;
    }
  }
  return undefined;
}

function watchedListLabelFor(source: WatchedListSource, normalizedUrl: string, searchQuery?: string): string {
  if (searchQuery) {
    const parsed = parseLink(normalizedUrl);
    const genderFilters = source.siteKey === 'decathlon_uae' && parsed
      ? parsed.params
        .filter(([key]) => key === 'product_value_tags_gender_new[]')
        .map(([, value]) => value.trim())
        .filter(Boolean)
      : [];
    return `Search: ${searchQuery}${genderFilters.length ? ` · ${genderFilters.join(', ')}` : ''}`;
  }
  const parsed = parseLink(normalizedUrl);
  if (!parsed) {
    return `${source.displayName} listing`;
  }
  return exampleLabelFor(source, parsed) ?? discoveryLabelFor(source, parsed) ?? humanizeListingPath(source, parsed.pathname);
}

export function watchedLinkLabel(normalizedUrl: string): string {
  const parsed = parseLink(normalizedUrl);
  if (!parsed) {
    return 'BFL listing';
  }
  const segments = parsed.pathname
    .split('/')
    .filter(Boolean)
    .filter((segment) => !/^[a-z]{2}(?:-[a-z]{2})?$/i.test(segment));
  const pathLabel = titleCase(segments.slice(-2).join(' ')) || 'BFL listing';
  const parts = [pathLabel];

  const min = paramValue(parsed, 'min');
  const max = paramValue(parsed, 'max');
  if (min || max) {
    if (min && max) {
      parts.push(`AED ${min}-${max}`);
    } else if (min) {
      parts.push(`From AED ${min}`);
    } else if (max) {
      parts.push(`Up to AED ${max}`);
    }
  }

  const subCategory = paramValue(parsed, 'sub_cat');
  if (subCategory) {
    parts.push(titleCase(subCategory));
  }

  const size = paramValue(parsed, 'size');
  if (size) {
    parts.push(formatSizeFilter(size));
  }

  return parts.join(' · ');
}

const PRODUCT_LINK_MESSAGE = 'That is a product link. Paste a category, search or filtered listing link, or track it as a product instead.';

function unsupportedListingMessage(source: WatchedListSource, unsupportedQuery = false): string {
  if (unsupportedQuery) {
    return `That listing link from ${source.displayName} includes filters, sorting or pagination Qeemat can't reproduce. Paste a plain category, brand, sale, search or listing link — for example ${source.exampleUrl}.`;
  }
  return `That page isn't a category, brand, sale, search or other product listing Qeemat can watch. Paste a category, brand, sale, search or listing link from ${source.displayName} — for example ${source.exampleUrl}.`;
}

/**
 * Validate and normalize a store listing or search link. Filters are preserved;
 * only tracking parameters and fragments are removed. BFL keeps its historical
 * label, trailing-slash and error-message behavior for existing saved links.
 */
export function normalizeWatchedLinkUrl(rawUrl: string): WatchedLinkValidation {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, message: 'Paste a store listing or search link first.' };
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = parseLink(withScheme);
  if (!parsed) {
    return { ok: false, message: 'That does not look like a valid link.' };
  }

  const source = watchedSourceForHost(parsed.host);
  if (!source) {
    return { ok: false, message: 'Only supported store links can be watched right now.' };
  }

  const bfl = source.siteKey === 'brands_for_less';
  let pathname = normalizeListingPath(parsed.pathname);
  if (bfl && !pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(pathname)) {
    pathname += '/';
  }
  if (source.productPath.test(pathname)) {
    return {
      ok: false,
      message: bfl
        ? 'That is a product link. Paste a category or new-arrivals link, or track it as a product instead.'
        : PRODUCT_LINK_MESSAGE
    };
  }
  if (bfl && pathname.split('/').filter(Boolean).length <= 1) {
    return { ok: false, message: 'Paste a BFL new-arrivals or category link with filters.' };
  }

  const filtered: [string, string][] = [];
  for (const [key, value] of parsed.params) {
    const lower = key.toLowerCase();
    if (TRACKING_PARAMS.has(lower) || lower.startsWith('utm_')) {
      continue;
    }
    filtered.push([key, value]);
  }
  const search = filtered
    .sort(([left], [right]) => left.toLowerCase().localeCompare(right.toLowerCase()))
    .map(([key, value]) => `${encodeQueryPart(key)}=${encodeQueryPart(value)}`)
    .join('&');
  const searchQuery = watchedSearchQuery(parsed, source);
  if (!searchQuery && !source.listingPath.test(`${pathname}${search ? `?${search}` : ''}`)) {
    if (bfl) {
      return { ok: false, message: 'Paste a BFL new-arrivals or category link with filters.' };
    }
    return { ok: false, message: unsupportedListingMessage(source, source.listingPath.test(pathname) && Boolean(search)) };
  }

  const rawNormalizedUrl = `https://${source.host}${pathname}${search ? `?${search}` : ''}`;
  const normalizedUrl = !searchQuery && source.canonicalListingUrl
    ? source.canonicalListingUrl(rawNormalizedUrl)
    : rawNormalizedUrl;
  const label = bfl
    ? watchedLinkLabel(normalizedUrl)
    : watchedListLabelFor(source, normalizedUrl, searchQuery);
  return {
    ok: true,
    url: normalizedUrl,
    id: watchedLinkId(normalizedUrl, source.siteKey),
    label,
    siteKey: source.siteKey
  };
}

/**
 * Query for a supported watched-list search URL, or undefined for a listing.
 * Used by the checker to choose the search parser and API fetch endpoint.
 */
export function watchedListSearchQueryForUrl(normalizedUrl: string, siteKey?: SiteKey): string | undefined {
  const parsed = parseLink(normalizedUrl);
  const source = getWatchedListSource(siteKey ?? watchedSourceForHost(parsed?.host ?? '')?.siteKey);
  return parsed && source ? watchedSearchQuery(parsed, source) : undefined;
}

/**
 * URL requested by the checker. Verified paginated sources build their own
 * page URL (page/p/currentPage/start+sz/fh_start_index); API listings resolve
 * to their provider endpoint; other searches stay on the storefront HTML
 * except AY, whose storefront search is resolved to its WooCommerce Store API
 * search feed.
 */
export function watchedListRequestUrl(normalizedUrl: string, siteKey: SiteKey, page = 1): string {
  const source = getWatchedListSource(siteKey);
  if (!source) {
    return normalizedUrl;
  }
  const requestedPage = Math.max(1, Math.floor(page));
  if (source.pagination?.pageUrl) {
    return source.pagination.pageUrl(normalizedUrl, requestedPage);
  }
  const parsed = parseLink(normalizedUrl);
  const searchQuery = parsed ? watchedSearchQuery(parsed, source) : undefined;
  const base = searchQuery
    ? (source.siteKey === 'ay_accessories'
      ? `https://ay-accessories.com/wp-json/wc/store/v1/products?per_page=100&search=${encodeURIComponent(searchQuery)}`
      : normalizedUrl)
    : source.fetchMode === 'api' && source.fetchUrl ? source.fetchUrl(normalizedUrl) : normalizedUrl;
  // Provider feeds (Shopify products.json, Woo Store API) accept `page=N`.
  const paginatedApi = source.fetchMode === 'api' && base !== normalizedUrl && (!searchQuery || source.pagination?.search === true);
  if (requestedPage <= 1 || !paginatedApi) {
    return base;
  }
  return `${base}${base.includes('?') ? '&' : '?'}page=${requestedPage}`;
}

function isBlockedPage(html: string): boolean {
  const normalized = html.toLowerCase();
  return (
    normalized.includes('just a moment') ||
    normalized.includes('performing security verification') ||
    normalized.includes('cf_chl_opt') ||
    normalized.includes('cf-browser-verify') ||
    normalized.includes('attention required')
  );
}

function isChallengePage(html: string): boolean {
  return isBlockedPage(html) ||
    /reference&#|access denied|robot check|id=["']captchacharacters["']|\/errors\/validateCaptcha|verify (?:that )?you are (?:a )?human|request blocked|datadome/i.test(html);
}

/** True when later-page handling must treat the body as a challenge, never as an empty end-of-list page. */
export function isWatchedListChallengeHtml(html: string): boolean {
  return isChallengePage(html);
}

/**
 * Android WebView renders JSON responses as `<pre>{...}</pre>`. Provider feeds
 * that fall back to the WebView must be unwrapped back to JSON before parsing.
 */
function unwrapProviderJsonHtml(html: string): string {
  const trimmed = html.trim();
  if (!/^<(?:html|pre)[\s>]/i.test(trimmed)) {
    return html;
  }
  const match = /<pre\b[^>]*>([\s\S]*?)<\/pre>/i.exec(trimmed);
  if (!match) {
    return html;
  }
  return match[1]
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, '&');
}

function isExplicitEmptyListing(html: string): boolean {
  // Templates and scripts can contain empty-state copy even when the visible
  // grid has products (e.g. Sharaf DG's Algolia hit template), so only visible
  // markup decides whether a page intentionally reports no items.
  const visible = html
    .replace(/<script\b[\s\S]*?<\/script(?:\s[^>]*)?>/gi, ' ')
    .replace(/<template\b[\s\S]*?<\/template(?:\s[^>]*)?>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style(?:\s[^>]*)?>/gi, ' ');
  return /\b0\s+(?:items|products|results)\b|no (?:products|results|items|matches)\b|did not match|couldn['’]t find|no products found|nothing (?:was )?found/i.test(visible);
}

function toWatchedProduct(product: ReturnType<typeof parseDiscoveryListing>[number]): WatchedLinkProduct {
  return {
    id: product.id,
    title: product.title,
    url: product.url,
    brand: product.brand && product.brand !== 'Other brands' ? product.brand : undefined,
    imageUrl: product.imageUrl,
    priceMinor: product.priceMinor,
    currency: product.currency
  };
}

function searchRequestFor(source: WatchedListSource, url: string): SearchRequest {
  return {
    id: `watched-search-${source.siteKey}`,
    label: 'Product search',
    category: 'general',
    siteKey: source.siteKey,
    provider: source.siteKey === 'ay_accessories' ? 'woocommerce' : 'html',
    url: watchedListRequestUrl(url, source.siteKey)
  };
}

function parseWatchedSearchHtml(
  html: string,
  link: Pick<WatchedLink, 'id' | 'url' | 'label'> & { siteKey?: SiteKey },
  source: WatchedListSource,
  query: string,
  observedAt: string
): WatchedLinkProduct[] {
  const page = parseSearchPage(html, searchRequestFor(source, link.url), query, observedAt);
  if (!page) {
    if (isChallengePage(html)) {
      throw new WatchedLinkCheckError(`${source.displayName} showed a security challenge instead of search results. Try again later.`);
    }
    throw new WatchedLinkCheckError(`Qeemat could not read products from this ${source.shortName} search. Try again later.`);
  }
  return page.products.slice(0, MAX_WATCHED_LINK_PRODUCTS).map(toWatchedProduct);
}

/**
 * Parse a fetched watched listing (HTML storefront, provider JSON, or store
 * search page). A challenge page or an unrecognized page is an error; a page
 * that explicitly says it has no items is a valid empty result. BFL keeps its
 * historical product-listing requirement and error copy.
 */
export function parseWatchedLinkHtml(
  html: string,
  link: Pick<WatchedLink, 'id' | 'url' | 'label'> & { siteKey?: SiteKey },
  observedAt = new Date().toISOString()
): WatchedLinkProduct[] {
  const sourceConfig = getWatchedListSource(link.siteKey) ?? WATCHED_LIST_SOURCES[0];
  const parsedLink = parseLink(link.url);
  const searchQuery = parsedLink && sourceConfig.siteKey !== 'brands_for_less'
    ? watchedSearchQuery(parsedLink, sourceConfig)
    : undefined;
  const payload = sourceConfig.provider === 'html' ? html : unwrapProviderJsonHtml(html);
  if (searchQuery) {
    return parseWatchedSearchHtml(payload, link, sourceConfig, searchQuery, observedAt);
  }

  if (sourceConfig.siteKey !== 'brands_for_less') {
    const source: DiscoveryCollection = {
      id: `watched-${link.id}`,
      label: link.label,
      category: 'general',
      siteKey: sourceConfig.siteKey,
      url: link.url,
      provider: sourceConfig.provider
    };
    let products: ReturnType<typeof parseDiscoveryListing>;
    try {
      products = parseDiscoveryListing(payload, source, observedAt);
    } catch {
      throw new WatchedLinkCheckError(`Qeemat could not read products from this ${sourceConfig.shortName} link. Try again later.`);
    }
    // Some storefront listing pages (e.g. Sephora's rendered category grid)
    // use the same current markup as their search pages instead of the feed
    // parser's legacy formats. Reuse the rendered-markup reader before giving up.
    if (!products.length) {
      try {
        products = parseRenderedSearch(payload, sourceConfig.siteKey, observedAt) ?? [];
      } catch {
        products = [];
      }
    }
    // Sponsored Amazon cards carry a "Sponsored Ad –" title prefix; they are
    // paid placements rather than stable new arrivals. Organic cards only.
    products = products.filter((product) => !/^Sponsored\s+Ad\b/i.test(product.title));
    if (!products.length) {
      if (sourceConfig.provider !== 'html') {
        // A valid provider JSON response with no items is an explicit empty
        // listing (e.g. a WooCommerce category that currently has no products).
        return [];
      }
      if (isChallengePage(payload)) {
        throw new WatchedLinkCheckError(`${sourceConfig.displayName} showed a security challenge instead of the listing. Try again later.`);
      }
      if (isExplicitEmptyListing(payload)) {
        return [];
      }
      throw new WatchedLinkCheckError(`Qeemat could not read products from this ${sourceConfig.shortName} link. Try again later.`);
    }
    return products.slice(0, MAX_WATCHED_LINK_PRODUCTS).map(toWatchedProduct);
  }

  const brandPage = isBflBrandUrl(link.url);
  if (brandPage && isChallengePage(html)) {
    throw new WatchedLinkCheckError('Brands For Less blocked this check or requested verification. Try again later.');
  }
  if (brandPage && bflListingCount(html) === 0 && !/\bhover_view_content\b/.test(html)) {
    return [];
  }
  const hasListing = /<[^>]+\bid=["']product-listing["']/i.test(html);
  if (!hasListing) {
    if (isBlockedPage(html)) {
      throw new WatchedLinkCheckError(`${sourceConfig.displayName} showed a Cloudflare challenge instead of the listing. Try again later.`);
    }
    throw new WatchedLinkCheckError(`The page did not show a ${sourceConfig.shortName} product listing. Make sure the link opens a category or new-arrivals page.`);
  }

  const source: DiscoveryCollection = {
    id: `watched-${link.id}`,
    label: link.label,
    category: 'general',
    siteKey: sourceConfig.siteKey,
    url: link.url,
    provider: 'html'
  };
  const products = parseDiscoveryListing(html, source, observedAt);
  if (brandPage && !products.length) {
    throw new WatchedLinkCheckError('Qeemat could not read the BFL brand grid. Open the link to check the listing, then try again.');
  }
  if (!products.length) {
    if (isExplicitEmptyListing(html)) {
      return [];
    }
    throw new WatchedLinkCheckError(`Qeemat could not read products from this ${sourceConfig.shortName} link. Try again later.`);
  }
  return products.slice(0, MAX_WATCHED_LINK_PRODUCTS).map(toWatchedProduct);
}

export function applyWatchedLinkCheck(
  link: WatchedLink,
  products: WatchedLinkProduct[],
  checkedAt: string,
  scan?: { pagesScanned?: number; truncated?: boolean }
): { link: WatchedLink; newProducts: WatchedLinkProduct[]; firstCheck: boolean } {
  const firstCheck = !link.lastSuccessAt;
  const known = new Set(link.knownProductIds);
  const ignoredProductIds = link.ignoredProductIds ?? [];
  const ignored = new Set(ignoredProductIds);
  const previousById = new Map(link.products.map((product) => [product.id, product]));
  const legacyFirstSeenAt = link.lastSuccessAt ?? link.createdAt ?? checkedAt;
  const enrichedProducts = products.map((product) => {
    if (firstCheck) {
      return { ...product, firstSeenAt: checkedAt };
    }
    if (!known.has(product.id)) {
      return { ...product, firstSeenAt: checkedAt };
    }
    const existingFirstSeenAt = previousById.get(product.id)?.firstSeenAt;
    return { ...product, firstSeenAt: existingFirstSeenAt || legacyFirstSeenAt };
  });
  const newProducts = firstCheck
    ? []
    : enrichedProducts.filter((product) => !known.has(product.id) && !ignored.has(product.id));
  return {
    firstCheck,
    newProducts,
    link: {
      ...link,
      siteKey: link.siteKey ?? DEFAULT_WATCHED_LIST_SITE_KEY,
      lastCheckedAt: checkedAt,
      lastSuccessAt: checkedAt,
      lastError: undefined,
      knownProductIds: enrichedProducts.map((product) => product.id),
      ignoredProductIds: [...ignoredProductIds],
      products: enrichedProducts,
      newProductIds: newProducts.map((product) => product.id),
      newDetectedAt: newProducts.length ? checkedAt : undefined,
      newAcknowledgedAt: undefined,
      scanPages: scan?.pagesScanned ?? 1,
      scanTruncated: scan?.truncated ?? false
    }
  };
}

export function markWatchedLinkFailed(link: WatchedLink, checkedAt: string, message: string): WatchedLink {
  return {
    ...link,
    lastCheckedAt: checkedAt,
    lastError: message
  };
}

export function notificationForWatchedLink(
  link: Pick<WatchedLink, 'id' | 'label'> & { siteKey?: SiteKey },
  newProducts: WatchedLinkProduct[]
): WatchedLinkNotification | undefined {
  if (!newProducts.length) {
    return undefined;
  }
  const source = getWatchedListSource(link.siteKey) ?? WATCHED_LIST_SOURCES[0];
  const count = newProducts.length;
  const detail = count === 1
    ? newProducts[0].title
    : `${newProducts[0].title} +${count - 1} more`;
  return {
    title: count === 1 ? `New ${source.notificationLabel} product` : `${count} new ${source.notificationLabel} products`,
    message: `${link.label}: ${detail}`.slice(0, 180),
    notificationId: watchedLinkNotificationId(link.id),
    watchedListId: link.id
  };
}

/** Per-list new-product notifications default to on; only an explicit false mutes them. */
export function areWatchedLinkNotificationsEnabled(link: Pick<WatchedLink, 'notifyNewProducts'>): boolean {
  return link.notifyNewProducts !== false;
}

type WatchedLinkNewInput = Pick<WatchedLink, 'newProductIds'> & { ignoredProductIds?: string[] };
type WatchedLinkUnreadState = Pick<WatchedLink, 'newProductIds' | 'newAcknowledgedAt'> & { ignoredProductIds?: string[] };
type WatchedLinkProductsInput = Pick<WatchedLink, 'products' | 'newProductIds'> & { ignoredProductIds?: string[] };

function effectiveNewProductIds(link: WatchedLinkNewInput): string[] {
  const ignored = link.ignoredProductIds;
  if (!ignored?.length) {
    return link.newProductIds;
  }
  const ignoredIds = new Set(ignored);
  return link.newProductIds.filter((id) => !ignoredIds.has(id));
}

export function totalNewWatchedProducts(links: WatchedLinkNewInput[]): number {
  return links.reduce((total, link) => total + effectiveNewProductIds(link).length, 0);
}

export function isWatchedLinkUnread(link: WatchedLinkUnreadState): boolean {
  return watchedLinkUnreadCount(link) > 0;
}

export function watchedLinkUnreadCount(link: WatchedLinkUnreadState): number {
  const count = effectiveNewProductIds(link).length;
  return count > 0 && !link.newAcknowledgedAt ? count : 0;
}

export function totalUnreadWatchedProducts(links: WatchedLinkUnreadState[]): number {
  return links.reduce((total, link) => total + watchedLinkUnreadCount(link), 0);
}

/** Marks the current new items as seen without forgetting them; cleared by the next successful check. */
export function acknowledgeWatchedLink(link: WatchedLink, acknowledgedAt = new Date().toISOString()): WatchedLink {
  if (!link.newProductIds.length) {
    return link;
  }
  return { ...link, newAcknowledgedAt: acknowledgedAt };
}

function timestampValue(value: string | undefined): number {
  if (!value) {
    return Number.NEGATIVE_INFINITY;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
}

/**
 * Products the user has not seen yet come first in listing order, followed by
 * the remaining products newest-first (ties keep their original listing order).
 */
export function orderedWatchedLinkProducts(link: Pick<WatchedLink, 'products' | 'newProductIds'>): WatchedLinkProduct[] {
  const newIds = new Set(link.newProductIds);
  const newProducts: WatchedLinkProduct[] = [];
  const remaining: { product: WatchedLinkProduct; index: number }[] = [];
  link.products.forEach((product, index) => {
    if (newIds.has(product.id)) {
      newProducts.push(product);
    } else {
      remaining.push({ product, index });
    }
  });
  remaining.sort((left, right) => {
    const leftTime = timestampValue(left.product.firstSeenAt);
    const rightTime = timestampValue(right.product.firstSeenAt);
    if (leftTime !== rightTime) {
      return rightTime > leftTime ? 1 : -1;
    }
    return left.index - right.index;
  });
  return [...newProducts, ...remaining.map(({ product }) => product)];
}

export function isWatchedProductIgnored(link: { ignoredProductIds?: string[] }, productId: string): boolean {
  return (link.ignoredProductIds ?? []).includes(productId);
}

/** Ordered products with per-list ignored items hidden. */
export function visibleWatchedLinkProducts(link: WatchedLinkProductsInput): WatchedLinkProduct[] {
  const ordered = orderedWatchedLinkProducts(link);
  const ignored = link.ignoredProductIds;
  if (!ignored?.length) {
    return ordered;
  }
  const ignoredIds = new Set(ignored);
  return ordered.filter((product) => !ignoredIds.has(product.id));
}

/**
 * Hides a product from this list. The snapshot and known IDs stay intact so it
 * can be restored later, and its current new flag is pruned so it never counts
 * as unread again.
 */
export function ignoreWatchedLinkProduct(link: WatchedLink, productId: string): WatchedLink {
  const ignored = link.ignoredProductIds ?? [];
  const ignoredProductIds = ignored.includes(productId)
    ? [...ignored]
    : [...ignored, productId].slice(-MAX_IGNORED_WATCHED_PRODUCTS);
  const newProductIds = link.newProductIds.filter((id) => id !== productId);
  return {
    ...link,
    ignoredProductIds,
    newProductIds,
    newDetectedAt: newProductIds.length ? link.newDetectedAt : undefined,
    newAcknowledgedAt: newProductIds.length ? link.newAcknowledgedAt : undefined
  };
}

/** Shows an ignored product again; restoring never marks it as new. */
export function restoreWatchedLinkProduct(link: WatchedLink, productId: string): WatchedLink {
  return {
    ...link,
    ignoredProductIds: (link.ignoredProductIds ?? []).filter((id) => id !== productId)
  };
}

export type WatchedProductRemovalRecovery = {
  productId: string;
  wasNew: boolean;
  newProductIndex: number;
  newDetectedAt?: string;
  newAcknowledgedAt?: string;
  lastSuccessAt?: string;
};

/** Snapshot the visibility and NEW state removed by an immediate undoable ignore. */
export function captureWatchedProductRemovalRecovery(
  link: Pick<WatchedLink, 'newProductIds' | 'newDetectedAt' | 'newAcknowledgedAt' | 'lastSuccessAt'>,
  productId: string
): WatchedProductRemovalRecovery {
  const newProductIndex = link.newProductIds.indexOf(productId);
  return {
    productId,
    wasNew: newProductIndex >= 0,
    newProductIndex,
    newDetectedAt: link.newDetectedAt,
    newAcknowledgedAt: link.newAcknowledgedAt,
    lastSuccessAt: link.lastSuccessAt
  };
}

/**
 * Undo an immediate removal. Unlike the "Restore removed products" row, an
 * Undo puts the product back in the New section and restores the NEW
 * timestamps only when the product is still in the same snapshot and no
 * newer successful check superseded it. Current discoveries made while the
 * product was hidden are preserved.
 */
export function restoreWatchedProductWithRecovery(
  link: WatchedLink,
  recovery: WatchedProductRemovalRecovery
): WatchedLink {
  const ignoredProductIds = (link.ignoredProductIds ?? []).filter((id) => id !== recovery.productId);
  const productPresent = link.products.some((product) => product.id === recovery.productId);
  const snapshotChanged = Boolean(link.lastSuccessAt && link.lastSuccessAt !== recovery.lastSuccessAt);
  if (!recovery.wasNew || !productPresent || snapshotChanged) {
    return { ...link, ignoredProductIds };
  }
  const hadNewItems = link.newProductIds.length > 0;
  const newProductIds = link.newProductIds.filter((id) => id !== recovery.productId);
  const insertionIndex = Math.max(0, Math.min(recovery.newProductIndex, newProductIds.length));
  newProductIds.splice(insertionIndex, 0, recovery.productId);
  return {
    ...link,
    ignoredProductIds,
    newProductIds,
    newDetectedAt: hadNewItems ? link.newDetectedAt : recovery.newDetectedAt,
    newAcknowledgedAt: hadNewItems ? link.newAcknowledgedAt : recovery.newAcknowledgedAt
  };
}

function priceValue(priceMinor: number | undefined): number | undefined {
  return typeof priceMinor === 'number' && Number.isFinite(priceMinor) ? priceMinor : undefined;
}

/**
 * Sort visible (non-ignored) products without mutating the stored snapshot.
 * Ties keep original listing order. Products without a price sort last for
 * both price directions; price ties break by firstSeenAt descending.
 */
export function sortWatchedLinkProducts(link: WatchedLinkProductsInput, sort: WatchedProductSort): WatchedLinkProduct[] {
  if (sort === 'new_first') {
    return visibleWatchedLinkProducts(link);
  }
  const ignoredIds = new Set(link.ignoredProductIds ?? []);
  const entries = link.products
    .map((product, index) => ({ product, index }))
    .filter(({ product }) => !ignoredIds.has(product.id));

  if (sort === 'added_newest' || sort === 'added_oldest') {
    entries.sort((left, right) => {
      const leftTime = timestampValue(left.product.firstSeenAt);
      const rightTime = timestampValue(right.product.firstSeenAt);
      if (leftTime !== rightTime) {
        if (sort === 'added_newest') {
          return rightTime > leftTime ? 1 : -1;
        }
        return leftTime < rightTime ? -1 : 1;
      }
      return left.index - right.index;
    });
    return entries.map(({ product }) => product);
  }

  entries.sort((left, right) => {
    const leftPrice = priceValue(left.product.priceMinor);
    const rightPrice = priceValue(right.product.priceMinor);
    if (leftPrice !== undefined && rightPrice !== undefined) {
      if (leftPrice !== rightPrice) {
        if (sort === 'price_asc') {
          return leftPrice < rightPrice ? -1 : 1;
        }
        return leftPrice > rightPrice ? -1 : 1;
      }
    } else if (leftPrice !== undefined) {
      return -1;
    } else if (rightPrice !== undefined) {
      return 1;
    }
    const leftTime = timestampValue(left.product.firstSeenAt);
    const rightTime = timestampValue(right.product.firstSeenAt);
    if (leftTime !== rightTime) {
      return rightTime > leftTime ? 1 : -1;
    }
    return left.index - right.index;
  });
  return entries.map(({ product }) => product);
}

function compareTimestampsDescending(left: string | undefined, right: string | undefined): number {
  const leftTime = timestampValue(left);
  const rightTime = timestampValue(right);
  if (leftTime === rightTime) {
    return 0;
  }
  return leftTime > rightTime ? -1 : 1;
}

/**
 * Watchlist display order: unread lists, then lists that still have new items
 * (even after acknowledgement), then most recently checked, then newest list.
 */
export function sortWatchedListsForDisplay(links: WatchedLink[]): WatchedLink[] {
  return [...links].sort((left, right) => {
    const leftUnread = isWatchedLinkUnread(left);
    const rightUnread = isWatchedLinkUnread(right);
    if (leftUnread !== rightUnread) {
      return leftUnread ? -1 : 1;
    }
    const leftHasNew = effectiveNewProductIds(left).length > 0;
    const rightHasNew = effectiveNewProductIds(right).length > 0;
    if (leftHasNew !== rightHasNew) {
      return leftHasNew ? -1 : 1;
    }
    return compareTimestampsDescending(left.lastCheckedAt, right.lastCheckedAt)
      || compareTimestampsDescending(left.createdAt, right.createdAt);
  });
}
