# Watched lists

**Status:** Watchlist-integrated first version (Android-first, local-only). BFL is the only registered watched-list source and remains experimental; see [BFL integration](bfl-integration.md).

A watched list monitors a store category, new-arrivals or filtered listing page — for example a Brands For Less New Arrivals page with price, size and category filters — and flags products that were not present on the previous successful check.

Example link:

```
https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes
```

## How it works for the user

1. In **Watchlist**, tap the plus button and choose **Track something → Track a list** (or **Add list** in the Watched lists section). The chooser also offers **Track a product**, which opens the existing product Add flow under the title **Track a product**.
2. On **Track a list**, paste a BFL new-arrivals, category or filtered listing link and tap **Track list**. Product links (`/…/p/`) are rejected with a **Track it as a product instead** action; a duplicate shows **Open list**. Store chips come from the watched-list source registry (BFL only today).
3. Qeemat normalizes the link (keeps filters, strips `origin`/`queryId`/`utm_*` and fragments), saves it, and immediately checks it to create a **baseline**. The first check never reports “new” items.
4. Later successful checks compare current product IDs with the previous successful check. Additions become **NEW** products.
5. A pinned **Watched lists** section sits in Watchlist above the tracked products. Each list is a full-width tile with the store icon, label, `BFL · 48 products · Checked 2h ago`, an unread `N new` pill with a red dot, and a preview of up to three new product thumbnails plus the first new title/price. Lists with no new products use a compact tile; a failed check keeps the last snapshot and shows the error on the tile.
6. Opening a list shows a summary card (label, store, tappable source URL, product count, honest checked/last-success/error state), then **New since last check** (primary-bordered card with `NEW` pills) and **Earlier products**. Every product from the latest successful snapshot is shown; new items are pushed to the top and earlier items follow newest-first by `firstSeenAt` (ties keep the retailer’s listing order). Sticky actions are **Check now** and **Track another list**; remove is in the header; product rows open the retailer page.
7. Opening a list acknowledges its unread state: the tile red dot and Watchlist tab dot clear, but the `N new` badge, NEW section, ordering and pills remain until the next successful check. A later successful check with no additions clears the new flags and the tile returns to its compact form.
8. The plus chooser is the only add entry; **Explore** no longer carries the old watched-links link icon or dot. Up to eight lists can be saved. Product search, filters, sorting, archive and bulk actions remain product-only; lists stay pinned during product search/filtering and are hidden in archived or bulk-selection views.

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

- A red dot appears on the **Watchlist** tab when any watched list has unacknowledged new products. The tile shows its own `N new` pill + dot and new-product preview.
- On **Check now** (foreground), the opened list shows an in-app result banner (`Baseline saved…`, `N new products found…`, or `No new products…`) and NEW badges; it deliberately does not send a duplicate system notification while the user is looking at the result.
- Opening a list acknowledges only that list. If the app was closed when the background check found items, the tab dot, tile preview and NEW section are waiting on next open.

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

- Unit tests cover URL validation/normalization, listing parsing, baseline/new/removal diffs, `firstSeenAt` ordering, new-first then earlier ordering, per-list and ack-all acknowledgement, legacy migration, update-only saves, duplicate `existingId`, BFL/Watched-list notification copy and IDs, WebView-first fetching, background oldest-first rotation, storage limits, the plus chooser, AddList validation/fallback/duplicate, Watchlist tile/new preview/tab dot, opened-list ordering and Check now, and the removed Explore entry.
- The full Jest suite passed on the implementation branch (86 suites, 1,010 passed, 1 skipped) and `npx tsc --noEmit` / ESLint were clean apart from the pre-existing inline-style warning.
- Android device verification (SM-S928B, Android 17, 16 December 2026, `0.6.5-alpha`):
  - The existing watched BFL link migrated into a pinned **Watched lists** tile on Watchlist (`1 list · 38 items`), with no duplicates or lost products.
  - With two new arrivals seeded, the tile showed a red **`2 new`** pill, three-slot preview area (two thumbnails) with the first new title/price, and a red dot on the **Watchlist** tab.
  - Opening the list showed **New since last check** with two **NEW** products above **Earlier products (46)**; New was first and the earlier order followed `firstSeenAt`.
  - Returning to Watchlist cleared the tile dot and the Watchlist tab dot but kept the `2 new` badge and preview (read state).
  - **Check now** fetched the listing again and reported `No new products. 48 products are currently listed.`; the New section and new flags cleared, and the tile collapsed to the compact form.
  - The plus chooser opened **Track something**; **Track a list** opened the Add-list screen; a BFL product link showed the product-link error and **Track it as a product instead**; **Track a product** opened the Add flow with the **Track a product** header.
  - The **Explore** header no longer shows the watched-links icon; only Browse, Refresh and search remain.
  - Background notification delivery through the shared discovery task was verified earlier in the same session under the previous UI; the notification code path and copy are unchanged, and the new Watchlist tab dot/preview were verified with seeded unread data.
- Not included yet: deep-link from the notification to a specific list, per-list notification toggles, following BFL pagination beyond the first returned page, watched lists for other stores, a Check-all-lists action, Activity events for lists, and tracking directly from a NEW row.
