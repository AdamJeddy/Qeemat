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
- `web/server.mjs` + `web/proxy.mjs` provide a standalone self-hosted server
  (`npm run web:serve`): it serves `web-build/` and the same-origin
  `/__qeemat/proxy` using the configured retailer host allowlist from
  `src/domain/sites.ts`. It supports optional TLS via `TLS_CERT_FILE` /
  `TLS_KEY_FILE`.

Build and inspect locally:

```bash
npm run web:build
npm run web:preview   # http://127.0.0.1:4173/
npm run web:serve     # http://127.0.0.1:8080/ (static build + allowlisted proxy)
```

To try it from an iPad/tablet on the same network:

```bash
npm run web:build
HOST=0.0.0.0 npm run web:serve
# open http://<computer-lan-ip>:8080/ on the tablet
```

LAN HTTP works for online use; service-worker/offline installation requires
HTTPS (or localhost), so use `TLS_CERT_FILE`/`TLS_KEY_FILE` or a TLS reverse
proxy/Cloudflare Tunnel for a fully installable PWA.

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
| **A. Same-origin proxy (recommended for parity)** | Run the included self-hosted Node server (`web:serve`) or deploy `web-build` with an equivalent same-origin Function/Worker proxy. It implements the preview proxy's safeguards with a retailer host allowlist. | Live Explore/search/detail work on iPad. Adds a small read-only server component, which conflicts with the current "no backend" constraint and needs explicit approval before public hosting. Needs rate limiting and abuse/ToS review. |
| **B. Local companion proxy** | User runs `npm run web:proxy` on a laptop; the installed PWA points at it over the LAN. | No cloud backend and keeps data local, but requires a running computer, LAN discovery/firewall setup, and HTTPS/mixed-content handling for an HTTPS PWA. Not practical for most iPad users. |
| **C. Static/offline demo only** | Installable shell with cached data; live refresh disabled until a proxy is configured. | Zero backend and trivial to host, but cannot add or refresh products; useful only as a UI/storage preview. |

Option A is the only option that would make the iPad web app behave like the
current preview. It should be treated as a product decision, not just a
deployment detail, because the project intentionally has no backend, accounts
or cloud data.

## Recommended architecture (Option A)

The self-hosted Node server is implemented and usable locally/LAN now. For a
publicly reachable iPad app, the remaining decision is where to host that
server (or an equivalent Cloudflare Pages Function) and who can access it.

1. **Hosting:** either run `HOST=0.0.0.0 npm run web:serve` on a trusted
   computer/LAN, or deploy `web-build` plus the proxy as a small Node service
   or Cloudflare Pages project. Serve on HTTPS for a publicly reachable iPad
   PWA; hashed assets can be cached aggressively while `index.html` and
   `/sw.js` stay short-lived.
2. **Proxy:** mounted at `/__qeemat/proxy` on the same origin (the standalone
   server already does this, so the browser fetch patch needs no CORS change).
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

- [x] Merge responsive tablet/desktop web layout.
- [x] Merge installable PWA shell (manifest, icons, service worker, metadata).
- [x] Build the standalone allowlisted `/__qeemat/proxy` server for local/LAN
      self-hosting.
- [x] Decide hosting strategy: **self-host only for now; public hosting later**
      (2026-12-16, #120 closed). Public hosting, rate limits/access control and
      an iPad HTTPS smoke test are deferred to a later release.
- [ ] Make onboarding/Settings/share web-aware.
- [ ] Lighthouse/PWA install + offline reload checks on desktop and iPad.
- [ ] Define supported-store allowlist, monitoring, cost limits and rollback.

## Decisions and deferred questions

- **Decision (2026-12-16):** use the self-hosted server for now; defer public
  hosting. There is no cloud deployment, account, or public URL in this
  release. The standalone server works on a trusted LAN or behind an
  operator-managed HTTPS reverse proxy.
- When public hosting is revisited, decide: host/domain; public vs unlisted;
  whether a small read-only hosted proxy is acceptable given the local-first
  constraint; public store allowlist; rate limits and abuse/ToS review.
