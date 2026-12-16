/* eslint-disable no-bitwise -- FNV-1a hash for stable link and notification IDs. */
import type { DiscoveryCollection } from './discovery';
import { parseDiscoveryListing } from './discoveryListings';

export const MAX_WATCHED_LINKS = 8;
export const MAX_WATCHED_LINK_PRODUCTS = 120;

export type WatchedLinkProduct = {
  id: string;
  title: string;
  url: string;
  brand?: string;
  imageUrl?: string;
  priceMinor?: number;
  currency: string;
};

export type WatchedLink = {
  id: string;
  url: string;
  label: string;
  createdAt: string;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  /** IDs seen on the most recent successful check, used for the next diff. */
  knownProductIds: string[];
  /** Current products from the most recent successful check. */
  products: WatchedLinkProduct[];
  /** IDs that appeared since the previous successful check. */
  newProductIds: string[];
  newDetectedAt?: string;
};

export type WatchedLinkValidation =
  | { ok: true; url: string; id: string; label: string }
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

export function watchedLinkId(normalizedUrl: string): string {
  return `bfl-${hashString(normalizedUrl).toString(36)}`;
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
      message: 'That is a product link. Paste a category or new-arrivals link, or track the product from Add product.'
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
    label: watchedLinkLabel(normalizedUrl)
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
  link: Pick<WatchedLink, 'id' | 'url' | 'label'>,
  observedAt = new Date().toISOString()
): WatchedLinkProduct[] {
  const hasListing = /<[^>]+\bid=["']product-listing["']/i.test(html);
  if (!hasListing) {
    if (isBlockedPage(html)) {
      throw new WatchedLinkCheckError('Brands For Less showed a Cloudflare challenge instead of the listing. Try again later.');
    }
    throw new WatchedLinkCheckError('The page did not show a BFL product listing. Make sure the link opens a category or new-arrivals page.');
  }

  const source: DiscoveryCollection = {
    id: `watched-${link.id}`,
    label: link.label,
    category: 'general',
    siteKey: 'brands_for_less',
    url: link.url,
    provider: 'html'
  };
  const products = parseDiscoveryListing(html, source, observedAt);
  if (!products.length) {
    if (isExplicitEmptyListing(html)) {
      return [];
    }
    throw new WatchedLinkCheckError('Qeemat could not read products from this BFL link. Try again later.');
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
  const newProducts = firstCheck ? [] : products.filter((product) => !known.has(product.id));
  return {
    firstCheck,
    newProducts,
    link: {
      ...link,
      lastCheckedAt: checkedAt,
      lastSuccessAt: checkedAt,
      lastError: undefined,
      knownProductIds: products.map((product) => product.id),
      products,
      newProductIds: newProducts.map((product) => product.id),
      newDetectedAt: newProducts.length ? checkedAt : undefined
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
  link: Pick<WatchedLink, 'id' | 'label'>,
  newProducts: WatchedLinkProduct[]
): WatchedLinkNotification | undefined {
  if (!newProducts.length) {
    return undefined;
  }
  const count = newProducts.length;
  const detail = count === 1
    ? newProducts[0].title
    : `${newProducts[0].title} +${count - 1} more`;
  return {
    title: count === 1 ? 'New BFL product' : `${count} new BFL products`,
    message: `${link.label}: ${detail}`.slice(0, 180),
    notificationId: watchedLinkNotificationId(link.id)
  };
}

export function totalNewWatchedProducts(links: WatchedLink[]): number {
  return links.reduce((total, link) => total + link.newProductIds.length, 0);
}
