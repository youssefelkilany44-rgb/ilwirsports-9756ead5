# Cloud coordinator learnings (2026-10-26) — durable facts for every agent

Reference, not proof of current state. Dated 2026-10-26. Source: the cloud coordinator session that built spec 023,
spec 024 waves, the guardrails and the review-attendance work.

## Failure classes that kept breaking the app (details: `docs/ai/GUARDRAILS.md`)
1. **Production-build-only failures.** A Node built-in (`node:crypto`) reachable from the browser bundle through a
   dynamic import inside a plain function of a `*.functions.ts` file. `tsc`, unit tests and the push guard stay
   green; only `vite build` fails ("externalized for browser compatibility"). Guard: `src/test/guardrail-no-node-builtins-in-client-reachable.test.ts`
   (ratcheted allow-list; 67 existing dynamic `*.server` imports are on a WARN list). Rule: a `*.server` module may only be
   imported inside a `.handler(` body, or live in `*.server.ts`/API route files.
2. **Tests that encode the bug.** A source-string test pinned the wrong prop (`stats?.openSessions`); a button was
   hidden by `displayList.length === 0`. Prefer behaviour tests; guard tests: `guardrail-primary-actions-reachable`, `guardrail-label-data-wiring`.
3. **No journey tests**, **Lovable bot interference** (it strips the A-B-A guard in `previewAuthStorage.ts`: 8 times),
   **dead GitHub Actions**, **hot-spot files** (`sessions.$sessionId.tsx` ~2000 lines, `leagues.functions.ts`).
4. **i18n**: translations must be declared AFTER `...en` in the assembler or English overwrites them (TS2783 shows it).
   The dictionary is now split into `src/lib/i18n/domains/*.ts` (max 700 lines each) behind `DOMAIN_DICTIONARIES`.
   Source-text tests must read through `src/test/helpers/i18n-domain-source.ts`.

## Live database / Lovable operations (project `30f83fcd-12f5-4c50-9ee3-df47d5332543`)
- `mcp__Lovable__query_database` returns **only the last statement's rows**; it times out at 60 s on heavy queries; run
  heavy diagnostics one statement at a time.
- DDL runbook: dry-run in a `BEGIN … ROLLBACK` block, `SET LOCAL lock_timeout='8s'`, apply only when
  `select count(*) from pg_stat_activity where state like 'idle in transaction%'` is 0 (platform `dumpFunc`/Supavisor
  sessions hold share locks for ~3–4 min after every DDL), then insert the tracking row into
  `supabase_migrations.schema_migrations(version,name,statements)`. plpgsql bodies are NOT validated at CREATE time:
  dry-run must also execute the function against real rows (inside the rolled-back block) or rely on PGlite tests.
- **pg_net default timeout is 5000 ms.** Any cron `net.http_post` to a slow hook needs `timeout_milliseconds := 60000`.
  `net._http_response` rows with `status_code null` + `timed_out` = client timeout (the server may still have run).
  A 404 from a hook route = the build with that route is not live yet; 200 = live.
- `net._http_response` bodies identify the job: session-articles returns `{"ok":true,"processed":N,"created":N,...}`;
  `{"processed":0,"results":[]}` belongs to a different job.
- Cron job `362` `ilwir-session-articles` (`*/10 * * * *`) — timeout bumped live on 2026-10-26 (not in git).
- Session articles are processed with a 25 s run budget and 15 s AI call timeout (`automation.server.ts`).
- QA detection in sessions is NOT one rule: `recap-auto.server.ts` matches only `[qa]`, `automation.server.ts` and
  `home.functions.ts` match `[qa]|qa-|probe|klklkk`. SQL `LIKE '[QA]%'` does not treat brackets specially.

## XP / leaderboards (facts verified by reading migrations)
- QR attendance XP = 40 (`xp_events.reason='session_attended'`); review XP = 10 (`review_submitted`, no reversal today).
- `refresh_leaderboards()` (20261005090000, no TRUNCATE) sums ALL `xp_events` amounts without a reason filter, so a new
  XP reason counts automatically; the *attendance* board counts `session_participants.attended_at` only.
- Host QR attended list is built from `session_attended` (`src/lib/host-ops.functions.ts`): never reuse that reason for
  non-QR attendance. Use `review_attendance`.
- QR check-in is refused after `COALESCE(end_at, start+6h)` in every live path; reviews need `end_at <= now()`.

## Process facts
- Workers get a SHARED worktree: give each an explicit allow-list; commit explicit paths only; regenerate
  `src/routeTree.gen.ts` with `node scripts/regen-route-tree.mjs .` after new route files.
- At clean `HEAD` (cloud/023 before wave 3) 15 tests were already red: `022-lg-flex-rules`, `022-lg-flex-steps`,
  `admin-league-season1-seed` (types drift), `league-publish` ×2, `league-formats-and-club-cta`, `privilege-least-privilege-invariant`,
  `season-close-readiness` ×2 and `015-competition-staff` (the literal "Close → playoffs" is gone from the admin leagues
  route), `server-roster-enforcement` ×3, `server-roster-rules` ×2 ("Registration closed"). Triage them; do not assume your change caused them.
- A worker's report is a claim. Several reports were wrong or stale (a worker said the claims migration was "not on disk"
  while another was writing it). Always re-run the tests and read the diff.
- `getSeasonCloseReadiness` used to read with the service role for any signed-in user; now organizer / competition staff /
  league staff only. Three callers' tests needed `context` forwarded in their `createServerFn` mock.
