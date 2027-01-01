# Qeemat

![Qeemat social preview](docs/assets/qeemat-social-preview-1280x640-v2.png)

Qeemat is an Android-first, local-first shopping app for UAE retailers. It tracks prices, watches store listings for new products, and compares the same item across stores — with all data kept on your device.

[**Download the latest APK**](https://github.com/AdamJeddy/Qeemat/releases/latest) · [Release notes](release/) · [v0.7.0-alpha notes](release/v0.7.0-alpha/RELEASE_NOTES.md)

## Features

- **Price tracking:** save products with price history, availability, variants, folders and alerts. Use **Check now** for one item or **Check all** for every active price and watched list.
- **Watched lists:** watch any category, brand, sale, new-arrivals or search page. New items appear on the card and in Activity; notifications open the list and can be muted per list. Due lists are background-checked every 2 hours (up to 6 per run, including from one retailer; 50 lists total).
- **Explore and compare:** a watchlist-ranked feed plus cross-store search. Grouped offers open a compare sheet, and prices show direction since you last saw them.
- **Product detail:** price insights, an interactive chart, and **Also available at other places** with conservatively matched other-store prices.
- **Activity and alerts:** a local timeline of price, stock and new-product events, plus price-drop, any-change, target and back-in-stock alerts.
- **Web preview:** the same UI in a browser, with a self-hosted PWA and allowlisted proxy (`npm run web:serve`). Background checks, notifications, WebView fallback and APK updates stay Android-only.
- **In-app updates:** download and install newer GitHub releases inside the app.
- **Move app data:** export a local backup from the GitHub or Google Play app and import it into the other installation. See [data backup](docs/data-backup.md); the two apps otherwise keep separate data.

## Supported stores

Noon, Carrefour, Nike, Sun & Sand Sports, Level Shoes, AYM Accessories, Ounass, Amazon (selected regions), Adidas, PUMA, Decathlon, Salomon, Sephora, Faces, Centrepoint, Namshi, The Deal, Sharaf DG, H&M, Zara and Brands For Less.

21 storefronts support tracking. Brands For Less uses Android WebView (plain HTTP is blocked), some discovery categories may be slow or time out, and it is unavailable in the browser preview. Coverage varies by store; see the [watched-list source register](docs/watched-list-sources.md) and [current state](docs/current-state.md).

## Install

1. Download the latest APK from [GitHub Releases](https://github.com/AdamJeddy/Qeemat/releases/latest).
2. Allow installs from the app you use to open the APK.
3. On first launch, optionally allow notifications and battery-optimisation exemption for reliable alerts and background checks.

Qeemat targets Android 7.0+ (minSdk 24, targetSdk 36). Releases share one signing certificate, so new versions install over old ones; updates can also be installed from the in-app prompt.

## Development

Requires Node ≥ 20; Android builds need JDK 17+ and Android SDK platform-tools.

```bash
npm install
npm run start
npm run android:device

npm run typecheck
npm run lint
npm test -- --runInBand
npm run web:test
```

- Web: `npm run web` for the dev preview; `npm run web:build` + `npm run web:preview` for a production-like bundle; `npm run web:serve` self-hosts the PWA and its retailer proxy on port 8080.
- Android release: `.\gradlew.bat :app:assembleRelease` from `android/`. The arm64 APK is at `android/app/build/outputs/apk/release/app-arm64-v8a-release.apk`.

## Documentation

- [Current state](docs/current-state.md) · [Product scope](docs/mvp-scope.md) · [Design system](DESIGN.md)
- [Watched lists](docs/watched-links.md) · [Watched-list sources](docs/watched-list-sources.md) · [In-app updates](docs/in-app-update.md)
- [Web preview](docs/web-preview.md) · [PWA and self-hosting](docs/web-pwa.md) · [Adding a source](docs/adding-a-source.md)
- [Moving data between Android apps](docs/data-backup.md)
- History: [design QA](design-qa.md) · [design handover](docs/design-handover.md) · [Explore review](docs/search-tab-review.md) · [accessibility audit](docs/accessibility-audit.md)

## Notes

- Local-first: AsyncStorage is the only database; there is no hosted backend, account or cloud sync. The optional web preview stores data in browser `localStorage` on your machine or trusted LAN.
- Prices and availability are observations, not live guarantees; retailers can block requests, change layouts or return partial data.
- Background work is best effort under Android battery and vendor restrictions.
- Qeemat is alpha: source coverage and matching are incomplete, and iOS is not maintained.
