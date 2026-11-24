# R10 featured hero repair evidence

## Scope and ownership

- Branch: `fix/omnicommerce-r10-featured-hero`.
- Worktree: `D:/app/ilwir-omni-agent05-r10-front`.
- Base: `f6e3ae3408dd45c5684ff0d18f8a35b8d82bf7d1`.
- Root-approved scope: `Storefront.tsx`, `useStorefrontData.ts`, `store-public.functions.ts:getLiveStorefrontContent`, direct tests and this unique evidence. Shared requirements, tasks, STATE and HANDOFF remain with integration owner. All 778 existing obligations remain open at their recorded status.
- Addresses the two storefront P2 findings from `R9-corrected-independent-review.md`: authored featured hero fields were discarded by `section={null}`; a valid featured product outside the latest-40 grid could disappear.

## Implementation

The renderer now carries the released section into `HeroBanner`, retaining authored title, description, desktop/mobile artwork, alignment and CTA. Current public product details supply missing fields and the price. An unavailable explicitly selected product does not render a revived snapshot hero. An unavailable authored product CTA does not silently point to a different selected product.

`getLiveStorefrontContent` projects released, eligible theme sections first, then resolves their featured IDs and product CTA slugs with `getPublicStoreClient`, `readPublicProductRows`, and `hydratePublicProductChildren`. Reads use the existing explicit public view columns and eligibility filters. There is no new raw/private product read and no snapshot product fallback. The released section cap bounds each ID/slug set to 24, with deduplication before hydrating at most 48 products. These references travel as `section_products`, normalized to `sectionProducts`; the catalog grid stays unchanged. The existing route loader and browser query share that normalization, preserving SSR delivery. No SQL or schema change is required.

## Completed validation

- Spec Kit prerequisites selected `specs/038-omnicommerce` with `-RequireTasks -IncludeTasks`; returned the correct feature directory and tasks file. Read the actual architecture and Spec Kit instructions; no full slash-command execution is claimed.
- Before implementation, the new hero UI suite failed 5 of 6 tests (the existing unavailable-product protection passed), exit 1.
- Before the server change, the new public-boundary suite failed 5 of 6 tests, exit 1.
- After implementation, focused Vitest completed **5 files, 50 tests passed, exit 0**, duration 9.41 seconds. Command used `--project unit --maxWorkers=1 --minWorkers=1 --reporter=dot` and the existing happy-dom configuration.
- Suites: `038-r10-featured-hero.test.tsx`, `038-r10-homepage-public-products.test.ts`, `038-r10-homepage-normalization.test.ts`, `omnicommerce-03-homepage-theme.test.ts`, `store-normalize-product.test.ts`.
- Boundary tests exercise the real public projection/hydration helpers against restricted mock clients, including explicit columns, selected IDs/slugs, bounds, deduplication, public children, QA exclusions, draft/future/invalid sections, absent public products and read failures. No database mutation or provider call occurred.
- Initial `git diff --check` passed. A03 incoming range `782bb027a..5352076bc8423b5392e45cb4274f70a7d54c309f` had no changes in the three owned source files.

## Verification limits and handoff

The shared Windows machine then reported `Thread failed to start`; root paused all new runtime commands. The last completed 50-test run preceded test formatting/type cleanup and the addition of explicit public result types through Supabase `.returns<ReferencedPublicProduct[]>()` plus its identity test mock. These final changes have **not** been rerun. The first all-six-file ESLint run failed; a source baseline comparison found **232 pre-existing errors and one warning** across the three source files, versus 250 errors and one warning at the intermediate revision. Added-line reports were formatting only. Some added fragments were formatted afterward and the three new tests were formatted successfully; no final lint-green claim is made. Baseline/result logs remain under `.qa/r10-featured-hero/` in the worktree.

The normal diff-review script accepts `--base <ref>` and includes staged/new source once staged. It has not yet been run because of the resource pause. Root should run `node scripts/review-diff.cjs --base f6e3ae3408dd45c5684ff0d18f8a35b8d82bf7d1`, rerun the five focused suites after recovery, and obtain independent review. Full TypeScript, local build, merge, push, deployment, browser QA and live acceptance were not performed in this lane. This package is implementation evidence, not production acceptance or blanket requirement completion.
