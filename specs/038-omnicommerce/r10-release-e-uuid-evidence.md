# Release E UUID identity correction — R10-E-01

## Scope and provenance

- Worktree: `D:/app/ilwir-omnicommerce-release-e`
- Branch: `release/omnicommerce-e-storefront`
- Correction base: `78f176c70ec3606ef31b9752656efefdb7d9d4b0`
- Release base: `d7738d4d0442f2cab3c7acb4415f4b2793fb54e9`
- Trigger: the independent `R10-release-e-78f176c-independent-review.md` identified one P2, R10-E-01.
- Ownership: shared-bus `R10-E-UUID-OWNERSHIP.json`.

The accepted authoring schema preserves uppercase and mixed-case hexadecimal UUID strings. The public catalog returns lowercase UUIDs. The previous renderer compared those strings exactly, suppressing a valid authored hero even when the current public product was successfully retrieved.

## Minimal correction

1. `src/lib/store/homepage-theme.ts` emits a lowercase featured product UUID from the validated released projection. It copies the payload rather than changing the stored authoring snapshot.
2. `src/components/store/useStorefrontData.ts` emits lowercase featured UUIDs from the shared section normalizer used by the live SSR/browser path.
3. `src/components/store/Storefront.tsx` compares canonical UUID strings defensively when rendering initial, preview, or cached data that may bypass that normalizer.

The server source remains unchanged. Its existing reference set is derived from `projectReleasedHomepageSections`, so canonicalization happens before reference deduplication, query limits, and public product lookup. A behavioral server regression verifies one lowercase ID lookup for two differently cased references, one independent slug lookup, and a single hydrated result.

The existing public eligibility/QA filters, latest-40 product grid, 24-section release bound, child hydration, safe error/retry contract, and product-specific CTA eligibility remain unchanged. A missing/private product still cannot be revived from snapshot data. This correction does not retarget the authored CTA or rewrite the public product identity.

## Regression evidence

Four existing test files contain nine new cases using alphabetic UUIDs, avoiding the former digit-only fixture blind spot:

| Boundary | New cases | Verified behavior |
| --- | ---: | --- |
| Released projection | 2 | Uppercase/mixed-case accepted values become lowercase; authoring input stays unchanged. |
| Shared normalization/fetch | 2 | Both paths agree with the public reference ID; the product grid stays separate. |
| Public reference read | 2 | Canonical dedup and bounded ID/slug queries; missing/private snapshot data remains excluded. |
| Renderer | 3 | Uppercase/mixed-case outside-grid hero retains headline, subtitle, desktop/mobile images, alignment, CTA and live price; a missing public reference stays suppressed. |

The public-product test double now models UUID-column case-insensitive equality while retaining exact slug matching. This permits the valid lowercase database row to be found before the fix, exposing the actual projection/query/render mismatch.

### Red before source changes

Command:

```text
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/omnicommerce-03-homepage-theme.test.ts src/test/038-r10-homepage-normalization.test.ts src/test/038-r10-homepage-public-products.test.ts src/test/038-r10-featured-hero.test.tsx -t R10-E-01
```

Result on unmodified `78f176c` source: **7 failed, 2 passed, 60 skipped; exit 1**, 7.95 seconds. Both missing/private negative controls passed.
Log: shared-bus `R10-E-UUID-red.log`.

### Focused green after correction

Command:

```text
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/038-r10-featured-hero.test.tsx src/test/038-r10-homepage-public-products.test.ts src/test/038-r10-homepage-normalization.test.ts src/test/038-r10-homepage-recovery.test.tsx src/test/036-r224-public-storefront-ssr-policy.test.ts src/test/omnicommerce-03-homepage-theme.test.ts src/test/store-normalize-product.test.ts
```

Result: **90/90 passed across 7 files; exit 0**, 10.97 seconds, one worker.
Log: shared-bus `R10-E-UUID-focused-green.log`.

Scoped ESLint for the pure projection module and four changed test files: **exit 0**. The two edited existing components retain their exact lint baselines (Storefront 132 errors; useStorefrontData 17 errors), with **zero diagnostics intersecting added lines**. No baseline lint repair was included.
Logs: `R10-E-UUID-scoped-lint.log` and `R10-E-UUID-lint-comparison.json` in the shared bus.

## Review, recovery, and remaining release work

The delta contains only three source files, four test files, and this evidence document. No registry, package/lock, SQL, generator, generated version files, Release D, main, or other lane files were modified. The original Release E authored-hero and recovery commits remain in normal history.

A normal revert of this correction commit restores the reviewed `78f176c` behavior and tests without changing any external state. The final commit SHA, clean state, and diff-check output are recorded in the unique shared-bus result.

No full TypeScript, protected guard, app build, production SQL, push, deployment, or live verification was run for this source-only correction. Independent fresh source review and root-owned release validation/promotion remain required. The previous `78f176c` fingerprint expectation must be recomputed from the new final pin; it is not evidence of a deployed correction.
