import type { WatchedListSource } from './types';

/**
 * Faces UAE (Salesforce Commerce Cloud) exposes category, New In, Bestsellers,
 * sale and brand listings under `/en/`. Verified 2026-12-16: skincare, New In,
 * beauty-sale, brand and search URLs returned HTTP 200 and parsed from
 * Salesforce product tiles (45/48/48/48/12 matches).
 *
 * Listing pages are `/en/<slug>` (including `/en/brands/<brand>`,
 * `/en/new-skincare`, `/en/beauty-sale`, `/en/brandpage_dior.html` and
 * percent-encoded Arabic category slugs). Product pages are
 * `/en/p/<slug>.html`; `/en/search` is handled by the shared search rules.
 */
const source: WatchedListSource = {
  siteKey: 'faces_uae',
  displayName: 'Faces UAE',
  shortName: 'Faces',
  notificationLabel: 'Faces',
  host: 'www.faces.ae',
  exampleUrl: 'https://www.faces.ae/en/skincare',
  placeholder: 'https://www.faces.ae/en/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^\/en\/(?!p(?:\/|$)|search\b)[a-z0-9%][a-z0-9_%-]*(?:\/[a-z0-9%][a-z0-9_%-]*)*(?:\.html)?(?:\?[^#]*)?$/i,
  productPath: /^\/en\/p\/[^/]+\.html$/i,
  examples: [
    { kind: 'category', label: 'Skincare', url: 'https://www.faces.ae/en/skincare' },
    { kind: 'new_arrivals', label: 'New In · Skincare', url: 'https://www.faces.ae/en/new-skincare' },
    { kind: 'sale', label: 'Beauty Sale', url: 'https://www.faces.ae/en/beauty-sale' },
    { kind: 'search', label: 'Search: perfume', url: 'https://www.faces.ae/en/search?q=perfume' }
  ]
};

export default source;
