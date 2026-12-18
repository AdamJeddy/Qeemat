---
name: Qeemat
description: An Android-first, local price tracker for shopping.
colors:
  primary: "#075FD8"
  primary-dark: "#0347A8"
  background: "#F8FAFC"
  surface: "#FFFFFF"
  surface-muted: "#F1F5F9"
  border: "#E2E8F0"
  border-strong: "#CBD5E1"
  text: "#0F172A"
  text-muted: "#64748B"
  text-soft: "#94A3B8"
  green: "#16833A"
  green-soft: "#ECFDF3"
  red: "#B91C1C"
  red-soft: "#FEE2E2"
  amber: "#B45309"
  amber-soft: "#FEF3C7"
  blue-soft: "#DBEAFE"
  scrim: "#0F172A80"
typography:
  body:
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "21px"
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "58px"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    height: "58px"
---

# Design System: Qeemat

## Overview

Qeemat is an Android-first price tracker. The chosen direction is clean, practical, compact and calm: prices and useful status should be easy to scan. Retain the existing blue and light palette and Android system typography. Cards and controls should be mostly flat with subtle borders.

This document records the agreed system and its implementation. Semantic type and layout tokens now ship in `src/theme/theme.ts`, and `AppText` renders on the body role, so the type scale has one source of truth. Items marked **shipped** were verified in source on 17 December 2026 against the v0.7.0-alpha release; items marked **intended** are agreed but not yet applied everywhere. The code remains authoritative for current behavior. See [the review](docs/design-system-review.md) for gaps and verification limits, and [the handover](docs/design-handover.md) for the dated work history.

## Colors

Use the existing blue for primary actions, selection and links. Light neutrals separate the page, surfaces and borders. Green, red and amber communicate price or check states: red marks negative price movement and failures, amber warns about availability, and green marks a price drop. Pair colors with descriptive text or icons. The palette ships as `colors` and defines a light appearance only; a dark theme has not been specified or validated.

Foreground/background pairs are checked for WCAG AA contrast: body and muted text on page/surface, primary on white and blue-soft, green/amber/red text on their soft tints, and placeholders use `textMuted` rather than `textSoft`. The Watchlist count pill uses `primaryDark` behind white text (8.5:1) instead of a translucent overlay.

## Typography

Use the platform system font through `AppText` in regular (400), medium (500), semibold (600) and bold (700). Titles identify the product; prices and price changes carry the strongest emphasis in tracking views. The roles below ship as `typography` in `src/theme/theme.ts` and are spread into `StyleSheet.create` styles.

### Type roles

| Role | Size / line | Weight | Use |
| --- | --- | --- | --- |
| `screenTitle` | 28 / 34 | 700 | Screen titles |
| `detailTitle` | 20 / 26 | 700 | Product-detail title |
| `sheetTitle` | 20 / 26 | 600 | Sheet and modal titles |
| `sectionTitle` | 18 / 24 | 600 | Section headings |
| `rowTitle` | 16 / 22 | 600 | List-row and card titles |
| `price` | 26 / 32 | 700 | Primary price in detail and hero blocks |
| `priceSmall` | 20 / 26 | 700 | Price in list rows |
| `body` | 15 / 21 | 400 | Default text |
| `caption` | 13 / 18 | 400 | Secondary metadata and hints |
| `micro` | 11 / 15 | 500 | Badges, provenance and compact labels |

- **Shipped:** the role objects; `AppText`'s base style is the `body` role, so default text stays 15/21. `AppText` opts out of Android's own text scaling (`allowFontScaling={false}`) and applies a manual factor of `min(fontScale, 1.3)` from `FontScaleContext` to both font size and line height. This is a cap, not unrestricted large-text support.
- **Intended:** migrating every screen from local font sizes to these roles. Until a screen is migrated its rendered text may not match a role; do not read the table as app-wide application.

## Layout and spacing

Use the 4/8/12/16/24/32 `spacing` scale in React Native density-independent units, plus the `layoutMetrics` shipped in the theme: screen gutter 20, card padding 16, section gap 16, row gap 12 and minimum touch target 44. Favor compact, legible layouts that keep prices and relevant variants visible.

- **Shipped:** the token objects above.
- **Intended:** applying the rhythm uniformly; existing screens still use local spacing values in places.
- `isCompactLayout` switches below an effective width of 360 after accounting for font scale; verify layout at narrow widths and larger text settings.

## Surfaces

Page background is `colors.background` (#F8FAFC); inline cards are flat white (`colors.surface`) with a 1px `colors.border` border; muted insets use `colors.surfaceMuted` (#F1F5F9). Radii come from the `radius` scale (sm 6, md 8, lg 12; pills use 999). Overlay sheets keep the shared `shadow` (8 vertical offset, 0.08 opacity, 18 radius, Android elevation 3); inline cards carry no shadow.

- **Shipped:** flat Watchlist rows, Settings cards, product-detail insight cards, empty-state cards, the Add-product preview card and the onboarding card; overlay sheets and the floating bulk action bar keep the `shadow` token for genuine layering.
- **Shipped (14 November 2026):** `Surface` in `src/components/Surface.tsx` provides the shared flat-surface role — `card` (white, 1px border), `muted` (surfaceMuted inset), `accent` (blueSoft) and `plain`, with token-based padding and radius. Search discovery/product cards, the discovery setup/empty cards, Watchlist/Activity empty states and product-detail insight cards render through it. Remaining local card styles visually match the role and can migrate without changing their treatment.
- **Shipped (14 November 2026, released in v0.6.5-alpha):** the Explore tab (formerly Search) now uses the Watchlist banner/row language: a blue banner with the Qeemat lockup, product-count/searching pill, permanent cross-store search field and coverage/refresh actions; a compact department rail; flat grouped-product rows with the shared card border rhythm; an animated store-checking progress card while a search runs; a compare sheet built from `Surface` cards with store offers listed lowest price first; and a bottom filter sheet matching the Watchlist controls sheet. The feed and results reveal fetched rows automatically near the bottom, stop after at most two extra 24-listing batches with no progress, and then expose an explicit **Load more products** / **Load more results** control. A saved default-feed snapshot opens immediately on cold start while sources revalidate; since-last-seen price direction and local observation history were added in v0.7.0-alpha.
- **Intended:** no further inline shadows; future elevated elements should be limited to floating layers.

## Actions

- **Primary:** 58 high, `colors.primary` fill, white label, radius 8.
- **Secondary:** 58 high, white fill, 1px `colors.primary` border, primary label.
- **Compact:** 44-high rounded control (chips and card actions).
- **Icon:** 44×44 minimum target.
- **Link-row:** 44 minimum height for tappable rows.

`PrimaryButton` ships the 58 minimum height, primary/outline/danger variants, disabled opacity and a loading state. Several controls already meet the 44 minimum (header icon buttons, filter chips, the Check all action), but the compact, icon and link-row roles are not yet a shared primitive.

## Inputs

Agreed input role: 52 high, radius 8, 1px `colors.border` (soft, matching Watchlist chips and cards; primary when focused, red on error), body-role text, with the same 1.3 scaling cap as other text. **Shipped:** `AppTextInput` in `src/components/AppTextInput.tsx` implements the field role, including optional label, hint, leading/trailing accessories and a `bare` variant for inputs embedded in custom search rows. Every current `TextInput` renders through it.

## Status

Treat check freshness, price direction, availability and failure as separate signals:

- **Freshness:** neutral blue for a successful check; a check is not itself a price drop.
- **Price drop:** green.
- **Price rise:** red (the same red as errors; the label and trend icon distinguish them).
- **Out of stock:** amber.
- **Error:** red.
- **Provenance:** muted text, never green.

- **Shipped:** the status primitives use the agreed colors: `StatusPill` renders `ok` and `price_changed` as a neutral blue check, out-of-stock as amber and failures as red; `PriceDirectionBadge` renders a drop green and a rise red; `SourceLabel` (backed by `snapshotSourceLabel` in `src/domain/snapshotSource.ts`) renders provenance as muted text with no colored badge; `ProductCard`, the product-detail snapshot list, Activity and the price-history chart use the same direction colors (green drop, red rise). Snapshot prices on product detail are tinted by direction rather than every `price_changed` row being green.
- **Intended:** one shared status treatment applied consistently across every surface. `StatusPill` remains product-detail only, and the price-history chart keeps its own change indicator styling. Do not treat full unification as shipped.

## Components

`PrimaryButton`, `ProductCard`, `StatusPill`, `SiteIcon` and `AppText` are the shared components today, alongside the status primitives `PriceDirectionBadge` and `SourceLabel`, the shared field primitive `AppTextInput` and the flat-surface primitive `Surface`. Semantic tokens ship; the remaining consolidation is the action/state role set and the compact chip/surface adoptions marked intended below.

- **Buttons:** `PrimaryButton` supplies primary, outline and danger variants, a 58-unit minimum height, disabled opacity and a loading state. Use the primary action where it helps the user complete the screen's main task. Screens still style some controls locally, so button roles are not fully consolidated.
- **Tracked-product cards:** `ProductCard` presents the product, retailer, selected variant, current or last-known price, price change and check state where available. **Shipped:** compact, flat divided rows without the shared shadow; the change badge reflects the most recent actual price change and keeps showing through later unchanged checks (its accessibility label includes when the change happened). Improve density without hiding variant or failure context.
- **Watchlist quick actions:** **Shipped (18 December 2026):** tracked product cards support swipe-right **Recheck** and swipe-left **Remove** with directional icon/label/colour panes, release-to-trigger arming, partial-swipe snap-back and a locked direction. Remove is immediate with a single-slot 6-second Undo snackbar; recheck runs only that product and shows inline progress without navigation. A 44dp overflow menu and custom accessibility actions keep every action available without a gesture; long-press selection remains unchanged and disables swipes/overflow. Watched-list tiles keep list-level actions; watched-list product rows/grid cards have their own Check list / Remove / Track actions and photo grid (see below).
- **Floating add button:** **Shipped:** Watchlist uses a circular add button floating over the list (`12aaa66`). The user explicitly chose it over a separate white dock; it can cover list content, and that overlap is an accepted tradeoff, not a defect to fix by restoring a dock. Keep enough bottom scroll padding for the final product to be scrolled clear.
- **Navigation:** the app has a manual Android tab and route stack. Preserve established navigation and Android back behavior.
- **Explore cards:** listing cards serve comparison, while Watchlist cards serve monitoring. **Shipped (14 November 2026):** Explore is a cross-store comparison surface. A watchlist-derived taste profile (inferred categories, brands, title keywords and price bands) orders the feed and each match shows one honest reason; the dead personalization quiz is removed. Items already on the watchlist are hidden unless another retailer is cheaper, and the row then shows the saving against the tracked price. Retailer listings are clubbed into one item only when brand, product type, numeric model/pack tokens and a distinctive title signature match. A grouped row shows the lowest comparable price, price direction, store icons, the number of stores and the saving, with compact Compare/Track actions. The compare sheet lists each retailer's own title and price lowest first, excludes out-of-stock and "From" range offers from the lowest-price claim, and only compares same-currency, same-price-basis offers. Search results use the same grouped rows, count products and stores instead of listings, promote multi-store items within the same textual match grade, and show an animated per-store progress card while stores respond. Visit-scoped listings are cached so returning to a department is immediate. The Explore hierarchy pass shipped in v0.6.5-alpha. **v0.7.0-alpha additions:** a saved-feed snapshot opens immediately and revalidates without dropping loaded search pages or scroll, listing rows show price direction since the shopper last saw them, local observation history appears in Compare, automatic continuation is bounded with an explicit Load more control, and background refresh prioritises the default/displayed sources while yielding to Explore.
- **Watched-list cards and lists:** **Shipped (16–17 December 2026, v0.7.0-alpha):** watched lists live in the same Watchlist list as tracked products as compact product-card-sized rows with a store/brand logo tile, label, unread `N new` pill and up to four larger new-product image tiles (a `+N` overflow tile when more; no-new cards show product count and last-checked meta). Track a list mirrors Track a product with a link-first field, detected-store status, mixed real examples and a collapsed Supported stores browser. List detail uses the shared summary-card/sort-chip/row language, a **Notify me about new products** switch, NEW-first rows, sticky **Check now** / **Track another list**, and an honest list-check summary. One **Check all** action in the Watchlist toolbar rechecks prices then lists with combined progress and summary; watched-list discoveries reuse Activity day groups with a store icon, NEW pill and title/price.
- **Watched-list product actions and photo grid:** **Shipped (18 December 2026):** list detail adds a persisted **List / Grid** toggle. Grid keeps the current sort/sections and renders responsive 2/3/4-column cards with a large square cover image, NEW overlay, title, brand, price, **Track** and **More**; list rows remain compact. Because watched-list items are snapshot rows, **swipe right → Check list** refreshes the whole list with inline progress and in-place prices, while **swipe left → Remove** ignores the product immediately with a single-slot 6-second **Undo** that restores its previous NEW state; failed restores keep **Retry**, and check/remove/restore/undo are mutually guarded. **More** (44dp) and custom accessibility actions provide Check list prices / Track this product / Open product link / Remove from this list; **Track** is now available on every product (prefilling the Add flow) so any watched-list item can become an individually tracked product with its own history, alerts and per-item checks. Restore-all remains for ignored items and never marks them new.
- **Web / PWA:** **Shipped (v0.7.0-alpha):** the same component tree is responsive across three browser bands — full-width phone, centred 430px handset frame, and a large-screen layout up to 1440px with a left navigation rail and two/three-column grids, two-column product detail and bounded sheets. The installable PWA shell uses the same blue banner, flat cards and status language; browser-only wording limits (Android permission/update/settings copy, no WorkManager/WebView) are documented rather than silently hidden.
- **Task-first flows:** **Shipped (13 November 2026):** Add keeps **Find product** directly after the URL field and collapses the supported-store list behind a disclosure; Settings keeps notifications, battery optimization and **Background checks** first (automatic 3-hourly due-only runs, Daily priority; preferred-time presets were removed) and collapses run diagnostics (product + watched-list cadence/results) and the supported-store list; tracking settings exposes a per-product **Active** switch, and the tab stack stays mounted so Watchlist and Explore keep their state after opening a product or the Add flow.
- **Product detail:** **Shipped (14 November 2026):** matches the Watchlist language — a blue banner with back/copy/settings actions, then a compact summary card (image, 2-line title, price with direction badge, retailer, variant/folder and check status). Price insights are one flat card with divided Lowest/Highest/Average rows; **About this item** is collapsed behind a summary disclosure; price snapshots show the three most recent groups with **Show all**, identical consecutive failures collapse behind a count, the chart plots only actual price-change points, marks the high and low with dashed guide lines and on-chart high/mid/low price labels, and supports horizontal drag-to-scrub selection; detail also has separate Copy link and native Share actions. Snapshots color a lower price green and a higher price red. **v0.7.0-alpha additions:** the detail ends with **Also available at other places** — a cache-first other-store prices/availability section with explicit **Check other stores** / **Refresh prices**, conservative match/claim rules (no cheaper/lowest claim for variant-specific, unconfirmed-stock, stale, range, cross-currency or different-basis offers), local observations per offer and **Track here** handoff. Further chart hierarchy refinement is **intended**.

## Accessibility

- **Text scaling:** `AppText` applies `min(system font scale, 1.3)` to font size and line height, and text inputs cap at 1.3. On the Samsung SM-S928B the 1.3 and 1.5 layouts are identical, confirming the cap; changing the system scale on Android 17 restarted the activity, and the app reopened reflowed at Watchlist rather than remeasuring the current screen in place.
- **Contrast:** body text is 17:1; muted text is 4.5:1+ on page/surface; primary on white and blue-soft is 4.7:1+; direction text on its soft tint is 4.5:1+ after the green-soft adjustment; the count pill is 8.5:1. Placeholders use muted text.
- **Touch targets:** header, dialog close, tab, filter, card actions, detail header icons and primary/secondary buttons are at least 44×44dp. The 14 November accessibility audit found and fixed the remaining sub-44dp controls.
- **Verification limits:** actual TalkBack speech order/heading navigation, dark mode, other devices and transient loading/error/selection states remain unverified. Landscape Watchlist, 1.3/1.5 font scale and the accessibility tree were checked on the Samsung SM-S928B; see [design QA](design-qa.md).

## Do's and Don'ts

- **Do** prioritize price, meaningful changes and selected variant in tracking views.
- **Do** make status understandable without color alone.
- **Do** inspect real screens, long titles and error states at device sizes before shipping.
- **Don't** add decorative panels or shadows where a simple label or border is sufficient.
- **Don't** treat missing retailer metadata as a confirmed product category.
