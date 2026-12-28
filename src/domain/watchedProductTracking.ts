import { cleanUrl } from './sites';
import type { SiteKey, TrackedProduct } from './types';
import type { WatchedLinkProduct } from './watchedLinks';

function normalizedKey(url: string): string {
  const cleaned = cleanUrl(url).trim();
  if (!cleaned) { return ''; }
  const withoutScheme = cleaned.replace(/^https?:\/\//i, '');
  const queryIndex = withoutScheme.indexOf('?');
  const beforeQuery = queryIndex >= 0 ? withoutScheme.slice(0, queryIndex) : withoutScheme;
  const query = queryIndex >= 0 ? withoutScheme.slice(queryIndex) : '';
  const slashIndex = beforeQuery.indexOf('/');
  const host = (slashIndex >= 0 ? beforeQuery.slice(0, slashIndex) : beforeQuery).toLowerCase();
  const pathname = (slashIndex >= 0 ? beforeQuery.slice(slashIndex) : '/').replace(/\/+$/, '') || '/';
  // Tracked URLs are canonicalized to https; treat http/https links as the same product.
  return `https://${host}${pathname}${query}`;
}

function baseKey(key: string): string {
  const queryIndex = key.indexOf('?');
  return queryIndex >= 0 ? key.slice(0, queryIndex) : key;
}

/**
 * Find an individually tracked product matching a watched-list snapshot row.
 * Exact cleaned URLs (including variant query params) win; otherwise a match
 * on the same product base URL is accepted so a tracked variant of the same
 * product still surfaces as "Tracked". The most recently updated tracker wins.
 */
export function findTrackedProductForWatchedProduct(
  watchedProduct: Pick<WatchedLinkProduct, 'url'>,
  siteKey: SiteKey,
  trackedProducts: TrackedProduct[]
): TrackedProduct | undefined {
  const targetKey = normalizedKey(watchedProduct.url);
  if (!targetKey) { return undefined; }
  const targetBase = baseKey(targetKey);
  const candidates = trackedProducts
    .filter((product) => product.siteKey === siteKey)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || right.id - left.id);

  for (const product of candidates) {
    const candidateUrls = [product.canonicalUrl, product.url, product.variant?.url]
      .filter((value): value is string => typeof value === 'string' && value.length > 0);
    if (candidateUrls.some((url) => normalizedKey(url) === targetKey)) {
      return product;
    }
  }
  for (const product of candidates) {
    const candidateUrls = [product.canonicalUrl, product.url, product.variant?.url]
      .filter((value): value is string => typeof value === 'string' && value.length > 0);
    if (candidateUrls.some((url) => baseKey(normalizedKey(url)) === targetBase)) {
      return product;
    }
  }
  return undefined;
}
