# Wave 2 route helper discovery

## Scope

This checkpoint removes TanStack Router route-discovery warnings from the admin
store helper directories. The mounted route modules remain:

- `src/routes/admin.store.products.tsx`
- `src/routes/admin.store.offers.tsx`

The root convergence commit merged locally before this change was
`be8b05c2951ea380dd493bbfbda5d62bf9f21f7e`.

## Reference inventory

Before the change, the router generator reported 16 helper warnings, one for
each helper file, because the files did not export a `Route`. The affected
helpers were:

- Products: `audit-modal.tsx`, `autoplay-diagnostics.tsx`, `constants.ts`,
  `import-sources-panel.tsx`, `product-details.tsx`, `product-dialog.tsx`,
  `publish-diff-modal.tsx`, `ready-checklist.tsx`, `seo-preview-panel.tsx`
- Offers: `banner-section.tsx`, `evaluations-table.tsx`, `field.tsx`,
  `gwp-section.tsx`, `performance-card.tsx`, `promo-codes-section.tsx`,
  `tiers-section.tsx`

Each helper was renamed with the supported `-` ignore prefix. Direct imports
in the two mounted route files and their nested helper imports were updated;
the store promotions test reference was updated to the renamed evaluations
table.

After the change, the helper inventory contains 16 files and every helper has
the `-` prefix. A narrow search found no stale unprefixed helper path
references. No `routeTree.gen.ts` edit was made.

## Verification

The installed `@tanstack/router-generator` was run against `src/routes` with
the checked-in route tree as the generated target. Result: exit code 0, no
helper warnings, and `src/routeTree.gen.ts` unchanged. Its route imports still
include `./routes/admin.store.products` and `./routes/admin.store.offers`.

Focused unit tests passed:

- `src/test/store-promotions-spec011.test.ts`: 18 tests
- `src/test/admin-store-five-states.test.tsx`: 18 tests
- Total: 36 tests passed in 2 files

## Not proven

- A standalone TypeScript check was started but stopped when root requested
  avoiding duplicate CPU-heavy validation during the root full-unit run.
- No browser, deployed, or production runtime verification was performed.
- No full test suite or build was run in this bounded checkpoint.
