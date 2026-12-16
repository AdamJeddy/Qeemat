import type { WatchedListSource } from './types';

/**
 * The Deal UAE (Salesforce Commerce Cloud) exposes category, flash-sale,
 * new-in and designer listings under `/ae-en/`. Verified 2026-12-16: all four
 * listing examples plus `/ae-en/search?q=shoes` returned HTTP 200 and parsed
 * from Salesforce product tiles (24/8/8/8/8 products).
 *
 * Product pages are `/ae-en/<slug>/<productCode>.html`; `/ae-en/search` is
 * recognised by the shared search rules instead of `listingPath`.
 */
const source: WatchedListSource = {
  siteKey: 'the_deal',
  displayName: 'The Deal UAE',
  shortName: 'The Deal',
  notificationLabel: 'The Deal',
  host: 'www.thedealoutlet.com',
  exampleUrl: 'https://www.thedealoutlet.com/ae-en/women/clothing',
  placeholder: 'https://www.thedealoutlet.com/ae-en/women/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/ae-en\/(?!search\b)[a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*(?:\?[^#]*)?$/i,
  productPath: /^\/ae-en\/[^/]+\/[^/]+\.html$/i,
  examples: [
    { kind: 'category', label: 'Women · Clothing', url: 'https://www.thedealoutlet.com/ae-en/women/clothing' },
    { kind: 'sale', label: 'Flash Sale · Women · Clothing', url: 'https://www.thedealoutlet.com/ae-en/flash_sale_26/women/clothing' },
    { kind: 'new_arrivals', label: 'New In · Women', url: 'https://www.thedealoutlet.com/ae-en/women/new-in' },
    { kind: 'search', label: 'Search: shoes', url: 'https://www.thedealoutlet.com/ae-en/search?q=shoes' }
  ]
};

export default source;
