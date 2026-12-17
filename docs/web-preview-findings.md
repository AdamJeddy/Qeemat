# Web preview test notes

> **Dated preview QA notes (15 December 2026).** For current web capabilities, self-hosting and limits see [web-preview.md](web-preview.md), [web-pwa.md](web-pwa.md) and [current-state.md](current-state.md).

Date: 15 December 2026
Environment: Vite + react-native-web preview in headless Microsoft Edge,
430 × 900 viewport. The preview was tested on a local integration branch with
the Explore readiness work (#111-#113) and the detail other-store section
(#114) merged, plus the live retailer fetch proxy.

## What was exercised

- Cold app launch, onboarding skip, Watchlist empty state, tab navigation,
  Settings and Activity screens.
- Explore cold load: products appeared progressively (about 85 within ~2s
  and ~400 after ~8s); no browser freeze or uncaught page error. Several
  retailers returned 403/429/502 through the proxy, which the feed handled as
  partial failures.
- Explore search: submitting `nike` streamed progress from 1 of 20 stores to
  6 stores, rendered 19 rows quickly and 157 rows after ~8s; clearing the
  query restored the feed.
- Saved Explore snapshot: after a completed load, reloading with the proxy
  blocked still showed saved rows immediately (about 250ms after tapping
  Explore) with the saved-prices/last-checked context.
- Tracking from Explore: opened the option sheet, selected a Nike size, and
  saved the tracker. Watchlist updated and Explore immediately switched to a
  personalised feed ("Because you track ...").
- Product detail: the "Also available at other places" section rendered at
  the bottom, showed the tracked-price reference and variant caveat, and an
  explicit "Check other stores" run checked 10 of 19 other stores in about
  12s. A Noon listing was shown with the honest "Not compared · may be a
  different option" note; a partial-failure message appeared for 9 failed
  stores.
- Manual Add flow: a live Nike product URL was detected, fetched and parsed
  into a product preview with size options and a Clothing category.

## Improvement notes from the session

- **Option labels lose their attribute name in some flows.** Tracking a
  Nike size 43 showed the toast "Tracking 43" and the detail reference
  showed "Option: 43". Showing "Size: 43" (or the source option label) would
  be clearer. This is worth checking on Android as well.
- **Shared buttons lack button semantics.** `PrimaryButton` is a Pressable
  without an accessibility role/label, so it was not discoverable as a
  `button` in browser automation. Adding consistent button/disabled state
  semantics would improve TalkBack and automated testing.
- **Some search/Explore rows have brand-only titles.** Results from some
  sources appeared as "Nike" or "Jordan" with a price and no descriptive
  product name, which makes comparison and grouping harder. A fallback or
  filter for generic titles would improve the feed/search quality.
- **Onboarding and Settings show Android-only wording on web.** The
  notification/battery steps and permission labels are expected to be
  Android-specific, but a small "web preview" affordance or web-aware copy
  would make the harness less confusing for reviewers.
- **React Native Web logs an `Animated: useNativeDriver` warning** from the
  search progress animation. It is harmless in the preview but worth
  remembering when interpreting console output.
- **Live-source variance is high in a browser.** Without the Android WebView
  fallback, many retailers reject the proxy fetch. The existing partial
  failure copy remained useful; a dev fixture/mock provider would make UI
  regression testing deterministic and rate-limit independent.

## Expansion ideas

- Add a deterministic fixture mode to the preview (seeded tracked products,
  discovery rows and mocked retailer responses) for fast reproducible UI
  tests and screenshots.
- Add a manual dev control to trigger the discovery background refresh from
  the browser, since WorkManager is unavailable on web.
- Optionally record proxy responses and replay them locally so feature
  testing does not depend on live retailer availability.
- Keep the Playwright smoke check in CI or a pre-device-release checklist
  once the preview branch is established.

## Still required on Android

The browser is not a substitute for device validation of:

- #111 performance/long-loading behaviour on Hermes and a constrained
  network.
- #112 WorkManager background refresh, foreground/background contention and
  native WebView fetches.
- #113 seen-baseline behaviour across real background refreshes and app
  restarts.
- #114 native rendering, TalkBack and the Add hand-off on device.
