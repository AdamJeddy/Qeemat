import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';

export function isBflBrandUrl(url: string): boolean {
  return /^https:\/\/(?:www\.)?brandsforless\.com\/en-ae\/brands\/[^/?#]+\/?(?:[?#]|$)/i.test(url);
}

// Mobile "N Item" and desktop "N Items" must agree when both are present.
export function bflListingCount(html: string): number | undefined {
  const visible = html.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const start = visible.search(/<[^>]+\bid=["']product-listing["']/i);
  if (start < 0) { return undefined; }
  const counts = new Set<number>();
  for (const match of visible.slice(start).matchAll(/<(?:span|div)\b[^>]*\bclass=["'][^"']*\b(?:category_count|product_counts)\b[^"']*["'][^>]*>\s*(\d+)\s+items?\s*<\/(?:span|div)>/gi)) {
    counts.add(Number(match[1]));
  }
  return counts.size === 1 ? [...counts][0] : undefined;
}

/** BFL keeps its original webview-first fetcher and label rules. */
const source: WatchedListSource = {
  siteKey: 'brands_for_less',
  displayName: 'Brands For Less',
  shortName: 'BFL',
  notificationLabel: 'BFL',
  host: 'www.brandsforless.com',
  exampleUrl: 'https://www.brandsforless.com/en-ae/new-arrivals/',
  placeholder: 'https://www.brandsforless.com/en-ae/new-arrivals/...',
  provider: 'html',
  fetchMode: 'webview_first',
  listingPath: /^\/en-ae\/.+/,
  productPath: /\/p(?:\/|$)/i,
  pagination: {
    maxPages: 3,
    search: true,
    pageUrl: (url, page) => page <= 1 ? stripWatchedListQueryParams(url, ['page']) : replaceWatchedListQueryParams(url, [['page', page]]),
    // BFL's Algolia grid renders an empty product-listing shell beyond the
    // last page (still showing the total item count). The normal parser treats
    // that as unreadable, so only a later page without product cards and
    // without a Cloudflare challenge counts as end-of-list.
    isEmptyPageHtml: (html) => /<[^>]+\bid=["']product-listing["']/i.test(html) &&
      !/\bhover_view_content\b/.test(html) &&
      !/just a moment|cf-browser-verify|performing security verification|attention required/i.test(html)
  },
  examples: [
    { kind: 'new_arrivals', label: 'New Arrivals', url: 'https://www.brandsforless.com/en-ae/new-arrivals/' },
    {
      kind: 'filtered',
      label: 'New Arrivals · AED 125-300 · Men Shoes Sports Shoes · Size: EU 44.5',
      url: 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes'
    },
    { kind: 'category', label: 'Men Shoes', url: 'https://www.brandsforless.com/en-ae/men/shoes/' }
  ]
};

export default source;
