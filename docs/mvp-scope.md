# Qeemat product scope

Status: maintained product scope, reconciled with the v0.7.0-alpha release on 2026-12-17. For detailed shipped behavior and limitations, read [current-state.md](current-state.md).

## Product goal

Qeemat is an Android-first, local-first shopping app. It helps a person track prices on supported UAE retailer pages, watch store listings for new products, discover products across stores, and compare the same item when several retailers carry it. All tracking, preferences, discovery cache and history stay on the device. A responsive browser preview/PWA can optionally be self-hosted on the user's machine or trusted LAN with a same-origin allowlisted proxy; public hosting is deferred.

The core loop has three entry points:

1. **Track something you found:** add a supported product URL (or share one from an Android browser), verify the parsed product, choose an exact variant when the retailer exposes one, and save it with a check preference and alerts.
2. **Track a list:** paste a category, brand, sale, new-arrivals, filtered or search link (or pick a real example) for any supported store, and save it to watch for new products. No account is needed.
3. **Discover something worth tracking:** open Explore, browse a watchlist-shaped feed or search across stores, compare grouped offers, and track any verified source without pasting a URL.

Then Qeemat keeps watching:

1. Recheck one item/list with **Check now**, everything with the single **Check all** action, or let best-effort Android background work handle due prices and watched lists.
2. Record local price snapshots and Activity events (price/stock changes plus watched-list discoveries).
3. Notify on the selected alert rules; watched-list notifications deep-link to their list and can be muted per list.
4. Offer updates from new GitHub releases inside the app.

## Platforms and architecture

- Android-first React Native + TypeScript app; no maintained iOS native target. The same component tree runs in a responsive browser preview/PWA (Vite + `react-native-web`), with a self-hosted Node server + allowlisted proxy for local/LAN use; public hosting is deferred.
- Local AsyncStorage only on Android (tracked products, snapshots, folders, watched lists and their Activity, discovery cache/history/seen baselines, preferences, update state); browser `localStorage` under the same keys on web.
- No hosted/cloud backend, user account, cloud sync, SQLite database or server-side scraping. The optional web server runs locally/LAN and proxies only allowlisted retailer hosts.
- Manual route/tab stack in `App.tsx`; no React Navigation.
- Native Android modules for WorkManager (price, discovery and dedicated watched-list jobs), notifications, in-app APK download/install and the WebView fetch fallback. These remain unavailable in the browser.

## Supported stores

21 storefronts are supported for tracking, and all of them are watched-list sources (21 registry entries, 2–4 real examples each). Discovery and search coverage varies by source; the source registry is `src/domain/sites.ts`, discovery maps live under `src/domain/discoverySources/`, and watched-list definitions live under `src/domain/watchedListSources/`.

| Store | Tracking notes |
| --- | --- |
| Noon UAE | Product metadata and embedded page data. |
| Carrefour UAE | Streamed storefront data; seller, offer and delivery selection preserved. |
| Nike UAE | Structured product data. |
| Sun & Sand Sports UAE | Structured product data and product URLs. |
| Level Shoes | Embedded product payloads and metadata. |
| AYM Accessories | WooCommerce variations; 72-hour minimum check interval. |
| Ounass UAE | Inline PDP payloads. |
| Amazon (selected regions) | Best effort; challenge pages are reported as blocked. |
| Adidas UAE | JSON-LD and meta tags; monitor bot protection. |
| PUMA UAE | JSON-LD and source-defined size options. |
| Decathlon UAE | Shopify product data and source-defined options. |
| Salomon GCC | Shopify data with Android WebView fallback. |
| Sephora UAE | JSON-LD with Akamai-protected pages using the WebView fallback. |
| Faces UAE | Salesforce Commerce Cloud data with WebView fallback for session redirects. |
| Centrepoint UAE | Storefront data plus source-defined colour/size controls. |
| Namshi UAE | Structured data and source-defined size tracking. |
| The Deal UAE | Source-provided colour/size options verified against the exact variation endpoint. |
| Sharaf DG UAE | Source-linked product configurations tracked exactly when exposed. |
| H&M UAE | UAE product/size tracking with discovery categories and search. |
| Zara UAE | UAE product/colour/size tracking with discovery categories and search. |
| Brands For Less UAE | Rendered Next.js product/listing pages fetched through Android WebView because Cloudflare blocks non-browser requests. Product add/recheck, size options, watched lists and search are supported; some discovery categories can be slow or time out, and the browser preview has no WebView fallback. |

Brands For Less is supported on Android through the WebView-first fetch path. See [the BFL integration notes](bfl-integration.md) and [watched-list sources](watched-list-sources.md).

## In scope

### Watchlist, tracking and alerts

- Watchlist with current or last-known price, direction, status, retailer, variant, folder and last-check state.
- Folders, archive/restore, multi-store and folder filters, sorting, bulk move/pause/resume/archive/delete.
- **Check now** per item/list and one **Check all** action that rechecks every active price then every watched list, showing list progress and a combined summary; per-product check preferences and per-list **Notify me about new products** toggles.
- Automatic 3-hourly due-only price checks (Daily priority, 180-second start budget) and a separate 2-hourly due-only watched-list worker (6-hour due interval, oldest/never-checked first, up to 6 per run even from one retailer, 180-second budget). Opening/foregrounding queues due-only catch-up; no preferred-time presets.
- Price-drop, any-change and target-price alerts; per-tracker minimum drop threshold and back-in-stock alert.
- Exact source-defined variant tracking where the retailer supplies reliable option IDs, prices and stock state.
- Out-of-stock handling that preserves the last known price.
- Android Share to Qeemat, URL cleaning/normalisation, and duplicate detection.

### Watched lists

- Watch store listings/searches for new products across all 21 supported stores, with a product-card-sized card in Watchlist: brand-logo tile, label, `N new` pill, up to four larger new-product images (plus `+N`); no-new cards show product count and last-check status; up to 50 lists across supported stores, including more than eight from one store.
- Track a list flow mirroring Track a product: detected store/link validation, mixed examples and 2–4 store-specific examples behind a collapsible Supported stores browser; product links are rejected and duplicates offer Open list.
- First successful check stores a baseline; later checks diff product IDs, keep `NEW` rows first, record ignored/restored products, unread dot and Activity events. Provider feeds (Decathlon, Salomon, AYM) merge up to 2 pages with dedupe; verified HTML stores scan bounded pages (up to 3; Namshi 2; global 150-product cap), while H&M, Faces, Level Shoes, Sharaf DG and Sephora remain first-page. Provider HTTP 429 can fall back to Android WebView JSON.
- Watchlist cards mix with tracked products; Filter & sort supports All / Products / Watched lists, store logos and list search. Opens a list with 5 sort modes, **Check now**, **Track another list**, **Notify me about new products**, and **Track** on NEW rows (prefilled Add).
- New-product notifications deep-link to their list (cold, warm, process-killed task); a dedicated background refresh checks due lists and records diagnostics in Settings. **Check all** and Activity events are shared with tracked products.

### Explore, search and comparison

- Local watchlist-derived taste profile; no setup quiz and no server recommendation.
- Explore feed with relevance reasons, dismissed-item handling, bounded automatic continuation (at most two extra 24-listing batches; explicit **Load more products/results** after) and visited-scope cache. A saved default-feed snapshot renders immediately on cold start while live sources revalidate on tab/foreground return without dropping loaded search pages or scroll.
- Price direction since the shopper last saw a listing, with explicit last-seen wording, local observation history (up to 30 per listing; bounded stores) in the compare sheet, and background refresh priority/yield for displayed/default sources.
- Department/store/category browsing and a source-details view with coverage and fetch state.
- Cross-retailer grouping of compatible listings with a best-offer claim and a compare sheet sorted lowest price first.
- Watchlist copies hidden unless another retailer is cheaper, with an honest saving annotation.
- Product-name search across 20 searchable storefronts (27 weighted requests; includes Brands For Less, Sharaf DG excluded), streamed results and per-store progress.
- Filters for department, store, brand and maximum price; cached results retained when a source fails.
- Direct tracking from a discovered offer with variant verification.

### Product detail, Activity and updates

- Product detail with compact summary, local low/high/average insights, labelled interactive price chart, snapshot provenance, copy and native share, plus **Also available at other places**: cache-first other-store prices/availability with explicit **Check other stores** / **Refresh prices**, conservative matching and claim rules (variant/unconfirmed/stale/range/cross-currency/different-basis offers stay reference-only), and **Track here** handoff.
- Activity history grouped by local calendar day with direction badges and stock transitions, plus watched-list discovery rows (`N new products in <list>`, NEW badge, tap opens the list) in the same timeline; bounded to 100.
- In-app update popup, background App-updates notification, APK download, size/SHA-256 verification and Android install prompt.
- Compact-mobile layouts and large system text on Android; responsive browser layout for tablet/desktop (up to 1440px), an installable PWA shell/service worker for offline shell opening, and a self-hosted allowlisted proxy server (`npm run web:serve`). On web, WorkManager, notifications, native WebView fallback, share receiving and APK updates are unavailable; onboarding/Settings still use Android wording; data lives in browser `localStorage`.

## Out of scope

- Hosted/cloud backend, server-side scraping at scale, a push-notification service, public web hosting or multi-user web deployment. The optional self-hosted local/LAN server and its allowlisted proxy are in scope; rate limiting, access control, cost limits and an iPad HTTPS install/offline smoke test are deferred.
- User accounts, cross-device sync and payments. Web data stays in one browser profile.
- Captcha/bot-bypass work, arbitrary unsupported pages or store login/session handling.
- Guaranteed background timing or full retailer-inventory coverage; multi-hour unattended cadences are not guaranteed on Android.
- iOS-native parity for notifications/background work.
- Dark mode (not designed or validated yet).
- TalkBack speech-quality parity (audited at the accessibility-tree level; manual speech verification remains open).

## UX principles

- Start on the Watchlist; Explore is the comparison-first second tab.
- Prices and meaningful changes are the strongest signals, but never claim a saving or lowest price without comparable evidence.
- Show real retailer, offer, variant and observation-age context instead of invented metadata or fake activity.
- Prefer flat, bordered surfaces and compact rows; use colour with labels/icons, not colour alone.
- Make loading, empty, filtered, out-of-stock and failure states explicit.
- Keep the app fully usable offline with cached data; never block the core tracker on discovery or updates.

## Validation expectations

- Release gate: typecheck, lint, full Jest suite, web tests, and an arm64 release build.
- Device checks: actual Android phone, not only source inspection or the build succeeding. Web checks: `npm run web:build`, `npm run web:test`, `npm run web:serve` and a responsive browser check (desktop/tablet/phone widths).
- Check the main flows before release: Watchlist, Add/variant selection, Track a list/baseline/new products, Check now/Check all, notification deep links and per-list toggle, Explore/search/compare, product detail including other-store prices, Activity, update prompt and notification settings.
- Document remaining limits honestly; Qeemat stores observations, not live guarantees.
