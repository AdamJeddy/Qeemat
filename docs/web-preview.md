# Web preview for UI testing

The app is Android-first, but the same React Native component tree also runs
in a desktop/tablet browser with Vite and `react-native-web`. As of
**v0.7.0-alpha** the responsive web preview, installable PWA shell and
self-hosted server are included as a **self-hosted web preview**, not a public
hosted app. There is no cloud backend, analytics or account; the optional
server runs on your machine or trusted LAN and data stays in browser storage.
Android remains the primary target and keeps the native capabilities below.

## Quick start

```bash
npm install
npm run web
```

Open <http://127.0.0.1:5173/>. The dev server binds only to `127.0.0.1`.
`npm run web` is a long-running process; keep it open while testing.

Optional checks:

```bash
npm run web:smoke    # headless Edge/Chrome smoke check; needs `npm run web` running
npm run web:build    # production-like bundle in web-build/ (gitignored)
npm run web:preview  # serve web-build/ on http://127.0.0.1:4173/
npm run web:serve    # self-hosted app + allowlisted proxy on http://127.0.0.1:8080/
npm run web:test     # service-worker and proxy validation tests
```

The smoke script uses `playwright-core` and looks for Chrome or Edge in the
common install paths. Override the browser with `QEEMAT_BROWSER_PATH` or the
preview URL with `QEEMAT_WEB_URL`.

`npm run web:serve` is the standalone way to use the built web app and the
installable PWA with live retailer fetching. It serves `web-build/` and
`/__qeemat/proxy` from the same origin, restricting the proxy to the retailer
hostnames declared in `src/domain/sites.ts`. Bind it to your LAN with
`HOST=0.0.0.0 npm run web:serve` to open it from an iPad/tablet on the same
network; see [the PWA plan](web-pwa.md) for HTTPS and hosting notes.

## What the harness changes

- `web/main.tsx` mounts the existing `App` root with `react-dom`.
- `react-native` resolves to `web/shims/react-native.ts`, which re-exports
  `react-native-web` and adds browser-safe `PermissionsAndroid` and
  `BackHandler` shims, `StyleSheet.absoluteFillObject` (missing from
  `react-native-web`), and a small DOM-backed `Alert.alert` so confirmation
  buttons (remove product, delete local data, post-save choices) actually run
  their callbacks instead of hitting React Native Web's no-op implementation.
- `react-native-svg` uses a small DOM SVG shim, and `lucide-react-native` is
  aliased to `lucide-react` for the web preview.
- `react-native-safe-area-context` and the clipboard package use small web
  shims.
- AsyncStorage uses its built-in web implementation, backed by the browser's
  `localStorage`. Data therefore survives reloads for the same browser
  profile/origin and is cleared with **Settings -> Delete all local data** or
  browser storage tools.
- The browser layout is responsive across three bands (verified at 1440×900 desktop in the release screenshot):
  - up to 479px: full-width phone layout;
  - 480–699px: the preview is presented in a centred 430px handset frame;
  - 700px and wider: a large-screen web layout filling up to 1440px, with a
    left navigation rail, multi-column Watchlist/Explore/search grids
    (two columns on tablets, up to three on desktop), a two-column product
    detail at 1000px+ (price history beside other-store comparison), centred
    900px form/record screens, 560px bottom sheets and 860px full-screen
    sheets.
  The document never scrolls: screens scroll inside the app, and overlays,
  bottom sheets and the browser Alert stay inside the app frame.
- `web/vite.config.mjs` transforms the app's `require('...png')` asset calls
  and serves a local fetch proxy at `/__qeemat/proxy`.
- `web/public/` contains the installable PWA shell: manifest, generated
  icons and the production service worker. See
  [PWA shell, hosting and retailer-fetch plan](web-pwa.md) for what works
  offline and the decision needed before a hosted build can fetch live
  retailer pages.

## Why the fetch proxy exists

React Native's native networking client can request retailer pages directly;
the browser blocks cross-origin `fetch` requests through CORS. The preview
proxy fetches the requested page on the local machine (following up to eight
redirects), returns the body with the upstream status, and reports the final
URL so the existing parser and canonical-URL logic still work.

The Vite dev/preview server mounts this proxy as local middleware. The
standalone `npm run web:serve` server (`web/server.mjs` + `web/proxy.mjs`)
mounts the same safeguards as a same-origin `/__qeemat/proxy` for self-hosting
on a trusted LAN or behind an operator-managed HTTPS reverse proxy. Both share
the explicit retailer allowlist loaded by `web/retailerHosts.mjs` from
`src/domain/sites.ts` (there is no permissive mode) and only accept HTTPS URLs
on default ports, refuse credentials and local/private hosts
(including names whose DNS resolution points at a private or loopback
address), follow redirects with the same checks, and return responses as
inert plain text so proxied HTML cannot execute on the app origin. Public
hosting, rate limiting and access control are deferred; do not expose this
proxy directly to the public internet. Retailers that block automated clients
will still return 403/429/5xx responses; those are handled by the existing
partial-failure UI. The Android WebView fallback is not available in the
browser, so WebView-dependent stores and BFL can fail honestly on web.

## What can and cannot be tested

Works well:

- Onboarding, Watchlist, Explore, Search, product detail, Add/track flows,
  folders, filters, archives, settings, snapshots and charts.
- The real discovery/search parser against live retailer HTML through the
  local proxy, including partial source failures and cached/saved Explore
  results.
- Variant selection, tracking verification, duplicate feedback and the
  other-store comparison section on product detail.

Not available on web (expected):

- Android WorkManager background checks, notifications, battery-optimisation
  guidance, share-sheet receiving, APK download/install, native WebView
  fallback, and the Android URL resolver for `amzn.eu` links.
- Native images/fonts that are Android-only, and any vendor-specific
  behaviour. Settings screens still show their Android wording; the web
  permission shim reports notifications as allowed so the flow can be
  clicked through.
- `useNativeDriver` animations fall back to JS in React Native Web and log a
  warning; this is expected in the preview.

Use the browser preview for fast visual/functional iteration, then run the
real device gate (typecheck, lint, Jest and Android device checks) before
releasing behaviour that depends on native code or performance.

## Reset / troubleshooting

- If port 5173 is busy, stop the other dev server or change the port in
  `web/vite.config.mjs`.
- If the page is blank, check the browser console and the `npm run web`
  terminal; Vite reports import/resolve errors there.
- To reset all local app data without the UI, clear `localStorage` for
  `http://127.0.0.1:5173/` or use a fresh browser profile.
- Saved discovery data and snapshots are intentionally stored under the same
  `qeemat.*` AsyncStorage keys as the app; deleting browser storage resets
  the preview state.
