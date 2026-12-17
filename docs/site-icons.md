# Website Mini Icons

**Status:** Implemented (issue #16); reconciled with v0.7.0-alpha (17 December 2026)

Qeemat bundles a PNG favicon for every registered store and renders it through the reusable `SiteIcon` component. This document records the delivered implementation; current store configuration lives in `src/domain/sites.ts`.

## Delivered

- Twenty-one local PNG assets are bundled in `assets/site-icons/`, covering the 20 supported storefronts and the experimental Brands For Less integration.
- `SupportedSite.iconAsset` registers each favicon in the site registry.
- `src/components/SiteIcon.tsx` renders the requested icon and falls back to a coloured letter-circle if an asset cannot load. Faces uses its purpose-built compact mark rather than the bundled PNG at runtime.
- Icons appear in product cards, watched-list cards and new-product tiles, list-detail rows, the add-flow store-detection row and chips, the product preview, Watchlist/Filter & sort store controls, Explore/search/compare rows and filters, other-store offers, source coverage and the settings store list.
- Watched-list Activity events carry `siteKey` and render `SiteIcon`; older price/stock activity events do not store a site key and intentionally show no site icon.

## Verification

- `npm run typecheck`
- `npm run lint`
- Manual device check of the icon surfaces above, including the fallback path when an icon asset is unavailable.

## Maintenance

When adding a store, follow the checklist in [current-state.md](current-state.md#adding-a-store). Add the PNG asset and `SITE_COLORS` fallback entry with the parser, registry, and tests; do not add surface-specific icon wiring.
