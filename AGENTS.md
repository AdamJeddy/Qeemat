# AGENTS.md

Qeemat — Android-first, local-first price tracker for UAE shopping sites + selected Amazon domains, built with React Native + TypeScript.

## Build / Test / Lint

```bash
npm run typecheck   # tsc --noEmit (strict mode)
npm run lint        # ESLint (extends @react-native)
npm test -- --runInBand   # Jest (preset: react-native)
```

Start Metro: `npm run start`
Run on Android: `npm run android:device`
Node ≥ 20 required.

## Project Layout

```
src/components/   — reusable UI (AppText, AppTextInput, Surface, ProductCard, SiteIcon, etc.)
src/domain/       — business logic (parser, checker, sites, discovery grouping/search/ranking, updates, watched lists, other-store alternatives)
  __tests__/      — domain and parser tests; watched-list fixtures under fixtures/watchedLists/
src/data/         — AsyncStorage persistence (database, discovery, watchedLinks, watchedActivity, trackedAlternativesCache)
src/theme/        — colors, radius, spacing, typography and layout tokens
App.tsx           — all screens in one file (no React Navigation)
android/          — Kotlin native modules (WorkManager workers, notifications, updater, WebView fetch)
web/              — Vite/react-native-web preview, PWA shell and self-hosted allowlisted proxy server
assets/site-icons/— per-store favicon PNGs
release/          — versioned release notes and 1440-wide screenshots
docs/             — current state, audits, evidence and design history
```

## Conventions

- **Screens** live in `App.tsx` as top-level function components with a manual `Route` union type stack. No React Navigation.
- **Domain layer** is pure TypeScript; no React imports. Keeps parsers, price formatting, date helpers, and site config separate from UI.
- **Types** are defined in `src/domain/types.ts`. Add new `SiteKey` values there first; then `sites.ts`, then parser logic, then tests.
- **Components** use a wrapper `<AppText>` instead of raw `<Text>` for consistent typography, `<AppTextInput>` instead of raw `<TextInput>` for the shared 52-high field role (labels, focus/error states, 1.3 text cap, `bare` variant for embedded search rows), and `<Surface>` for flat card/muted/accent surfaces instead of repeating background, border, radius and padding styles. All colors come from `src/theme/theme.ts`.
- **Styles** use React Native `StyleSheet.create` at the bottom of each file.
- **Icons** come from `lucide-react-native`.
- **Storage** is AsyncStorage (flat key-value) on Android and browser `localStorage` on web. Each entity type has its own key namespace managed through `src/data/*` (`database.ts`, `discovery.ts`, `watchedLinks.ts`, `watchedActivity.ts`, `trackedAlternativesCache.ts`).
- **Watched lists** are a separate layer from tracked products: registry under `src/domain/watchedListSources/`, validation/parsing/diff/copy in `src/domain/watchedLinks.ts`, fetching/pagination/background selection in `src/domain/watchedLinksChecker.ts`, per-store page builders in `src/domain/watchedListPagination.ts` + each source's `pagination`, per-product list-check history in `src/data/watchedProductHistory.ts`, storage in `src/data/watchedLinks.ts`, Activity in `src/domain/watchedActivity.ts`/`src/data/watchedActivity.ts`, diagnostics in `src/domain/watchedListBackgroundStatus.ts`, and the dedicated Android worker in `QeematBackgroundCheckModule.kt`/`TaskService.kt`. Provider feeds read up to 2 pages; 13 verified HTML stores declare bounded pagination (up to 3 pages; Namshi 2) with a 150-product scan cap; H&M, Faces, Level Shoes, Sharaf DG and Sephora stay first-page. Watched product pages (`WatchedProductDetailScreen`) are internal and Track stays opt-in; no trackers are auto-created.
- **Tests** live beside domain logic and components: parser and OOS-fixture suites, domain logic, watched-list tests, component renders and full `App.test.tsx` flows. Use `--runInBand` to avoid parallel AsyncStorage conflicts. The release gate is typecheck + lint + the full Jest suite + `npm run web:test` + an arm64 release build; do not quote outdated suite/test counts from older docs.
- **Docs:** `docs/current-state.md` is the source of truth for shipped behavior and limitations. Dated review/QA documents are evidence records; mark them as historical when their decisions are superseded instead of silently rewriting history.
- **Snapshots** carry a `source` field: `manual_single`, `manual_batch`, `background`, or `unknown`.
- **Tracked products** carry `lastAvailability` (from most recent successful check), used by UI components to render OOS state. Defaults to `'unknown'` for legacy data.
- **OOS detection** is handled per-site in `src/domain/parser.ts`. When a product is OOS with no price, `fetchAndParseProduct` still succeeds — the last known price is preserved on the product record. OOS test fixtures live in `src/domain/__tests__/fixtures/oos/` (gitignored).
- **Commit messages** follow conventional commits. When work corresponds to a GitHub issue, append `(#N)` — e.g. `feat: add adidas store (#18)`. Standalone or trivial changes (docs tweaks, formatting, tooling) don't require an issue number.
- **Pull requests:** talk to the repo owner (`AdamJeddy`) and always add them as an **assignee** on every PR, in addition to any review request.
- **Releases:** release prep is committed directly on `dev`, then promoted with a `dev` → `main` PR. Bump `package.json`, `package-lock.json` and `android/app/build.gradle` together (`versionName`, `versionCode`), add `release/vX.Y.Z-alpha/RELEASE_NOTES.md` plus 1440-wide `screenshots/`, and build the APK separately (do not commit it). Release-note images use fixed-width HTML (`<img width="300" ...>`) so they do not render at full article width. Tag and publish the GitHub release only after the PR is merged.

## Adding a new source

Use the project-local **`add-source`** specialist (`.zero/specialists/add-source.md`) and the full playbook [`docs/adding-a-source.md`](docs/adding-a-source.md). Copy [`docs/source-onboarding-template.md`](docs/source-onboarding-template.md) for the evidence/decision record. A source is not just a parser branch; account for every layer that applies:

1. **Scope and evidence first.** Decide tracking-only vs discovery/search, supported vs experimental, price/currency/basis, availability, variant identity, rate limits and whether access is safe without bypassing login/CAPTCHA.
2. **Registry:** add `SiteKey` in `src/domain/types.ts`; add `SupportedSite` (hostnames, names, status, notes, `minimumIntervalHours`, `discoveryAvailable`, icon) in `src/domain/sites.ts`.
3. **Icon:** 32–64px PNG in `assets/site-icons/`, fallback colour in `src/components/SiteIcon.tsx`, update `docs/site-icons.md`.
4. **Tracking:** verify URL detection/cleaning in `src/domain/sites.ts`; add the parser branch in `src/domain/parser.ts`; handle headers, blocked/checkpoint pages, OOS, truthful price/currency, ranges and price basis. Add exact `ProductVariant` support only when the source provides reliable ids/options/stock/URLs; otherwise keep page-level tracking.
5. **Discovery (if applicable):** add `src/domain/discoverySources/<site>.json`, import it in `src/domain/discoverySources.ts`, extend `discoveryListings.ts`/`searchRenderedListings.ts` when the format needs it, verify categories/cache/pagination and bump `DISCOVERY_PARSER_VERSION` in `src/data/discovery.ts` when parser semantics change.
6. **Search (or exclusion):** add `SEARCH_URLS`/audience requests in `src/domain/discoverySearch.ts`, verify query echo, no-results, challenge and pagination in `parseSearchPage`; if unverified, add an explicit user-facing exclusion in `src/components/DiscoverySearch.tsx`.
7. **Watched lists (if applicable):** add `src/domain/watchedListSources/<site>.ts` and register it in `index.ts`, with fetch mode (`http_first`, `webview_first` or `api`), URL validation/mapping, 2–4 real examples and parser dispatch. Verify baseline/new-product detection, WebView JSON fallback for blocked provider feeds, notification copy/deep-link target, icon surfaces and the 50-list limit. Declare `pagination` (`maxPages`, `pageUrl`, `search`, `supports`, `isEmptyPageHtml`) only after live-checking distinct later pages with the parser: API feeds up to 2 pages, HTML up to 3, global 150-product cap and same depth foreground/background; unverified stores remain first-page. Add fixtures/tests and update `docs/watched-list-sources.md`.
8. **Surfaces and counts:** verify Add's supported-store list, Settings live count, Explore Browse/search coverage, icons in Watchlist (including watched-list cards/tiles and store filter)/Activity/detail/compare/other-store offers, and the source name everywhere; for watched-list sources also verify Add-list examples, list detail rows, notification copy and `WATCHED_LIST_SOURCES` count (21 supported stores including BFL).
9. **Web checks (when touching shared UI or stores):** run `npm run web:test`; use `npm run web:build` and `npm run web:serve` for responsive desktop/tablet checks. Native WebView fallback, WorkManager, notifications and updater are Android-only.
10. **Tests and device:** parser/OOS, URL cleaning, variants/price basis, discovery listing/source/catalog, search, grouping, watched-list and App/UI tests as applicable; run typecheck, lint, full Jest and web tests; build/install an ARM64 release and check Add, product detail, Explore, search, variant selection, watched lists and a later check on a real device.
11. **Docs/release:** update `README.md`, `docs/current-state.md`, `DESIGN.md`, discovery/site docs, watched-list docs and release notes when shipped. State supported/experimental and every remaining limitation honestly.

Do not add login/CAPTCHA bypasses, evaluate untrusted retailer scripts, invent SKUs/variants/stock/prices, or compare different currencies/pack bases. If a source cannot be made truthful and safe, keep it experimental or unsupported and explain why.

## Avoid

- **No React Navigation** — the app uses a hand-rolled route stack. Do not install `@react-navigation`.
- **No SQLite** — storage is AsyncStorage. Do not introduce SQLite or an ORM without explicit direction.
- **No iOS native code** — background checks and notifications are Android-only. iOS native files may exist from the RN template but are not maintained.
- **QeematTemplate/** — kept out of the build via tsconfig excludes and `.gitignore`; do not reference it.
- **No cloud/hosted backend** — the app is local-first; do not add hosted services, accounts, API keys or cloud data. The optional self-hosted web preview/server (`web/server.mjs` + allowlisted `web/proxy.mjs`) runs locally or on a trusted LAN; public hosting is deferred and needs explicit approval.

## Specialists

Project-local Zero specialists (in `.zero/specialists/`):

- **`karpathy-guidelines`** — Behavioral guidelines from [Andrej Karpathy's LLM coding observations](https://github.com/multica-ai/andrej-karpathy-skills). Four principles: Think Before Coding, Simplicity First, Surgical Changes, Goal-Driven Execution. Use via Task or as a code review lens.
- **`add-source`** — End-to-end onboarding for a new retailer/source: scope and evidence, tracking parser, variants/price basis, discovery maps, search, cache/version, UI exposure, tests, docs and release limits. Use when adding or auditing a source; read [`docs/adding-a-source.md`](docs/adding-a-source.md) and fill [`docs/source-onboarding-template.md`](docs/source-onboarding-template.md).
- **`code-review`** — Standard code review for correctness, regressions, and missing tests.
- **`explorer`** — Fast read-only codebase exploration.
- **`worker`** — General delegated coding tasks.
