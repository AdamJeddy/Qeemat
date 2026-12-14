# Qeemat Current State

**Last reconciled with the implementation:** 2026-12-15
**Published release:** [`v0.6.5-alpha`](https://github.com/AdamJeddy/Qeemat/releases/tag/v0.6.5-alpha) (14 November 2026)
**Development line:** `dev`; releases are promoted with a `dev` → `main` PR.

This is the repo handoff for the current app. Product-planning documents are useful for intent, but this file describes shipped behavior and active limitations.

## Product and Architecture

Qeemat is an Android-first, local-first React Native + TypeScript price tracker. It tracks supported product pages on device using AsyncStorage, parses pages in TypeScript, and uses native Android modules for WorkManager scheduling, notifications, battery-optimization support, and the experimental WebView fetch fallback.

The app uses a small manual route stack in `App.tsx`, not React Navigation. There is no backend, user account, cloud sync, SQLite database, or maintained iOS native implementation.

## Supported Stores

| Store | Status | Notes |
| --- | --- | --- |
| Noon UAE | Supported | Product metadata and embedded page data. |
| Carrefour UAE | Supported | Streamed storefront product data; the exact seller, offer and delivery selection is preserved for checks. A missing or changed offer is rejected rather than replaced with another seller. |
| Nike UAE | Supported | Structured product data. |
| Sun & Sand Sports UAE | Supported | Structured product data and product URLs. |
| Level Shoes | Supported | Embedded product payloads and metadata. |
| AYM Accessories | Supported | WooCommerce variations; checks have a 72-hour minimum interval. |
| Ounass UAE | Supported | Inline PDP payloads. |
| Amazon regional domains | Supported, best effort | Selected domains only; challenge pages return `blocked`. |
| Adidas UAE | Supported | Monitor for bot-protection changes. |
| PUMA UAE | Supported | JSON-LD product data and source-defined initial-page size options. |
| Decathlon UAE | Supported | Shopify ProductJson data with source-defined initial-page options. |
| Salomon GCC | Supported | Shopify product data; the Android WebView fallback handles native-request rejections. |
| Sephora UAE | Supported | JSON-LD product data; Akamai-protected pages use the native WebView fallback. |
| Faces UAE | Supported | Salesforce Commerce Cloud structured product data; session redirects use the native WebView fallback when needed. |
| Centrepoint UAE | Supported | Centrepoint storefront JSON-LD plus source-defined color and size controls across group brands such as Splash. |
| Namshi UAE | Supported | Structured product data plus source size controls are tracked by size when the initial response provides stock state; parent/color choices use their own product URLs. |
| The Deal UAE | Supported | Salesforce Commerce Cloud product data plus source color and size controls; exact variation endpoints preserve the chosen option for later AED price and stock checks. |
| Sharaf DG UAE | Supported | AED product metadata plus source-linked configuration URLs are tracked exactly when the initial response exposes complete option controls. |
| H&M UAE | Supported | UAE product and size tracking with discovery categories and search; Android WebView may be needed. |
| Zara UAE | Supported | UAE product, colour and size tracking, plus discovery categories and search. |
| Brands For Less UAE | Experimental | Current rendered listing/PDP and size parsing implemented; browser markup verified. Android fetching verification is deferred. Hidden from supported-store UI until validated. |

The site registry is `src/domain/sites.ts`. It controls hostnames, enabled status, icons, and minimum check intervals.

## User-Facing Behavior

### Watchlist and activity

- The watchlist supports pull-to-refresh, a bordered `Recheck all` action at the right end of the toolbar, price-direction arrows, an archived-items view, and a collapsible out-of-stock section below in-stock products. The banner search control opens an inline search for tracked products by name, retailer, folder or selected option that combines with the other controls. When products from multiple stores are tracked, a store rail filters both sections and supports selecting several stores at once; a separate control filters local folders and sorts by recency, lowest price, largest drop, closest target, or name. The archived view is toggled from a toolbar icon. Cards keep showing the most recent actual price change (with its direction and amount) after later unchanged checks. The tab keeps its scroll and search state but reloads stored products when a flow (Add, product detail, tracking settings) returns to the tabs. An empty archived view, an empty search and a list filtered to nothing show their own explanation with a recovery action.
- Long-press selection opens a compact floating action dock. Selected products can be moved to a folder, paused/resumed, archived/restored, or deleted in bulk.
- Product cards show a site icon, local folder when present, price, status, and the most recent price-change direction. OOS cards are dimmed and show an amber out-of-stock badge.
- The Activity tab is newest-first and groups events into stable local calendar-day sections (`Today`, `Yesterday`, then e.g. `Mon, 10 Nov`) with a per-day change count. Each day is one flat card of compact rows: product thumbnail and title, new price first with the previous price struck through, an explicit delta badge (for example `+AED 39` or `−AED 250`), then retailer · source · time as muted metadata. Price rises render red and drops green across the app. Out-of-stock and back-in-stock transitions keep their state text, first observations read “Started tracking” with a `New` badge, existing products open their detail screen, and deleted products render a non-tappable “Product removed” row. Day headers are accessibility headings and each row has a descriptive accessibility label.
- `Watchlist` is the opening tab; `Explore` is the cross-store comparison tab (route id `opportunities`). The Explore feed is ordered by a watchlist-derived taste profile built from active tracked products: inferred categories, brands, distinctive title keywords and typical price bands. Each matching grouped row shows one honest reason such as “Because you track running shoes”, “More from Nike” or “You track this at Noon”; with no watchlist signal the feed keeps its existing launch rotation. Items already on the watchlist are hidden from Explore unless a different retailer offers a genuinely cheaper comparable price, in which case the row shows the saving against the tracked price. The dead personalization quiz UI is removed; saved discovery preferences now only provide dismissal state. Users can browse departments, stores and store categories, filter by department/store/brand/maximum price in a bottom sheet, and see source coverage. The feed loads 12 grouped rows initially and continues automatically near the bottom; there are no Show more/Load more buttons. Visited department/store scopes are cached in memory for 24 hours, matching the retailer cache, so switching back to a previously opened department is immediate.
- Retailer listings of the same product are clubbed locally into one item using conservative title inference: brand must match (or be a token-prefix extension such as adidas / adidas originals), the canonical product type must match where stated, numeric model numbers must match, capacity/pack tokens must be exactly equal, and alphanumeric model codes may match by containment for retailer SKU suffixes. There is no cross-retailer product id, so different model years or colourways can still be missed or (less often) clubbed. Each retailer contributes one offer. A group claims a “Lowest at X” price only when at least two offers are comparable: a defined single price, in stock, same currency and same pack/weight basis. Out-of-stock and “From” range offers stay visible but cannot win the comparison. The compare sheet lists stores lowest price first and shows each retailer's own title, price, availability, previous observed price and check age, plus the saving between comparable offers. A group-level previous best price is only shown when every compared offer had a previous observation.
- When a grouped item matches an active tracked product (exact URL first, then conservative brand+signature matching), the feed only keeps it if another retailer is cheaper; the row then shows “On your watchlist” and the saving against the tracked price, and the compare sheet shows the tracker price and saving. In search results the tracked annotation is always shown because the search was explicit. The annotation is display-only; tracking a source still verifies the product page and variant before saving.
- Explore keeps its screen state while switching between tabs and also after opening a product or the Add flow, because the tab stack stays mounted. Its default feed rotates the first group of products only when no watchlist signal can personalise it; search results and explicitly filtered views keep their query/filter order. Search results are re-ordered within each textual match grade so items available from more retailers rise toward the top, while exact named-product matches stay above weaker matches and compatible accessories are never promoted by store count. Reaching the bottom continues automatically: already-fetched groups are revealed first, then the next retailer page/collection batch is fetched, with a loading row instead of a button. Listing cards show a previous price comparison only when the price changes, and missing or failed listing images fall back to a neutral placeholder.
- Tracked products retain available retailer-provided category paths, product types and selected attributes separately from shopper-selected categories. Product details show the captured information; existing products acquire it on their next successful check. Fields vary by page and retailer, and an omitted field does not erase previously captured metadata. See the [product metadata source review](product-metadata-audit.md) for retailer-specific evidence and gaps.
- The department browser exposes 4,584 mapped listing entries across 20 supported storefronts, plus the experimental BFL source map. It offers searchable Departments and Stores views, compact department groups and store-specific categories; source URLs, breadcrumbs and fetch status are available under Source details. Selecting an interest, retailer or listing updates the same feed and fetches matching pages. An initial batch requests at most 24 listings and the Explore feed reveals 12 grouped rows at a time; reaching the bottom continues automatically with the next already-fetched rows, then the next collection batch. Each fetched page still has a 100-product extraction ceiling and retailer pagination is not automatic.
- Source mapping is broader than validated extraction. The expansion's desktop sample initially extracted 47/72 pages; subsequent parser repairs recovered Amazon book and baby cards. BFL rendered products and size choices parse from browser markup, but BFL remains experimental and full physical-Android verification is incomplete. See the [category audit](discovery-category-audit.md) for per-retailer evidence and limits. Earlier Android results in [source URLs and limits](discovery-sources.md) refer to previous selected collections.
- Discovery caches listings for 24 hours and retries failed sources after 24 hours or an explicit refresh. Refresh applies to the current scope, not every mapped listing. The app also keeps visited department/store scopes in memory for 24 hours, so returning to a previously opened scope is immediate without another load. Fetched listings keep up to 30 local observations each; listings that disappear from a source are not individually checked. Cross-retailer grouped prices only compare offers with the same currency and pack/weight basis; detail observations require matching listing identity, currency, price basis and range status. Product previews show recent listing history separately from variant-specific watchlist snapshots. A separate Android WorkManager job rotates through small batches of previously discovered collection and search sources approximately every six hours when network and system conditions permit. Carrefour weighted groceries normalize default-weight prices to AED/kg; final weight may affect checkout totals. A changed pack size or price basis preserves tracker history and records a failed check rather than sending a misleading price alert.
- Explore store chips appear only for retailers with visible grouped matches and count grouped products, not listings. A store chip resets to all results if its store loses its last match during refresh or dismissal. The Explore filter sheet offers departments, stores, brands and a maximum price; active filters are summarised above the feed and can be cleared. All departments opens the full interest, retailer and listing browser. Fresh food remains separate from pantry, beverages and frozen food. Refresh and source coverage live in the blue Explore banner. Legacy quiz interests and budgets no longer influence the feed or search.
- Cancelled discovery loads do not create cached failures. Explore and search results keep separate display limits so clearing a search returns to the expanded feed and its scroll position. Dismissing a grouped product records feedback for every offer's listing identity, so it stays hidden regardless of the source shown; dismissal feedback for Decathlon and Salomon keeps its shared product-path identity across search and collection listings, and older numeric feedback is reconciled when its corresponding cached product is available.
- Track price verifies the product page, saves existing defaults, and offers target settings afterward. Size/colour selection uses a sheet over the feed and preserves the exact source variant; existing trackers open their details. Secondary product actions live in the product-details modal and the cross-store compare sheet.
- Product-name search runs in the Explore tab across 20 storefronts (27 weighted source requests); Sharaf DG is excluded until its search grid can be verified. Searches submit explicitly, ignore legacy quiz interests/budgets, stream matching results, show an animated store-checking progress card, expose per-store coverage and retain cached matches on failures. Cached matches stay visible while stores revalidate instead of briefly showing zero. Ounass and Level Shoes search women, men and kids separately. Query/model matching removes unrelated fallbacks and ranks named products ahead of compatible accessories across retailers; results are then clubbed across stores, promoted within the same textual match grade when more retailers carry the item, and the heading counts grouped products and retailers. Reaching the bottom loads the next search page automatically. Clearing search restores the feed, its filters and scroll position. Up to eight queries are cached locally with a 15-minute reuse window. Pagination follows verified source cursors where available; several providers currently supply only their first response. The 14 November device pass verified first-search progress, grouped results, automatic continuation, compare sorting and the filters; it is not exhaustive per-source, offline or tracking/variant QA. See [search evidence and limits](discovery-search-feasibility.md).

### Add flow and product detail

- The add flow detects supported stores, replaces the store list with a single detected-store status for valid links, and brings the parsed result into view before saving. The full supported-store list is collapsed behind a disclosure below `Find product`. As soon as a product is parsed, the flow checks the watchlist: an exact duplicate shows an inline **Duplicate product** warning with an **Open product** action and disables **Confirm Tracking**; a different option of an already-tracked product shows an **Adding another option** notice and is saved as a separate tracker. A save-time duplicate check remains as a fallback. It then collects check preference, alert mode, optional target price, optional minimum price-drop threshold, back-in-stock preference, and a local folder. When a page exposes reliable variant data, the user must select an in-stock source option such as size before saving; that exact option is shown on cards and details and is used for later checks. Centrepoint size choices use the current product URL and source button ID, while color-only pages retain the current color and product route without guessing neighboring colors. Namshi size choices use the current product/color URL. The Deal builds source-provided color/size candidates, then verifies the selected combination against its exact variation endpoint before saving; a response that does not return the requested attributes is rejected. Sharaf DG linked configurations retain the source URL that preselects the exact item. Sephora and Faces shade labels remain page-level because their initial pages do not provide complete per-shade stock state. Android browsers can share a product URL directly to Qeemat, which opens this flow and automatically finds the product so the user can choose its variant and tracking settings.
- AYM excludes the daily option in the picker because its effective minimum interval is 72 hours. Existing daily AYM products are clamped in tracking settings.
- Product detail uses the Watchlist visual language: a blue banner with back and copy/settings actions, then a compact summary card (image, 2-line title, current or last-known price with a direction badge, retailer, variant/folder line and check status). Price insights are one flat card with separated Lowest/Highest/Average rows, About this item is collapsed behind a summary disclosure, and price snapshots show the three most recent groups with **Show all** for the rest. The price chart plots only the points where the price actually changed (repeated checks at the same price do not add points), marks the high and low with dashed guide lines and on-chart high/mid/low price labels, supports dragging across it to scrub the selected price/date/change, tapping still selects a point, identical consecutive failed snapshots collapse behind a count, and `Check now`, `Open link`, `Copy product link` (URL only) and `Share product` (opens the native share sheet with a price update ending in Tracked with Qeemat) remain. Tracking settings include a per-product **Active** switch that pauses checks without removing the product.
- Product detail ends with **Also available at other places** above the pinned `Check now` / `Open link` actions. It is cache-first: opening detail only reads a compact local snapshot, and a search runs only from the explicit **Check other stores** / **Refresh prices** button. The search uses the product-name search storefronts with the tracked store excluded (19 other stores when the tracked store is searchable; 20 when it is not; Sharaf DG remains excluded from search), streams per-store results, reads the first search page per source without pagination, keeps every observed listing card and applies the same conservative title-identity rules as Explore before showing one offer per store. `Open` opens the retailer offer; `Track here` hands the URL to the existing Add verification and variant flow. Detail searches use a dedicated compact cache (at most 12 trackers and 100 matched candidates each) and never write Explore's shared search cache, saved-search registry, background refresh rotation or discovery history; clearing local data removes this cache too.
- Other-store claims are deliberately conservative. A cheaper or lowest claim requires a usable tracked reference (known price, not out of stock, last check not failed and not an option-specific variant) and another store's single in-stock price in the same currency and pack/weight basis. Option-specific variants (size, colour, capacity, configuration) show prices with a “may be a different option” caveat and no cheaper/lowest claim; Carrefour's seller-only variant is treated as page-level. Unknown-availability rows stay visible but are excluded from claims until confirmed in stock; price ranges, out-of-stock offers, other currencies and different pack/weight bases stay visible with a “not directly comparable” reason, and no currency conversion is performed. Prices are retailer search-card observations with their check ages, not live quotes. Matching is still heuristic title inference, so some same products can be missed, colour/option prices are not proven equal, and own-store sellers or other Carrefour offers are not compared. Ambiguous or brandless names that cannot produce a safe query show an explanation instead of searching. `Track here` opens Add, whose back target returns to the tabs rather than the original detail screen.
- Snapshot sources are presented as `Check now`, `Recheck all`, or `Background`.

### Settings, onboarding, and navigation

- Settings leads with notification status/settings, battery-optimization guidance and the preferred background-time presets. Run diagnostics, the one-off background run and the supported-store list are collapsed behind disclosures, followed by deletion of local data.
- The preferred-time presets are Morning (9:00 AM), Afternoon (2:00 PM), and Evening (8:00 PM); selecting one saves and reschedules immediately.
- First-launch onboarding asks for notification permission and battery-optimization configuration. Both steps can be skipped and the overlay is stored as completed.
- Android hardware back navigation is handled within the manual route stack.
- Settings includes **View Qeemat on GitHub**, which opens the project repository in the device's browser.

### Responsive layout

`src/theme/layout.ts` treats an effective content width below 360 as compact, accounting for system font scale. Product cards, previews, product details, action rows, option groups, supported-store chips, and time presets reflow in that state. Shared app text and all text inputs cap font scaling at 1.3 to keep controls usable; the 1.3 and 1.5 system scales render identically. Watchlist, product detail and the Add flow were checked on a 343dp-wide layout and with the keyboard open, and the blue Watchlist status bar was verified on an Android 17 device with edge-to-edge enforcement. Body/muted/directional text pairs were contrast-checked against WCAG AA, and placeholders and the banner count pill were adjusted to pass.

## URL and Parser Behavior

- Non-Amazon product URLs remove known tracking parameters and fragments before save and fetch.
- Recognized Amazon `/dp/<ASIN>` and `/gp/product/<ASIN>` links normalize to `https://<amazon-host>/dp/<ASIN>`. Product detail copies this clean URL.
- Amazon `amzn.eu` share links resolve through at most five HTTPS redirects before parsing. Every hop must stay on `amzn.eu` or a supported Amazon host without credentials or a non-standard port; the final host must be a supported Amazon marketplace with a product ASIN. Supported destinations normalize to `https://<amazon-host>/dp/<ASIN>` so a short link and its direct product URL deduplicate, while unsupported marketplaces, unsafe redirects, loops and failed redirects return a clear error.
- Amazon Renewed and return offers expose `/clp/<ASIN>` canonical URLs that render a modal shell without a buy box. These are rewritten to `/dp/<ASIN>?th=1&psc=1` before fetching (and stored that way after a successful check), so those products keep checking. Short bare `/dp/<ASIN>` links receive the same query to avoid Amazon's checkpoint page, and checkpoint interstitials are reported as blocked so the existing WebView fallback handles them.
- Parsers return title, image, price, currency, availability, canonical URL, and SKU when available.
- Confirmed out-of-stock products can parse successfully without a price. Storage preserves the last known product price and the UI shows an OOS state.
- Confirmed Amazon OOS pages deliberately leave price unset: recommendation carousels can contain prices belonging to other products.
- Amazon prices use the broadly available Buy Box price: sale prices are tracked, while Prime-exclusive discounts and alternate-seller prices are ignored. If that base Buy Box price is not unambiguous, the check reports that no current price was found instead of guessing.
- AYM, Ounass, Level Shoes, Nike UAE, Sun & Sand Sports, Adidas UAE, PUMA UAE, Decathlon UAE, Salomon, Namshi, Centrepoint, and The Deal expose reliable initial-page variant data when the markup includes source IDs, labels, stock state, and price. Centrepoint color-only pages can track the current source product route; its alternate color buttons are not promoted without exact linked URLs. The Deal forms only the color/size candidates exposed by the source page and verifies a chosen candidate through its exact variation endpoint before storing it; Sharaf DG retains exact source configuration URLs for later checks. BFL exposes current source size choices using stable product/system/label identities without invented SKUs; missing saved sizes fail safely. Noon, Amazon, Sephora and Faces retain page-level tracking unless a future initial response meets the same standard; Qeemat does not discover unadvertised neighbours or guess unavailable options.
- H&M and Zara retain the selected size SKU for later checks; H&M colour choices use separate product URLs. Salomon allows selecting a source-provided out-of-stock size in Add and Explore, so it can be tracked for a back-in-stock alert. These trackers start with no price until an in-stock check succeeds; they retain the exact size ID and the user's alert preferences. Other stores still require an available option when first creating a variant tracker.
- Challenge pages return `blocked`; pages without required product data return parser or price errors as appropriate.

Parser code is in `src/domain/parser.ts`; types are in `src/domain/types.ts`; tests are in `src/domain/__tests__/`.

### Out-of-stock handling

Out-of-stock is a successful parser result, not a generic missing-price error. Each supported parser has site-specific availability signals, and structured data with unknown availability falls through to those parsers. The database preserves `currentPriceMinor` when an OOS result has no price, and snapshots retain availability for history. OOS products continue to be checked so Qeemat can record and optionally notify a back-in-stock transition. Repeated OOS results do not create price-change activity or notifications.

No price-change activity event or notification is created for an OOS result without a price. The detail screen shows an amber banner explaining whether it is displaying the last known price or no recorded price.

### App updates

- On Android, the app checks published GitHub releases once when it opens. When a newer version with an APK exists it shows an update popup over the app; closing the popup adds red badges to the Watchlist bell and the Activity tab and leaves a pinned update item in Activity, all of which reopen the popup and disappear once the app is updated. A separate WorkManager job checks approximately every 48 hours and posts one notification per newer release on the App updates notification channel. The notification title is “New Qeemat just dropped 🎉” and the body is “A new version is ready. Open the app to install it.” Tapping it opens Qeemat; it does not include the version number. Android notification permission and system background restrictions apply. Alpha/prerelease builds can see prereleases; stable builds are offered stable releases. The popup offers **Download and install**: Qeemat picks an APK compatible with the device architecture, downloads it itself over HTTPS, checks its size and (when GitHub publishes one) its SHA-256 digest, then opens the standard Android install prompt. Android requires the user to allow installs from Qeemat the first time; if that is missing the popup explains it and opens the relevant Settings screen. The GitHub release page remains linked as the release notes and as the fallback when the download fails. Offline or failed checks leave the app usable and retry on the next launch. Release tags use a version such as `v0.6.5-alpha`; the Android `versionName` and `versionCode` are bumped together during release prep. Details and the device verification are in [the in-app update notes](in-app-update.md).

## Storage and Background Work

AsyncStorage stores tracked products, snapshots, activity events, background status, and onboarding state. Snapshot sources are `manual_single`, `manual_batch`, `background`, and `unknown` for older data.

Local-store mutations are serialized within the app's JavaScript runtime. Product checks compare against the latest committed tracker and save its product update, snapshot and activity event together before attempting notifications. Overlapping checks of the same tracker share one run and retain that run's original snapshot source; a result arriving after the tracker is deleted is discarded. Add and Explore share source-option verification and an atomic duplicate-check/create operation, with recoverable save errors. Explore keeps independent feed/search request lifecycles, so superseded requests cannot publish results, display errors or release a newer request's pagination guard; cached products remain visible during revalidation.

WorkManager schedules a daily periodic run with a preferred hour and can queue a one-off run. Per-product preferences (`daily`, `every_3_days`, `weekly`) still decide whether a product is due. Background product checks use a 15-second stagger; manual rechecks use a shorter stagger.

WorkManager is best effort. Battery saver, device-vendor restrictions, connectivity, idle mode, and force-stopping the app can delay or stop work. Notifications are Android-only and require `POST_NOTIFICATIONS` on Android 13+.

## Adding a Store

Use the [source onboarding guide](adding-a-source.md) and the project-local `.zero/specialists/add-source.md` checklist; a source now touches tracking, discovery, search, UI, tests and docs. At minimum:

1. Add the `SiteKey` in `src/domain/types.ts`.
2. Add its `SupportedSite` registry entry in `src/domain/sites.ts`, including hostnames, support status, icon and any interval/discovery flags.
3. Add a 32-64px PNG favicon in `assets/site-icons/`, register it with the site entry, and add the fallback colour in `src/components/SiteIcon.tsx`.
4. Implement the product parser and URL handling in `src/domain/parser.ts` / `sites.ts`; cover blocked pages, OOS, variants, price basis and ranges.
5. Add or explicitly exclude discovery/search mappings (`src/domain/discoverySources/`, `src/domain/discoverySearch.ts`, `src/components/DiscoverySearch.tsx`).
6. Add parser, discovery, search, variant and App tests as applicable, then run typecheck, lint and Jest.
7. Update `README.md`, `docs/current-state.md`, `docs/site-icons.md` and the relevant discovery/search docs before release.

## Important Files

- `App.tsx` - screens and manual route stack.
- `src/data/database.ts` - local persistence, snapshots, activity events.
- `src/domain/parser.ts` - fetch and site parsers.
- `src/domain/sites.ts` - site registry and URL cleaning.
- `src/domain/checker.ts` - check orchestration and alert rules.
- `src/components/` - reusable UI, including `AppText`, `AppTextInput`, `Surface`, `ProductCard`, `SearchProductRow`, `SearchCompareSheet`, `SearchFilterSheet`, `SearchProgress`, `OtherStoresSection`, and `SiteIcon`.
- `src/domain/productTokens.ts` - shared listing title normalizer for grouping and watchlist relevance.
- `src/domain/discoveryGroups.ts` - conservative cross-retailer grouping, comparable best offer, price spread and tracked-product matching.
- `src/domain/discoveryRanking.ts` - watchlist taste profile, relevance reasons and diversity-aware feed ranking.
- `src/domain/discoverySearchRanking.ts` - multi-source promotion within textual match grades for search results.
- `src/domain/discoveryFeed.ts` - hide watchlist copies from Explore unless another retailer is cheaper.
- `src/domain/trackedAlternatives.ts` - product-detail other-store query builder, conservative tracked-listing matcher and price-claim evaluator.
- `src/domain/trackedAlternativesSearch.ts` - isolated streaming detail search runner without Explore cache or background-source side effects.
- `src/data/trackedAlternativesCache.ts` - compact per-tracker cache for the detail other-store section.
- `src/components/OtherStoresSection.tsx` and `src/components/useTrackedAlternatives.ts` - detail section UI and cache-first search/cancellation state.
- `src/theme/layout.ts` - compact layout helper.
- `android/app/src/main/java/com/qeemat/` - Android WorkManager, notifications, and WebView modules.
- `docs/adding-a-source.md` - end-to-end source onboarding checklist and file map.
- `docs/bfl-integration.md` - BFL's current rendered parser and historical fetch limitations.

## Development and Validation

```bash
npm install
npm run start
npm run android:device
npm run typecheck
npm run lint
npm test -- --runInBand
```

OOS fixtures are documented in `src/domain/__tests__/fixtures/oos/README.md`. Missing fixture files are skipped by the OOS fixture suite.

For a terminal Android build, use JDK 17+ and make `adb` available from Android SDK platform-tools. Android Studio's bundled JBR is valid.

Release prep lives directly on `dev`: bump `package.json`, `package-lock.json`, `android/app/build.gradle` (`versionName`/`versionCode`), add `release/vX.Y.Z-alpha/RELEASE_NOTES.md` and screenshots, then open a `dev` → `main` PR. Build the APK separately and attach it to the published GitHub release; it is not committed. Release-note images use fixed-width HTML so they render at 300 px in GitHub.

## Recent Product Additions

- Price-drop thresholds and back-in-stock alerts are set per tracker.
- Folder-based organisation, watchlist filtering/sorting, archive, and compact bulk actions support larger watchlists.
- Product detail includes local price insights and an interactive price-history chart.
- Product detail shows an “Also available at other places” section with conservatively matched other-store prices and honest claim rules for variants, unconfirmed stock, price ranges, currencies and pack bases.
- The local-only Explore tab derives a taste profile from active watchlist products, clubs conservative cross-retailer matches into one compared item with a best source, hides watchlist copies unless another retailer is cheaper, shows honest relevance/tracked annotations, and lets users track any source without pasting a URL. Search results use the same grouped comparison rows with multi-source promotion, an animated store-checking progress card while stores respond, and automatic continuation at the bottom. See [the Search tab review](search-tab-review.md).
- Salomon GCC and The Deal extend retailer support; The Deal saves only a response-verified color/size combination.
