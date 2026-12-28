import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams, stripWatchedListQueryParams } from '../watchedListPagination';

/**
 * Carrefour UAE listing pages are `/mafuae/en/c/<category-or-brand-code>`;
 * product pages are `/mafuae/en/<category>/<slug>/p/<numericId>` with the
 * seller offer preserved as `?offer=&sellerId=&sid=`.
 *
 * Host probe 2026-12-16: with an Android Chrome UA, the Headphones category
 * (`/c/NF1210300`) and search (`/search?keyword=shoes`) returned HTTP 200 and
 * the existing Next Flight (`self.__next_f.push`) parser extracted 30 / 28
 * products. A later burst of category/filter/brand/campaign probes then got
 * Akamai "Access Denied" (403) for every path, including a previously working
 * category; a headless Edge session was also 403. The host is therefore not
 * permanently blocked, but it rate-limits/WAFs bursts, so watched lists keep
 * `http_first` with the native WebView retry.
 *
 * Unverified-here examples (WAF 403 during the probe and on a later single
 * retry, so device WebView verification is needed):
 *  - brand: `/c/00005` is in Carrefour's official `brand_en` sitemap and
 *    search-indexed as the Carrefour brand listing.
 *  - filtered: `?filter=brand_name%3A'JBL'` uses the documented `filter`
 *    query and the JBL facet code exposed by the Headphones page.
 * (Documented campaign pages also exist at `/mafuae/en/n/c/clp_...`, from the
 * official `clp_en` sitemap, e.g. `/n/c/clp_weekly-deals`; they are not
 * included as examples because they could not be parsed during the 403.)
 */
const source: WatchedListSource = {
  siteKey: 'carrefour_uae',
  displayName: 'Carrefour UAE',
  shortName: 'Carrefour',
  notificationLabel: 'Carrefour',
  host: 'www.carrefouruae.com',
  exampleUrl: 'https://www.carrefouruae.com/mafuae/en/c/NF1210300',
  placeholder: 'https://www.carrefouruae.com/mafuae/en/c/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/mafuae\/en\/c\/[A-Za-z0-9][A-Za-z0-9_-]*\/?(?:\?[^#]*)?$/,
  productPath: /^\/mafuae\/en\/(?:[^/]+\/)+p\/\d+\/?(?:\?[^#]*)?$/,
  pagination: {
    maxPages: 3,
    // Category pagination verified over HTTP; Carrefour search/filtered pages
    // returned an Akamai 403 during research, so only listings are paged here.
    search: false,
    // Carrefour's `currentPage` is 0-based: URL page 2 uses currentPage=1.
    pageUrl: (url, page) => page <= 1 ? stripWatchedListQueryParams(url, ['currentPage']) : replaceWatchedListQueryParams(url, [['currentPage', page - 1]])
  },
  examples: [
    {
      kind: 'category',
      label: 'Headphones & Earphones',
      url: 'https://www.carrefouruae.com/mafuae/en/c/NF1210300'
    },
    {
      kind: 'search',
      label: 'Search: shoes',
      url: 'https://www.carrefouruae.com/mafuae/en/search?keyword=shoes'
    },
    { kind: 'brand', label: 'Carrefour brand', url: 'https://www.carrefouruae.com/mafuae/en/c/00005' },
    {
      kind: 'filtered',
      label: 'Headphones & Earphones · JBL',
      url: "https://www.carrefouruae.com/mafuae/en/c/NF1210300?filter=brand_name%3A'JBL'"
    }
  ]
};

export default source;
