# Watched-list store sources

**Status:** implemented on `dev` on 16 December 2026, refined after the first device review the same evening, and completed in the v0.7.0-alpha release (18 December 2026) with the follow-up pass and single Check all action. Watched lists cover **all 21 supported stores, including BFL** (issues #134–#153, epic #133). The registry lives in [`src/domain/watchedListSources/`](../src/domain/watchedListSources/); each store has its own source file, fixtures and tests. Feedback-pass changes: a Track-a-product-style Add-list flow (link first, live store detection, mixed default examples, collapsed store browser), extra Centrepoint and Zara examples verified from user-provided URLs, Zara image loading fix, Carrefour out-of-stock tracking fix, and removal of the preferred-background-hour setting.

## What is supported

- In **Watchlist → + → Track a list**, the screen mirrors **Track a product**: a **List link** field with a link icon comes first and the store is detected from the pasted URL, replacing any store picker with a **“<store> link detected”** status row. Before a store is chosen, a mixed **Example watch lists** set shows 10 real examples from ten stores covering every kind (Noon, Zara, Amazon, Carrefour, H&M, Sephora, AYM, Adidas, Nike and BFL). Choosing a store shows that store’s 2–4 **example cards of different kinds**; tapping any example fills the link input. There is no wall of store chips: the full 21-store list is collapsed behind a **Supported stores** disclosure, where tapping a store shows its examples. Examples are real storefront URLs, labelled `Category`, `Brand`, `Sale`, `New arrivals`, `Filtered`, `Collection` or `Search`.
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
  - `api` — plain HTTP to the provider endpoint: Decathlon/Salomon `products.json` collections and AY WooCommerce Store API feeds. Verified feeds merge up to **2 pages** (`&page=2`) with dedupe and the 150-product scan cap (AYM search uses the API max `per_page=100`, up to 2 pages). A page-2 fetch/parse failure fails the check honestly and keeps the previous snapshot; an empty or duplicate-only page ends pagination. On manual checks, if HTTP is rejected/rate-limited, the checker retries through the Android WebView and unwraps its `<pre>` JSON. Searches for Decathlon/Salomon go through the HTML search path (first page); AY search uses the WooCommerce `search=` feed and its second page.
- **Normalization**: accepted links become `https://<canonical-host><path>?<sorted filters>`; tracking parameters (`utm_*`, `origin`, gclid, fbclid, etc.) and fragments are removed; filters/sorts are kept. Single-product links are rejected with the "product link" guidance; unsupported hosts and non-listing paths are rejected before saving. For API stores, query-bearing listing URLs are rejected instead of silently dropping filters the provider endpoint cannot reproduce (e.g. Decathlon `?sort_by=`, AY `?min_price=`/`?filter_cat[]=`).
- **Store-specific mappings**:
  - **AY Accessories**: `/product-category/<…>/<slug>/` → Woo Store API `?per_page=100&category=<slug>` (the Store API accepts category slugs; all 297 categories have unique slugs). `/shop/` → all products. Storefront `/?s=<query>&post_type=product` → `?per_page=100&search=<query>`.
  - **Decathlon / Salomon**: `/collections/<handle>` → `/collections/<handle>/products.json?limit=100`; bare collections only.
  - **Sharaf DG**: plain HTTP returns a JS shell (not a challenge). The checker treats an unparseable shell as a failure and retries in the WebView; rendered grids are read from the real `#hits` area while script/template hit shells are ignored. The same stripping prevents a template's "No results found" from being mistaken for an intentionally empty listing.
  - **Amazon UAE**: watched lists accept only `amazon.ae` / `www.amazon.ae` listing paths (`/s` with `rh`/`node`/`i`, or `/deals`); sponsored `AdHolder` cards are excluded from watched snapshots. Other Amazon regional domains remain supported for product tracking but are rejected as watched-list links.
  - **Sephora**: rendered category grids use the same `data-cnstrc-item-id` markup as search; listing parsing falls back to that rendered reader when the legacy flight-data feed parser finds nothing. Flight records now emit `/ae-en/p/<slug>/P<id>` product URLs.
**Pagination and limits**: verified bounded multi-page scanning is enabled for 16 of 21 sources — 3 API feeds (2 pages) and 13 HTML stores (up to 3 pages; Namshi 2) — with per-store page builders, cross/in-page ID dedupe, a **150-product cap**, empty-grid/duplicate end handling, failure honesty and stored `scanPages`/`scanTruncated`; the same depth is used foreground/background and the list UI shows `Scanned N pages · more may be available`. Per-store params and caveats are in [Verified watched-list pagination](#verified-watched-list-pagination-18-december-2026) below (also [watched lists](watched-links.md)). H&M, Faces, Level Shoes, Sharaf DG and Sephora remain first-page only. At most 50 watched lists. Opening acknowledges only the unread dot while new flags/images persist until the next successful check. The dedicated two-hourly refresh checks up to six due lists, including six from one store (6-hour due interval, oldest/never-checked first, 180-second start budget). Background HTTP 429 responses defer that store for the rest of the run. No login/CAPTCHA bypass is attempted; no remote service is involved.


### Verified watched-list pagination (18 December 2026)

An empty or duplicate-only API page ends pagination. If page two fails, the previous snapshot is retained. A background HTTP 429 defers that retailer for the rest of the run. Manual checks can still retry through WebView.

Bounded multi-page scanning is declared per source in `pagination` (`src/domain/watchedListSources/types.ts`): `maxPages`, an optional `pageUrl(normalizedUrl, page)` builder, `search`, `supports` and `isEmptyPageHtml`. The checker caps scans at min(source maxPages, 4) and **150 products**, dedupes IDs across/in pages, keeps the same depth for foreground/background and stores `scanPages`/`scanTruncated`. A failed later page fails the check; empty end pages and duplicate-only pages end naturally. Host research evidence is local under `.tmp/pagination-research/` (not committed).

| Store | Verified page builder | Pages* | Evidence / caveat |
|---|---|---|---|
| AY Accessories | API `&page=N`; search `per_page=100` | 2 | shop/helmet/search pages distinct, out-of-range `[]`; 100/page reaches the 150 cap on page 2 |
| Decathlon / Salomon | Shopify `products.json?limit=100&page=N` | 2 | 100/page; host HTTP 429 → WebView JSON; Salomon occasional slow page |
| Noon | `&page=N` (list/search/deals) | 3 | 50/page; 1–5 overlaps deduped; beyond end clamps to last page |
| BFL | `&page=N` (filtered/list/search) | 3 | 48/page via WebView; empty-grid shell beyond end treated as end |
| Centrepoint | `&p=N` (list/search; `page` ignored) | 3 | 48/page via WebView; empty grid beyond end treated as end |
| Zara | `&page=N` (listing only) | 3 | 23–27 new items/page; pages overlap heavily (~74 unique in 3); search not verified |
| Carrefour | `&currentPage=N-1` (0-based) | 3 | category verified; ~30+28+28=86; search/filtered unverified and kept first-page |
| Nike | `start=(page-1)*48&sz=48` (listing) | 3 | 48/page; search redirects and drops params → first-page |
| Sun & Sand | `start=(page-1)*48&sz=48` | 3 | 48/page; search verified |
| Adidas | `start=(page-1)*48&sz=48` | 3 | 48/page; search verified |
| PUMA | `&page=N` | 3 | 16/page fixed → 48 max; search page 2 verified |
| Namshi | `&page=N` | 2 | 68–70/page → ~137; search not re-verified → first-page |
| Ounass | `&fh_start_index=(page-1)*24` | 3 | 24/page → 72; search verified; host Node header overflow, WebView fallback |
| Amazon.ae | `&page=N` for `/s` only | 3 | `/s` category/search verified (~39–59); `/deals` page 2 duplicate → single-page |
| The Deal | `start=(page-1)*24&sz=24` including page 1 | 3 | 24/page → 72; search not live-probed → first-page |
| H&M | none | 1 | markup-verified `?page=N`, page-2 response not live-verified; stays first-page |
| Faces | none | 1 | needs XHR header + endpoint/cgid mapping; not enabled |
| Level Shoes | none | 1 | true API needs headers/mapping; HTML `page=2` is a cumulative 100-item shortcut; stays first-page |
| Sharaf DG | none | 1 | HTTP is a JS/Algolia shell; WebView first page only |
| Sephora | none | 1 | Load More only; no verified URL page param |

*Pages = `maxPages` including page 1. The global scan cap is 150 products.

Device check (SM-S928B, deep checks on release APK SHA256 `CA9E1155…4D5FA2A`): a temporary **Nike Men's Shoes** list saved a live baseline of **144 products · Scanned 3 pages · more may be available** over HTTP (first-page `start=0&sz=48` + pages 2–3); a temporary **Brands For Less Men Shoes** list saved **136 products · Scanned 3 pages** through the WebView path. Both temporary lists were removed afterwards; as baselines they created no Activity events. The product page opened from the Nike list showed the real photo/title/brand/price and the scan baseline history; Track price opened the existing Track setup parsed as Air Jordan 3 with size options and was backed out without saving. The final review-fixed APK `E6343D47…B992EA` was installed and sanity-checked on the same device (Watchlist 6 lists · 43 items; existing BFL New Arrivals product page opened with snapshot/fallback history; Activity 20 updates).

## Example watch lists by store

The Add-list screen shows these examples when the store is picked or detected, and shows a mixed subset (one per kind across several stores) before that; all URLs below are real retailer URLs. BFL keeps its existing three examples: `New Arrivals` (`https://www.brandsforless.com/en-ae/new-arrivals/`), the filtered new-arrivals link, and `Men Shoes` (`https://www.brandsforless.com/en-ae/men/shoes/`).

| Store | Fetch | Examples (kind — label — URL) |
|---|---|---|
| Adidas UAE (#142) | `http_first` / `html` | **category** — Men's Shoes — `https://www.adidas.ae/en/men-shoes`<br>**sale** — Men's Shoes Sale — `https://www.adidas.ae/en/men-shoes-sale`<br>**new_arrivals** — Men's New Arrivals — `https://www.adidas.ae/en/new-arrivals-men`<br>**search** — Search: shoes — `https://www.adidas.ae/en/search?q=shoes` |
| Amazon (#141) | `http_first` / `html` | **category** — Mobile Phones — `https://www.amazon.ae/s?fs=true&rh=n%3A15415001031`<br>**search** — Search: shoes — `https://www.amazon.ae/s?k=shoes`<br>**sale** — Deals — `https://www.amazon.ae/deals`<br>**new_arrivals** — New Launches — `https://www.amazon.ae/s?fs=true&rh=n%3A206848282031` |
| Al Yousuf Accessories (#139) | `api` / `woocommerce` | **category** — Helmets — `https://ay-accessories.com/product-category/on-road/helmets/`<br>**sale** — Big Deals — `https://ay-accessories.com/product-category/big-deals/`<br>**collection** — Shop All — `https://ay-accessories.com/shop/`<br>**search** — Search: helmet — `https://ay-accessories.com/?s=helmet&post_type=product` |
| Carrefour UAE (#135) | `http_first` / `html` | **category** — Headphones & Earphones — `https://www.carrefouruae.com/mafuae/en/c/NF1210300`<br>**search** — Search: shoes — `https://www.carrefouruae.com/mafuae/en/search?keyword=shoes`<br>**brand** — Carrefour brand — `https://www.carrefouruae.com/mafuae/en/c/00005`<br>**filtered** — Headphones & Earphones · JBL — `https://www.carrefouruae.com/mafuae/en/c/NF1210300?filter=brand_name%3A'JBL'` |
| Centrepoint UAE (#148) | `webview_first` / `html` | **category** — Women · Shoes — `https://www.centrepointstores.com/ae/en/c/women-shoes`<br>**new_arrivals** — Men · New Arrivals — `https://www.centrepointstores.com/ae/en/c/men-newarrivals`<br>**filtered** — Men · Recent products · Under AED 200 — `https://www.centrepointstores.com/ae/en/c/men?q=%3Aindex%3Arecent-products&price=,200&range=2,629`<br>**search** — Search: shoes — `https://www.centrepointstores.com/ae/en/search?q=shoes` |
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
| Zara UAE (#153) | `webview_first` / `html` | **category** — Women — Dresses — `https://www.zara.com/ae/en/woman-dresses-l1066.html`<br>**new_arrivals** — Men — New In — `https://www.zara.com/ae/en/man-new-in-l711.html?v1=2627676`<br>**sale** — Men — Special Prices — `https://www.zara.com/ae/en/man-special-prices-l806.html`<br>**search** — Search: shoes — Woman — `https://www.zara.com/ae/en/search?searchTerm=shoes&section=WOMAN` |


## Live verification (16 December 2026)

Automated gate on the final v0.7.0-alpha release: **116 suites, 1,256 passed, 1 skipped**; `npx tsc --noEmit` clean; ESLint clean apart from the pre-existing inline-style warning in `App.tsx`; `npm run web:test` **10 passed**. Coverage includes the earlier rollout/feedback tests plus dedicated watched-list cadence (due selection, budget, status), notification target deep links, per-list notification preference, the single Check all action (prices + lists), watched-list Activity events and mixed timeline, Track from NEW, provider pagination/dedupe/failure, WebView JSON fallback/unwrapping, and the latest residual store captures.

Host probes used a mobile Chrome user-agent with a short timeout; Android probes used the release/debug app's native `QeematWebViewFetcher` on the connected SM-S928B. Raw captures remain under `.tmp/` and are not committed; trimmed real fixtures are under `src/domain/__tests__/fixtures/watchedLists/`.

### Host HTTP (direct listing fetch + parser)

| Store | Verified examples / result |
|---|---|
| Noon | category 50, search 50, Deals 50, filtered Apple laptops 50 parsed; brand 49 |
| Amazon | category 18, search 26, Deals 30, New Launches 14 parsed |
| Carrefour | category 30 and search 28 parsed on first probe; later probes hit Akamai 403/WAF (handled by WebView retry); feedback host re-probe parsed all four examples — category 30, search 24, brand 28, filtered 28 |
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
| Centrepoint men new arrivals `/c/men-newarrivals` | **48 products** (user-provided URL, Android WebView) |
| Centrepoint filtered `/c/men?q=:index:recent-products&price=,200&range=2,629` | **48 products**, all AED 29–199 (user-provided URL, Android WebView) |
| Centrepoint `women-newarrivals` / `women-clothing-dresses?q=…` | **404 page** in WebView — those earlier women’s candidate URLs are not shipped |
| H&M category `/shop-women/shop-product/dresses` | **36 products** |
| H&M search `?q=shoes` | **13 products** |
| H&M new arrivals `/en/shop-kids/boys-2-8y/new-arrivals` | **36 products** |
| Zara category `/ae/en/woman-dresses-l1066.html` | **26 products** |
| Zara search `?searchTerm=shoes&section=WOMAN` | **14 products** |
| Zara sale `/ae/en/man-special-prices-l806.html` | **40 products** |
| Zara men new-in `/ae/en/man-new-in-l711.html?v1=2627676` | **40 products** (user-provided URL, Android WebView) |
| Zara `woman-new-in-l1180.html` | WebView load timed out once (45s) — not shipped; the men’s new-in URL above is the shipped `new_arrivals` example |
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

Sephora category initially failed before the rendered-markup fallback was added; the Android-captured HTML then parsed 36 products, and the trimmed category fixture is covered by `watchedListAndroidFixtures.test.ts`. Centrepoint/H&M/Zara/Sephora rendered fixtures are trimmed from Android WebView captures. Carrefour brand/filtered and Adidas new/search passed only through the WebView retry, which is why those stores stay `http_first` with fallback. Zara's first in-app check attempt returned an honest "could not read products" failure; tapping **Check now** immediately afterwards succeeded with a 26-product baseline (intermittent Akamai protection). The later follow-up pass verified the remaining Sephora/Sharaf examples and fresh provider API feeds on Android (below).

### In-app end-to-end on the SM-S928B

- Added a real **Noon → Headphones & Earphones** list from the Add-list example: baseline **86 products**, checked just now, detail listed real products (Bose, JBL, Anker, …).
- Added a real **Zara → Women — Dresses** list from the Add-list example: `webview_first` check; first attempt showed the honest error and kept the list, **Check now** saved the **26-product baseline**.
- Watchlist then showed **`3 lists · 38 items`**: Zara (Zara logo, 26 products), Noon (Noon logo, 86 products) and the existing BFL filtered list (BFL logo, 48 products) mixed with tracked product cards. See `.tmp/wl4-watchlist-3lists.png`, `.tmp/wl4-addlist-noon.png`, `.tmp/wl4-noon-baseline.png`.

### Feedback pass (same evening, 16 December 2026)

- **User-provided URL probes (native Android WebView):** Centrepoint `/ae/en/c/men-newarrivals` → **48 products**; Centrepoint `/ae/en/c/men?q=:index:recent-products&price=,200&range=2,629` → **48 products** (all AED 29–199); Zara `/ae/en/man-new-in-l711.html?v1=2627676` → **40 products**. Centrepoint now ships four examples (category, new arrivals, filtered, search) and Zara ships four (category, new arrivals, sale, search). Trimmed fixtures: `centrepoint_uae-men-newarrivals.html`, `centrepoint_uae-men-filtered.html`, `zara_uae-man-new.html`.
- **Added a real Centrepoint list from the user’s filtered example in-app:** baseline **48 products · Checked Just now**; Watchlist then showed **`4 lists · 38 items`**. This is the third store added end-to-end in-app (Noon, Zara, Centrepoint) on top of the existing BFL list.
- **Zara product images fixed:** `static.zara.net` returns 403 to OkHttp’s default `okhttp/…` User-Agent. Zara image sources now send a browser User-Agent plus `Referer: https://www.zara.com/` (`src/domain/imageRequests.ts`), used by watched-list rows, new-product tiles and `ProductCard`. On the S928B release build, all five visible Zara dress thumbnails rendered in the watched-list detail (`.tmp/fb-zara-images.png`).
- **Carrefour tracked product “Check failed” diagnosed and fixed:** tracked COROS PACE 4 (Cloud White) had `site_parser_failed`; its seller offer had disappeared and Carrefour’s page now carries product JSON-LD with `availability: OutOfStock` but no offer record/stockStatus. The parser now records `out_of_stock` without a price while keeping the same offer/seller URL and variant identity. On device, **Check now** changed the card from `Check failed` to **Out of stock — last known price shown** (AED 1,250 retained). An InStock JSON-LD or no explicit OOS state still fails rather than guessing.
- **Track a list matches Track a product:** no 21-chip wall. The List link field is first and detects the store live (“<store> link detected”); before a store is chosen, **Example watch lists** shows 10 real examples across ten stores covering all six kinds (Noon, Zara, Amazon, Carrefour, H&M, Sephora, AYM, Adidas, Nike, BFL); the full store browser is collapsed under **Supported stores** and tapping a store shows its 2–4 examples. Verified on the release build: mixed examples visible, disclosure expands to 21 stores, choosing Centrepoint shows all four examples including both user-provided URLs, and tapping the filtered example fills the link and shows the detected-store status (`.tmp/fb-addlist-mixed.png`, `.tmp/fb-addlist-stores-open.png`).
- **Preferred background check time removed:** background runs are due-only every ~3 hours and app-open catch-up handles due work, so a target hour had no reliable effect. Settings now shows a **Background checks — Automatic** card with the cadence and diagnostics (`Cadence: About every 3 hours`); the native schedule starts its first periodic fallback 15 minutes after scheduling and then every 3 hours; legacy `preferredHour`/`intervalHours` status fields are ignored. Device diagnostics after the release launch showed `Scheduled: 16 Dec, 9:34 PM` and the 3-hour cadence; WorkManager preserved its existing next-run cadence on update.

### Follow-up pass (same device, 16 December 2026, later)

- **Historical device verification of the previous schedule.** A 3-hourly WorkManager job (15-minute initial fallback) runs the `QeematBackgroundWatchedListRefresh` headless task: due lists only (6-hour due interval), oldest/never-checked first, at most 2 per run, 180-second start budget, independent of discovery. With the Zara list seeded due in the debug build, the queued due-only run executed from `work-manager`: `lastCheckedCount: 1`, `lastNewProductCount: 16`, `lastFailureCount: 0`, started 19:42:28Z / completed 19:42:41Z. Settings diagnostics exposes the schedule and last list result. JobScheduler showed the third `QeematBackgroundWorker` job with a ~15-minute first latency after launch.
- **Notification deep link + per-list preference.** Tapping a new-product notification opens the exact watched list: warm tap, process-killed tap with the task preserved (after adding `MainActivity.onNewIntent → setIntent` so the target survives pre-JS `onNewIntent` delivery), and direct launch-intent checks all opened the Zara list. The real background notification read “16 new Zara products / Women — Dresses: CONTRAST ZIP-UP SHORT DRESS +15 more”. Per-list **Notify me about new products** was toggled off → on in the release UI, persisted, and showed its confirmation banner; muting suppresses only the OS notification, not NEW badges or Activity updates.
- **Lists check (now merged into one Check all) + Activity events + Track from NEW.** On the earlier release build, the lists check (at the time a separate button, before both actions were merged into one **Check all**) checked the 4 lists with progress (`Checking lists 1/4…` → 3/4), completed with “Checked 4 lists with no errors. 18 new products found.” (BFL 1, Noon 10, Zara 7), and the watched-list Activity timeline showed mixed rows: “1 new product in …”, “10 new products in Headphones & Earphones”, “7 new products in Women — Dresses” alongside price/OOS events; tapping one opened its list. Zara’s NEW rows offered **Track**, which opened **Track a product** prefilled with the Zara product URL and detected-store status. **Final single-action pass (17 December 2026):** the price and list actions were merged into one **Check all** control; the release run showed “Checking prices…” then “Checking lists 1/6…” → “5/6…” and finished “Checked 38 prices. Checked 6 lists with no errors. 46 new products found.” No separate list-check button remains.
- **Pagination live.** Added the **AYM — Search: helmet** watched list from its Add-list example: the baseline then saved **40 products** from two live Woo Store API pages (20 + 20) — historical, superseded on 18 December by `per_page=100` (up to 150 from two pages). Provider pagination for Decathlon/Salomon is covered by tests and fresh WebView captures; HTTP API bursts still returned 429.
- **Residual store verification (Android WebView):** Sephora **New Arrivals — Hair 18 products**, **Fenty Beauty 4**; Sharaf DG **Apple brand 48**, **Laptop Deals 48**. Fresh API captures through Android WebView: Decathlon **men-footwear 53**, **Nabaiji 66**; Salomon **Sale 100**, **Newest Products 100**, **Shoes page 2 100**. These parse with the updated feed parser; HTTP `products.json` requests from the host still return 429 with `Retry-After: 60`, which the new WebView JSON fallback handles in-app.
- **In-app baselines sampled:** Noon Headphones (86 → 85 after Check all), Zara Dresses (26), Centrepoint filtered (48), AYM Search: helmet (40, two API pages), **Decathlon Men's Footwear (53, live HTTP 429 → WebView JSON fallback with page 1 + empty page 2)** and the existing BFL filtered list (48). The other stores are verified at host-HTTP/Android-WebView parser level; adding every store as a live list is not possible within the 8-list cap.

## AYM landing-page aliases

The optional `canonicalListingUrl` hook runs before the label and list ID are computed. Unsupported paths get an example of an accepted URL. When filters, sorting or pagination cannot be reproduced, the validation message explains that limitation.

AYM navigation also includes WordPress landing pages. Only explicitly verified aliases are accepted: `/protector/` (page 18098, product-grid taxonomy `100`, with or without trailing slash, `www`, tracking parameters or letter case) canonicalizes to `/product-category/on-road/safety-gear/protector/`, maps to `category=protector` (8 products, verified against the live Store API), and joins that canonical archive's existing list id. Previously accepted category archive URLs — including the shortcut `/product-category/protector/` and no-slash/case variants — keep their existing normalization and ids, so they remain separate from that canonical list to avoid re-keying saved links. Other top-level slugs are not treated as category slugs — `/helmets/` for example is a different grid from `category=helmets` — so unverified landing pages remain rejected.

## BFL brand checks (#189)

The existing `brands_for_less` watched-list source uses the listing's mobile and desktop item counts. Matching totals let a short brand listing finish without requesting another page. A cart count, a loading shell or a verification page cannot establish an empty baseline. On Android, a zero must persist across two WebView polls. Timeouts and verification failures keep the last successful snapshot.

On 28 December 2026 an isolated Android build on SM-S928B ran the production WebView and watched-list checker with persistence and notifications disabled. [Tumi](https://www.brandsforless.com/en-ae/brands/tumi/) displayed 3 items and returned all 3 on one page. [Adidas](https://www.brandsforless.com/en-ae/brands/adidas/) returned 143 distinct products across three pages. Desktop Edge returned verification pages for both URLs. These observations do not establish stock at any later time or the precise cause of the earlier failure. Automated tests cover empty and incomplete grids, errors, baseline and new-product Activity.

## Known limits / follow-ups

- Pagination: 16 of 21 sources scan bounded pages (see [Verified watched-list pagination](#verified-watched-list-pagination-18-december-2026)); H&M, Faces, Level Shoes, Sharaf DG and Sephora remain first-page only. The scan is capped at 3 pages (2 for provider feeds and Namshi) and 150 products; PUMA (16/page → 48) and Zara (overlapping windows → ~74 unique) do not reach 100–150 within 3 pages, and Carrefour reaches ~86. Background runs still start at most 2 due lists inside the 180-second start budget; deep WebView lists cost more than the old first-page/API scans, so the full eight-list unattended deep cycle is not yet observed. Stores using unverified JS “load more”/infinite scroll are not followed.
- Protected/JS stores can fail a check when the WebView is challenged or times out. The previous snapshot and last error are kept; **Check now** retries. Zara showed this intermittently on device; BFL has the same long-standing caveat.
- Decathlon/Salomon HTTP API endpoints are burst rate-limited by Cloudflare (429); the checker falls back to WebView JSON, which is slower. Listings-only URL rules reject query strings because the feed cannot apply filters/sorts.
- WorkManager runs are best effort under Android battery/Doze restrictions. The due-only watched-list run, scheduling and diagnostics were device-verified; a multi-hour unattended cadence was not observed. A failed list check keeps its previous snapshot and counts as a failure in diagnostics; the next scheduled run retries it.
- In-app baselines are sampled (Noon, Zara, Centrepoint, AYM, Decathlon, BFL); all store examples have host-HTTP or Android-WebView verification, with fixtures for representative formats.
- AYM top-level landing pages are supported only through the verified alias table (currently `/protector/`). Other WordPress landing, multi-category or curated/filtered pages remain rejected until their product grid is audited and mapped; do not relax the matcher to a top-level wildcard because page slugs do not reliably match WooCommerce category slugs. Pre-existing AYM category archive URLs that differ only by trailing slash or letter case still normalize to distinct list ids; changing them would require an explicit saved-list migration and is intentionally out of scope for the landing-page alias fix.
- Search matching uses the shared conservative token matcher; query wording that does not appear in product titles can yield no matches even when the store returned results.
- The 3-hourly product refresh and the 2-hourly watched-list refresh are separate WorkManager jobs; both are due-only and catch up when the app opens or returns to the foreground.
