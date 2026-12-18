# Qeemat v0.7.0-alpha — Watched lists everywhere, prices across stores, and Qeemat on the web

**Release notes** · 18 December 2026 · [v0.7.0-alpha](https://github.com/AdamJeddy/Qeemat/releases/tag/v0.7.0-alpha)

**Scope:** changes merged into `main` since the [v0.6.5-alpha release](https://github.com/AdamJeddy/Qeemat/releases/tag/v0.6.5-alpha), including the v0.7.0-alpha release preparation, dependency/code-scanning security follow-ups and Brands For Less promotion. [Compare v0.6.5-alpha...v0.7.0-alpha](https://github.com/AdamJeddy/Qeemat/compare/v0.6.5-alpha...v0.7.0-alpha).

Qeemat no longer only watches the products you picked — it can watch a whole store listing for you. This release brings **watched lists to all 21 supported stores, including Brands For Less**, a single **Check all** action for prices and lists, notifications that open the right list, and new-product discoveries in Activity. Product detail now shows the same item at other stores, Explore gets faster and clearer, and Qeemat can run in a browser as a responsive, self-hostable PWA. Everything still stays on your device.

## Highlights

- **Watch any store listing:** category, brand, sale, new-arrivals, filtered and search pages across all 21 supported stores, with a Track-a-list flow that mirrors Track a product.
- **One check action:** the Watchlist toolbar now has a single **Check all** that rechecks every active price and every watched list, with progress and one honest summary.
- **Notifications that take you there:** new-product alerts open the exact watched list; each list has its own **Notify me about new products** switch.
- **A dedicated refresh for lists:** a separate 3-hourly Android background job checks due lists (6-hour due interval, oldest first, up to 2 per run), independent of discovery.
- **Watched-list Activity:** new-product discoveries join the Activity timeline as `N new products in <list>` rows; NEW rows can be tracked as products in one tap.
- **One product, many stores, on the detail screen:** **Also available at other places** adds cache-first other-store prices and availability with conservative, explainable claims.
- **Explore, sharper:** a saved feed opens immediately, returning revalidates without losing search pages, prices show direction **since you last saw them**, and long lists end with an explicit **Load more**.
- **Qeemat in the browser:** responsive phone/tablet/desktop layout, installable PWA shell and a self-hosted allowlisted proxy (`npm run web:serve`).
- **Reliability fixes:** BFL WebView-first fetching and mobile size controls, Amazon `amzn.eu` short links, Carrefour explicit out-of-stock, fairer Daily background coverage, Salomon unavailable sizes and other-store matching.

## Your Watchlist now watches back

Watched lists sit in the same Watchlist list as tracked products — no separate section. A list card carries the store's logo, its label, an unread `N new` pill and up to four larger images of the new products (with a `+N` overflow tile). With nothing new, it shows the product count and last-checked state. **Filter & sort** can show All / Products / Watched lists and filter by store with logos. Up to 8 lists can be saved.

The toolbar keeps one bordered **Check all** button. It rechecks every active tracked price first, then every watched list, showing `Checking prices…` followed by per-list progress such as `Checking lists 3/6…`, and finishes with one combined notice — for example, “Checked 38 prices. Checked 6 lists with no errors. 46 new products found.” The old separate Recheck all and Check all lists buttons are gone.

<img width="300" alt="Watchlist with watched-list cards, new-product tiles and the single Check all action" src="screenshots/01-watchlist.png" />

## Track a list, then open it

**Track a list** mirrors **Track a product**. Paste a category, brand, sale, new-arrivals, filtered listing, collection or search link and Qeemat detects the store; product links are rejected with a **Track it as a product instead** action, and a duplicate offers **Open list**. Before a store is chosen, a mixed set of real examples spans ten stores and every kind; the full 21-store browser (all supported, including BFL) sits behind **Supported stores**, with 2–4 real examples for each.

<img width="300" alt="Track a list with real example watch lists from several stores" src="screenshots/03-track-list.png" />

A list's first successful check records a baseline with no new items. Later checks compare product IDs: additions get a `NEW` pill and a place in **New since last check**, removed products disappear on the next successful check, and ignored products stay out of future flags until restored. Provider feeds — Decathlon, Salomon and AY Accessories — merge up to **2 pages** (with dedupe and an honest failure if page 2 cannot be read); HTML storefronts and searches read the first returned page.

Open a list to sort by New first, price, or when added; remove or restore products; flip **Notify me about new products** (off skips only the Android notification — NEW badges, unread state and Activity still update); or tap **Track** on a NEW row to open Track a product prefilled with that product URL. The list keeps its own sticky **Check now** and **Track another list** actions.

<img width="300" alt="Watched list detail with Notify switch, NEW rows and Track actions" src="screenshots/02-watched-list.png" />

## Background refresh and notifications that land on the right list

Watched lists have their own **3-hourly Android WorkManager job**, separate from the ~6-hourly discovery refresh. Each run checks **due** lists only (6-hour due interval), **oldest/never-checked first**, at most **2 per run**, within a **180-second** start budget; a first fallback runs 15 minutes after scheduling, and opening or foregrounding the app queues a due-only catch-up. With 8 lists, every list is covered within 24 hours (typically every 6–12 hours). Discovery no longer checks watched lists. Settings → **Background checks → Run diagnostics** shows the watched-list cadence, last refresh and last result alongside the product job.

When a background check finds new products, Qeemat posts one notification per list using that store's label — for example **“16 new Zara products”** / **“Women — Dresses: CONTRAST ZIP-UP SHORT DRESS +15 more”**. Tapping it opens the exact list, whether the app is warm, cold, or recovering with the task preserved after process death. Notifications require Android permission and are Android-only; WorkManager runs remain best effort under battery and vendor restrictions.

## One product, many stores — now on product detail

Every product detail ends with **Also available at other places**, above the pinned **Check now** / **Open link** actions. It is cache-first: opening detail only reads a compact local snapshot; **Check other stores** or **Refresh prices** runs a bounded search across the other searchable stores, streams per-store results and keeps one conservatively matched offer per store.

A cheaper or lowest claim requires a usable tracked price (known, in stock, not failed, not an option-specific variant) and another store's single in-stock price in the same currency and pack/weight basis. Saved snapshots older than 24 hours stay visible but cannot support claims; older than seven days they are ignored. Variant-specific offers show “may be a different option” without a claim; unconfirmed availability, price ranges, out-of-stock offers and different bases stay visible as not directly comparable. **Open** opens the retailer offer; **Track here** starts Add with that URL and auto-verifies it.

<img width="300" alt="Product detail showing Also available at other places with a tracked-price comparison" src="screenshots/06-other-stores.png" />

## Explore, sharper and more honest

Explore is now useful immediately and more transparent over time:

- A **saved default-feed snapshot** (up to 120 compact listings) renders on a cold start with its last-checked state while live sources revalidate. Returning to the tab or foreground refreshes without dropping already-loaded search pages or scroll position.
- Listing rows show **price direction since you last saw it** — for example “AED 20 lower since you last saw it (5 minutes ago)” — recorded only when a row is actually presented while Explore is focused and the app is foregrounded. Background refreshes record history but never advance what you have seen; stale and incomparable offers say so instead of claiming a direction.
- Every offer in the compare sheet exposes its recent **local observations** (up to five, newest first) alongside the retailer title, price, availability, check age and saving.
- Automatic continuation is bounded: the feed reveals 12 grouped rows at a time and may request at most two extra 24-listing batches, stopping when a batch adds nothing. After that an explicit **Load more products** (or **Load more results** for search) remains.
- Background discovery prioritises the default feed and sources behind displayed rows, skips fresh or recently failed sources, yields to foreground Explore work, and stays inside a 200-second budget. Failures keep cached rows and are reported honestly.

<img width="300" alt="Explore feed with since-last-seen price context and comparison rows" src="screenshots/05-explore.png" />

## Activity, now with new-product discoveries

Activity keeps its calendar-day groups, new price first, struck-through previous price and green/red direction badges — and now includes watched-list events in the same timeline. A watched event reads **“10 new products in Headphones & Earphones”** with the store icon, the first new product's title and price, a NEW pill, store/source/time and an open-list action. Manual checks record **Check now** or **Check all** as the source; background checks record **Background**. Events are bounded to 100 and cleared with local data.

<img width="300" alt="Activity timeline mixing watched-list discoveries with price and stock updates" src="screenshots/04-activity.png" />

## Qeemat in the browser

The same React Native component tree now runs as a **responsive web preview** with an installable PWA shell and a self-hosted server:

- Phone, tablet and desktop layouts: full-width phone up to 479px, a centred 430px handset frame at 480–699px, and a large-screen layout up to 1440px with a left navigation rail and two/three-column grids, a two-column product detail and bounded sheets.
- `npm run web:serve` serves the built app and a same-origin `/__qeemat/proxy` on your machine/LAN. The proxy allows only retailer hosts from `src/domain/sites.ts`, rejects credentials and local/private targets, caps redirects/time/size and returns inert plain text; optional TLS is supported for an HTTPS reverse proxy or LAN use.
- `web/public/` carries the manifest, generated icons and a service worker that caches the app shell for offline opening; it never caches live proxy responses. Data lives in browser `localStorage` under the same `qeemat.*` keys and can be cleared in Settings.

This is **self-hosted only** — there is no public hosting, account or cloud backend. Android WorkManager, local notifications, share-sheet receiving, native WebView fallback, `amzn.eu` resolution and APK updates are not available on web; onboarding/Settings still show Android wording; WebView-dependent stores and BFL may fail honestly on web. Public hosting, rate limiting/access control and an iPad HTTPS install/offline smoke test are deferred to a later release.

<img width="300" alt="Qeemat web app at desktop width in the self-hosted PWA build" src="screenshots/07-web.png" />

## Reliability and platform fixes

- **Brands For Less is now supported:** product and listing fetches try Android Chrome/WebView first and fall back to HTTP only when the WebView is unavailable; mobile WebView size controls parse; watched-list cards and checks work with the BFL filtered list. BFL now appears in the Add/Settings supported-store UI, tracking, search and watched lists (21 stores total). Android WebView is still required, some discovery categories can be slow or time out, and BFL is unavailable in the web preview.
- **Amazon:** `amzn.eu` short links resolve through at most five HTTPS hops to the right Amazon marketplace, while Renewed/return offers normalize to checkable `/dp/` URLs and checkpoint interstitials become honest `blocked` results.
- **Carrefour:** an explicit OutOfStock page without the tracked seller offer now records out-of-stock with the last known price instead of a parser failure; an InStock page with no offer still fails rather than guessing.
- **Background prices:** due trackers rotate oldest-first, Daily trackers get a 10-minute grace so a run seconds before 24h does not skip a day, and the 3-hourly worker starts up to 10 due trackers within a 180-second budget. The 16 December pass confirmed the oldest due trackers were chosen.
- **Salomon:** unavailable sizes are tracked and reported rather than silently swapped; AYM is labelled correctly in store filters; other-store matching understands lace-up shoes and Amazon cards; mobile product-detail spacing is restored.
- **In-app updates:** the existing GitHub updater (download, size/SHA-256 check, Android install prompt, background “New Qeemat just dropped 🎉” notification) was re-verified end to end on 16 December. No code change was needed.

- **Dependencies (December 2026 security review):** patched `semver` (6.3.2 / 7.8.6), upgraded the React Native CLI to 20.2.0 (`fast-xml-parser` 5.12.1) and overrode `css-what` to 8.1.0 for `react-native-svg`'s selector parser (API-compatible; verified by Jest, a production Android Metro bundle, the web build and CLI config). Build/test-only transitive advisories for `glob` 7.2.3 (Jest/ESLint/React Native codegen) and `image-size` 1.2.1 (Metro) have no patched compatible release — forcing `image-size` 2.0.3 breaks Metro bundling — are not present in the shipped bundle, and are tracked for a future framework upgrade.
- **Code scanning:** added a least-privilege CodeQL workflow for Actions and JavaScript/TypeScript and explicit read-only CI token permissions; replaced Amazon currency suffix checks with an exact hostname map; fixed HTML-entity unescape order and single-decoding of Amazon titles; removed a no-op hostname replacement. After a fresh analysis on the updated main surfaced 22 current-code alerts, a follow-up pass (1) removed the web proxy's optional any-public-host mode — both Vite and the self-hosted server now require the explicit retailer allowlist and rebuild the outgoing URL from the matched host, (2) replaced regex tag stripping in discovery text extraction with the scanner in `src/domain/htmlText.ts`, (3) corrected script/style/template end-tag regexes and entity-decoding order, and (4) removed test URL-substring checks and regex comment stripping. Local audit scripts are excluded via `.github/codeql/codeql-config.yml`. Because PR analyses are diff-aware, the full post-merge `main` analysis then surfaced three alerts at unchanged lines (`web/proxy.mjs`'s request call and two `productMetadata` tag-strip lines); a final pass pinned upstream requests to the matched allowlisted host on HTTPS (plain HTTP to an allowlisted host is now rejected) and moved `productMetadata` extraction to the `htmlText` scanner. Regression tests cover double-encoded entities, spoofed `notamazon.ca` currency inference, mobile Sun & Sand Sports host detection, malformed/closing-tag markup, explicit proxy allowlists and plain-HTTP rejection. The full `main` analysis after promotion reports **0 open code-scanning alerts** (28 fixed).

## Privacy, limits and alpha notes

- Qeemat remains **Android-first, local-first and hosted-backend-free**. Tracked products, folders, price history, watched lists, Activity and discovery cache stay on the device. The optional web preview/server runs locally or on a trusted LAN and keeps data in the browser; public hosting is deferred.
- Prices and availability are observations from retailer pages, not live guarantees. Retailers can change layouts, block requests or return partial results; WebView-dependent checks can fail and keep the prior snapshot.
- Watched lists: max 8; provider feeds read up to 2 pages, HTML storefronts/search the first returned page; background refresh and notifications are best effort. WorkManager scheduling and a due-only queued run were verified on device, not a multi-hour unattended cadence.
- In-app watched-list baselines are sampled across six lists (Noon, Zara, Centrepoint, AYM, Decathlon, BFL); every store's examples have host-HTTP or Android-WebView parser verification, with representative fixtures.
- Other-store matching and “cheaper/lowest” claims are conservative local inferences; unmatched or incomparable offers stay visible with their reason and no claim. They are not a guarantee that every retailer or variant is covered.
- Brands For Less requires Android WebView (plain HTTP is blocked), some discovery categories can be slow or time out, and it is unavailable in the web preview. Dark mode, TalkBack speech-quality parity and maintained iOS native support are not part of this release. Qeemat remains alpha.

## Validation

- `npm run typecheck` — passed.
- `npm run lint` — 0 errors; one pre-existing inline-style warning in `App.tsx`.
- `npm test -- --runInBand` — **116 suites, 1,256 passed, 1 skipped**.
- `npm run web:test` — **10 passed** (service worker and explicit-allowlist proxy); `npm run web:build` succeeded.
- CI and CodeQL on `main`: passed; **0 open code-scanning alerts** (28 fixed), **0 open Dependabot alerts**.
- Android arm64 release build passed: APK is **versionName `0.7.0-alpha`, versionCode 6** (26,928,480 bytes / 25.7 MiB), V2-signed with the **same certificate as `v0.6.5-alpha`** (certificate SHA-256 digest matches), so it can update an existing install. APK SHA-256: `06d1ec1cc3277ca862190e5cf7c6e022c64a718e05eb0e971dee8ebc75097e31`. The APK is built separately and not committed.
- **Device checks (Samsung SM-S928B, Android 17, 1440 × 3120, 16–17 December 2026):** 6 watched lists / 38 tracked items; **Check all** rechecked 38 prices then 6 lists with progress and finished “Checked 38 prices. Checked 6 lists with no errors. 46 new products found.”; watched-list notification deep links verified warm, cold and after process death; per-list **Notify me** toggled and persisted; Track from NEW, other-store prices, AYM search baseline (40 products across 2 API pages) and Decathlon Men's Footwear baseline (53 products via HTTP 429 → WebView JSON fallback) were exercised. Screenshots were captured from dev builds containing these UI changes; the final APK adds the BFL support-level change (Add/Settings) and security hardening, with no visual difference on the captured screens (the outdated Settings capture showing “20 live” was removed before publication).
- Screenshots are 1440 × 3120 phone captures from the SM-S928B unless noted; `07-web.png` is a 1440 × 900 desktop capture from the self-hosted web build on 17 December 2026. Prices, counts and availability are examples from those moments and may have changed.

The APK for this release is attached separately as `qeemat-v0_7_0_alpha.apk`; the screenshots in this folder are the ones referenced above.
