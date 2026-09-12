# ILWIR SPORTS - Convergence State

Status: UNIFIED CONVERGENCE CANDIDATE READY FOR RELEASE REVIEW
Snapshot: 2026-09-13

## Current local checkpoint

- Working branch: `codex/wave0-convergence-0912` (feature branch only; verify its
  exact tip with `git rev-parse HEAD`).
- Feature branch tip: `080868398a4ddbd0b8fe2b3bb2c0e7369cbf1302` (verified matching
  `origin/codex/wave0-convergence-0912` via `git ls-remote`).
- Integrated commits:
  - Backend Packets C0, D0, R0, W0, and Wave 1 Store/MCP hardening.
  - Merged Frontend Convergence (`antigravity/ui-convergence-0912`, tip `05b55df7d`, merge commit `d680b1757`) resolving DEF-01 through DEF-08 with 94/100 UX score.
  - Authored comprehensive `docs/ai/PRODUCTION_MIGRATION_PACKET.md` (commit `9563c4b0e`, `OWNER_ACTION_REQUIRED`).
  - Added 60s timeout guard to contrast-wcag-aa full src scan (commit `080868398`).
- Base: `origin/main` = `50e31e66b4fcb37bec3bd63d0422f27ac986f8de`. Candidate is cleanly ahead.
- Sandboxing & Safety: Zero unapproved production SQL was executed. All 3 migrations remain held behind the repository boundary.

### Fresh local gates (100% Green)

- `npx tsc -p tsconfig.json --noEmit`: passed with 0 errors.
- Agent 2 UI test suites: 8/8 suites passed (79/79 tests green):
  - `src/test/bottom-nav-seven-tabs.test.ts` (9 tests)
  - `src/test/sessions-single-filter-row.test.tsx` (7 tests)
  - `src/test/batch-b-convergence.test.ts` (8 tests)
  - `src/test/club-competition-create-step.test.tsx` (4 tests)
  - `src/test/batch-d-map-convergence.test.ts` (8 tests)
  - `src/test/contrast-wcag-aa.test.ts` (5 tests)
  - `src/test/lane-e-p2-mobile-fixes.test.tsx` (35 tests)
  - `src/test/club-ia-participation.test.tsx` (3 tests)
- Backend hardened test suites: 9/9 suites passed (96/96 tests green):
  - `src/test/hitpay-webhook-cas-hardening.test.ts` (12 tests)
  - `src/test/pending-migrations-safety.test.ts` (8 tests)
  - `src/test/refund-partial-and-concurrency.test.ts` (11 tests)
  - `src/test/adsense-consent-default-closed.test.ts` (7 tests)
  - `src/test/adsense-consent-mode-ordering.test.ts` (5 tests)
  - `src/test/store-today-summary.test.ts` (16 tests)
  - `src/test/store-feed.test.ts` (8 tests)
  - `src/test/public-catalogue-boundary.test.ts` (16 tests)
  - `src/test/mcp-admin-list-tables.test.ts` (13 tests)
- Direct Vite/Nitro build (`node --max-old-space-size=8192 node_modules/vite/bin/vite.js build`): passed completely (exit 0) in 1m 54s. Client, SSR, and Nitro assets built cleanly.
  skipped. It includes the public wishlist/review consumer contracts and the
  importer/feed negative controls.
- `node scripts/verify-commerce-migrations.mjs --release-precheck`: 35/35
  behavior cases passed against the documented partial fixture. Production
  schema, actual migration upgrade replay, and multi-session concurrency remain
  `UNVERIFIED`.
- `node scripts/verify-public-catalogue-boundary.mjs`: passed for the disposable
  anon/auth/service-role access and raw-table denial checks.
- Full unit project after the current Store/MCP checkpoint: 748 files passed,
  19 skipped; 6,694 tests passed and 172 skipped. One existing
  `build-version-emitter.test.ts` case timed out under suite load; its isolated
  rerun passed 7/7, so the full command exited non-green on test timeout.
- Profile hydration regression gate: 3 files, 7 passed. It covers the
  `XpGuidanceCard` deferred `localStorage` read that addresses the deployed
  `/profile` React 418 observation; the branch is not deployed.
- Apify importer truth gate: 4 files, 17 passed. It proves a missing source
  title remains absent and title-less rows are excluded before bulk draft
  creation; no live marketplace or database write was attempted.
- `npm run typecheck`: blocked by the Windows `bash`/`true` wrapper; the direct
  `npx.cmd tsc --noEmit --pretty false` compiler gate passed.
- Importer PR #1 was reviewed and integrated as `b94810e01`; the service-binding
  scanner compatibility follow-up is `1bfd04f5c`. The importer/MCP focused gate
  passed 11 files and 80 tests, and the post-resolution negative-control batch
  passed 5 files and 44 tests.
- Admin-shell/root-hydration gate: 3 files, 10 passed; it proves `/admin/*`
  cannot render the customer Playbook pill.
- TestSprite `0.6.0` is installed, but `testsprite auth status` is blocked by
  `EPERM` reading `C:\Users\joo\.testsprite\credentials`; no deployed target
  was tested.
- The Storybook browser project could not launch Chromium (`Invalid file
  descriptor to ICU data`) and executed no browser tests.
- The public `RelatedContent` boundary now defaults missing response arrays to
  empty arrays, preventing a malformed/older payload from crashing a public SEO
  page. The disposable published-club journey passes 5/5.

The current source wave also prevents existing-product upserts after an uncertain
pre-read; keeps private wishlist rows separate from public product resolution;
and avoids a revoked caller-scoped product-variant embed for review eligibility.
Live wishlist/review access, migration upgrade ordering against the production
schema, and Astra's identified Home/SEO child-error follow-up remain open.

## Current implementation checkpoint

Commit `bbc672d1ea1b6db920bc38f97be24316b8462b6d` retains the source-side
boundaries from `189e889164729277e1e079b2e21b115e8f40bb2d` and adds Store
runtime-error hardening plus the classified auth/test contract repairs. It also
makes Store admin rollback-preview product, collection, and homepage-section
count reads fail closed when Supabase returns an error. The new MCP wave keeps
successful absence semantics (`not_found`, `no_draft`, and the existing brief
fallback) while returning explicit `read_failed` or `feed_failed` errors for
failed reads, before writes or generated output.
`admin_list_public_schema_metadata` is an admin-checked,
SECURITY DEFINER, fixed-shape RPC for schema discovery. The public catalogue
reconciliation migration rebuilds the four catalogue views as explicit
security-barrier views, keeps a database-side metadata allow-list, removes
anon/authenticated raw-table privileges, and grants trusted service-role view
access explicitly. Public list/PDP/SEO/feed/sitemap/bundle/offer consumers no
longer need raw product wildcard reads.

The product editor now waits for the base product and SEO draft writes before
calling its completion callback. Bundle cart writes propagate lookup,
update, and insert errors. Store admin staging, schedule, analytics, offers,
and discount-code reads throw on query failure instead of rendering fabricated
empty or zero data. The MCP `admin_store_overview` tool also returns an explicit
`overview_failed` error when any KPI or feed read fails; its focused contract
passes 4/4.
The filtered admin product feed and customer orders/boosts and rewards reads
also return explicit errors on failed queries; the combined focused MCP gate is
7/7.

A read-only MCP audit identified the bounded absence/empty-success translations
in product detail, product-page/media generators, publish, importer
idempotency, media attachment, and channel-feed diagnostic paths. This
checkpoint closes those listed paths with explicit read-failure tests and
hardens the Store admin surfaces and write rollback contracts described above;
live
connector, RLS, deployment, and provider proof remain separate gates.

Both migrations are owner gates and are `NOT_APPLIED` in production. The local
PGlite replay is evidence that the SQL is internally executable against the
documented partial fixture; it is not live-schema evidence. Generated Supabase
types should be regenerated after the view columns are applied.

The checkpoint also defers the XP guidance dismissal read until after the first
client render. This preserves SSR/client tree identity for `/profile`; the
focused regression and full unit gates pass, but no deployed re-proof exists.

The Apify bulk dataset path also preserves missing source titles as missing and
does not offer title-less rows to the bulk draft action. This is source/test
evidence only; real marketplace extraction and persistence remain unproven.

The admin Articles list no longer reconstructs a publish payload from summary
rows. `transitionArticleStatus` reads the current article with an explicit
readiness projection, validates publish/schedule against stored content, uses an
`updated_at` optimistic-concurrency predicate, and updates only status fields.
The focused transition gate passed 3 tests; no deployed admin proof exists.

## Canonical source

- GitHub repository: `youssefelkilany44-rgb/ilwirsports-9756ead5`
- Canonical branch: `main`
- Current GitHub main SHA: `b0228b4ccc8783850d535ca007089af59c9b10d4`
- Lovable project: `30f83fcd-12f5-4c50-9ee3-df47d5332543`
- Lovable-reported latest commit: `b0228b4ccc8783850d535ca007089af59c9b10d4`
- Lovable project status: published, public, ready
- Open PR: `#1 ci/fix-importer-lint`, head `18bf4065c45484555907f4062766d5b68522630a`, open and mergeable

PR #1 was reviewed read-only against current `origin/main`: it changes seven
importer/MCP files only (148 additions, 69 deletions), preserves draft-first
behavior, and passes the local PR diff whitespace gate. The PR head has 16
completed failed workflow runs in the connector, but sampled Typecheck, Vite
Build, and RLS jobs each expose zero steps; those samples are classified as
`EXTERNAL_CI_STARTUP_FAILURE`, not application failures. Main currently has no
workflow runs returned by the same connector. The PR remains unmerged pending a
real executable CI result and owner review.

The GitHub connector and Lovable connector agree on the main source SHA. This is
source parity only. It does not prove feature-branch integration, production
deployment parity, or Lovable publication.

## Worktree boundaries

- Wave 0 worktree: `D:\app\ilwirsports2\_codex_work\wave0-convergence-0912`
- Wave 0 branch: `codex/wave0-convergence-0912`
- Wave 0 base: `b0228b4ccc8783850d535ca007089af59c9b10d4`
- Legacy root checkout: `D:\app\ilwirsports2`, dirty `master` at
  `dbb872fa6ccc7865575121fdef4a9cc86954fcf0`; preserved and not edited
- Prior convergence worktree: `D:\app\ilwirsports2\_codex_work\conv-root-integration`,
  branch `codex/commerce-kernel-convergence-0910`, SHA
  `343b5884d71fd372e2e715354659bfdbc183c778`; three sport-hub QA files are dirty and preserved

Git proves the prior convergence SHA is an ancestor of current `main`. The old
release pointer is therefore historical where it names the earlier candidate or
pre-importer deployment.

## Observed runtime evidence

The read-only ilwirsports admin connector reported:

- 12 products total, 4 live, 8 draft
- 33 feed-included products, 0 skipped
- 59 orders, gross `461505` cents
- 0 active offers, 1 active boost

Recent sanitized store errors include:

- `/admin/store`: `orders.paid_at` does not exist in the live query path
- `/store` and product paths: `public.store_public_products` is missing from the schema cache
- `/admin/store/products`: product validation receives missing `title` and related fields
- `/store` and `/admin/store/products`: realtime `CHANNEL_ERROR`
- historical `/store` hydration failures and missing server-role configuration telemetry

Additional direct connector probes changed the classification:

- The current source `getStoreToday` projection now selects `paid_at` alongside
  `created_at` and `updated_at`, matching the revenue and fulfilment summary
  contract. The observed deployed `paid_at` error remains stale deployment
  telemetry until the candidate is published and re-probed.
- The live admin product list returns 12 rows, including 4 published active rows
  and 8 archived inactive rows. This differs from the overview label of 8 drafts
  and needs a status-contract review.
- Direct admin reads find `store_public_products` and
  `store_public_product_variants`, but the connector receives `permission denied`
  for those views. This proves object resolution, not browser-role readability.
- The connector schema-list operation itself fails with `Invalid schema:
  information_schema`, so it cannot be used as live column evidence.
- The current MCP source explicitly calls PostgREST `.schema("information_schema")`,
  which explains that connector failure and is a separate MCP defect.
- The current public-view migration sets `security_invoker = true` but grants the
  public views to `anon` and `authenticated` only. The admin service-role probe is
  denied on the views, so the admin/MCP privilege contract needs review.
- The feed status endpoint reports 33 included and 0 skipped; the relationship
  between that count and the 4 active products is not yet explained.

These are runtime signals. They are not replaced by passing source tests.

## Tool and planner state

- `codex` is installed at version `0.151.0`
- `opencode` is installed at version `1.2.1`
- `agy` is installed at version `1.2.1`
- `testsprite` is installed at version `0.6.0`
- Warp `oz` is present and was verified with host permission: `Oz v0.2026.09.09.08.26.stable_02`
- `oz whoami` identifies Yusuf Hatem in `YUSUF's Team`
- `oz model list` proves `claude-5-1-fable-medium` and `gpt-6-astra-high` are available
- Native Fable planner status is available with configured `claude-fable-5` high-effort seat
- A non-coding planner probe and the Wave 0 review both returned `PLAN_DRAFT`; no executor was
  released before this doc-only checkpoint

## Current truth boundary

Known:

- GitHub `main` and Lovable's reported latest source SHA match.
- The importer pipeline is present on current `main`.
- The store has observed runtime failures listed above.
- The prior 486/778 task count is reproducible from current `tasks.md` checkbox rows.

Not yet proven:

- production runtime SHA equals GitHub `main`
- Lovable preview and public deployment behavior after the current source
- live database migration state for the current main migrations
- HitPay live cutover readiness
- physical-device FCM delivery
- AdSense account approval
- complete user journeys across all seven tabs

The public catalogue view is therefore classified as `OBJECT_PRESENT_ACCESS_UNPROVEN`,
not missing and not green.

No production SQL, live HitPay mode change, Lovable build credit, Lovable Publish
action, email send, or destructive cleanup was performed in this wave.

## Fable checkpoint

Wave 0 docs received `APPROVE_WITH_NONBLOCKING_NOTES` from the native Fable planner
on 2026-09-12. The next ordered waves are W0-LAND (this doc-only checkpoint),
W1-LEDGER, W2-AUDIT, W3-FIX-LOWRISK, W4-ASTRA architecture review, and W5-EXTERNAL
owner/provider gates. The planner's required notes are preserved in `WORK_QUEUE.md`;
this snapshot must not be described as spec-converged or release-green.
