# R10-HERO-01: recoverable released-homepage failures

## Identity and authority

- Worktree: D:/app/ilwir-omni-agent05-r10-front
- Branch: fix/omnicommerce-r10-featured-hero
- Follow-up base: e9dafdb79840280ea678174f2b8752d0f6fc6012; original authored-hero history retained.
- Scope: the four public storefront source files, four direct R10 test files, the affected R224 SSR policy test, and this evidence.
- Parent delegated sole frontend ownership after the original helper ended. Unique bus ownership: R10-HERO-FIX-OWNERSHIP.json.
- Independent finding addressed: R10-featured-hero-independent-review.md, R10-HERO-01 (P2). A new exact-SHA independent review remains with the coordinator.

## Behavior

The server returns a typed, safe `content_error` when released homepage content is unavailable. It never returns database messages or substitutes frozen snapshot products. The shared browser/SSR normalizer carries this as `contentError`, alongside the independent public catalog.

| Failure stage | Evidence that is unavailable | Preserved content |
| --- | --- | --- |
| deployment | Active deployment metadata read failed | Independently successful public catalog |
| version | Active version read failed, disappeared, or has no usable snapshot object | Independently successful public catalog |
| references | Public referenced-product or child read failed | Independently successful public catalog and already projected released sections |
| transport | Homepage request rejected or returned an invalid payload | Independently successful public catalog |

A successful no-deployment or zero-public-product result remains successful. Existing eligible-section projection, exact public-view columns, QA exclusions, caps of 24 section ID references and 24 slug references, and deduplication remain authoritative.

`fetchLiveStorefrontHome` is used by the live browser query and the SSR route loader. Catalog failures retain the existing rejecting catalog-error path. Homepage failures retain the usable catalog and a safe error stage. Failed homepage data has zero stale time, so an SSR error seed retries immediately on mount; healthy data retains its one-minute freshness policy.

The page presents a visible alert and keyboard-accessible retry button, with disabled/busy feedback while fetching. Known released text/countdown and nonproduct hero content may remain visible. Product-dependent heroes are withheld while references are unavailable, even when the grid happens to contain a matching product. A default replacement hero is withheld while homepage content is loading, failed, or unknown. A genuinely successful empty homepage keeps the existing default public-product hero.

The existing `storefront_load_error` event receives only the safe code and stage for content failures. `storefront_loaded`, `store_view`, and the list-view success event wait for healthy content. Successful retry clears the alert and restores the authored hero and success events.

## Completed focused validation

- Spec Kit prerequisite command returned this worktree's specs/038-omnicommerce and tasks.md. No shared requirement/task/state ledger was edited.
- Corrected regression tests were run against the unchanged e9d source before the fix: **9 failed, 13 passed, exit 1**. The successful-empty negative control passed. Log: R10-HERO-FIX-red.log.
- Initial green run: **79/79 tests in 7 files, exit 0**, 12.42 seconds.
- Final run after source/test formatting and safe error-event cleanup: **79/79 tests in 7 files, exit 0**, 11.80 seconds. Log: R10-HERO-FIX-focused-final.log.
- Four direct R10 test files pass scoped ESLint, exit 0. Log: R10-HERO-FIX-tests-lint.log.
- Exact-base ESLint comparison across the four source files: baseline **238 errors / 2 warnings**; final **208 errors / 1 warning**, with **zero diagnostics intersecting added lines**. Overall source ESLint remains red due to existing debt; no whole-source lint-green claim. Comparison: R10-HERO-FIX-lint-comparison.json.
- No production queries were executed. Tests use restricted mock database clients and mocked server-function transports while exercising the actual public projection/hydration helpers, shared fetch/normalization, React Query hook, and storefront component.

Seven focused suites:

1. src/test/038-r10-featured-hero.test.tsx
2. src/test/038-r10-homepage-public-products.test.ts
3. src/test/038-r10-homepage-normalization.test.ts
4. src/test/038-r10-homepage-recovery.test.tsx
5. src/test/036-r224-public-storefront-ssr-policy.test.ts
6. src/test/omnicommerce-03-homepage-theme.test.ts
7. src/test/store-normalize-product.test.ts

Runner: `node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1` followed by those exact seven paths.

The new real-hook tests exercise browser transport failure, healthy catalog retention, pending retry feedback, recovery, safe analytics, and a serialized SSR reference failure that refetches immediately. Server tests separately fail the parent products view, images, variants, packages, deployment, and version reads. Missing active-version data is distinguished from no deployment. Existing authored-copy/artwork/CTA/public-reference tests remain passing.

## Recovery and remaining release gates

No SQL, migration, data repair, new credentials, new telemetry write, generated file change, or network mutation is required. The next successful read or explicit retry repairs the partial state. There is no special cache purge for an error payload because its stale time is zero.

Before integration, the coordinator can omit this follow-up commit without rewriting the original authored-hero commit. After integration, a normal revert of the follow-up changes only this correction; it would restore the documented false-empty behavior, so should be coordinated with the finding rather than treated as a healthy release.

Full TypeScript, full guard, app build, independent review of this follow-up, main push, deployment, real browser/SSR rendering, and live acceptance remain separate gates. The coordinator owns aggregate records and promotion. This package is local source/test evidence only.
