# Watched lists

**Status:** Watchlist-integrated first version (Android-first, local-only). BFL is the only registered watched-list source and remains experimental; see [BFL integration](bfl-integration.md).

A watched list monitors a store category, new-arrivals or filtered listing page — for example a Brands For Less New Arrivals page with price, size and category filters — and flags products that were not present on the previous successful check.

Example link:

```
https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes
```

## How it works for the user

1. In **Watchlist**, tap the plus button and choose **Track something → Track a list** (the empty Watchlist also offers **Track a list** directly). The chooser also offers **Track a product**, which opens the existing product Add flow under the title **Track a product**.
2. On **Track a list**, paste a BFL new-arrivals, category or filtered listing link and tap **Track list**. Product links (`/…/p/`) are rejected with a **Track it as a product instead** action; a duplicate shows **Open list**. Store chips come from the watched-list source registry (BFL only today).
3. Qeemat normalizes the link (keeps filters, strips `origin`/`queryId`/`utm_*` and fragments), saves it, and immediately checks it to create a **baseline**. The first check never reports “new” items.
4. Later successful checks compare current product IDs with the previous successful check. Additions become **NEW** products.
5. Watched-list cards live **in the same Watchlist list as tracked products**, using the same product-card row geometry/padding/divider (compact column on narrow or large-font screens) — there is no separate `Watched lists` section. The left side is a small **store/brand logo tile** (48×48; compact 44×44). The right side shows the label (2 lines) with the unread `N new` pill + red dot. When there are new products, a row of up to **four larger new-product images** (64×64 tiles; compact 56×56; new-first order) appears under the title **instead of** `BFL · N products` / `New: …` / `Last checked`; when more than four are new, the fourth tile carries a `+N` badge. Those images stay visible after the list is opened/acknowledged (only the unread dot clears) until the next successful check replaces or clears `newProductIds`. When there are no new products, the card shows the brand logo, label, `BFL · N products`, `Last checked: …`/last-attempt text and chevron; an error line appears if the last check failed.
6. **Filter & sort** is a taller sheet with wrapped chips and no horizontal rails: **Show** (`All` / `Products` / `Watched lists`), **Sort by** (`Recent`, `Lowest price`, `Biggest drop`, `Closest target`, `Name`), **Stores** with store logos (including the watched-list store), and **Folder**, plus **Clear filters**. All sections fit on one screen for a typical watchlist. Store filters match products and lists by store; folder filters are product-only and hide lists; search matches product titles/stores/folders and watched-list labels/source names. `Recent` mixes lists and products by activity time; `Name` sorts both; price/drop/target sorts keep products in their sort order with watched lists grouped first. Archive and bulk-selection hide lists.
7. Opening a list shows a summary card (label, store, tappable source URL, visible count, honest checked/last-success/error state), an in-list **Sort** row — **New first** (default), **Price: low to high**, **Price: high to low**, **Newest added**, **Oldest added** — then products. `New first` keeps **New since last check** (primary-bordered card with `NEW` pills) above **Earlier products**; the other sorts flatten into one sorted **Products** list while keeping NEW pills on new items. Every visible product from the latest successful snapshot is shown. Sticky actions are **Check now** and **Track another list**; remove-list is in the header; product rows open the retailer page.
8. Each product row has a small **X** remove action (with confirmation). Removing is a per-list ignore, not deleting a tracked Watchlist product: the ID is stored in `ignoredProductIds`, pruned from `newProductIds` and excluded from future new flags/notifications and previews/counts; `knownProductIds` keeps it so it is not re-reported as new if restored. A `Restore N removed products` row returns ignored products as earlier items. Opening a list acknowledges its unread state: the card red dot and Watchlist tab dot clear, but the new-product images, `N new` badge, NEW section/order/pills remain until the next successful check; a later successful check with no additions clears the new flags and returns the card to its no-new state (brand logo, meta lines, no new-product images).
9. The plus chooser is the only add entry; **Explore** no longer carries the old watched-links link icon or dot. Up to eight lists can be saved. Lists stay hidden in archived and bulk-selection views.

## Notifications

There are two notification surfaces:

### Android system notification

When the **background discovery refresh** finds new products, Qeemat posts a local Android notification through the existing `QeematNotifications` price-alert channel:

- Title: `New BFL product` or `N new BFL products`
- Message: `<watched label>: <first new product title>` (plus `+N more` when applicable)
- Each watched list has a stable negative notification ID, so a later alert for the same list updates rather than spams notifications.
- Tapping the notification opens Qeemat (the app’s normal launch screen). Deep-linking straight to a specific watched list is not implemented yet; the Watchlist tab dot points there.

This is a **local notification**, not remote push: there is no Qeemat server, account, or cloud message service.

### In-app

- A red dot appears on the **Watchlist** tab when any watched list has unacknowledged new products. The card shows its own `N new` pill + dot and the new-product images.
- On **Check now** (foreground), the opened list shows an in-app result banner (`Baseline saved…`, `N new products found…`, or `No new products…`) and NEW badges; it deliberately does not send a duplicate system notification while the user is looking at the result.
- Opening a list acknowledges only that list. If the app was closed when the background check found items, the tab dot, card's new-product images and NEW section are waiting on next open.

Background scheduling: the existing Android discovery WorkManager task (roughly every six hours when network/system conditions allow) runs discovery first, then checks the **oldest** watched list, bounded to one list per run so it stays inside the 270-second native task limit. Manual **Check now** checks a list immediately. With several saved lists, background checks rotate; this is documented as a first-version limit.

## Storage and checking

- Stored in AsyncStorage under `qeemat.watched.links.v1`; included in **Delete all local data**.
- Each list stores `siteKey` (BFL today), `label`, `url`, `lastCheckedAt`, `lastSuccessAt`, `lastError`, `knownProductIds`, `products` (each with `firstSeenAt`), `newProductIds`, `newDetectedAt` and `newAcknowledgedAt`.
- Legacy records without `siteKey`/`firstSeenAt`/`newAcknowledgedAt` migrate on read: `siteKey` defaults to BFL, product `firstSeenAt` falls back to `newDetectedAt` (if still new), then `lastSuccessAt`, then `createdAt`; stored BFL IDs remain `bfl-<hash>`.
- Saves from in-flight checks are update-only: a check that finishes after the user removed a list does not resurrect it.
- Fetch order: Android WebView first (BFL rejects non-browser HTTP clients), then plain HTTP only if the WebView is unavailable; the web preview/PWA has no WebView and BFL blocks its Node proxy, so BFL checks are expected to fail there. Other watched-list sources would go straight to HTTP unless registered with a browser-first preference.
- Successful checks parse the rendered BFL product cards with the existing discovery-listing parser. A challenge page or an unrecognized page is an error and keeps the previous snapshot; an explicit “0 Items” listing is a valid empty result.
- The diff is ID-based: first check = baseline; later `new = current IDs − previous known IDs`; known IDs become the current IDs; removed products are not “new” unless they return later. Only the latest successful snapshot is kept; products removed from the retailer disappear on the next successful check.
- BFL loads additional cards after scrolling. The check reads the cards present in the returned page HTML: on the example link that was 48 cards even though the header said “73 Items”. New arrivals at the top are covered; pagination is not followed in this version.
- BFL uses Cloudflare protection; checks can occasionally fail. The last snapshot and last error are kept and **Check now** retries.

## Store support and per-store rollout

`WATCHED_LIST_SOURCES` in `src/domain/watchedLinks.ts` is the watched-list source registry. Only BFL is registered in this version; the Add-list store picker and notifications use that registry. Per-store rollout issues **#134–#153** (rollout epic **#133**) track URL validation, fetch preference, listing parsing, tests, docs and device verification for the other 20 stores. Do not expose an unverified store in the picker.

## Verification and limits

- Unit tests cover URL validation/normalization, listing parsing, baseline/new/removal diffs, `firstSeenAt` ordering, new-first then earlier ordering, per-list and ack-all acknowledgement, per-list ignored products (migration, ignore, prune-new flags, restore-without-new, known-ID preservation), all five in-list sort modes, mixed product/list Watchlist sorting and type/store filters, legacy migration, update-only saves, duplicate `existingId`, BFL/Watched-list notification copy and IDs, WebView-first fetching, background oldest-first rotation/grace/priority/budget, storage limits, the plus chooser, AddList validation/fallback/duplicate, Watchlist mixed cards, brand-logo/new-product-image card, four-image `+N` overflow, keep-new-images-after-acknowledgement, no-new meta fallback, tab dot, opened-list ordering/removal/restore and Check now, and the removed Explore entry.
- Full Jest suite on the integration branch: **87 suites, 1,060 passed, 1 skipped**; `npx tsc --noEmit` passes; ESLint is clean apart from the pre-existing inline-style warning.
- Android device verification (SM-S928B, Android 17, 16 December 2026, `0.6.5-alpha`):
  - The existing watched BFL link migrated into a product-card-sized row in the main Watchlist list (`1 list · 38 items`), interleaved with tracked products by recency; no pinned section and no lost products. The final card (v3 pass) shows a **48×48 brand-logo tile** on the left, the title and `2 new` pill, then two **64×64 images of the new products** under the title — with `BFL · 48 products` / `New:` / `Last checked` text replaced while images are present; the card is ~136dp tall beside the 124dp product card. With six new products seeded, four thumbnails rendered and the fourth carried a **`+2`** badge, the pill read `6 new`, and both the pill dot and Watchlist tab dot were red. After opening/acknowledging, the red dots cleared but the new-product images and `N new` pill stayed. With `newProductIds` empty, the card fell back to brand logo + title + `BFL · 48 products` + `Last checked: …` with no image tiles. The final restore left the two original read new items visible.
  - Opening the list showed the summary, an in-list **Sort** row (`New first`, `Price: low to high`, `Price: high to low`, `Newest added`, `Oldest added`), **New since last check** (2, NEW pills) above **Earlier products (46)**, and a per-row X remove button. Returning cleared the unread dots while the read `2 new` badge and new-product images stayed.
  - `Price: low to high` replaced the sections with a single **Products (48)** list sorted from AED 125 upward; removing the first product confirmed with a dialog, changed the count to 47, showed `Restore 1 removed product`, and restoring returned it without marking it new; the stored `newProductIds` stayed intact and `ignoredProductIds` returned to empty.
  - **Filter & sort** showed Show (All/Products/Watched lists), the full wrapped Sort-by row, Stores with per-store logos (including BFL) and Folder in one tall sheet; `Show Watched lists` reduced the list to the watched-list card (`1 list`) and `Show All` restored the mixed list. Store filters match both products and lists by store.
  - The plus chooser opened **Track something**; **Track a list** opened the Add-list screen; a BFL product link showed the product-link error and **Track it as a product instead**; **Track a product** opened the Add flow with the **Track a product** header. The **Explore** header no longer shows the watched-links icon.
  - The app-open catch-up ran on device: with the Noon iPhone seeded 30h stale and every other tracker recent, launching the app queued the WorkManager one-off at 15:02:27Z; it completed at 15:02:32Z and wrote a `background` snapshot for the iPhone (`ok`, AED 2,349, `lastCheckedAt` Just now) with `lastSource: work-manager`, `lastForceRun: false`. The background status confirmed the one-off was due-only.
  - Background notification delivery through the shared discovery task was verified earlier in the same session under the previous UI; the notification code path and copy are unchanged, and the Watchlist tab dot/new-product images were verified with seeded unread data.
- Not included yet: deep-link from the notification to a specific list, per-list notification toggles, following BFL pagination beyond the first returned page, watched lists for other stores, a Check-all-lists action, Activity events for lists, and tracking directly from a NEW row.
- WorkManager's 3-hour periodic schedule/catch-up is best effort under Android battery/Doze restrictions; the device pass observed the updated price periodic job's next run about 2h50m after the 19:12 launch (3-hour cadence) and verified the catch-up one-off and background snapshot, not a multi-hour unattended cadence. The preferred hour anchors a newly scheduled request; updating an existing request in place may keep the 3-hour cadence from its prior enqueue. A failed check attempt still stamps `lastCheckedAt` and is not retried until the next due window.
