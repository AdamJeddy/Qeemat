import type { WatchedListSource } from './types';

/**
 * PUMA UAE lists categories, sale, new arrivals and sport edits under
 * `/ae/en/<...>`; product pages use `/ae/en/pd/<slug>/<numeric-id>.html`
 * (optionally with `?color=`). Search is handled by the shared search path.
 */
const source: WatchedListSource = {
  siteKey: 'puma_uae',
  displayName: 'PUMA UAE',
  shortName: 'PUMA',
  notificationLabel: 'PUMA',
  host: 'ae.puma.com',
  exampleUrl: 'https://ae.puma.com/ae/en/men/shoes',
  placeholder: 'https://ae.puma.com/ae/en/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/ae\/en\/(?!.*\.html(?:[?#]|$))(?:men|women|kids|sale|sale-2|sports?|lifestyle)(?:\/[a-z0-9][a-z0-9._-]*){0,5}\/?(?:\?[^#]*)?$/i,
  productPath: /^\/ae\/en\/pd\/[a-z0-9][a-z0-9._-]*\/\d{6,8}\.html(?:\?[^#]*)?$/i,
  examples: [
    { kind: 'category', label: "Men's Shoes", url: 'https://ae.puma.com/ae/en/men/shoes' },
    { kind: 'sale', label: "Men's Sale", url: 'https://ae.puma.com/ae/en/sale/men' },
    { kind: 'new_arrivals', label: "Men's New Arrivals", url: 'https://ae.puma.com/ae/en/men/new-arrivals' },
    { kind: 'search', label: 'Search: shoes', url: 'https://ae.puma.com/ae/en/search?q=shoes' }
  ]
};

export default source;
