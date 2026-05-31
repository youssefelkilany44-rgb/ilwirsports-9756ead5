## Goal

Add migration-phase observability, safety nets, and richer diagnostics around the ongoing `sandbox_exec` ownership recovery — without touching app UI or business logic.

The underlying ownership reassignment (`REASSIGN OWNED BY sandbox_exec TO postgres`) still requires Lovable support to run as superuser; this plan builds the tooling around it so that the moment support runs it, every downstream step is automated, observable, and reversible.

## Deliverables

### 1. Slack notifications per migration phase
New module `scripts/lib/slack-notify.mjs` posting to `SLACK_DB_MIGRATION_WEBHOOK` (no-op if unset, so local runs stay quiet). Each phase script (`db:reassign-owned`, `db:rls-restore`, `email:setup`, `db:match-lifecycle`) gets `notifyStart(phase)` / `notifyEnd(phase, {ok, summary})` calls with run URL when invoked from CI. One shared message format with phase, status emoji, duration, top 5 findings, and a link to the artifact.

### 2. Rollback plan + SQL
New `docs/database-recovery-rollback.md` with a 6-step reverse runbook (verify → revert policies → revert grants → optional ownership revert → re-run verify → notify). Companion `docs/support/rollback-rls-and-grants.sql` containing:
- `DROP POLICY IF EXISTS …` for every policy added by the restore migration (generated from the same source list as `/tmp/policies.sql`).
- `REVOKE …` mirrors of the grants added.
- An explicitly commented-out `REASSIGN OWNED BY postgres TO sandbox_exec` block (support-only, last resort).

### 3. CI preflight job
New `.github/workflows/db-migration-preflight.yml` triggered on PRs touching `supabase/migrations/**`. Runs `npm run db:preflight -- --strict` against a read-only DB role. Fails the build on:
- any `sandbox_exec`-owned target table,
- any RLS-enabled zero-policy table introduced/touched by the PR,
- any simulated migration apply returning SQLSTATE `42501`.
Uploads the JSON/MD report as a workflow artifact and posts a PR comment summarizing findings.

### 4. Targeted blocked-migrations report
New `scripts/db-blocked-migrations-report.mjs` that produces `/mnt/documents/db-blocked-migrations-<stamp>.{json,md}` containing ONLY still-blocked items, each entry with:
- migration name,
- specific tables/functions involved,
- missing RLS policies (by name),
- required ownership changes,
- ordered prerequisite list,
- exact next command to run.
Wired as `npm run db:blocked-report`.

### 5. Enhanced role verification
Extend `scripts/verify-db-role-access.mjs` to also exercise function/trigger paths for each role:
- `has_role`, `is_session_participant`, `is_session_chat_open`, `join_session`, `award_session_mvp` via `rpc(...)` as anon / user / admin / service.
- Trigger-fired side effects: insert a probe row into `sessions` as admin, assert `xp_events` / `session_mvp_awards` rows materialize; rollback in a savepoint so the DB stays clean.
- Output adds a `functions` and `triggers` section alongside the existing `results` array; non-zero exit when any expected-allowed path fails or any expected-denied path succeeds.

## Out of scope (explicitly)

- Actually executing `REASSIGN OWNED BY sandbox_exec TO postgres` — still blocked on support; this plan does not retry it.
- Any app/UI changes.
- Re-running the 299-policy restore migration — that remains gated on support's reassignment.

## Technical notes

- All new scripts follow the existing pattern (`#!/usr/bin/env node`, `spawnSync('psql', …)`, JSON-first output, `--out=` flag).
- Slack helper uses `fetch` (Node 20 native), exits silently when `SLACK_DB_MIGRATION_WEBHOOK` is unset.
- CI job mirrors the structure of `.github/workflows/db-access-guard.yml` for consistency (same artifact naming, same summary step, same Slack-on-failure block).
- Rollback SQL is generated from the same `/tmp/policies.sql` source used for the forward migration so the two stay in lockstep.

## Files to create

- `scripts/lib/slack-notify.mjs`
- `scripts/db-blocked-migrations-report.mjs`
- `docs/database-recovery-rollback.md`
- `docs/support/rollback-rls-and-grants.sql`
- `.github/workflows/db-migration-preflight.yml`

## Files to edit

- `scripts/verify-db-role-access.mjs` — add function/trigger probes.
- `scripts/support-reassign-owned.mjs`, `scripts/migration-preflight-db.mjs`, `scripts/db-health-report.mjs` — add `notifyStart/notifyEnd` hooks.
- `package.json` — add `db:blocked-report` script.
- `docs/database-recovery-runbook.md` — link rollback doc + new report step.

## Approval

Approve to implement, or tell me which deliverables to drop/expand.
