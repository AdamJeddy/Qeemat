/* eslint-disable no-bitwise -- FNV-1a hash for stable link and notification IDs. */
import type { DiscoveryCollection } from './discovery';
import { parseDiscoveryListing } from './discoveryListings';
import type { SiteKey } from './types';

export const MAX_WATCHED_LINKS = 8;
export const MAX_WATCHED_LINK_PRODUCTS = 120;
export const MAX_IGNORED_WATCHED_PRODUCTS = 500;
export const DEFAULT_WATCHED_LIST_SITE_KEY: SiteKey = 'brands_for_less';

export type WatchedProductSort = 'new_first' | 'price_asc' | 'price_desc' | 'added_newest' | 'added_oldest';

export type WatchedListSource = {
  siteKey: SiteKey;
  displayName: string;
  shortName: string;
  notificationLabel: string;
  exampleUrl: string;
  placeholder: string;
};

/** Stores whose listing pages can be watched. BFL is the only supported source for now. */
export const WATCHED_LIST_SOURCES: WatchedListSource[] = [
  {
    siteKey: 'brands_for_less',
    displayName: 'Brands For Less',
    shortName: 'BFL',
    notificationLabel: 'BFL',
    exampleUrl: 'https://www.brandsforless.com/en-ae/new-arrivals/',
    placeholder: 'https://www.brandsforless.com/en-ae/new-arrivals/...'
  }
];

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
};

export type WatchedLinkValidation =
  | { ok: true; url: string; id: string; label: string; siteKey: SiteKey }
  | { ok: false; message: string };

export type WatchedLinkNotification = {
  title: string;
  message: string;
  notificationId: number;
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
  'referrer'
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

/**
 * Validate and normalize a BFL listing link. Filters are preserved; only
 * known tracking parameters and fragments are removed.
 */
export function normalizeWatchedLinkUrl(rawUrl: string): WatchedLinkValidation {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, message: 'Paste a Brands For Less link first.' };
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = parseLink(withScheme);
  if (!parsed) {
    return { ok: false, message: 'That does not look like a valid link.' };
  }

  if (parsed.host !== 'brandsforless.com' && parsed.host !== 'www.brandsforless.com') {
    return { ok: false, message: 'Only Brands For Less links can be watched right now.' };
  }

  let pathname = parsed.pathname.replace(/\/{2,}/g, '/');
  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  if (/\/p(?:\/|$)/i.test(pathname)) {
    return {
      ok: false,
      message: 'That is a product link. Paste a category or new-arrivals link, or track it as a product instead.'
    };
  }
  const pathSegments = pathname.split('/').filter(Boolean);
  if (pathSegments.length <= 1) {
    return { ok: false, message: 'Paste a BFL new-arrivals or category link with filters.' };
  }
  if (!pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(pathname)) {
    pathname += '/';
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
  const normalizedUrl = `https://www.brandsforless.com${pathname}${search ? `?${search}` : ''}`;
  return {
    ok: true,
    url: normalizedUrl,
    id: watchedLinkId(normalizedUrl),
    label: watchedLinkLabel(normalizedUrl),
    siteKey: DEFAULT_WATCHED_LIST_SITE_KEY
  };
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

function isExplicitEmptyListing(html: string): boolean {
  return /\b0\s+items\b|no (?:products|results|items|matches)\b|did not match|couldn['’]t find|no products found/i.test(html);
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

/**
 * Parse a rendered BFL listing page. A challenge page or an unrecognized page
 * is an error; a listing that explicitly says it has no items is a valid empty
 * result.
 */
export function parseWatchedLinkHtml(
  html: string,
  link: Pick<WatchedLink, 'id' | 'url' | 'label'> & { siteKey?: SiteKey },
  observedAt = new Date().toISOString()
): WatchedLinkProduct[] {
  const sourceConfig = getWatchedListSource(link.siteKey) ?? WATCHED_LIST_SOURCES[0];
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
  checkedAt: string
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
      newAcknowledgedAt: undefined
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
    notificationId: watchedLinkNotificationId(link.id)
  };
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
