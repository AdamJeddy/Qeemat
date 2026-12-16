# Watched-list store sources

**Status:** implemented on `dev` on 16 December 2026. Watched lists now cover **BFL plus all 20 supported stores** (issues #134–#153, epic #133). The registry lives in [`src/domain/watchedListSources/`](../src/domain/watchedListSources/); each store has its own source file, fixtures and tests.

## What is supported

- In **Watchlist → + → Track a list**, the **Store** section lists all 21 sources with their logos. Picking a store (or pasting a supported link, which auto-detects the store) shows 2–4 **example cards of different kinds** for that store; tapping one fills the link input. Examples are real storefront URLs, labelled `Category`, `Brand`, `Sale`, `New arrivals`, `Filtered`, `Collection` or `Search`.
- Every source declares its canonical host(s), provider (`html`, `shopify` products JSON, or `woocommerce` Store API), fetch mode, accepted listing path shapes, single-product path shapes, and — for API-backed stores — the endpoint mapping (`fetchUrl`). See [`types.ts`](../src/domain/watchedListSources/types.ts).
- **Kinds**:
  - `category` / `collection` — a category, department, collection or "all products" listing.
  - `brand` — a brand/designer listing exposed by the storefront.
  - `sale` — a sale, outlet, deals or special-prices listing.
  - `new_arrivals` — a new-in / new-arrivals / launches listing.
  - `filtered` — a listing with a store-native filter or sort query (only included where it parses and the filter is meaningful).
  - `search` — a real in-store search URL with a query. The shared search reader verifies the query echo, rejects challenge pages, and ranks results with the same conservative token matching as Explore search. Queries whose words do not appear in result titles can legitimately produce no matches (for example a generic `shoes` query on Nike redirects to a collection whose titles omit "shoes"); examples use queries that the store returns and that match.
- **Fetching**:
  - `http_first` — HTTP first, parsed; if the HTTP request fails or its body cannot be parsed (403/Cloudflare/JS shell), the checker retries through the native Android WebView. This is the default and covers the stores whose listing HTML is readable over HTTP.
  - `webview_first` — native Android WebView first, then HTTP (BFL, Centrepoint, H&M, Sephora, Zara).
  - `api` — plain HTTP to the provider endpoint: Decathlon/Salomon `products.json` collections and AY WooCommerce Store API feeds. API listings are parsed from JSON; no HTML/WebView is attempted for them. Searches for Decathlon/Salomon go through the HTML search path; AY search uses the WooCommerce `search=` feed.
- **Normalization**: accepted links become `https://<canonical-host><path>?<sorted filters>`; tracking parameters (`utm_*`, `origin`, gclid, fbclid, etc.) and fragments are removed; filters/sorts are kept. Single-product links are rejected with the "product link" guidance; unsupported hosts and non-listing paths are rejected before saving. For API stores, query-bearing listing URLs are rejected instead of silently dropping filters the provider endpoint cannot reproduce (e.g. Decathlon `?sort_by=`, AY `?min_price=`/`?filter_cat[]=`).
- **Store-specific mappings**:
  - **AY Accessories**: `/product-category/<…>/<slug>/` → Woo Store API `?per_page=100&category=<slug>` (the Store API accepts category slugs; all 297 categories have unique slugs). `/shop/` → all products. Storefront `/?s=<query>&post_type=product` → `?per_page=20&search=<query>`.
  - **Decathlon / Salomon**: `/collections/<handle>` → `/collections/<handle>/products.json?limit=100`; bare collections only.
  - **Sharaf DG**: plain HTTP returns a JS shell (not a challenge). The checker treats an unparseable shell as a failure and retries in the WebView; rendered grids are read from the real `#hits` area while script/template hit shells are ignored. The same stripping prevents a template's "No results found" from being mistaken for an intentionally empty listing.
  - **Amazon UAE**: watched lists accept only `amazon.ae` / `www.amazon.ae` listing paths (`/s` with `rh`/`node`/`i`, or `/deals`); sponsored `AdHolder` cards are excluded from watched snapshots. Other Amazon regional domains remain supported for product tracking but are rejected as watched-list links.
  - **Sephora**: rendered category grids use the same `data-cnstrc-item-id` markup as search; listing parsing falls back to that rendered reader when the legacy flight-data feed parser finds nothing. Flight records now emit `/ae-en/p/<slug>/P<id>` product URLs.
- **Unchanged limits**: each check reads the store's first page only (no pagination following); at most 8 watched lists; opening acknowledges only the unread dot while new flags/images persist until the next successful check; background refreshes still check the oldest watched list after the roughly 6-hour discovery run (one list per run), so eight lists rotate over roughly two days. No login/CAPTCHA bypass is attempted; no remote service is involved.

## Example watch lists by store

The Add-list screen shows these examples when the store is picked; all URLs below are real retailer URLs. BFL keeps its existing three examples: `New Arrivals` (`https://www.brandsforless.com/en-ae/new-arrivals/`), the filtered new-arrivals link, and `Men Shoes` (`https://www.brandsforless.com/en-ae/men/shoes/`).

| Store | Fetch | Examples (kind — label — URL) |
|---|---|---|
| Adidas UAE (#142) | `http_first` / `html` | **category** — Men's Shoes — `https://www.adidas.ae/en/men-shoes`<br>**sale** — Men's Shoes Sale — `https://www.adidas.ae/en/men-shoes-sale`<br>**new_arrivals** — Men's New Arrivals — `https://www.adidas.ae/en/new-arrivals-men`<br>**search** — Search: shoes — `https://www.adidas.ae/en/search?q=shoes` |
| Amazon (#141) | `http_first` / `html` | **category** — Mobile Phones — `https://www.amazon.ae/s?fs=true&rh=n%3A15415001031`<br>**search** — Search: shoes — `https://www.amazon.ae/s?k=shoes`<br>**sale** — Deals — `https://www.amazon.ae/deals`<br>**new_arrivals** — New Launches — `https://www.amazon.ae/s?fs=true&rh=n%3A206848282031` |
| Al Yousuf Accessories (#139) | `api` / `woocommerce` | **category** — Helmets — `https://ay-accessories.com/product-category/on-road/helmets/`<br>**sale** — Big Deals — `https://ay-accessories.com/product-category/big-deals/`<br>**collection** — Shop All — `https://ay-accessories.com/shop/`<br>**search** — Search: helmet — `https://ay-accessories.com/?s=helmet&post_type=product` |
| Carrefour UAE (#135) | `http_first` / `html` | **category** — Headphones & Earphones — `https://www.carrefouruae.com/mafuae/en/c/NF1210300`<br>**search** — Search: shoes — `https://www.carrefouruae.com/mafuae/en/search?keyword=shoes`<br>**brand** — Carrefour brand — `https://www.carrefouruae.com/mafuae/en/c/00005`<br>**filtered** — Headphones & Earphones · JBL — `https://www.carrefouruae.com/mafuae/en/c/NF1210300?filter=brand_name%3A'JBL'` |
| Centrepoint UAE (#148) | `webview_first` / `html` | **category** — Women · Shoes — `https://www.centrepointstores.com/ae/en/c/women-shoes`<br>**search** — Search: shoes — `https://www.centrepointstores.com/ae/en/search?q=shoes` |
| Decathlon UAE (#144) | `api` / `shopify` | **category** — Hike & Camp — `https://decathlon.ae/collections/hike-camp`<br>**category** — Men's Footwear — `https://decathlon.ae/collections/men-footwear`<br>**brand** — Nabaiji — `https://decathlon.ae/collections/nabaiji`<br>**search** — Search: shoes — `https://decathlon.ae/search?type=product&q=shoes` |
| Faces UAE (#147) | `http_first` / `html` | **category** — Skincare — `https://www.faces.ae/en/skincare`<br>**new_arrivals** — New In · Skincare — `https://www.faces.ae/en/new-skincare`<br>**sale** — Beauty Sale — `https://www.faces.ae/en/beauty-sale`<br>**search** — Search: perfume — `https://www.faces.ae/en/search?q=perfume` |
| H&M UAE (#152) | `webview_first` / `html` | **category** — Women — Dresses — `https://ae.hm.com/en/shop-women/shop-product/dresses`<br>**new_arrivals** — Kids — New Arrivals — `https://ae.hm.com/en/shop-kids/boys-2-8y/new-arrivals`<br>**search** — Search: shoes — `https://ae.hm.com/en/search?q=shoes` |
| Level Shoes (#138) | `http_first` / `html` | **category** — Women · Sneakers — `https://www.levelshoes.com/women/shoes/sneakers`<br>**brand** — Nike · Women — `https://www.levelshoes.com/women/brands/nike.html`<br>**new_arrivals** — New In · Women — `https://www.levelshoes.com/women/new-in`<br>**search** — Search: shoes — `https://www.levelshoes.com/search?gender=women&term=shoes` |
| Namshi UAE (#149) | `http_first` / `html` | **category** — Women — Dresses — `https://www.namshi.com/uae-en/women-clothing-dresses/`<br>**sale** — Women — Sale — `https://www.namshi.com/uae-en/women/all-sale/`<br>**new_arrivals** — Women — New Arrivals — `https://www.namshi.com/uae-en/women/womens-new-arrivals/`<br>**search** — Search: sneakers — `https://www.namshi.com/uae-en/search/?q=sneakers` |
| Nike UAE (#136) | `http_first` / `html` | **category** — Men's Shoes — `https://www.nike.ae/en/mens/shoes`<br>**sale** — Men's Shoes Sale — `https://www.nike.ae/en/sale/mens/shoes`<br>**brand** — Jordan — `https://www.nike.ae/en/brands/jordan`<br>**search** — Search: air max — `https://www.nike.ae/en/search?q=air%20max` |
| Noon UAE (#134) | `http_first` / `html` | **category** — Headphones & Earphones — `https://www.noon.com/uae-en/electronics-and-mobiles/portable-audio-and-video/headphones-24056/`<br>**search** — Search: shoes — `https://www.noon.com/uae-en/search/?q=shoes`<br>**sale** — Deals — `https://www.noon.com/uae-en/noon-deals-ae/`<br>**filtered** — Apple laptops · Popularity — `https://www.noon.com/uae-en/electronics-and-mobiles/computers-and-accessories/laptops/apple/?sort%5Bby%5D=popularity&sort%5Bdir%5D=desc` |
| Ounass UAE (#140) | `http_first` / `html` | **category** — Women · Shoes — `https://www.ounass.ae/women/shoes`<br>**new_arrivals** — New In · Women — `https://www.ounass.ae/women/new-in`<br>**sale** — Sale · Women — `https://www.ounass.ae/women/sale`<br>**search** — Search: shoes — `https://www.ounass.ae/women?fh_location=%2F%24s%3Dshoes` |
| PUMA UAE (#143) | `http_first` / `html` | **category** — Men's Shoes — `https://ae.puma.com/ae/en/men/shoes`<br>**sale** — Men's Sale — `https://ae.puma.com/ae/en/sale/men`<br>**new_arrivals** — Men's New Arrivals — `https://ae.puma.com/ae/en/men/new-arrivals`<br>**search** — Search: shoes — `https://ae.puma.com/ae/en/search?q=shoes` |
| Salomon GCC (#145) | `api` / `shopify` | **category** — Shoes — `https://salomongcc.com/collections/salomon-shoes`<br>**sale** — Sale — `https://salomongcc.com/collections/sale`<br>**new_arrivals** — Newest Products — `https://salomongcc.com/collections/newest-products`<br>**search** — Search: shoes — `https://salomongcc.com/search?type=product&q=shoes` |
| Sephora UAE (#146) | `webview_first` / `html` | **category** — Makeup — `https://www.sephora.me/ae-en/shop/makeup/C302`<br>**new_arrivals** — New Arrivals — Hair — `https://www.sephora.me/ae-en/shop/hair/new-arrivals/shop-new-hair`<br>**brand** — Fenty Beauty — Makeup — `https://www.sephora.me/ae-en/shop/makeup/by-brands/fenty-beauty/brands-fenty`<br>**search** — Search: perfume — `https://www.sephora.me/ae-en/search?q=perfume` |
| Sharaf DG UAE (#151) | `http_first` / `html` | **category** — Laptops — `https://uae.sharafdg.com/c/computing/laptops/`<br>**search** — Search: iphone — `https://uae.sharafdg.com/?post_type=product&q=iphone`<br>**brand** — Apple brand — `https://uae.sharafdg.com/brand/apple/`<br>**sale** — Laptop Deals — `https://uae.sharafdg.com/laptop-deals/` |
| Sun & Sand Sports UAE (#137) | `http_first` / `html` | **category** — Men's Shoes — `https://en-ae.sssports.com/mens/shoes`<br>**sale** — Sale — `https://en-ae.sssports.com/sale-2`<br>**brand** — Nike — `https://en-ae.sssports.com/brands/nike`<br>**search** — Search: shoes — `https://en-ae.sssports.com/search?q=shoes` |
| The Deal UAE (#150) | `http_first` / `html` | **category** — Women · Clothing — `https://www.thedealoutlet.com/ae-en/women/clothing`<br>**sale** — Flash Sale · Women · Clothing — `https://www.thedealoutlet.com/ae-en/flash_sale_26/women/clothing`<br>**new_arrivals** — New In · Women — `https://www.thedealoutlet.com/ae-en/women/new-in`<br>**search** — Search: shoes — `https://www.thedealoutlet.com/ae-en/search?q=shoes` |
| Zara UAE (#153) | `webview_first` / `html` | **category** — Women — Dresses — `https://www.zara.com/ae/en/woman-dresses-l1066.html`<br>**sale** — Men — Special Prices — `https://www.zara.com/ae/en/man-special-prices-l806.html`<br>**search** — Search: shoes — Woman — `https://www.zara.com/ae/en/search?searchTerm=shoes&section=WOMAN` |

## Live verification (16 December 2026)

Automated gate on the rollout branch: **109 suites, 1,215 passed, 1 skipped**; `npx tsc --noEmit` clean; ESLint clean apart from the pre-existing inline-style warning in `App.tsx`.

Host probes used a mobile Chrome user-agent with a short timeout; Android probes used the release/debug app's native `QeematWebViewFetcher` on the connected SM-S928B. Raw captures remain under `.tmp/` and are not committed; trimmed real fixtures are under `src/domain/__tests__/fixtures/watchedLists/`.

### Host HTTP (direct listing fetch + parser)

| Store | Verified examples / result |
|---|---|
| Noon | category 50, search 50, Deals 50, filtered Apple laptops 50 parsed; brand 49 |
| Amazon | category 18, search 26, Deals 30, New Launches 14 parsed |
| Carrefour | category 30 and search 28 parsed on first probe; later probes hit Akamai 403/WAF (handled by WebView retry) |
| Nike | category/sale/Jordan brand/filtered 12 each; search `air max` 12 matched (redirects to a collection) |
| Adidas | category 48, sale 48 parsed over HTTP; new arrivals/search return 403 to host HTTP (WebView verified below) |
| PUMA | category/sale/new-arrivals 16 each; search 16 observed / 11 matched |
| Sun & Sand | category/sale/brand 24 each; search 24 matched |
| Level Shoes | category/brand/new-in 48 each; search 35 matched / 48 observed |
| Ounass | category/new-in/sale 24 each; search 24 matched |
| The Deal | category 24; sale/new-in 8 each; search 8 matched |
| Faces | category 45, new-in 48, sale 48; search 12 matched / 48 observed |
| Namshi | category 69, sale 70, new-arrivals 70; search `sneakers` returned real results |
| Sephora | host HTTP 403 (WebView verified below); live Store API not applicable |
| Decathlon | `hike-camp/products.json` 200 with 100 parsed; `men-footwear` 24 parsed from the cached real response; API bursts return 429 with `Retry-After`; HTML pages and search return 200 |
| Salomon | API returns 429 from host throughout; fixtures are real cached API responses (apparel 100, bags-packs 60 parsed); HTML pages and search return 200 |
| AY Accessories | Store API live: helmets 71, Big Deals 97, shop 100, search `helmet` 20; category slug filters matched the numeric-ID results |

### Android WebView (native browser fetch + parser)

| Store / example | Result |
|---|---|
| Centrepoint category `/c/women-shoes` | **48 products** |
| Centrepoint search `?q=shoes` | **48 products** |
| Centrepoint `women-newarrivals` / `women-clothing-dresses?q=…` | **404 page** in WebView — both candidate examples were removed (only verified category + search ship) |
| H&M category `/shop-women/shop-product/dresses` | **36 products** |
| H&M search `?q=shoes` | **13 products** |
| H&M new arrivals `/en/shop-kids/boys-2-8y/new-arrivals` | **36 products** |
| Zara category `/ae/en/woman-dresses-l1066.html` | **26 products** |
| Zara search `?searchTerm=shoes&section=WOMAN` | **14 products** |
| Zara sale `/ae/en/man-special-prices-l806.html` | **40 products** |
| Zara `woman-new-in-l1180.html` | WebView load timed out once (45s) — not shipped as a verified example |
| Carrefour brand `/c/00005` | **28 products** |
| Carrefour filtered `?filter=brand_name%3A'JBL'` | **28 products** |
| Adidas `/en/new-arrivals-men` | **48 products** |
| Adidas search `?q=shoes` | **41 products** |
| Sephora category `/ae-en/shop/makeup/C302` | **36 products** (after the rendered-grid fallback) |
| Sephora search `?q=perfume` | **25 products** |
| Sharaf DG category `/c/computing/laptops/` | **48 products** |
| Sharaf DG search `?post_type=product&q=iphone` | **48 products** |
| Decathlon search `?type=product&q=shoes` | **23 products** |
| Salomon search `?type=product&q=shoes` | **46 products** |

Sephora category initially failed before the rendered-markup fallback was added; the Android-captured HTML then parsed 36 products, and the trimmed category fixture is covered by `watchedListAndroidFixtures.test.ts`. Centrepoint/H&M/Zara/Sephora rendered fixtures are trimmed from Android WebView captures. Carrefour brand/filtered and Adidas new/search passed only through the WebView retry, which is why those stores stay `http_first` with fallback. Zara's first in-app check attempt returned an honest "could not read products" failure; tapping **Check now** immediately afterwards succeeded with a 26-product baseline (intermittent Akamai protection). Sephora's extra new-arrivals and Fenty brand examples come from the discovery source map but were not individually re-fetched in this rollout; category and search are Android-verified. The second Android probe stalled during Sephora new-arrivals, so no further examples were probed; Decathlon/Salomon API examples remain covered by the cached real responses and live HTML page checks above.

### In-app end-to-end on the SM-S928B

- Added a real **Noon → Headphones & Earphones** list from the Add-list example: baseline **86 products**, checked just now, detail listed real products (Bose, JBL, Anker, …).
- Added a real **Zara → Women — Dresses** list from the Add-list example: `webview_first` check; first attempt showed the honest error and kept the list, **Check now** saved the **26-product baseline**.
- Watchlist then showed **`3 lists · 38 items`**: Zara (Zara logo, 26 products), Noon (Noon logo, 86 products) and the existing BFL filtered list (BFL logo, 48 products) mixed with tracked product cards. See `.tmp/wl4-watchlist-3lists.png`, `.tmp/wl4-addlist-noon.png`, `.tmp/wl4-noon-baseline.png`.

## Known limits / follow-ups

- First page only; listing parsers are bounded to the first page the store returns. “Load more” pagination is not followed for watched lists.
- Protected/JS stores can fail a check when the WebView is challenged or times out. The previous snapshot and last error are kept; **Check now** retries. Zara showed this intermittently on device (both a failed first attempt and a timed-out new-in probe), and BFL has the same long-standing caveat.
- Centrepoint ships only two verified kinds (category + search). Sephora new-arrivals/Fenty examples are mapped URLs not individually re-fetched; Zara ships category, sale and search after the new-in example timed out. Decathlon/Salomon API examples beyond the cached responses still need a fresh device-API recapture.
- Decathlon/Salomon API endpoints are burst rate-limited by Cloudflare; a 429 produces an honest failed check. Their listings-only URL rules reject query strings because `products.json` cannot apply filters/sorts.
- Background rotation is unchanged: one oldest watched list per roughly 6-hour discovery refresh. A dedicated watched-list cadence is a follow-up (not part of this rollout).
- Search matching uses the shared conservative token matcher; query wording that does not appear in product titles can yield no matches even when the store returned results.
- Share/deep-link from a notification to a specific list, per-list notification toggles, Activity events for lists, and “track directly from a NEW row” remain unimplemented.
