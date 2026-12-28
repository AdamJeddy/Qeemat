import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams } from '../watchedListPagination';

/**
 * Sun & Sand Sports (Salesforce Commerce Cloud) uses root-level listing
 * sections such as `/mens/shoes`, `/sale-2`, `/new-in`, `/brands/<brand>` and
 * `/collections/...`; products are `/<slug>/<SKU>.html`. Search is handled by
 * the shared search path instead of `listingPath`.
 */
const source: WatchedListSource = {
  siteKey: 'sun_sand_sports',
  displayName: 'Sun & Sand Sports UAE',
  shortName: 'Sun & Sand',
  notificationLabel: 'Sun & Sand',
  host: 'en-ae.sssports.com',
  exampleUrl: 'https://en-ae.sssports.com/mens/shoes',
  placeholder: 'https://en-ae.sssports.com/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/(?!.*\.html(?:[?#]|$))(?:mens|womens|kids|equipment|new-in|sale|sale-2|collections|collections-1|brands|accessories|health-and-nutrition|sports|home-fitness)(?:\/[a-z0-9][a-z0-9._%A-F-]*){0,5}\/?(?:\?[^#]*)?$/,
  productPath: /^\/[a-z0-9][a-z0-9._%A-F-]*\/[A-Z0-9][A-Z0-9-]{2,}\.html(?:\?[^#]*)?$/,
  pagination: {
    maxPages: 3,
    search: true,
    pageUrl: (url, page) => replaceWatchedListQueryParams(url, [['start', (page - 1) * 48], ['sz', 48]]),
    isEmptyPageHtml: (html) => /(?:demandware|dwfrm|Search-UpdateGrid)/i.test(html) && !/\bdata-pid\s*=/.test(html)
  },
  examples: [
    { kind: 'category', label: "Men's Shoes", url: 'https://en-ae.sssports.com/mens/shoes' },
    { kind: 'sale', label: 'Sale', url: 'https://en-ae.sssports.com/sale-2' },
    { kind: 'brand', label: 'Nike', url: 'https://en-ae.sssports.com/brands/nike' },
    { kind: 'search', label: 'Search: shoes', url: 'https://en-ae.sssports.com/search?q=shoes' }
  ]
};

export default source;
