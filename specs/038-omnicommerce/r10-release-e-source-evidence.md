# Release E: authored storefront and recoverable homepage reads

## Exact release base and provenance

This source-only candidate is prepared in D:/app/ilwir-omnicommerce-release-e on release/omnicommerce-e-storefront, directly from approved Release D source **d7738d4d0442f2cab3c7acb4415f4b2793fb54e9**. No later integration commit is used as its base.

| Commit in Release E | Purpose | Original authority |
| --- | --- | --- |
| 0e4b5dabae4ba774bce7aeb26a678e0db96f3e05 | Bounded homepage prerequisite | Inspected homepage-only regions from f6e3ae3408dd45c5684ff0d18f8a35b8d82bf7d1 |
| 82b4183e4b03cc230da1207f7c11326617dea510 | Authored hero and current public references | Normal cherry-pick of e9dafdb79840280ea678174f2b8752d0f6fc6012 |
| 76a79efa96f5066724be6c76e03fe07ec24b03bb | Safe partial errors, retry and analytics | Normal cherry-pick of 339a074abb1b4ede0e33ac3b900c717e8803508d |
| Final preparation commit containing this record | Scoped formatting, checked section input, release evidence | Same target worktree; no history rewrite |

Both original cherry-picks have identical stable patch IDs to their source commits. Their historical evidence documents remain intact. This document and the Release E bus logs establish validation for the actual D-based candidate.

## Dependency review and release-only source

The D-to-f6 dependency diff was inspected before implementation. Only the homepage prerequisite was carried:

- src/lib/store/homepage-theme.ts: the bounded pure Zod validation and public section projection module, with its focused tests.
- Homepage section fields and normalization in useStorefrontData.ts.
- Released hero, countdown, rich-text rendering and authored desktop/mobile artwork, alignment and CTA support in Storefront.tsx.
- Released-section projection in getLiveStorefrontContent.

The original hero/reference and error/retry commits then applied without conflict. They add the shared browser/SSR fetch, independent current public product references, safe error classification, visible retry, immediate refetch of an SSR error seed, and success-analytics gating.

D's product card media, product SEO, product normalization, PDP fetch, types, pricing and public catalog readers remain unchanged. The unrelated product-media-resolver, media role handling, updated_at/related-thumbnail additions, mediabunny, parse5, performance work, central registry and other integration changes were not imported.

The final preparation adapts the inherited normalizer from any to checked unknown input without changing valid section behavior. An intentional control-character URL rejection is expressed through character codes instead of a control-character regex, preserving the original policy and satisfying lint. Boundary coverage checks all raw and percent-encoded ASCII controls, DEL, and a valid artwork control.

## Existing database and guard contracts

No SQL, new column, RPC, schema, migration or environment variable is required. D already reads store_deployment.active_version_id and store_versions.snapshot. The public product/client/read/hydration authorities match the original source baseline and use the existing four public views.

Sections must still be explicitly opted in with payload.theme_version:1, published, supported, date-eligible and outside QA exclusions. The existing admin homepage advanced-JSON editor and authenticated upsert can carry this flag; publication still uses the existing audited deployment workflow. No legacy snapshot is automatically opted in and no publication action was performed.

Released sections remain capped at 24. Featured IDs and product CTA slugs are deduplicated and each bounded to 24; current public products and their children remain authoritative. Frozen snapshot products cannot supply price, artwork, visibility or availability.

No missing runtime authorization guard was identified for this source scope. A preservation check verified exact D blobs for previewAuthStorage, MCP _admin/_staff/_store-catalog-guard, the public catalog/client and store functions, admin/preview functions, product types, package.json, bun.lock, HANDOFF.md, and the D customer-note component/test. Fifteen files were unchanged. It separately verified exact source equality of StorefrontProductCard, normalizeProduct, fetchLiveStorefrontProduct and getProductSeo.

## Focused validation on the pinned D base

- Prerequisite boundary/product mapper run: **37/37 tests in two files**, exit 0.
- Combined initial run: **80/80 tests in seven files**, exit 0.
- Final run after checked-input adaptation: **81/81 tests in seven files**, exit 0, **11.91 seconds**, max/min workers 1.
- Strict scoped ESLint: new homepage module and five focused test files, **exit 0**.
- Four existing source files, exact-D lint comparison: **231 errors / 2 warnings at D -> 163 errors / 1 warning**, with **zero diagnostics intersecting added lines**. Existing whole-file lint debt remains; no overall source lint-green claim.
- Preservation check: **15 file comparisons, four function comparisons, two stable-patch comparisons passed**.
- Shared node_modules was linked by junction to the integration dependency installation. No install, package or lockfile change was made.

Seven final suites: 038-r10-featured-hero.test.tsx, 038-r10-homepage-public-products.test.ts, 038-r10-homepage-normalization.test.ts, 038-r10-homepage-recovery.test.tsx, 036-r224-public-storefront-ssr-policy.test.ts, omnicommerce-03-homepage-theme.test.ts and store-normalize-product.test.ts.

Run with: node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1, followed by those exact src/test paths.

Evidence lives in the shared bus under R10-RELEASE-E-*:
focused-final.log, scoped-lint.log, lint-comparison.json, preservation.json and the final diff-review/result records. The tests exercise restricted mock public database clients and the real projection, hydration, normalization, query and component boundaries; they do not query production.

## Remaining gates and recovery

The pinned D release branch contains the D evidence file under specs/038 but not the aggregate Spec038 plan.md/tasks.md. Its local Spec Kit prerequisite command therefore reports missing plan.md. The existing canonical integration Spec038 plan and task constraints guided this scoped preparation; aggregate planning files were not copied or rewritten, and no local prerequisite pass is claimed.

Independent review of the complete D-to-E range, full TypeScript/protected guard, version generation, main promotion, import/build/deployment and real browser/live acceptance remain root-owned and unverified for E. This helper performed no full guard, app build, push, deployment, production SQL or provider mutation.

No data rollback is needed. Before promotion, omit the candidate commits. If a deployed application rollback is required, the coordinator can restore the approved D application source while preserving the separately applied database state. The UI error state recovers on the next successful read or explicit retry; failed homepage payloads have zero stale time.
