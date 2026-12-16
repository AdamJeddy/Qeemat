# Qeemat

![Qeemat social preview](docs/assets/qeemat-social-preview-1280x640-v2.png)

Qeemat is an Android-first, local-first shopping app for UAE retailers. It tracks prices on supported product pages, helps you discover products across stores, and compares the same item when different retailers offer it. Data stays on the device; there is no account, backend or cloud sync.

[**Download the latest release APK**](https://github.com/AdamJeddy/Qeemat/releases/latest) · [Release notes](https://github.com/AdamJeddy/Qeemat/releases)

## What Qeemat does

- **Watchlist:** track products with local price history, current/last-known price, direction, availability, retailer, selected variant, folders and last-check state. Recheck one item, all items, or let the best-effort Android background checks run.
- **Explore:** a cross-store discovery feed ranked by a local taste profile built from your active watchlist. A saved snapshot opens immediately while cached sources revalidate; returning to the tab or foreground refreshes without losing search pagination/scroll. Browse departments, stores and store categories, search product names, filter by department/store/brand/maximum price, inspect source coverage, and continue bounded short-list loading with an explicit Load more control. Background refresh prioritizes the default feed and sources behind displayed rows, skips fresh/failed sources, and yields to foreground Explore work.
- **One product, many stores:** compatible listings from different retailers are clubbed into one grouped row. The row shows the lowest comparable source and saving, and the compare sheet lists each retailer's own title, price, availability, check age, recent local observations and change since the shopper last saw the listing, lowest price first.
- **Watched lists:** in Watchlist, tap the plus button and choose **Track a list**. All 20 supported stores plus Brands For Less are available. Track a list mirrors Track a product: paste a store link (the store is detected from it), or browse a mixed set of examples from several stores and listing kinds, then refine by 2–4 real examples for a store behind **Supported stores** — category/collection, brand, sale, new arrivals, filtered listing or search. Watched-list cards sit in the same Watchlist list as product cards: a small brand logo, the list label and new count, and up to four larger images of the new products (the new images stay until the next check; with no new items the card shows the product count and last-checked text); **Filter & sort** can show All / Products / Watched lists and filter by store with logos. Opening a list lets you sort by New first / price / when added, and remove (ignore) or restore a product; NEW rows can be tracked as products directly. Qeemat records a baseline, compares product IDs on each check, follows up to two pages on provider feeds, and can post a local Android notification plus a Watchlist tab dot when new products appear. Tapping a notification opens that list; each list has its own **Notify me about new products** toggle, one **Check all** action rechecks every active price and every saved watched list with progress and a combined summary, and new-list discoveries appear in Activity. Watched lists refresh on their own 3-hourly background schedule (oldest due first, up to 2 per run). See [watched lists](docs/watched-links.md) and the [store source register](docs/watched-list-sources.md).
- **Add and track:** paste a product URL or share one from an Android browser. Qeemat verifies the page, lets you choose an exact source-defined variant when available, then saves the tracker.
- **Activity:** a local history grouped by calendar day, with the new price first, the previous price struck through, and explicit direction badges (green drop, red rise). It is a price/availability history, not a notification inbox.
- **Alerts:** per-tracker price-drop, any-change or target-price alerts, minimum drop thresholds, and back-in-stock alerts. Android 13+ requires notification permission.
- **Product detail:** compact summary, local price insights (low/high/average), a labelled interactive price chart, snapshot provenance, copy and native share.
- **In-app updates:** when a newer GitHub release is available, Qeemat can download the compatible APK inside the app, verify size/SHA-256 when published, and open Android's install prompt. The background update check posts one **App updates** notification per release.

## Supported stores

20 storefronts support tracking; discovery/search coverage varies by source.

- Noon UAE
- Carrefour UAE
- Nike UAE
- Sun & Sand Sports UAE
- Level Shoes
- AYM Accessories
- Ounass UAE
- Amazon (selected regional domains)
- Adidas UAE
- PUMA UAE
- Decathlon UAE
- Salomon GCC
- Sephora UAE
- Faces UAE
- Centrepoint UAE
- Namshi UAE
- The Deal UAE
- Sharaf DG UAE
- H&M UAE
- Zara UAE

Brands For Less is an experimental integration and remains hidden from the supported-store UI because Cloudflare blocks reliable fetching. Product and listing fetches try Android's WebView first; product add/recheck and watched-list checks were verified on an Android 17 device on 16 December 2026. See [BFL integration](docs/bfl-integration.md) and [watched lists](docs/watched-links.md).

## Install and update

1. Download the latest APK from [GitHub Releases](https://github.com/AdamJeddy/Qeemat/releases/latest).
2. Android will ask you to allow installs from the app you use to open the APK. This is required for sideloaded builds.
3. The first launch offers notification permission and battery-optimisation guidance; both can be skipped.
4. Later releases can be installed from **Download and install** in the update popup, or from the same GitHub release page.

Qeemat's releases use the same signing certificate so an update can be applied over an existing install. Android still verifies the signature; a differently signed APK will be rejected. The app is Android-only and targets a modern Android phone (minSdk 24, targetSdk 36).

## Documentation

Current behavior and limits:

- [Current state and developer handoff](docs/current-state.md)
- [Product scope](docs/mvp-scope.md)
- [Design QA and device evidence](design-qa.md)
- [Design system](DESIGN.md) and [design-system review](docs/design-system-review.md)
- [In-app update flow](docs/in-app-update.md)
- [Explore review and behaviour](docs/search-tab-review.md)
- [Watched lists](docs/watched-links.md)
- [Accessibility audit](docs/accessibility-audit.md)
- [Product metadata audit](docs/product-metadata-audit.md)
- [Adding a new source](docs/adding-a-source.md) and [source onboarding template](docs/source-onboarding-template.md)
- [Web preview](docs/web-preview.md) and [PWA hosting/fetch plan](docs/web-pwa.md)

Discovery and tracking references:

- [Discovery source register](docs/discovery-sources.md)
- [Discovery category audit](docs/discovery-category-audit.md)
- [Product-name search evidence](docs/discovery-search-feasibility.md)
- [Exact variant tracking](docs/variant-tracking.md)
- [Website mini icons](docs/site-icons.md)
- [Brands For Less integration](docs/bfl-integration.md)

Release notes and design history are under [`release/`](release/) and the [design handover](docs/design-handover.md). Some documents are dated snapshots; each historical review is marked where its decisions have since been superseded.

## Development

```bash
npm install
npm run start
npm run android:device
```

Checks:

```bash
npm run typecheck
npm run lint
npm test -- --runInBand
```

For fast UI iteration without an emulator, the same component tree can run in
a desktop browser through Vite and `react-native-web`:

```bash
npm run web       # http://127.0.0.1:5173/
npm run web:smoke # with the dev server running
```

See [web preview for UI testing](docs/web-preview.md) for what works and
what remains Android-only. Test notes from the preview session are in
[web preview findings](docs/web-preview-findings.md).

Build an Android release from `android/`:

```bash
.\gradlew.bat :app:assembleRelease
```

Terminal builds require JDK 17+ and `adb` from Android SDK platform-tools; Android Studio's bundled JBR works. The arm64 APK is `android/app/build/outputs/apk/release/app-arm64-v8a-release.apk`.

## Project constraints

- Android-first, local-first: no backend, account, cloud sync, SQLite or maintained iOS native target.
- React Native + TypeScript; screens use a manual route stack in `App.tsx`, not React Navigation.
- AsyncStorage is the only database. Tracking, discovery cache and price history remain local.
- Prices and availability are observations from retailer pages, not real-time guarantees. Retailers can change layouts, block requests or return partial results.
- Android background work is best effort; battery and vendor restrictions can delay checks and update notifications.
- Qeemat is in alpha. Discovery and search source coverage remains incomplete and is documented per feature.
