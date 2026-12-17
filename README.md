# Qeemat

![Qeemat social preview](docs/assets/qeemat-social-preview-1280x640-v2.png)

Qeemat is an Android-first, local-first shopping app for UAE retailers. It tracks prices on supported product pages, watches store listings for new products, helps you discover products across stores, and compares the same item when different retailers offer it. Data stays on the device; there is no account, hosted backend or cloud sync. A responsive web preview/PWA can also be self-hosted locally with its own allowlisted proxy.

[**Download the latest release APK**](https://github.com/AdamJeddy/Qeemat/releases/latest) · [Release notes](release/) · [v0.7.0-alpha notes](release/v0.7.0-alpha/RELEASE_NOTES.md)

## What Qeemat does

- **Watchlist:** track products with local price history, current/last-known price, direction, availability, retailer, selected variant, folders and last-check state. Use **Check now** for one item, the single **Check all** action to recheck every active price and every watched list, or let the best-effort Android background checks run.
- **Explore:** a cross-store discovery feed ranked by a local taste profile built from your active watchlist. A saved snapshot opens immediately while cached sources revalidate; returning to the tab or foreground refreshes without losing search pagination/scroll. Browse departments, stores and store categories, search product names, filter by department/store/brand/maximum price, inspect source coverage, and continue bounded short-list loading with an explicit Load more control. Background refresh prioritizes the default feed and sources behind displayed rows, skips fresh/failed sources, and yields to foreground Explore work.
- **One product, many stores:** compatible listings from different retailers are clubbed into one grouped row. The row shows the lowest comparable source and saving, and the compare sheet lists each retailer's own title, price, availability, check age, recent local observations and change since the shopper last saw the listing, lowest price first.
- **Watched lists:** in Watchlist, tap the plus button and choose **Track a list**. All 20 supported stores plus Brands For Less are available. Track a list mirrors Track a product: paste a store link (the store is detected from it), or browse a mixed set of examples from several stores and listing kinds, then refine by 2–4 real examples for a store behind **Supported stores** — category/collection, brand, sale, new arrivals, filtered listing or search. Watched-list cards sit in the same Watchlist list as product cards: a small brand logo, the list label and new count, and up to four larger images of the new products (the new images stay until the next check; with no new items the card shows the product count and last-checked text); **Filter & sort** can show All / Products / Watched lists and filter by store with logos. Opening a list lets you sort by New first / price / when added, and remove (ignore) or restore a product; NEW rows can be tracked as products directly. Qeemat records a baseline, compares product IDs on each check, follows up to two pages on provider feeds, and can post a local Android notification plus a Watchlist tab dot when new products appear. Tapping a notification opens that list; each list has its own **Notify me about new products** toggle, one **Check all** action rechecks every active price and every saved watched list with progress and a combined summary, and new-list discoveries appear in Activity. Watched lists refresh on their own 3-hourly background schedule (oldest due first, up to 2 per run). See [watched lists](docs/watched-links.md) and the [store source register](docs/watched-list-sources.md).
- **Add and track:** paste a product URL or share one from an Android browser. Qeemat verifies the page, lets you choose an exact source-defined variant when available, then saves the tracker.
- **Activity:** a local history grouped by calendar day, with the new price first, the previous price struck through, and explicit direction badges (green drop, red rise). Watched-list discoveries appear in the same timeline with a NEW badge and open the list when tapped; opening the list still clears only the unread dot.
- **Alerts:** per-tracker price-drop, any-change or target-price alerts, minimum drop thresholds, and back-in-stock alerts. Android 13+ requires notification permission.
- **Product detail:** compact summary, local price insights (low/high/average), a labelled interactive price chart, snapshot provenance, copy and native share. **Also available at other places** adds a cache-first other-store prices/availability section with explicit **Check other stores** / **Refresh prices**; cheaper/lowest claims follow conservative match, stock, currency, pack and freshness rules, and variant-specific or unconfirmed offers stay reference-only.
- **Web preview / self-hosted PWA:** the same component tree runs in a browser through Vite and `react-native-web`, with phone, tablet and up-to-1440px desktop layouts. `npm run web:serve` serves a production-like build plus an allowlisted same-origin retailer proxy on your machine/LAN; the PWA shell, manifest and service worker make it installable and openable offline. There is no public hosting, account or cloud backend; WorkManager, notifications, native WebView fallback and APK updates remain Android-only.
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

Brands For Less is an experimental integration hidden from the product supported-store UI and store chips because Cloudflare blocks reliable fetching; it is included as the 21st experimental source in the watched-list registry/browser. Product and listing fetches try Android's WebView first; product add/recheck and watched-list checks were verified on an Android 17 device on 16 December 2026. See [BFL integration](docs/bfl-integration.md) and [watched lists](docs/watched-links.md).

## Install and update

1. Download the latest APK from [GitHub Releases](https://github.com/AdamJeddy/Qeemat/releases/latest).
2. Android will ask you to allow installs from the app you use to open the APK. This is required for sideloaded builds.
3. The first launch offers notification permission and battery-optimisation guidance; both can be skipped.
4. Later releases can be installed from **Download and install** in the update popup, or from the same GitHub release page.

Qeemat's releases use the same signing certificate so an update can be applied over an existing install. Android still verifies the signature; a differently signed APK will be rejected. Android remains the primary target for a modern phone (minSdk 24, targetSdk 36). The optional web build is served from your own machine/LAN; Android background work, notifications, native WebView fallback and in-app APK updates are not available on web.

## Documentation

Current behavior and limits:

- [Current state and developer handoff](docs/current-state.md)
- [Product scope](docs/mvp-scope.md)
- [Design system](DESIGN.md)
- [In-app update flow](docs/in-app-update.md)
- [Watched lists](docs/watched-links.md) and [watched-list source register](docs/watched-list-sources.md)
- [Web preview and self-hosted PWA](docs/web-preview.md) and [PWA shell, hosting and proxy plan](docs/web-pwa.md)
- [Product metadata audit](docs/product-metadata-audit.md)
- [Adding a new source](docs/adding-a-source.md) and [source onboarding template](docs/source-onboarding-template.md)

History and evidence (dated snapshots, not current behavior):

- [Design QA and device evidence](design-qa.md)
- [Design handover](docs/design-handover.md) and [design-system review](docs/design-system-review.md)
- [Explore review and behaviour](docs/search-tab-review.md)
- [Accessibility audit](docs/accessibility-audit.md)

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

For fast UI iteration without an emulator, the same component tree runs in a
desktop browser through Vite and `react-native-web`. The built app can also be
self-hosted with a same-origin allowlisted retailer proxy and installed as a PWA:

```bash
npm run web        # dev preview on http://127.0.0.1:5173/
npm run web:build  # production-like bundle in web-build/
npm run web:preview # serve web-build on http://127.0.0.1:4173/
npm run web:serve  # self-hosted build + allowlisted proxy on http://127.0.0.1:8080/
npm run web:test   # service-worker and proxy tests
npm run web:smoke  # with the dev server running
```

See [web preview](docs/web-preview.md) for what works and what remains
Android-only, and [the PWA plan](docs/web-pwa.md) for self-hosting, HTTPS,
responsive layout and public-hosting decisions. Test notes from the preview
session are in [web preview findings](docs/web-preview-findings.md).

Build an Android release from `android/`:

```bash
.\gradlew.bat :app:assembleRelease
```

Terminal builds require JDK 17+ and `adb` from Android SDK platform-tools; Android Studio's bundled JBR works. The arm64 APK is `android/app/build/outputs/apk/release/app-arm64-v8a-release.apk`.

## Project constraints

- Android-first, local-first: no hosted/cloud backend, account, cloud sync, SQLite or maintained iOS native target. The optional web preview/self-hosted server runs locally or on a trusted LAN and stores data in browser storage.
- React Native + TypeScript; screens use a manual route stack in `App.tsx`, not React Navigation.
- AsyncStorage is the only database. Tracking, discovery cache and price history remain local.
- Prices and availability are observations from retailer pages, not real-time guarantees. Retailers can change layouts, block requests or return partial results.
- Android background work is best effort; battery and vendor restrictions can delay checks and update notifications.
- Qeemat is in alpha. Discovery/search and watched-list source coverage, WebView protection and other-store matching remain incomplete and are documented per feature.
