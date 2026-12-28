import type { WatchedListSource } from './types';
import { replaceWatchedListQueryParams } from '../watchedListPagination';

/**
 * Nike UAE (Salesforce Commerce Cloud) exposes category, sale, brand and trend
 * listings below `/en/`; products end in a `NK...-NNN.html` style code. Search
 * is validated by the shared search path, not `listingPath`.
 */
const source: WatchedListSource = {
  siteKey: 'nike_uae',
  displayName: 'Nike UAE',
  shortName: 'Nike',
  notificationLabel: 'Nike',
  host: 'www.nike.ae',
  exampleUrl: 'https://www.nike.ae/en/mens/shoes',
  placeholder: 'https://www.nike.ae/en/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/en\/(?!.*\.html(?:[?#]|$))(?:mens|womens|kids|sale|brands|collections|trends|clothing|shoes|sports|accessories-and-equipment|all-clothing|all-accessories-and-equipment|skims|ramadan-collections)(?:\/[a-z0-9][a-z0-9._-]*){0,4}\/?(?:\?[^#]*)?$/i,
  productPath: /^\/en\/[a-z0-9][a-z0-9._-]*\/NK[A-Z0-9]{2,12}-\d{3}\.html(?:\?[^#]*)?$/i,
  pagination: {
    maxPages: 3,
    // Nike search redirects to a collection and drops appended start/sz, so
    // only listing/collection URLs are paged with the verified sz=48 window.
    search: false,
    pageUrl: (url, page) => replaceWatchedListQueryParams(url, [['start', (page - 1) * 48], ['sz', 48]]),
    isEmptyPageHtml: (html) => /(?:demandware|dwfrm|Search-UpdateGrid)/i.test(html) && !/\bdata-pid\s*=/.test(html)
  },
  examples: [
    { kind: 'category', label: "Men's Shoes", url: 'https://www.nike.ae/en/mens/shoes' },
    { kind: 'sale', label: "Men's Shoes Sale", url: 'https://www.nike.ae/en/sale/mens/shoes' },
    { kind: 'brand', label: 'Jordan', url: 'https://www.nike.ae/en/brands/jordan' },
    { kind: 'search', label: 'Search: air max', url: 'https://www.nike.ae/en/search?q=air%20max' }
  ]
};

export default source;
