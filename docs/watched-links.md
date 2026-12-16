# Watched BFL links

**Status:** first version (Android-first, local-only). BFL remains an experimental source; see [BFL integration](bfl-integration.md).

The watched-links feature monitors a filtered Brands For Less (BFL) listing — for example a New Arrivals page with price, size and category filters — and flags products that were not present on the previous successful check.

Example link:

```
https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes
```

## How it works for the user

1. In Explore, tap the **link icon** in the header (next to Browse and Refresh) to open **Watched links**.
2. Paste a BFL new-arrivals or category link and tap **Watch link**. Product links (`/…/p/`) are rejected; single products belong in Add product.
3. Qeemat normalizes the link (keeps filters, strips `origin`/`queryId`/`utm_*` and fragments), saves it, and immediately checks it to create a **baseline**. The first check never reports “new” items.
4. Later checks compare the current product IDs with the previous successful check. New IDs are marked **NEW** and counted on the link card.
5. Each link card shows the label, URL, last check/time, product count, any error, and actions: **Check now**, **View products** / **Hide products**, and remove. The product list opens the retailer page.

The user can save up to 8 links. Opening **Watched links** acknowledges the Explore dot; the NEW badges remain visible during that visit.

## Notifications

There are two notification surfaces:

### Android system notification

When the **background discovery refresh** finds new products, Qeemat posts a local Android notification through the existing `QeematNotifications` price-alert channel:

- Title: `New BFL product` or `N new BFL products`
- Message: `<watched label>: <first new product title>` (plus `+N more` when applicable)
- Each watched link has a stable negative notification ID, so a later alert for the same link updates rather than spams notifications.
- Tapping the notification opens Qeemat (the app's normal launch screen). Deep-linking straight to Watched links is not implemented yet; the Explore dot points there.

This is a **local notification**, not remote push: there is no Qeemat server, account, or cloud message service.

### In-app

- A red dot appears on the Explore header's link icon when any watched link has unacknowledged new products (accessibility label includes the count).
- On **Check now** (foreground), the screen shows an in-app result banner and NEW badges; it deliberately does not send a duplicate system notification while the user is looking at the result.
- Opening Watched links acknowledges the dot. If the app was closed when the background check found items, the dot and NEW badges are waiting on next open.

Background scheduling: the existing Android discovery WorkManager task (roughly every six hours when network/system conditions allow) runs discovery first, then checks the **oldest** watched link, bounded to one link per run so it stays inside the 270-second native task limit. Manual **Check now** checks a link immediately. With several saved links, background checks rotate; this is documented as a first-version limit.

## Storage and checking

- Stored in AsyncStorage under `qeemat.watched.links.v1`; included in **Delete all local data**.
- Fetch order: Android WebView first (BFL rejects non-browser HTTP clients), then plain HTTP only if the WebView is unavailable; the web preview/PWA has no WebView and BFL blocks its Node proxy, so BFL checks are expected to fail there.
- Successful checks parse the rendered BFL product cards with the existing discovery-listing parser. A challenge page or an unrecognized page is an error and keeps the previous snapshot; an explicit “0 Items” listing is a valid empty result.
- The diff is ID-based: first check = baseline; later `new = current IDs − previous known IDs`; known IDs become the current IDs; removed products are not “new” unless they return later.
- BFL loads additional cards after scrolling. The check reads the cards present in the returned page HTML: on the example link that was 48 cards even though the header said “73 Items”. New arrivals at the top are covered; pagination is not followed in this version.
- BFL uses Cloudflare protection; checks can occasionally fail. The last snapshot and last error are kept and **Check now** retries.

## Verification and limits

- Live browser checks on 16 December 2026: the example listing returned 48 BFL cards and parsed them; five fresh BFL product URLs parsed with title, AED price and sizes. Plain Node HTTP received a 403 Cloudflare challenge for both listing and product URLs. See [BFL integration](bfl-integration.md).
- New tests cover URL validation/normalization, listing parsing, baseline/new/removal diffs, notification copy and IDs, WebView-first fetching, background oldest-first rotation, storage limits/acknowledgement, Explore dot behaviour, and the add/check UI flow.
- Android device verification (SM-S928B, Android 17, 16 December 2026): adding the example link saved a 48-product baseline; Check now with deliberately missing baseline IDs showed 4 new products (2 from the seeded baseline and 2 real new arrivals) with NEW badges; opening the screen acknowledged the Explore dot. A background discovery run with the app backgrounded posted the local notification `2 new BFL products` and set `Watched links, 2 new products` on the Explore button; opening the screen showed both NEW items. The BFL product add/recheck path was verified in the same session (`#122`).
- Not included yet: deep-link from the notification to Watched links, per-link notification toggles, direct tracking from a new product row, and following BFL pagination beyond the first returned page.
