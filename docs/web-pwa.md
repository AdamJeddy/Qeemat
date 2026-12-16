# Installable web app (PWA): shell, hosting and retailer-fetch plan

The browser preview can now be packaged as an installable PWA shell on
tablets and desktops. This document records what is already in the repo and
what still has to be decided before a hosted PWA can replace the local dev
preview for real price tracking.

## What is in the repo now

- `web/public/manifest.webmanifest` with standalone display, theme colour and
  192/512/maskable icons.
- PWA icons generated from `assets/app-icon/qeemat-q-tag.png` under
  `web/public/icons/`.
- Apple touch icon and `apple-mobile-web-app-*` metadata in `web/index.html`.
- `web/public/sw.js`: caches the app shell and hashed static assets so an
  installed app can reopen offline. It deliberately never caches
  `/__qeemat/proxy` responses; price data remains in the app's AsyncStorage
  caches and keeps the existing saved/seen visibility rules.
- `web/main.tsx` registers `/sw.js` only for production builds
  (`import.meta.env.PROD`). `npm run web` keeps normal HMR and no service
  worker.
- `publicDir` is enabled in `web/vite.config.mjs`, so the manifest, service
  worker and icons are copied into `web-build/`.

Build and inspect locally:

```bash
npm run web:build
npm run web:preview   # http://127.0.0.1:4173/
```

On localhost, Chrome/Edge DevTools → Application should show the manifest,
icons and an activated service worker. The app can be installed from the
address bar on desktop and from **Add to Home Screen** in Safari on iPad.
Installability on a real device requires serving the build over HTTPS.

## Why a hosted build is not a full Qeemat yet

The browser preview fetches retailer pages through the local Vite middleware
at `/__qeemat/proxy`. That proxy exists only while `npm run web` or
`npm run web:preview` is running on the same machine. On a static host:

1. `/__qeemat/proxy` does not exist, so live retailer searches and product
   lookups fail (the UI shows its partial/offline states and cached data still
   works).
2. Browsers cannot call retailer pages directly because of CORS.
3. Android-only capabilities (WorkManager checks, local notifications, share
   receiving, APK updater, WebView fallback, `amzn.eu` URL resolution) are not
   available in a browser/PWA.

The manifest and service worker make the app **installable and openable
offline**; they do not solve live retailer fetching.

## Retailer-fetch options

| Option | What it means | Trade-offs |
| --- | --- | --- |
| **A. Same-origin serverless proxy (recommended for parity)** | Host `web-build` on Cloudflare Pages and add a small Pages Function/Worker at `/__qeemat/proxy` that implements the preview proxy's safeguards with a retailer host allowlist. | Live Explore/search/detail work on iPad. Adds a small read-only server component, which conflicts with the current "no backend" constraint and needs explicit approval. Needs rate limiting and abuse/ToS review. |
| **B. Local companion proxy** | User runs `npm run web:proxy` on a laptop; the installed PWA points at it over the LAN. | No cloud backend and keeps data local, but requires a running computer, LAN discovery/firewall setup, and HTTPS/mixed-content handling for an HTTPS PWA. Not practical for most iPad users. |
| **C. Static/offline demo only** | Installable shell with cached data; live refresh disabled until a proxy is configured. | Zero backend and trivial to host, but cannot add or refresh products; useful only as a UI/storage preview. |

Option A is the only option that would make the iPad web app behave like the
current preview. It should be treated as a product decision, not just a
deployment detail, because the project intentionally has no backend, accounts
or cloud data.

## Recommended architecture (Option A)

1. **Hosting:** Cloudflare Pages project built from `dev` with command
   `npm run web:build` and output directory `web-build` (Node 20+). Serve on
   HTTPS; use a custom domain or `*.pages.dev` while evaluating. Static assets
   are hashed and can be cached aggressively; `index.html` and `/sw.js` should
   not be cached long-term.
2. **Proxy:** a Pages Function mounted at `/__qeemat/proxy` (same origin, so
   the existing browser fetch patch needs no CORS change).
   - Allowlist retailer hostnames from `src/domain/sites.ts` (and update the
     allowlist via a normal code change); reject arbitrary URLs and redirects
     to non-allowlisted hosts.
   - GET/HEAD only, no credentials/cookies, HTTP(S) only, no custom ports,
     no private/loopback/link-local targets, redirect cap, 30-second timeout
     and response-size cap.
   - Return inert `text/plain` with `X-Content-Type-Options: nosniff` and a
     sandbox CSP, matching the local proxy.
   - Add per-IP rate limiting and request logging without storing credentials
     or personal data; protect against the proxy becoming an open relay/SSRF
     tool. Do not bypass logins, CAPTCHAs or Cloudflare challenges — project
     policy is to return an honest failure/partial state instead.
   - Review retailer terms/robots expectations before exposing this publicly.
3. **Web-aware product behaviour:** hide or adapt Android-only Settings
   (notifications, battery optimisation, WorkManager schedule, APK update),
   skip the Android onboarding steps on web, and consider `navigator.share`
   for the share action. Until then, those controls will remain visible and
   report unavailable.
4. **Offline/update story:** the service worker caches only the app shell;
   AsyncStorage/localStorage holds local data; Explore's saved snapshot and
   “showing saved prices” states already cover offline reopening. Bump
   `CACHE_NAME` in `web/public/sw.js` when shell caching semantics change.

## Platform expectations

Should work in an installed PWA:

- Watchlist, Explore/search, product detail, Add/track, other-store checks
  (once the proxy exists), saved Explore snapshots, local history/changes,
  Settings data reset.
- App shell opens offline with saved rows where available.

Not available on web/iPad (needs honest copy or disabled controls):

- Background WorkManager checks and scheduled battery-aware runs.
- Local price-drop/restock notifications and Android notification permission
  flows.
- APK download/install/update and the in-app updater.
- Android share-sheet receiving, Android WebView fallback and `amzn.eu`
  short-link resolution.
- Native share/clipboard edge cases should be verified on iPad Safari.

iOS/iPad notes: use **Add to Home Screen**; test standalone safe areas,
keyboard and pull-to-refresh; Safari may evict local storage under pressure
(the app already treats data as local and can be reset in Settings).

## Rollout checklist

- [ ] Merge responsive tablet/desktop web layout.
- [ ] Merge installable PWA shell (manifest, icons, service worker, metadata).
- [ ] Decide Option A/B/C and approve a hosted proxy if Option A is chosen.
- [ ] Implement allowlisted `/__qeemat/proxy` Function + rate limits and
      security headers; deploy a preview URL and smoke-test from an iPad.
- [ ] Make onboarding/Settings/share web-aware.
- [ ] Lighthouse/PWA install + offline reload checks on desktop and iPad.
- [ ] Define supported-store allowlist, monitoring, cost limits and rollback.

## Open decisions

- Is a small read-only hosted proxy acceptable, given the project's
  local-first/no-backend constraint?
- Which host/domain should own the PWA (Cloudflare Pages is the natural fit
  for a same-origin Function)?
- Should the web app be public, unlisted or preview-only initially?
- Which stores are in the public proxy allowlist, and what rate limits apply?
