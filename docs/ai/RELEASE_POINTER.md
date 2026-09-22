# ILWIR SPORTS - FINAL MAIN CONVERGENCE POINTER

## 2026-09-22 - Join-session live-state reconciliation required

- `SOURCE`: `20260915100000_join_session_current_gender_and_kicked_guard.sql`
  reads `sessions.gender`, rejects kicked reactivation, and has focused source
  coverage. The guarded left-to-rejoin successor is
  `20260915120000_join_session_guarded_rejoin.sql`.
- `LIVE_STATE`: **UNVERIFIED**. Earlier 2026-09-15 read-only evidence records a
  function that still referenced `gender_restriction`; a later handoff records
  that exact defect as fixed live. This checkpoint did not query the database,
  so neither historical statement is current proof.
- `OWNER PROBE BEFORE ANY SQL`: run the following read-only query in the
  approved database console. Apply no migration merely because a filename is
  present.

```sql
SELECT
  EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sessions'
      AND column_name = 'gender'
  ) AS sessions_has_gender,
  position(
    'gender_restriction'
    IN pg_get_functiondef('public.join_session(uuid)'::regprocedure)
  ) = 0 AS join_uses_current_column,
  position(
    'You were removed from this session'
    IN pg_get_functiondef('public.join_session(uuid)'::regprocedure)
  ) > 0 AS join_rejects_kicked_reactivation,
  has_function_privilege(
    'authenticated', 'public.join_session(uuid)', 'EXECUTE'
  ) AS authenticated_can_join;
```

- `DECISION`: only a result with all four booleans true closes this specific
  join gate. Otherwise follow the existing owner migration packet and run its
  postchecks; do not replay the stale 20260909 draft.

## 2026-09-15 - current read-only convergence checkpoint

- `LOCAL_HEAD`: `9a0b3bf67d113b56ff3abfa3b92d3366d08af905`
- `REMOTE_FEATURE_SHA`: `9a0b3bf67d113b56ff3abfa3b92d3366d08af905` (direct `git ls-remote` verification)
- `ORIGIN_MAIN`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`; untouched.
- `LIVE_COUNTS`: products `12`, active products `4`, variants `45`, orders `59`, paid orders `9`, memberships `6`, billing intents `46`.
- `LIVE_JOIN_SESSION`: `sessions.gender` exists and `sessions.gender_restriction` does not; the live function still references the retired column. This remains an owner-gated production P0.
- `LIVE_PRIVILEGES`: `create_notification` is service-role-only; authenticated `restock_order_items` execution remains until its migration is applied.
- `LIVE_MIGRATION_HISTORY`: zero rows for `20260914040000`, `20260914090000`, `20260914163500`, `20260914200000`, `20260914210000`, and `20260915100000`.
- `FOCUSED_CURRENT`: 7 source regression files / 81 tests passed; admin article publish gate 1 file / 3 tests passed.
- `ADMIN_STORE_SOURCE_AUDIT`: listed controls have handlers, mutations, or route links in source. Deployed runtime behavior is not certified here.
- `OWNER_BOUNDARY`: no production SQL, Lovable publish, or main integration.
- `NOT_PROVEN`: deployed browser/TestSprite, fresh sandbox checkout settlement, HitPay live cutover, and FCM device delivery.

## 2026-09-15 - latest club/chat source checkpoint

- `SOURCE_FIX_SHA`: `4fa3f9661bf00ada0cbbeb87cd9500db2feb0072`
- `REMOTE_FEATURE_CODE_SHA`: `4fa3f9661bf00ada0cbbeb87cd9500db2feb0072`
  (direct `git ls-remote` verification on `codex/commerce-kernel-convergence`)
- `FOCUSED_TESTS`: `85/85` club/chat/section tests passed
- `TYPECHECK`: PASS
- `NOT_PROVEN`: owner-gated club-chat migration, deployed room reachability,
  and live PostgREST/RLS behavior

## 2026-09-15 - latest feature code checkpoint

- `CURRENT_CANDIDATE_SHA`: `6552972142ec3b257064039a37475b73fac8ec87`
- `SOURCE_CODE_CHECKPOINT_SHA`: `5ba6963e170bdcd28bda8544c1d5387fa328ef1e`
- `REMOTE_FEATURE_CODE_SHA`: `6552972142ec3b257064039a37475b73fac8ec87`
  (verified with `git ls-remote` for `codex/commerce-kernel-convergence`)
- `DID`: `BottomNav` now rebinds the bottom-nav height measurement when PDP
  visibility changes and clears the shared token while `/product/*` is active.
  This prevents stale or missing offset state for PDP sticky purchase actions.
- `EVIDENCE`: focused layout/mobile tests `54/54`; direct TypeScript PASS;
  `git diff --check` PASS; 8 GB Vite/Nitro production build PASS.
- `STATUS`: feature branch checkpoint only; main was not changed, Lovable was
  not published, and production SQL was not applied.
- `NOT_PROVEN`: host browser rendering (Chromium ICU failure), deployed
  TestSprite (credential `EPERM`, no deployed target), live RLS/PostgREST,
  HitPay settlement, and FCM device delivery. Local `/store` remains limited
  by the missing local `SUPABASE_SERVICE_ROLE_KEY`.

## 2026-09-15 - fresh Lovable runtime recheck

- `ORIGIN_MAIN`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`.
- `REMOTE_FEATURE_SHA`: `6552972142ec3b257064039a37475b73fac8ec87` (direct
  `git ls-remote` verification).
- `LIVE_MIGRATIONS`: no history rows for `20260914040000`, `20260914090000`,
  `20260914163500`, `20260914200000`, `20260914210000`, or `20260915100000`.
- `LIVE_JOIN_SESSION`: still references absent `sessions.gender_restriction`;
  current live schema has `sessions.gender`, so the owner migration remains
  required and unapplied.
- `LIVE_PRIVILEGES`: authenticated `EXECUTE` on `restock_order_items` remains
  present; `create_notification` remains service-role-only.
- `LIVE_COUNTS`: products `12`, active `4`, variants `45`, orders `59`,
  sandbox-paid `9`, memberships `6`, billing intents `46`.
- `FOCUSED_PACKET`: 19 files, 193/193 tests passed.
- `FULL_UNIT`: 788 files passed, 19 skipped; 7,038 tests passed, 172
  skipped; exit 0. The skipped set is the existing Docker/HitPay server-proof
  coverage.
- `TSC`: `npx.cmd tsc --noEmit --pretty false -p tsconfig.json` exit 0.
- `BUILD`: `npm.cmd run build` passed through Vite client/SSR and Nitro
  Cloudflare generation with the repository's 8 GB heap. Warnings were the
  existing bundle-size, client-directive, and PWA glob notices.
- `NOT_PROVEN`: owner SQL/postchecks, seeded promo/welcome checkout runtime,
  deployed browser/TestSprite journeys, HitPay settlement beyond existing
  sandbox rows, and FCM device delivery.

## 2026-09-15 MCP boundary reconciliation

- `FEATURE_TIP_SHA`: `fae3748b3a22ed7748ef5be676591a0a01a0e8db`
- `REMOTE_FEATURE_SHA`: `fae3748b3a22ed7748ef5be676591a0a01a0e8db` (verified with `git ls-remote`)
- MCP source gate: 65 non-helper tools are registered; the three marketplace
  importer tools are now represented in the inventory; the read-only audit has
  an explicit getter-RPC allow-list and an unauthorized-RPC negative control.
- Evidence: four focused suites, 20/20 tests; `git diff --check` passed.
- Boundary: this is source/documentation proof only. It does not prove live MCP
  provider behavior, deployed admin/store journeys, or owner-gated SQL.
- Spec 006 S-C11f is source-complete: club action-tier group names resolve
  through the locale dictionaries and the focused club/i18n gate passes 11/11.

## LIVE DATABASE RECHECK - 2026-09-15

Read-only Lovable database project `30f83fcd-12f5-4c50-9ee3-df47d5332543`
was re-queried during this checkpoint. The exact migration-history query
returned **zero rows** for all of these IDs, so each is `NOT_APPLIED`:

| Migration | Live state | Direct evidence |
|---|---|---|
| `20260914040000_restock_rpc_least_privilege.sql` | `NOT_APPLIED` | `authenticated` still has EXECUTE on `restock_order_items(uuid)`; `service_role` also has it |
| `20260914090000_attendance_verified_xp.DRAFT.sql` | `NOT_APPLIED` | no history row; live XP trigger still awards on `status='attended'` without `attended_at` |
| `20260914163500_flex_match_attendance_participation_check.sql` | `NOT_APPLIED / EFFECT UNVERIFIED` | no history row; no real match fixture was available to distinguish the policy |
| `20260914200000_sessions_qr_token_column_revoke.sql` | `NOT_APPLIED` | `anon_qr_select=true` and `authenticated_qr_select=true` |
| `20260914210000_attended_at_server_stamp_boundary.sql` | `NOT_APPLIED` | live guard is the pre-boundary version; no authorized-stamper functions exist |
| `20260915100000_join_session_current_gender_and_kicked_guard.sql` | `NOT_APPLIED` | live `join_session` still reads retired `gender_restriction` |

Live schema confirms `sessions.gender` exists, `sessions.gender_restriction`
does not, and observed session values are `any` and `male`. This is a live
P0 join break, not a source-only suspicion. No SQL was executed.

### Owner SQL order (do not execute from this worktree)

1. Review/apply `20260914040000_restock_rpc_least_privilege.sql`; postcheck
   authenticated EXECUTE is false and service-role EXECUTE remains true.
2. Deliberately review/apply
   `supabase/drafts/pending-owner-review/20260914090000_attendance_verified_xp.DRAFT.sql`;
   it must precede the attendance trust boundary.
3. Apply `20260914200000_sessions_qr_token_column_revoke.sql`; postcheck both
   client roles cannot select `qr_token`, while the authorized accessor works.
4. Apply the revised `20260914210000_attended_at_server_stamp_boundary.sql`;
   postcheck raw host writes fail, QR stampers work, and host-attested rows can
   later upgrade only through QR proof.
5. Apply `20260915100000_join_session_current_gender_and_kicked_guard.sql`;
   postcheck the live function no longer references `gender_restriction` and
   run the join matrix.

`20260914163500_flex_match_attendance_participation_check.sql` is not in this
order because its live application/effect remains unverified. The superseded
join draft and forbidden team-identity migration remain excluded.

## CURRENT SOURCE TRUTH - 2026-09-15

- `CANONICAL_MAIN_SHA`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640` (fetched and
  verified from `origin/main`; not yet changed by this run).
- `FEATURE_TIP_SHA`: `fae3748b3a22ed7748ef5be676591a0a01a0e8db` local release tip in isolated worktree
  `ilwir-final-0915`; source code checkpoint remains
  `44afcde1a81a1c8853d3a2e4feb47e69b19a6d4f`.
- `RELEASE_BUILD_CHECKPOINT_SHA`: `550e20033`; production Vite/Nitro build
  passed and its tracked QA/version artifacts are committed.
- `SOURCE_CODE_CHECKPOINT_SHA`: `44afcde1a81a1c8853d3a2e4feb47e69b19a6d4f`;
  the Session-4 migration now preserves a later QR upgrade from host-attested
  status, with a focused regression test.
- `REMOTE_FEATURE_SHA`: `fae3748b3a22ed7748ef5be676591a0a01a0e8db` was pushed
  to `codex/commerce-kernel-convergence` and verified with `git ls-remote`.
- `STATUS`: source-integrated candidate; feature push verified; not deployed;
  not Lovable-published; production SQL owner-gated.
- `FOCUSED_EVIDENCE`: join/session notification/realtime packet 22/22; the
  bounded release wave passed 52 suites with 541 passed / 1 skipped; refund
  packet 36/36; rating-history transition packet 11/11; restock reconciliation
  plus privilege packet 41/41; session join notification packet 31/31; full
  unit project 7,037 passed / 172 skipped across 788 passed / 19 skipped files;
  direct TypeScript, the repository `npm.cmd run build` wrapper, 8 GB production
  build, and diff check passed after the Node-native prebuild fix.
- `RATING_HISTORY`: source-fixed; full history is Pro/Elite-only after resolved
  membership, Free/visitor receives only a bounded public event count, and an
  unresolved authenticated tier is neither treated as Free nor given history.
- `RESTOCK_RECONCILIATION`: source-fixed; privileged RPC rejection, including a
  resolved Supabase `{ error }`, becomes an audited actionable error instead of
  false success. Live persistence and retry remain unproven.
- `SESSION_JOIN_NOTIFICATIONS`: source-fixed; committed joined/waitlisted
  outcomes use `enqueue_notification` through `enqueueNotification` with
  status-specific dedupe keys, preference/quiet-hour handling, and best-effort
  FCM fanout. Device delivery is not proven here.
- `HITPAY_READINESS`: source-fixed; boot and sandbox presence probes now use
  mode-specific sandbox/live bindings with the shared legacy fallback. They
  expose booleans and mode only; provider connectivity and payment settlement
  remain runtime evidence gaps.
- `CLUB_HERO_BACK_CONTROL`: source-fixed; the banner control is positioned at
  the safe-area-aware inline-start edge with contrast treatment and retains
  the shared 44px hit target. Rendered browser proof remains unavailable here.
- `DB_MIGRATIONS_APPLIED`: none by this run. The join repair migration is
  authored and requires owner application plus live postchecks.
- `HITPAY_LIVE_CUTOVER_READY`: `NO`; `FCM_DEVICE_PROOF`: `NOT_PROVEN`;
  `LOVABLE_PUBLISHED`: `NO_BY_OWNER_REQUEST`; `TESTSPRITE`: installed `0.6.0`
  but auth preflight is blocked by credential-file `EPERM`, and no deployed
  target was available.
- `DELEGATION_FLEET`: project `.delegate/config.json`, validated with
  `projectTrusted: true`; no delegation worker was dispatched by this setup.
- `REPRODUCIBLE_SQL_GATE`: `npm.cmd run qa:commerce:precheck` provisions the
  ignored PGlite `0.5.8` runtime when absent and runs all three disposable SQL
  proofs in sequence. The current run passed the public catalogue boundary,
  public-read repair `10/10`, and commerce migration behavior `35/35`.
- `LOCAL_SQL_PROOF`: approved ignored PGlite `0.5.8` harness installed under
  `.qa/commerce-sql-runtime`; public catalogue boundary passed for anon/auth/
  service-role view access and raw-table denial, public-read repair passed
  10/10, and commerce migration release precheck passed 35/35. These are
  disposable fixture proofs, not production-schema or multi-session proof.
- `LIVE_DB_PROOF`: the live database recheck above directly contradicts the
  current join, QR-column, restock-grant, and verified-XP contracts. It is not
  a production green gate.

The older checkpoint sections below are retained for lineage only. They do not
override this current source truth.

## CURRENT OVERRIDE - 2026-09-13

The current source baseline remains GitHub `main` at
`50e31e66b4fcb37bec3bd63d0422f27ac986f8de`, also reported by the Lovable project
`30f83fcd-12f5-4c50-9ee3-df47d5332543`. The current convergence candidate is the
unified release branch `codex/wave0-convergence-0912`; verify its exact local tip with
`git rev-parse HEAD`. The candidate merges all backend convergence packets (C0, D0, R0, W0, Wave 1 Store/MCP) with Agent 2 Frontend Convergence (`antigravity/ui-convergence-0912`, tip `05b55df7d`), resolving all 8 UX defects (DEF-01..DEF-08) with a defended 94/100 Release UX Score.

The Store has completed Wave 1 convergence hardening, Packet C0 HitPay webhook CAS hardening, Packet D0 migration safety hardening, Packet R0 refund reconciliation hardening, and Packet W0 AdSense consent fail-closed hardening.
The `orders.paid_at` query fallback in `getStoreToday` and write fallback `markOrderPaidWithFallback` in `admin.functions.ts` are active with fail-closed non-zero error semantics
and forward-only migration `20260912120000_orders_paid_at.sql` authored; `feed_preview_diff`
variant title matching is harmonized with `product-feed-diff`; `loadFeedItems` enforces
a strict price floor preventing zero/null price feed leakage; MCP `requireAdmin`
and PostgreSQL RPC `admin_list_public_schema_metadata` now both support `admin` and `super_admin` with complete test coverage. In Packet C0, `api.public.webhooks.hitpay.ts`
implements order-status CAS preventing late/failed events from downgrading fulfilled orders,
enforces positive amounts (`<= 0` rejected), fail-closed HMAC salt validation, and transport-level
idempotency lease release safety. In Packet D0, `scripts/verify-pending-migrations.mjs` verifies non-destructive invariants (3/3 pass), and `src/test/pending-migrations-safety.test.ts` passes 8/8.
In Packet R0, `src/lib/refund/refund-order.ts` enforces key-to-payload parameter binding, cumulative refund cap tracking across partial refunds, provider amount equality verification, and partial vs full settlement policy with opt-in restock. `src/test/refund-partial-and-concurrency.test.ts` passes 11/11, and `src/test/refund-rail.test.ts` passes 15/15.
In Packet W0, `src/components/ads/AdSenseLoader.tsx` hardens `getAdsConsent()` to default fail-closed (`"denied"`) on unconsented visits or storage throws, satisfying GDPR and Google Consent Mode v2. `src/test/adsense-consent-default-closed.test.ts` passes 7/7, and `src/test/adsense-consent-mode-ordering.test.ts` passes 5/5.
In Frontend Convergence, Agent 2 resolved DEF-01 (3-column responsive compete grid), DEF-02 (club competition creation paths), DEF-03 (FloatingAskPill escape & focus trap), DEF-04 (OSM tiles + stopPropagation attribution), DEF-05 (Sessions 2-row layout), DEF-06 (standard apparel sizing XXS→6XL + PDP bottom nav suppression), DEF-07 (label tracking at 360px), and DEF-08 (TopBar Barakah aria-label & pinch-zoom).
Comprehensive runbook `docs/ai/PRODUCTION_MIGRATION_PACKET.md` is authored and marked `OWNER_ACTION_REQUIRED`.

Direct TypeScript compiler check (`tsc --noEmit`) passed with 0 errors. All 8 UI suites (79 tests) and all 9 backend suites (96 tests) pass with 100% green. Vite/Nitro 8GB production build passed completely (exit code 0). Revalidate this override after each source/deploy change and expire it on 2026-09-20.

Evidence: `docs/ai/CONVERGENCE_STATE.md` and `docs/ai/PRODUCTION_MIGRATION_PACKET.md` in the same candidate branch as this pointer.

### Current release pointer fields

- `CANONICAL_MAIN_SHA`: `50e31e66b4fcb37bec3bd63d0422f27ac986f8de`
- `FEATURE_TIP_SHA`: `080868398a4ddbd0b8fe2b3bb2c0e7369cbf1302`
- `REMOTE_FEATURE_SHA`: `080868398a4ddbd0b8fe2b3bb2c0e7369cbf1302` (exact match verified via git ls-remote)
- `MERGED_FRONTEND_SHA`: `05b55df7d2116b967cf8b22b95c0d81883f67a6e`
- `MERGE_COMMIT_SHA`: `d680b1757`
- `LOVABLE_EXPECTED_SHA`: `UNVERIFIED` - no Lovable Publish was performed.
- `DEPLOYED_SHA`: `adf15f8289b68dc13a17b3dc0a9ae01e56f43cc4` historical only; not proven to be this candidate.
- SQL gates: the three pending migrations below are documented in `docs/ai/PRODUCTION_MIGRATION_PACKET.md` with status `OWNER_ACTION_REQUIRED`; local non-destructive verification passed (exit 0), but zero unapproved production SQL was executed:
  - `20260912090000_admin_public_schema_metadata.sql`: `OWNER_ACTION_REQUIRED` (SHA-256: `f22091e3b7621bcbeae5d032140cdac304daeaf1c90183fc767884f94123805e`)
  - `20260912100000_public_catalogue_boundary_reconcile.sql`: `OWNER_ACTION_REQUIRED` (SHA-256: `d286e1ea9fa6f0b8c8342f5fa130c5e5488048aaf3c377e0d43727acef95cf7f`)
  - `20260912120000_orders_paid_at.sql`: `OWNER_ACTION_REQUIRED` (SHA-256: `9c096a2fb78cd3381413e198f82cce3c987f5b114de8bfb7044c5865fbdcdb44`)
- `HITPAY_LIVE_CUTOVER_READY`: `NO` - owner/provider gate remains closed.
- `ADSENSE_READY`: `TECHNICAL_CODE_READY` (fail-closed consent verified); live publisher account approval owner-gated.
- `FCM_DEVICE_PROOF`: `NOT_PROVEN` - requires real device token.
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
## 2026-09-15 - S-G01 production order-boundary source checkpoint

- `LOCAL_HEAD`: `dea5875c48100400879afc40b1cb0b83f8367712`
- `REMOTE_FEATURE_SHA`: `dea5875c48100400879afc40b1cb0b83f8367712` (direct `git ls-remote` verification)
- `ORIGIN_MAIN`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`; untouched.
- `DID`: pricing refusal is fail-closed with stable `QUOTE_MEMBERSHIP_UNAVAILABLE` code/reason; the production order writer records `order_pricing_refused` and never inserts an order after membership verification failure.
- `EVIDENCE`: focused commerce regression packet 4 files / 39 tests, TypeScript, and diff check passed; feature-only push and remote SHA verification passed.
- `STATUS`: source boundary complete; deployed refusal and live audit-row persistence remain unverified. No SQL, Lovable publish, or main merge was performed.
- `NOT_PROVEN`: live S-G01 checkout, owner-gated SQL/postchecks, deployed Store/admin journeys, TestSprite deployment, HitPay settlement, and FCM device delivery.
## 2026-09-15 - notification and join-boundary convergence checkpoint

- `LOCAL_HEAD`: `086325baf7fa29d359a025b80f2ab38bd292292b`
- `REMOTE_FEATURE_SHA`: `086325baf7fa29d359a025b80f2ab38bd292292b` (direct `git ls-remote` verification)
- `ORIGIN_MAIN`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`; untouched.
- `NOTIFICATION`: enqueue RPC failures and unexpected exceptions now persist sanitized `client_errors` telemetry; success remains best-effort for the join flow.
- `JOIN`: participant-status verification fails closed; schema-drift fallback no longer bypasses the atomic database RPC with service-role writes. The current-gender/kicked-guard migration remains owner-applied and live-unverified.
- `EVIDENCE`: notification 4-file / 11-test packet and join 3-file / 21-test packet passed; TypeScript and diff check passed.
- `NOT_PROVEN`: live SQL application/postchecks, deployed join/notification delivery, Store/admin journeys, TestSprite, HitPay settlement, and FCM device delivery.
## 2026-09-15 - refund/restock atomicity checkpoint

- `LOCAL_HEAD`: `634052e89bac820c7ab4cf83a75de23985b87045`
- `REMOTE_FEATURE_SHA`: `634052e89bac820c7ab4cf83a75de23985b87045` (direct `git ls-remote` verification)
- `ORIGIN_MAIN`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`; untouched.
- `RESTOCK`: the new forward migration locks the order row before reading `stock_restored`, keeps the operation service-role-only, and preserves preorder/explicit-opt-in semantics.
- `REFUND`: malformed restock responses and order read/status-write failures now become actionable reconciliation failures instead of clean success.
- `EVIDENCE`: refund/restock 7-file / 76-test packet, TypeScript, and diff check passed.
- `NOT_PROVEN`: owner SQL application/postchecks, live inventory concurrency, deployed refund/reconciliation, Store/admin journeys, TestSprite, HitPay settlement, and FCM device delivery.

## P1-E rating-history source checkpoint - 2026-09-15

- SOURCE_CODE_CHECKPOINT_SHA: 31bec02ca8fd9d7916ff6743b7bb56f96b118b62
- FEATURE_REMOTE_SHA_AT_SOURCE_CHECKPOINT: 31bec02ca8fd9d7916ff6743b7bb56f96b118b62 (direct git ls-remote verification)
- ORIGIN_MAIN: 9600f8976714cedbcbfd4d55c8aeabbd9fbff640; untouched.
- Feature branch source now enforces the Pro/Elite history entitlement at the server boundary. getPublicFlexRatingHistory requires authenticated middleware, resolves the caller's membership tier server-side, and only then calls the service-role public approved-season projection.
- Free/Plus/unknown/unauthenticated callers cannot receive full history. The bounded count projection remains the only teaser payload and still filters to public profiles and approved, non-draft seasons/leagues.
- Focused proof: 2 files / 14 tests passed; TypeScript passed; diff check passed. This is source-only evidence. No production SQL, Lovable publish, or main merge/push was performed.
- RATING_HISTORY_FIXED: source boundary PASS; deployed Pro/Free refetch, live role/RLS, and TestSprite proof remain NOT_PROVEN.
