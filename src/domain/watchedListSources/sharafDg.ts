import type { WatchedListSource } from './types';

/**
 * Sharaf DG UAE storefront (`uae.sharafdg.com`). Host probes on 2026-12-16:
 * plain HTTP returns a 200 JS shell for `/c/...` and `/` pages — the real
 * product grid is rendered client-side by Algolia into `#hits a.product-link`
 * anchors, so HTTP extraction correctly yields zero products. A headless Edge
 * render of the same URLs produced 48 real product tiles for Laptops,
 * Brand (Apple), Laptop Deals, New Launches and Search (`?q=iphone`), and 30
 * for the Sony TV filter. Because HTTP is not challenged, just JS-rendered,
 * the source stays `http_first`: HTTP has nothing to parse, then the native
 * WebView retry supplies the rendered grid.
 *
 * Shared parser/integration gaps found while capturing evidence (fixed by the
 * lead during integration: `discoveryListings.ts` now strips script/template
 * content before reading `#hits`, and `watchedLinks.ts` ignores script/template
 * copy in explicit-empty detection):
 *  1. Rendered Sharaf DOM contains a `<script type="text/html">` hit template
 *     with `id="hits"` BEFORE the real results `<div id="hits">`. The existing
 *     `readDivContents(body, 'hits')` picks the template and returns 0 on the
 *     complete rendered DOM (the baseline 2026-12-16 capture); our fixture
 *     keeps the real rendered `#hits` container, which parses 48.
 *  2. The same template includes "No results found" text, which makes
 *     `isExplicitEmptyListing` in `watchedLinks.ts` treat the raw JS shell as
 *     an intentional empty listing and skip the WebView retry.
 *
 * Listing shapes: `/c/<department>/<category>/.../`, `/brand/<name>/` (also
 * `/brands/...`), `/laptop-deals/`, `/new-launches/`. Product pages are
 * `/product/<slug>/` and are rejected as listings. Search is recognized
 * centrally from `/?q=` (also `/search?q=`), e.g. the real search URL
 * `https://uae.sharafdg.com/?post_type=product&q=iphone`.
 */
const source: WatchedListSource = {
  siteKey: 'sharaf_dg',
  displayName: 'Sharaf DG UAE',
  shortName: 'Sharaf DG',
  notificationLabel: 'Sharaf DG',
  host: 'uae.sharafdg.com',
  exampleUrl: 'https://uae.sharafdg.com/c/computing/laptops/',
  placeholder: 'https://uae.sharafdg.com/c/...',
  provider: 'html',
  fetchMode: 'http_first',
  listingPath: /^(?:\/c\/[A-Za-z0-9][A-Za-z0-9_-]*(?:\/[A-Za-z0-9][A-Za-z0-9_-]*)*\/?|\/brands?\/[A-Za-z0-9][A-Za-z0-9_-]*\/?|\/(?:laptop-deals|new-launches|super-deals|top-offers)\/?)(?:\?[^#]*)?$/,
  productPath: /^\/product\/[A-Za-z0-9][A-Za-z0-9_-]*\/?(?:\?[^#]*)?$/,
  examples: [
    { kind: 'category', label: 'Laptops', url: 'https://uae.sharafdg.com/c/computing/laptops/' },
    { kind: 'search', label: 'Search: iphone', url: 'https://uae.sharafdg.com/?post_type=product&q=iphone' },
    { kind: 'brand', label: 'Apple brand', url: 'https://uae.sharafdg.com/brand/apple/' },
    { kind: 'sale', label: 'Laptop Deals', url: 'https://uae.sharafdg.com/laptop-deals/' }
  ]
};

export default source;
