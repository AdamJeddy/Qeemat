import type { WatchedListSource } from './types';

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
