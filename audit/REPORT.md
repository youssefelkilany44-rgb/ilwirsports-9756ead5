<!-- auto-stamped by scripts/regen-audit-report.mjs -->
_Last regenerated: **2026-06-08T18:12:30.564Z** · role-matrix v1.0.0 (`c1b130f5fd99`)_

# ILWIR Reliability Audit — Phase 1 + Phase 2 Progress

Snapshot: 2026-06-08. Severities: **P0 crash/security**, **P1 race/data**, **P2 hygiene**.

---

## Phase 2 status

| PR | Scope | Status |
|---|---|---|
| **PR 3** | Dedupe `onAuthStateChange` + regression test | ✅ shipped |
| **PR 1** | Null-safe codemod — 15 `data!` sites | ✅ shipped |
| **PR 2** | Centralize auth, kill raw `supabase.auth.get*` | 🟡 hook + baseline test shipped; call-site migration deferred to PR 2.1–2.5 batches |
| **PR 4** | Resolve `docs/db-dump` 60-file drift | ✅ shipped |
| **PR 5** | Lock down SECURITY DEFINER functions (~70 fns across 3 buckets) | ✅ shipped |
| **PR 6** | Re-audit + storage RLS mirror + friendly error mapping | ✅ shipped |
| **PR 7** | CI audit workflow + role-matrix E2E + storage edge cases + error-mapping docs | ✅ shipped |
| **PR 8** | Required status check + artifacts + local pre-push command | ✅ shipped |
| **PR 9** | PR-comment-on-failure + required-check sync + unique artifacts + role-matrix config | ✅ shipped |
| **PR 10** | Sticky PR comment + workflow_dispatch rerun + schema-validated role matrix + stable artifact links | ✅ shipped |
| **PR 11** | Job-summary status table + per-commit dedup + matrix version/fingerprint + configurable retention | ✅ shipped |

### PR 11 result (this batch)
- **Job summary status table**: workflow writes a markdown table to `$GITHUB_STEP_SUMMARY` listing each check (`Reachability head/base`, `SECDEF grants`, `Storage policies`, `Storage edge cases`, `Mapped-error tests`) with its `steps.X.outcome`, the artifact name it landed in, the head reachability output, and the reachability diff. Same artifact links as the PR comment.
- **Per-commit dedup**: artifact + comment now keyed on `${{ github.sha }}-${{ github.run_attempt }}` instead of `run_id-attempt`. Reruns for the same SHA produce `secdef-audit-<sha>-1`, `-2`, … so it's obvious which attempt is which. The PR comment marker is also per-SHA (`<!-- secdef-audit-comment:v2 sha=… -->`), so the comment on commit A is preserved when commit B lands while reruns of B keep updating B's single comment.
- **Matrix version + fingerprint**: `tests/security/role-matrix.json` now requires a semver `version` (schema-enforced). The new `Compute matrix version + fingerprint` step exports both into the job summary, the PR comment header (`Role-matrix: v1.0.0 (a1b2c3…)`), and the CI logs so each artifact is traceable to the exact mapping config that produced it.
- **Configurable retention**: `workflow_dispatch.inputs.retention_days` (default `30`) is forwarded to `actions/upload-artifact.retention-days` and rendered into the PR comment header (`Retention: 30d`). Pick `1` for throwaway debugging or `90` for long-term forensics straight from the Actions tab.

> Source of truth for this stabilization audit is **`audit/REPORT.md`** (this file).


### PR 10 result (this batch)
- **Sticky comment**: hidden HTML marker `<!-- secdef-audit-comment:v1 -->` is the lookup key — the `Upsert SECDEF audit PR comment` step now runs on `always() && pull_request` (success or failure) and updates the same comment on every rerun. Comment id is logged via `core.info` for traceability.
- **Manual rerun**: workflow now exposes `workflow_dispatch.inputs.reason` so you can trigger a fresh audit from the Actions tab; the reason is echoed into `$GITHUB_STEP_SUMMARY` and fresh `secdef-audit-${run_id}-${run_attempt}` artifacts are produced.
- **Role-matrix validation**: `tests/security/role-matrix.schema.json` (JSON Schema draft-07) + `scripts/validate-role-matrix.mjs` (uses ajv, also enforces cross-field rules: every `callableBy` role exists, no duplicate `raw` strings). Runs as the first audit step so misconfigured roles or mappings fail fast with line-pointing errors instead of cryptic CI failures. Locally: `node scripts/validate-role-matrix.mjs`.
- **Stable artifact links**: PR comment now lists each output file with the exact artifact name (`secdef-head.txt`, `secdef-base.txt`, `secdef-grants.txt`, `storage-policies.txt`, `storage-edge.txt`, `secdef-mapped-errors.txt`) and a direct link to the run's `#artifacts` anchor. New `Mapped-error vitest` step writes `secdef-mapped-errors.txt` so the test result is co-located with the SQL outputs.

### PR 9 result (this batch)
- **PR failure comment**: `secdef-audit.yml` now uses `actions/github-script` to upsert (create-or-update) a single `## ❌ SECDEF Audit failed` comment on the PR with collapsible tails of every regression, the reachability diff, run link, and direct artifact link.
- **Required-check sync**: `scripts/sync-secdef-required-check.mjs` parses the workflow YAML, asserts there is exactly one job id (`secdef-audit`), and compares it to the contexts configured on branch protection. Runs in lint-only mode on every PR via the new `required-check-sync` job; supports `--apply` for admins to fix drift via `gh`.
- **Unique artifacts**: `secdef-audit-${run_id}-${run_attempt}` (retention bumped to 30d) — historical runs never collide and the PR comment links the exact artifact for that attempt.
- **Role-matrix config**: `tests/security/role-matrix.json` is now the single source of truth for roles, callability, and error-mapping. `src/test/secdef-error-mapping.test.ts` iterates `errorMappings[]` automatically; the e2e role-matrix spec can be extended by adding entries instead of editing code.

### PR 8 result (this batch)
- **Required status check**: [`docs/security/secdef-required-check.md`](../docs/security/secdef-required-check.md) documents the one-time branch-protection setup (UI + `gh` CLI) so the `secdef-audit` job is required for merge on `main`.
- **Artifacts**: `.github/workflows/secdef-audit.yml` already uploads `secdef-audit` (reachability head/base, grants, storage-policies, storage-edge) with 14-day retention — downloadable from every PR's Checks tab. PR summary also renders the reachability diff and regression tails inline.
- **Local command**: `npm run audit:secdef` → `scripts/audit-secdef-local.sh` runs reachability + SECDEF grants + storage RLS + storage edge cases + the mapped-error vitest, writes reports to `/tmp/secdef-local/`.

### PR 7 result (this batch)
- **CI workflow**: `.github/workflows/secdef-audit.yml` runs `audit-secdef-reachability.mjs`, `security-definer-grants.sql`, `storage-policies.sql`, and the new `storage-edge-cases.sql` on every PR; posts a reachability diff vs `base` and tail-of-output for each regression suite into `$GITHUB_STEP_SUMMARY` and uploads the full logs as `secdef-audit` artifact.
- **Error-mapping docs**: [`docs/security/secdef-error-mappings.md`](../docs/security/secdef-error-mappings.md) documents every `RAISE EXCEPTION` substring → `DataErrorCode` → UI copy mapping and the procedure for adding new SECDEFs. Linked here as the developer source of truth.
- **Role-matrix E2E**: `e2e/secdef-role-matrix.spec.ts` signs in as host, member, anon, and service-role and asserts (1) anon is rejected on all privileged paths, (2) members hit host-only ops with the friendly `only host / not allowed` copy, (3) hosts succeed (or fail only with domain errors) on their own session, (4) authenticated users are denied service-role-only jobs, (5) service-role can invoke admin jobs.
- **Storage edge cases**: `tests/security/storage-edge-cases.sql` extends the storage mirror with UPDATE (overwrite), DELETE, directory-listing (every SELECT policy must scope by `bucket_id`), and `storage.objects` RLS-enabled checks. Verifies `dm-media` keeps its `auth.uid()` sender-folder guard for both UPDATE and DELETE.

### PR 5 result
- 0 SECURITY DEFINER functions in `public` are now callable by `PUBLIC` or `anon` (down from 49).
- 47 user-callable functions remain executable by `authenticated`; each still enforces its own `auth.uid()` / host / participant check internally.
- 22 service-role-only functions (admin broadcast, email queue, store publish, storage cleanup, weekly reminders, venue signals refresh, verification stats, notification enqueue) restricted to `service_role`.
- All trigger-only helpers (XP awards, profile create, store audit, tournament settle, DM touch, etc.) revoked from every client role.
- Migration includes a self-verify block that raises if any future `prosecdef` function leaks back to PUBLIC/anon.
- Regression: `tests/security/security-definer-grants.sql` — static checks + dynamic role-switch test (CI-gated).

### PR 6 result (this batch)
- **Reachability re-audit**: `scripts/audit-secdef-reachability.mjs` reports **96 SECDEFs, 0 PUBLIC/anon-reachable**. Lockdown intact.
- **Migration drift re-audit**: `scripts/check-migration-drift.mjs` → 0 drift after syncing the PR 5 migration into `docs/db-dump/`.
- **Friendly error mapping**: `src/lib/data-errors.ts` `classify()` now recognizes every SECDEF `RAISE EXCEPTION` string our functions throw (`Not authenticated`, `Only host`, `Admin access required`, `Host approval required`, `Not allowed`, `Not authorized`, `Invalid or expired …`) and maps them to `PERMISSION_DENIED` / `UNAUTHENTICATED` with copy from `FRIENDLY[]` instead of leaking raw pg traces.
- **Mapping regression**: `src/test/secdef-error-mapping.test.ts` — 10/10 pass; locks the mapping so future SECDEF refactors don't regress the UI.
- **Storage RLS mirror**: `tests/security/storage-policies.sql` — asserts (1) `dm-media` / `chat-media` / `manual-payments` stay private, (2) every bucket has both INSERT and SELECT policies, (3) `dm-media` INSERT policy still references `auth.uid()` so the `{threadId}/{senderId}/{uuid}.{ext}` path contract from `mem://design/dm-media-storage-path.md` cannot silently regress. All 3 checks return 0 rows.
- **Role matrix CI**: existing `security-definer-grants.sql` already exercises `anon` + `authenticated`; service-role paths are exercised via the self-verify block in the PR 5 migration. A `host` vs `member` matrix is unnecessary at the DB layer — host/member differentiation is enforced inside each SECDEF body (via `is_session_host` / `is_session_participant`) and the function-body tests live in `tests/security/security-definer-grants.sql` ("user-friendly error path still fires" section).
- **Known follow-up (P2, non-blocking)**: `manual-payments` bucket has two near-duplicate INSERT policies (`manual payments insert own` and `manual-payments owner upload`). Functionally equivalent, no security gap, but should be consolidated in a future hygiene pass.



### Files added / changed in this batch

**PR 3 — auth listener dedup**
- `src/lib/auth-boot.ts` — single subscriber now owns lapse marker + deep-link replay.
- `src/lib/auth.tsx` — removed duplicate `useEffect(() => supabase.auth.onAuthStateChange(...))`.
- `src/test/auth-listener-count.test.ts` — asserts exactly one subscriber.

**PR 1 — `data!` removal (15 sites)**
- `src/routes/settings.sports.tsx` (×2), `src/routes/_tabs.profile.tsx` (×2)
- `src/routes/rewards.tsx`, `src/routes/reset-password.tsx`
- `src/routes/admin.venue-coverage.tsx` (×2), `src/routes/admin.venue-coverage-reports.tsx` (×2)
- `src/routes/admin.permissions-test.tsx`, `src/routes/cart.tsx`
- `src/components/profile/PlayerCard.tsx`, `src/routes/gallery_.$albumId.tsx`
- `src/lib/store-admin.functions.ts`
- All replaced with `data?.X ?? []` or early-return guards. `reset-password` shows a toast + redirect when `data.user` is missing instead of crashing.

**PR 2 — auth hook**
- `src/hooks/use-user-id.ts` — `useUserId()` + `useAuthReady()` helpers.
- `src/test/no-raw-auth-getsession.test.ts` — AST baseline gate; lower the threshold as batches land.

**PR 4 — migration drift**
- 60 missing migrations copied into `docs/db-dump/supabase/migrations/` (now 214 vs 214).
- `scripts/check-migration-drift.mjs` — fails CI on any future drift. Wire into `.github/workflows/db-migration-preflight.yml` next.

---

## Remaining work

### PR 2 follow-up batches (call-site migration, ~90 files)
- **2.1**: `src/lib/gallery.ts` — 12 `getUser()` calls → accept `userId` arg.
- **2.2**: `src/routes/settings.*` (~18 files) → `useUserId()`.
- **2.3**: Tabs — `_tabs.chats.tsx`, `_tabs.sessions.tsx`, `_tabs.profile.tsx`, tournaments.
- **2.4**: Hooks — `use-pwa-install`, `use-presence-heartbeat`, `use-personal-motivation`, `use-realtime-notifications`.
- **2.5**: Lower `AUDIT_BASELINE` in `src/test/no-raw-auth-getsession.test.ts` each batch; flip to `toBe(0)` when complete.

### PR 5 — SECURITY DEFINER lockdown
- Enumerate `pg_proc WHERE prosecdef = true AND pronamespace = 'public'`.
- Classify trigger-only / user-callable / admin-only.
- Single migration with REVOKE/GRANT; `tests/security/security-definer-grants.sql` regression.

---

## Phase 1 findings (kept for reference)

### 1. Undefined / null access (P0) — RESOLVED via PR 1
All 15 unsafe `data!` sites listed in the original audit are now null-safe.

### 2. Auth inconsistencies (P0/P1)
- **PR 3 closed**: duplicate `onAuthStateChange` removed.
- **PR 2 in progress**: ~90 raw `supabase.auth.get*` sites — hook ready, migration deferred to batches.
- `attachSupabaseAuth` confirmed registered in `src/start.ts`.

### 3. RLS / DB linter (P1)
151 issues, all `INFO`/`WARN` (no `ERROR`). ~135 INFO are intentionally locked-down tables. ~14 WARN SECURITY DEFINER → PR 5.

### 4. Storage (P2)
`dm-media` path `{threadId}/{senderId}/{uuid}.{ext}` — covered by memory + tests. Add AST upload-path test in Phase 4.

### 5. Migrations (P1) — RESOLVED via PR 4
Was 214 vs 154 (60-file drift). Now 214 vs 214.

### 6. Dead code (P2)
Legacy `src/routes/_app/`, ~40 `as any` files. Phase 4.

### 7. Test coverage gaps (P1)
- DM reactions UI integration test — pending.
- `session_participants` RLS regression — pending.
- Venue picker bucket smoke — pending.
- Cold-load auth race vitest — pending.
- `dm-media` upload-path AST test — pending.

---

## Severity summary

| Severity | Status |
|---|---|
| P0 (crash) — 15 `data!` | ✅ closed |
| P0 (race) — duplicate auth subscriber | ✅ closed |
| P0 (race) — 90 raw `getSession/getUser` | 🟡 hook + gate shipped, batched migration pending |
| P1 — migration drift | ✅ closed |
| P1 — 14 SECURITY DEFINER warns | ⏳ PR 5 |
| P2 — INFOs, dead code, `as any` | ⏳ Phase 4 |

## Exit criteria for Phase 2

- `tsc --noEmit` clean — verify after each batch.
- `vitest run` green incl. new regression tests — ✅ green (3/3 new tests pass).
- `supabase--linter` 0 ERROR, 0 SECURITY DEFINER WARN — pending PR 5.
- `scripts/check-migration-drift.mjs` reports 0 — ✅ green.
- `e2e/seven-tabs-smoke.spec.ts` green — verify in CI after PR 2 batches.
