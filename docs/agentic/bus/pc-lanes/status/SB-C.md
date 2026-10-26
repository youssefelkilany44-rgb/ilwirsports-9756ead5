# SB-C status — co-host grant/revoke (SB-03 = 022 T219 = 004 T113)

## Task 1 — grant conflict target (DONE)
- RISK CONFIRMED: `supabase/migrations/*` has only `uq_active_co_host` = `UNIQUE NULLS NOT DISTINCT (session_id,user_id,revoked_at)`. No unique index on `(session_id,user_id)`, so `upsert(..., {onConflict:"session_id,user_id"})` cannot resolve. Live grant would fail.
- Fix: plain `insert`; 23505 on the active row = idempotent success; other errors thrown; audit untouched.
- Files: `src/lib/sessions.functions.ts` (grantSessionCoHostCore), `src/test/session-cohost.test.ts`.
- Red: 3 failed / 6 passed (before fix).
- Green: `Tests 9 passed (9)`.
- Negative control: restored upsert -> `Tests 3 failed | 6 passed (9)`; restored good copy, md5 `b3815891ab44c132188cf5854ff48bb8`, `cmp` IDENTICAL, `Tests 9 passed (9)`.
- Blockers: none.
- Note: first attempt used upsert pin; the minimal diff is 10+/10- in grantSessionCoHostCore only (reformat drift from eslint --fix was reverted).

## Task 2 — read model + UI (DONE)
- `src/lib/session-cohosts.functions.ts`: host-only `listSessionCoHostsCore` + `listSessionCoHosts` (requireSupabaseAuth; `.server` import inside `.handler(`). Payload: user_id, display_name, avatar_url only. Active co-hosts (`revoked_at IS NULL`); candidates = joined/attended, excluding host and co-hosts.
- Negative control (host gate `if (false)`): `Tests 2 failed | 5 passed (7)`; restored, `cmp` IDENTICAL.
- `src/components/sessions/CoHostSection.tsx`: loading / error+retry / refusal / empty / success; aria-live; confirm before revoke; 44px targets; motion-safe.
- Mounted in `src/routes/sessions_.$sessionId.settings.tsx` outside the sport branch.
- i18n: `src/lib/i18n/domains/session-cohosts.ts` (7 locales); registered in `src/lib/i18n-domain-resources.ts` (import + DOMAIN_FILES + `en` spread).
- Tests: `src/test/session-cohost-read.test.ts` 7 passed; `src/test/session-cohost-ui.test.tsx` 10 passed.

## Gates (this worktree)
- vitest guardrail-*, i18n-domain-files-structure/coverage/no-missing-keys/locale-keys-after-en-spread, session-core-contract, session-cohost, session-cohost-ui, session-cohost-read: `Tests 100 passed (100)`, `Test Files 11 passed`.
- `git diff --check`: clean.
- eslint: new production files and new test files exit 0.

## BLOCKED / NOT DONE
- `node scripts/verify-session-core-contract.cjs`: cannot run, `Cannot find module '@electric-sql/pglite'`. Present in pc-coordinate-1027/node_modules, absent here; install forbidden for workers. UNVERIFIED — coordinator must run it.
- `session-cohost.test.ts` and `sessions.functions.ts` carry pre-existing lint debt (HEAD: 34 and 175 errors). Not cleaned, to avoid unrelated churn.
- No notification on grant (T115 unresolved) — out of lane recon scope.
- tsc / build not run (forbidden for worker).

## Next
- Coordinator: run verify-session-core-contract.cjs (needs pglite), tsc, and build if shared boundaries count.

## tsc fix (coordinator-reported 10 errors, worker 1027)

- `src/lib/session-cohosts.functions.ts`: `maybeSingle()` data typed `unknown`, so the truthy narrowing left `{}` and `host_id` failed. Fix: keep the query result as `sessionRow`, then `const session = sessionRow as { id: string; host_id: string } | null`. No behaviour change (same FORBIDDEN / not-found branches).
- `src/test/session-cohost-read.test.ts`: `AdminLike` mock was not assignable to `AdminClient`. Fix: `type AdminClientArg = Parameters<typeof listSessionCoHostsCore>[0]`, mock cast `as unknown as AdminClientArg`, chain typed `Record<string, unknown>`. Assertions untouched.
- Verify: vitest `--project unit` on session-cohost-read (7), session-cohost (9), session-cohost-ui (10) = 26/26 passed. `eslint --fix` on both files: clean.
- tsc not rerun (worker rule); coordinator to rerun.
- Deleted `tsc-errors-1027.log`.
