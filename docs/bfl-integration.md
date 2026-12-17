# Brands For Less (BFL) Integration

**Issue:** #9  
**Status:** Supported since v0.7.0-alpha — product add/recheck, size options and watched-list checks Android-device verified on 16 December 2026; Android WebView is still required because Cloudflare blocks plain HTTP.
**Last reconciled with the repo:** 2026-12-17

## Fetch-order update — 16 December 2026 (issue #122)

Live checks against the current storefront found that BFL product pages still
parse correctly when their rendered HTML is available. Five fresh product URLs
from the filtered [New Arrivals](https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes)
listing (including Puma, New Balance and Reebok shoes) all parsed with title,
current AED price and sizes in a fresh browser context. The same URLs were
served a Cloudflare "Just a moment..." challenge when requested after prior
non-browser or repeated requests in the same session, and a plain Node HTTP
request to either a product or listing URL receives a 403 challenge.

That makes the fetch order part of the problem: the app used to send an OkHttp
request first, receive the challenge, and only then open the WebView. The
product fetch and BFL discovery-listing refresh now try Android's native
WebView first and keep the HTTP fetch as a fallback when the WebView is
unavailable. This avoids sending a non-browser request immediately before the
browser request and gives each check a single browser attempt. The 16 December
Android pass later verified product add/recheck, size options and watched-list
checks, so BFL now ships as a supported store. Remaining limits are narrower:
the browser preview has no WebView fallback, some discovery categories can be
slow or time out, and long-term Cloudflare reliability is monitored like other
WebView-first stores.

The same rendered listing cards now back the watched-list feature
([watched lists](watched-links.md)): the example filtered New Arrivals link
returned 48 parsed cards, and a watched list records those IDs as its baseline
for later new-product comparisons.

## Android device finding — 16 December 2026 (issue #122)

Device testing on a Samsung SM-S928B (Android 17) with the WebView-first build
reproduced the user's error even though the WebView successfully loaded the
product page. The WebView extracted 432,141 characters of rendered HTML from
`.../men-fade-nitro-ls-y2k-lace-up-outdoor-shoes-black/2094948/p/`; the app
then reported “Qeemat could not find product details on this page.”

The mobile page uses different size markup from desktop: the visible sizes are
`li.size_item` entries inside `.mobile_size_list` (with `small_stock` and
`size_not_available` classes), while the hidden desktop-style `ul.size_list`
uses `span.size_label` inside unclassed `li` elements. The old extractor only
matched `ul.size_list` items carrying `size_item`, found zero variants, and
`withBflSizeVariants` returned `undefined` for an in-stock product. The
WebView-first fetch therefore exposed a parser gap rather than a Cloudflare
failure on this page.

`src/domain/bfl.ts` now reads compact `li.size_item` entries (desktop and
mobile), reads `span.size_label` entries in desktop-style lists, deduplicates
the repeated sizing-system tabs, keeps `small_stock` as available, and maps
`size_not_available`/`not_clickable` to out-of-stock variants. The parser is
covered against captured desktop and mobile HTML, including the multi-size
mobile page (`2094169`: EU 40.5–47.5, with 47.5 out of stock).

After rebuilding with that fix, device testing on the SM-S928B succeeded:

- Sharing `.../2094948/p/` opened Add with the parsed title, BFL store, `AED 289`
  and the `EU 44.5` size choice; confirming tracking saved the product and the
  detail screen showed `Current price AED 289`, `EU 44.5`, `Checked Just now`.
- `Check now` on the detail screen fetched the page again through the WebView
  and added `+1 earlier check, no change` while keeping `In stock` and `AED 289`.
- Adding the filtered New Arrivals link as a watched list saved a baseline of
  **48 products**; a later Check now reported “No new products. 48 products are
  currently listed.”
- Earlier in the session, in the shared discovery headless task (started while
  the app was backgrounded), a watched-list check ran after the three discovery
  sources and posted a local notification: `2 new BFL products` with the filtered
  link label and first new product title. That was the old shared-task path;
  watched lists now use their own 3-hourly due-only worker and discovery no
  longer checks lists (see [watched lists](watched-links.md)).

One remaining observation: a BFL discovery category that never exposes the
expected `hover_view_content` cards can consume the WebView timeout (and the
current fallback retries it once more); this affects discovery refresh latency,
not product add or watched-list results. It is a follow-up candidate.

## Current storefront update — 27 October 2026

The user supplied working category URLs. Browser research mapped 292 listings and confirmed 48 shoes cards. `src/domain/bfl.ts` parses current size labels, sizing systems and availability; IDs derive from the source product and choice, with no invented SKU or selection URL. `discoveryListings.ts` reads rendered product cards. HTTP application shells fall back to the native browser, which waits for actual listing/PDP content. Ordinary Turnstile widgets are no longer mistaken for blocking interstitials.

Browser selection on product 2078248 confirmed sizes and unchanged page URL/price. This was browser evidence at the time; Android phone testing was incomplete then. See the 16 December device findings above for later verification, and [current-state.md](current-state.md) for current limits. See [the category audit](discovery-category-audit.md) for current evidence and limits.

The sections below retain the historical August investigation; its parked-state conclusions do not describe the new implementation.

## Historical implementation and investigation

All six store-integration steps from `AGENTS.md` are complete:

| Step | File | Status |
|------|------|--------|
| `SiteKey` | `src/domain/types.ts` | `'brands_for_less'` added |
| `SupportedSite` | `src/domain/sites.ts` | Entry with hostnames, icon, notes — originally `experimental`, now `supported` |
| Favicon | `assets/site-icons/brands_for_less.png` | 32px PNG |
| `SITE_COLORS` | `src/components/SiteIcon.tsx` | `#E31E24` |
| Parser | `src/domain/parser.ts` | `parseBFLProduct()` + `extractNextData()` + `detectBFLOutOfStock()` |
| Tests | `src/domain/__tests__/parser.test.ts` | 4 tests (SSR payload, meta fallback, OOS, URL detection) |

The parser handles:
- `__NEXT_DATA__` SSR payloads (product name, price, images, stock status)
- Meta tag fallbacks (`og:title`, `product:price:amount`, etc.)
- OOS detection via HTML text patterns (`out of stock`, `sold out`, etc.)
- In-stock detection via `add to bag` / `add to cart` buttons

## The problem: Cloudflare

BFL (`brandsforless.com`) is behind Cloudflare. The site serves JS challenge interstitials to non-browser HTTP clients.

The root cause is **TLS fingerprinting** (JA3/JA4), not User-Agent. React Native's `fetch` (backed by OkHttp) has a fundamentally different TLS fingerprint than any browser. Cloudflare detects this and challenges the request regardless of header values.

## Approaches tried

### 1. Header tweaking — ❌ Failed

**What:** Changed User-Agent and removed Chrome-specific `Sec-Ch-Ua*` headers.
- Attempt A: iOS Safari 17.5 UA → still blocked
- Attempt B: Chrome-on-Android UA with matching `Sec-Ch-Ua-Mobile: ?1` and `Sec-Ch-Ua-Platform: "Android"` → still blocked

**Why it failed:** Cloudflare fingerprints the TLS handshake, not just HTTP headers. OkHttp's TLS cipher suite order, extensions, and HTTP/2 settings don't match any real browser.

### 2. Native Android WebView (headless) — ❌ Not working

**What:** Created `QeematWebViewFetcherModule.kt` — a native module that:
- Creates a headless `android.webkit.WebView` (uses Chrome engine on Android)
- Loads the product URL
- Extracts `document.documentElement.outerHTML` via `evaluateJavascript`
- Returns HTML to JS via Promise

**WebView v2 improvements:**
- Detects Cloudflare challenge pages in extracted HTML and waits for redirect (instead of returning challenge HTML)
- 2.5s post-load delay for Cloudflare JS challenge to complete
- 45s total timeout
- Doesn't reject on HTTP errors (Cloudflare returns 503 for challenges)

**Files:** `QeematWebViewFetcherModule.kt`, `QeematWebViewFetcherPackage.kt`, `src/domain/webViewFetcher.ts`

**Why it didn't work:** Unknown — the WebView should pass Cloudflare challenges since it uses the real Chrome engine. Possible causes:
- `onPageFinished` timing still racing with Cloudflare's post-challenge redirect
- Application context issues in headless/service contexts
- BFL uses "I'm Under Attack" mode with stricter challenge requirements

### 3. Parser flow with WebView fallback

**What:** `fetchAndParseProduct()` in `parser.ts` tries standard `fetch` first, and if blocked, falls back to the native WebView module.

**Flow:**
```
fetch() → blocked → WebView fallback → parse HTML → success
                     ↓ (unavailable)
                   return blocked error
```

## What to try next

### Option A: `react-native-webview` (recommended first try)
Use the well-maintained `react-native-webview` library instead of the custom native module. It handles navigation lifecycle more robustly and is battle-tested.

- Install: `npm install react-native-webview`
- Mount a hidden `<WebView>` in the React tree
- Use `injectedJavaScript` + `onMessage` to extract HTML
- **Limitation:** Won't work for background checks (Headless JS has no UI)

### Option B: Custom OkHttp TLS
Configure OkHttp with Chrome-matching cipher suites and TLS extensions:
- Set specific `ConnectionSpec` with Chrome's cipher order
- Override TLS extension values
- Use `SSLSocketFactory` customization
- **Advantage:** Works for both foreground and background

### Option C: Find BFL API endpoint
- Check if BFL has a mobile app (inspect APK for API endpoints)
- Try Next.js `_next/data/{buildId}/...` JSON endpoints
- Try `api.brandsforless.com` or alternative subdomains
- Try search/autocomplete endpoints that might bypass Cloudflare

### Option D: Cookie pre-warming
- First request the BFL homepage (might have lighter Cloudflare settings)
- Extract Cloudflare clearance cookie from response
- Use cookie in subsequent product page requests

## Current state

- BFL is marked as `status: 'supported'` in `sites.ts` — included in the product supported-store UI/store chips, Settings live count (21), search and the watched-list registry/browser; Android WebView-first fetching and the discovery-category timeout caveat still apply
- All parser code, site config, icon, and tests remain intact
- To re-enable: change status back to `'supported'` in `sites.ts`
- The `_bfl*.js`, `_fetch_bfl.js`, `_save_icon.js` scratch scripts were deleted (experimentation helpers)
