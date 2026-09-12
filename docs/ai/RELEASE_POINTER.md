# ILWIR SPORTS - FINAL MAIN CONVERGENCE POINTER

## CURRENT OVERRIDE - 2026-09-12

The current source baseline remains GitHub `main` at
`b0228b4ccc8783850d535ca007089af59c9b10d4`, also reported by the Lovable project
`30f83fcd-12f5-4c50-9ee3-df47d5332543`. The current convergence candidate is the
feature branch `codex/wave0-convergence-0912`; verify its exact local tip with
`git rev-parse HEAD`. The reviewed source baseline is
`09bea37cd99b20355060a9bfddc8950b6bb4fac`; the current implementation
checkpoint is `2cc8f4c16`. Read
`docs/ai/CONVERGENCE_STATE.md`, `docs/ai/RELEASE_EVIDENCE.md`, and
`docs/ai/WORK_QUEUE.md` before using the historical checkpoint below.

The Store is not release-green. Current connector evidence reports five open
source/runtime divergences: a stale or divergent `orders.paid_at` admin signal,
public-view schema-cache/access failures, product validation failures, realtime
channel errors, and a product-status/feed-count contract mismatch. The current
source now selects `paid_at` for the Store briefing and the MCP Store reads
fail closed on incomplete reads; the W3 status/feed semantics fix is present
in the candidate, but deployed behavior is not revalidated. The fresh focused
Store/MCP/public-club gate passed 32 tests. The previous bounded boundary suite
passed 71/71 tests, and the current Store hardening suite passes 102/102 tests.
The focused MCP read-failure gate passes 11 files and 60 tests; the current
Store/MCP/UI gate passes 62 tests across 12 files with 27 skipped, and the
post-checkpoint MCP integrity/read gate passes 9 tests across 2 files.
The disposable public-catalogue proof passes for anon,
authenticated, and service_role, and the commerce migration harness passes 35
cases. Direct TypeScript and Vite/Nitro build passed. The latest full unit
project run reached 6,694 passing tests and 172 skipped across 748 passed and
19 skipped files, but one existing build-version-emitter case timed out under
suite load. Its isolated rerun passed 7/7; the full command therefore remains
non-green. The Storybook browser project could not
launch Chromium because of an ICU descriptor error. `npm run build` remains blocked before Vite by
the Windows-incompatible `bash`/`true` prebuild wrapper. No production SQL or
Lovable Publish was performed in this wave. Revalidate this
override after each source/deploy change and expire it on 2026-09-19.

Evidence: `docs/ai/CONVERGENCE_STATE.md` and `docs/ai/RELEASE_EVIDENCE.md` in
the same commit as this pointer.

### Current release pointer fields

- `CANONICAL_MAIN_SHA`: `b0228b4ccc8783850d535ca007089af59c9b10d4`
- `FEATURE_SOURCE_SHA`: `2cc8f4c16` (Store/MCP read-failure hardening plus
  fail-closed admin surfaces, verified rollback contracts, and public-catalogue
  consumer hardening for wishlist and review paths).
- `FEATURE_TIP_SHA`: verify with `git rev-parse HEAD`.
- `REMOTE_FEATURE_SHA`: verify with `git ls-remote
  <repository-url> refs/heads/codex/wave0-convergence-0912`; it must equal
  `FEATURE_TIP_SHA`.
- `LOVABLE_EXPECTED_SHA`: `UNVERIFIED` - no Lovable Publish was performed.
- `DEPLOYED_SHA`: `adf15f8289b68dc13a17b3dc0a9ae01e56f43cc4` historical only; not
  proven to be this candidate.
- SQL gates: the two new migrations below are `NOT_APPLIED` in production;
  local disposable replay passed, but no production SQL was executed or
  live schema revalidated in this checkpoint.
- `20260912090000_admin_public_schema_metadata.sql`: `NOT_APPLIED` - owner must
  apply and verify the admin-only SECURITY DEFINER RPC before MCP runtime proof.
- `20260912100000_public_catalogue_boundary_reconcile.sql`: `NOT_APPLIED` -
  owner must apply in order after the existing catalogue migrations, reload
  PostgREST, and verify anon/auth/service_role list, PDP, SEO, feeds, and embeds.
- `HITPAY_LIVE_CUTOVER_READY`: `NO` - owner/provider gate remains closed.
- `ADSENSE_READY`: `NOT_PROVEN`.
- `FCM_DEVICE_PROOF`: `NOT_PROVEN`.
- Specs 001-011: `486 / 778` checked; `292` unchecked; current convergence proof
  is not established for the full inventory. This is bookkeeping carried from
  the current inventory, not a claim that every unchecked task is stale.

### Current source-wave evidence

- Store/MCP selection: 47 files passed, 396 passed, 27 intentionally skipped.
- `node scripts/verify-commerce-migrations.mjs --release-precheck`: 35 behavior
  cases passed against the documented partial fixture; production schema and
  multi-session concurrency remain `UNVERIFIED`.
- `node scripts/verify-public-catalogue-boundary.mjs`: passed for anon,
  authenticated, and service-role view access, live-row filters, child scope,
  metadata allow-list, and raw-table denial in the disposable proof.
- `npx.cmd tsc --noEmit --pretty false -p tsconfig.json` and `git diff --check`:
  passed. `npm run typecheck` remains blocked by the Windows `bash`/`true`
  wrapper.
- Astra source review remains `REQUEST CHANGES`: the live wishlist/review
  access matrix, actual upgrade replay of both 2026-09-12 migrations, and
  owner-run role/policy evidence are open. Home/SEO child-query errors remain
  explicitly tracked as a source follow-up, not silently treated as empty
  success.

Date: 2026-09-12

The Store briefing now projects `orders.paid_at` at `44d230aec`; its focused
projection gate passes 14/14. The full unit gate then passed 6,650 tests with
172 skipped after the ESLint contract timeout was hardened at `e860515b9`. The
admin Articles list transition remains
server-owned at `107b6ef32`; its
focused 3-test gate proves the current-row readiness read and narrow status
write. The branch remains unpublished and the live `/admin/articles` proof is
open.

## Current implementation checkpoint - 2026-09-12

- `56051318d` closes the Apify importer truth fix on top of
  `30fc16c03`. The legacy dataset mapper preserves a missing source title as
  `null`, and the bulk admin action excludes title-less rows before draft
  creation. The focused importer batch passed 17 tests; live marketplace and
  persistence proof remain open.
- `30fc16c03` closes the profile hydration fix on top of
  `74f085e7a`. `XpGuidanceCard` now defers its `localStorage` dismissal read
  until after the first client render, covering the deployed `/profile` React
  418 observation. The focused gate passed 3 files and 7 tests; the full unit
  gate passed 6,644 tests with zero failures or unhandled errors. The feature
  branch is not deployed, so live re-proof remains open.
- `74f085e7a` closes the admin-shell customer-overlay fix on top of
  `1bfd04f5c`.
- `1bfd04f5c` closes the importer PR reconciliation on top of `fb7341f50`.
- `fb7341f50` closes the auth-boot and release-gate contract slice on top of
  `b3fb4c84c5607343e170a31f79875f3cab9f9e3`.
- `b3fb4c84c5607343e170a31f79875f3cab9f9e3` closes the Store hardening slice
  on top of the source-side admin schema-discovery and public-catalogue
  boundary checkpoint `189e889164729277e1e079b2e21b115e8f40bb2d`.
- Admin schema discovery uses the allow-listed `admin_list_public_schema_metadata`
  RPC after `requireAdmin`; it no longer queries PostgREST's
  `information_schema` endpoint or exposes raw backend errors.
- Public list, PDP, SEO, feed, sitemap, bundle, offer, and child-hydration paths
  use explicit public views/projections. Private importer/provenance, draft,
  archive, reservation, version, and operational fields remain outside the
  public contract. Admin/service-role raw access remains separate.
- Product SEO draft persistence is part of the visible save contract; bundle cart
  writes propagate failures; Store admin staging, schedule, analytics, offers,
  and discount-code reads fail closed on query errors.
- Evidence run locally: previous boundary Vitest 71/71 and current Store
  hardening Vitest 102/102, TypeScript pass, diff check pass, commerce
  migration harness 35/35, and the disposable public-catalogue role/row/grant
  proof pass.
- This is source and disposable-fixture evidence only. No production SQL,
  Lovable Publish, deployment, TestSprite run, HitPay live cutover, AdSense
  approval, or physical-device FCM proof is claimed.

Read this file first for the release state. Older checkpoint prose in
`AGENT_RESUME_GUIDE.md` and `HANDOFF.md` is historical and does not override
this pointer.

## Historical commerce checkpoint

The commerce checkpoint below is retained for lineage and is not a current
deployment or database proof.

## Git source of truth

- Candidate branch: `codex/commerce-kernel-convergence-0910`
- Remote feature ref: `codex/commerce-kernel-convergence`
- Reviewed feature source before this pointer: `821a1432067171baf566177a45e9c04d44fd6fd6`
- Remote feature SHA observed before this pointer: `821a1432067171baf566177a45e9c04d44fd6fd6`
- Remote main SHA observed before integration: `8bc6043f6b22ed98c66a5696a962b3d1aa5736cf`
- Canonical main SHA: verify after the fast-forward with `git rev-parse HEAD` and
  `git ls-remote origin refs/heads/main`; they must match. This file does not
  self-embed a commit hash.
- Lovable expected SHA: the final candidate SHA returned by the remote feature
  ref and then fast-forwarded to `main`; no Publish or deployment is claimed.
- Deployed SHA: `adf15f8289b68dc13a17b3dc0a9ae01e56f43cc4` (branch `edit/edt-6633feb8`), measured 2026-09-11 from `https://ilwirsports.app/version.json`. This is NOT canonical main `51660ab39`.

The reviewed implementation snapshot `2728d7453` contains the named onboarding,
admin-session, consent, membership-state, signup, mobile PDP/Home, chat,
tournament, FCM, and guest-checkout fixes. The newer commerce boundary commits
`3b070ff2b` and `c090a7d08`, realtime hub `9a3741e89`, Wave-2 `8a92d6b99`,
Wave-3 root `d8b241ee1`, and portability commit `821a14320` are all ancestors
of the candidate. The older worker tips `efabdb2c3`, `d1c7bb753`, `ba199ecd2`,
and `46c7ec8ed` are not ancestors; their named fixes are represented by the
integrated `2728d7453` snapshot and its passing regression tests. Do not
cherry-pick those older tips over the newer candidate.

## Historical SQL gate snapshot — 2026-09-10 (not reverified in this wave)

The three gates below were previously reported against a live schema. This wave
did not execute SQL or recheck the production schema; do not promote these
historical states to current proof from filenames alone.

| File | State | Evidence |
|---|---|---|
| `20260909_laneC_signed_action_consumptions_NOT_APPLIED.sql` | APPLIED (forward migration) | `signed_action_consumptions` exists with outcome columns; RLS on, no policy, `anon`/`authenticated` SELECT false, `service_role` SELECT/INSERT/UPDATE |
| `20260910_signed_action_consumption_outcomes.DRAFT.sql` | SUPERSEDED | folded into the same forward migration; do not apply separately |
| `20260909120000_join_session_no_kicked_reactivation_NOT_APPLIED.sql` | ALREADY_APPLIED / file STALE | live `join_session` contains the kicked rejection; the file predates current phone/profile, `gender_restriction` and `joins_locked` behaviour and would regress it if replayed |

Existing dated live evidence reports commerce steps 1-5 applied, step 6
undetermined, the guest-directory draft applied, the membership-history draft
not applied, and member-billing history applied.

## Runtime readiness

- HITPAY_SANDBOX_RAIL: PROVEN 2026-09-11 - deployed guest purchase, signed callback, order `2e9c4f28-40db-4910-88fd-49ba4c600d65` = paid MYR 89.00.
- HITPAY_LIVE_CUTOVER_READY: NO - live credentials/mode cutover is owner-only (runbook C1-C3).
- ADSENSE_READY: NOT_PROVEN - source/readiness checks exist; account/live proof is absent.
- FCM_DEVICE_PROOF: NOT_PROVEN - urgent-action contract tests pass; no device delivery proof.
- Production DB, PostgREST roles, two-session concurrency, Lovable Publish, and
  deployed browser/TestSprite proof: NOT_PROVEN.

## Spec bookkeeping

Canonical `tasks.md` rows at the candidate tip. Current `/spec-converge` proof
against this candidate tip was not found; older converge markers are historical.

| Spec | Checked | Total | Unchecked | OWNER_GATED rows | Explicit stale/superseded rows |
|---|---:|---:|---:|---:|---:|
| 001 | 143 | 156 | 13 | 9 | 2 |
| 002 | 12 | 18 | 6 | 3 | 0 |
| 003 | 35 | 37 | 2 | 2 | 0 |
| 004 | 109 | 206 | 97 | 12 | 1 |
| 005 | 32 | 35 | 3 | 3 | 0 |
| 006 | 56 | 120 | 64 | 0 | 3 |
| 007 | 10 | 88 | 78 | 3 | 0 |
| 008 | 25 | 25 | 0 | 0 | 1 |
| 009 | 28 | 40 | 12 | 1 | 1 |
| 010 | 17 | 18 | 1 | 1 | 0 |
| 011 | 19 | 35 | 16 | 1 | 0 |
| **Total** | **486** | **778** | **292** | **35** | **8** |

## Verification boundary

The current candidate's focused contracts passed 32 tests using the repository
configuration. The normal unit project is not green yet (6,617 passed, 25 failed,
172 skipped, 19 unhandled across 754 files), and the Storybook browser project is blocked by the
host Chromium/ICU failure. No production SQL, provider request, Lovable Publish,
or TestSprite run was performed in this checkpoint.
