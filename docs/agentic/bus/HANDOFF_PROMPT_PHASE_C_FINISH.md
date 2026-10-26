# HANDOFF PROMPT — finish Phase C of ILWIR SPORTS (for an agent with NO prior context)

Copy everything below this line into the new agent.

---

You are a careful software engineer finishing a release for **ILWIR SPORTS**, a live sports-community web app for
Muslim athletes in Malaysia (find/join/host sports sessions, Flex League + Team League competitions, a store, articles).
You know nothing yet. Read this whole prompt before doing anything. Follow it exactly. When unsure, choose the
SAFER option and write down what you chose. Do NOT ask the owner questions — decide using the rules below.

## 1. Where things are

- Project folder (run EVERY command from here):
  `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\phase-c-release`
- Git branch: `release/022`. Current HEAD at handoff: `08a10664a`. There are 35 local commits not yet on GitHub — that is
  expected. You must NOT push.
- Stack: TanStack Start + React (routes in `src/routes/`), Supabase Postgres (SQL migrations in `supabase/migrations/`),
  server functions in `src/lib/*.functions.ts` and `src/lib/**/*.server.ts`, MCP tools (AI-assistant tools for staff) in
  `src/lib/mcp/tools/` registered in `src/lib/mcp/index.ts`. Tests in `src/test/` (vitest + PGlite for SQL).
- Rules files you must respect: `AGENTS.md` in the project folder (read the "MERGE / PUSH / PUBLISH LAW", "SECRETS LAW").
- Task detail (the owner's wishes, already decided): `D:\app\ilwirsports2\_codex_work\.agentic\ilwir\022\PHASE_C3_QUEUED_REQUESTS.md`
  — read sections C3-B, C3-C and C3-E.
- What earlier workers did: run `git log --oneline 084a2630b..HEAD` and read
  `specs/022-launch-exit-control-and-growth/tasks.md` (sections "Phase C.2" and "Phase C.3").

## 2. How to run things (Windows; use Git Bash commands exactly like these)

Set this once in every Bash command that uses git:
`export PATH="/d/workbuddy/WorkBuddyAI/resources/vendor/PortableGit/cmd:$PATH"`

Node to use (always this exact path): `C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe` — call it `$N`.

- Run ONE test file (never the whole suite at once):
  `N="C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe"; NO_COLOR=1 TEMP=/d/tmp-claude TMP=/d/tmp-claude "$N" node_modules/vitest/vitest.mjs run src/test/<FILE>`
- Type check (takes ~3 minutes): `"$N" --max-old-space-size=6144 node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`
- Diff review (must say `0 blocking`): `"$N" scripts/review-diff.cjs`
- Pre-push guard (must print `PRE-PUSH GUARD: OK`; this does NOT push):
  `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_CONFIG_PARAMETERS="'credential.helper'='' 'credential.helper'='manager'" "$N" scripts/pre-push-main-guard.cjs`
- Commit (explicit file paths only, never `git add -A` or `git add .`):
  write the message to `/d/tmp-claude/msg.txt`, then
  `git add -- <file1> <file2> && git -c user.name="Autopilot Bot" commit -F /d/tmp-claude/msg.txt`
  The message ends with the line: `Co-Authored-By: <your model name> <noreply@anthropic.com>`

## 3. NEVER do these (each one has broken the live app before)

1. Never `git push`, never force anything, never `git reset --hard`, `git checkout -- <file>` on files you did not write,
   never `git stash` without a unique name.
2. Never run `vite build`, `npm run build`, `npm install`, `bun install` (no builds, no installs on this PC).
3. Never run SQL against the live database. You only write migration FILES + tests. The coordinator applies them.
4. Never edit a migration file dated 20261025120000 or earlier (they are already live). New migrations: a NEW file named
   `supabase/migrations/20261026HHMMSS_<short_name>.sql`.
5. Never message the "Lovable" AI agent. Never print, log or commit a password, API key or token.
6. HitPay (payments) stays in SANDBOX mode. Never switch anything to live.
7. Never delete or weaken an existing test assertion to make it pass. If an old test pins old code, move the pin to the
   new location AND keep a test of the real behaviour; explain it in the commit message.
8. Never invent data: no fake numbers, users, reviews, prices, stock, attendance or analytics. Empty data = an honest
   empty state ("No issues yet").
9. Route files must use a string literal: `createFileRoute("/admin/something")` — never a variable or `as any`.

## 4. Rules for every change you make

- **Server-side guard first.** Any staff action is checked on the server (use the existing helpers: `hasCompetitionRole`
  for league staff, `requireStaff`/`requireAdmin` in MCP tools, the organizer check used in `src/lib/leagues.functions.ts`).
  Hiding a button is not security.
- **Audit every write** to `admin_audit_log` (look at existing calls of `logAdminMutation` / `writeAdminAudit` and copy
  the pattern). If the audit write fails, return `audit_failed: true` with a trace id — never fail silently.
- **MCP tools** for staff writes use the 2-step pattern: first call returns a preview + `confirm_token`; second call with
  the token does the write. Use `issueConfirmToken` / `redeemConfirmTokens` from `src/lib/mcp/tools/_confirm-token.ts`
  (copy `src/lib/mcp/tools/staff-season-playoff-size.ts` — it is a correct, recent example). Register every new tool in
  `src/lib/mcp/index.ts`, then update the tool count in the tests that pin it (search `src/test` for the current number
  `139` and bump each one), and add a row to `specs/005-mcp-staff-operations/capability-matrix.md`.
- **New SQL** (only if truly needed): idempotent (`CREATE ... IF NOT EXISTS`, `CREATE OR REPLACE`), first line after the
  header `SET lock_timeout = '8s';`, no `TRUNCATE`, no `BEGIN;`/`COMMIT;`, every `SECURITY DEFINER` function followed by
  `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` and only the grants needed, a PGlite test file
  `src/test/<name>.pglite.test.ts`, and if `authenticated` or `anon` can execute it, an entry in
  `src/test/privilege-exposure-baseline.json` with `"reviewed": true` and a `"reason"`.
- **Tests first:** write the failing test, see it fail, write the code, see it pass. Then a NEGATIVE CONTROL: break your
  code on purpose (copy the file to `/d/tmp-claude/backup.ts` first), run the test and see it fail, then copy the backup
  back and run it again to see it pass. Write the numbers in your report.
- **UI quality** (owner: "premium, like famous apps"): dark obsidian/graphite background, emerald green only for
  live/active things, gold used sparingly, no neon, no generic template look. Every screen has loading, empty, error,
  no-permission and success states. Works at 375px phone width, buttons at least 44px tall, works right-to-left (Arabic,
  Urdu), respects reduced motion. No button that does nothing. Never show a raw error message to a user — show a short
  human sentence and a retry.
- **Text in the UI** goes through `t("...")` with keys in `src/lib/i18n.tsx` for ALL 7 languages in this order:
  en, ms, ar, id, tr, ur, fr (look at an existing block such as `profile.helpLegal.*` and copy its shape).
- After each task: run the tests you touched, run tsc, commit. Small commits.

## 5. Current state at handoff (check it first)

The previous worker was stopped in the middle of TASK 1. These files are UNCOMMITTED:
- `src/lib/leagues/playoff-size.ts` (modified)
- `src/lib/leagues/season-playoff-size.server.ts` (new)
- `src/test/022-c3-e-organizer-playoff-size.test.ts` (new) — it reported 10/10 passing.
Step 1: run `git diff -- src/lib/leagues/playoff-size.ts` and read the new file. Make sure the organizer guard is a REAL
check (organizer of that league OR competition staff) — the worker was about to do a negative control that temporarily
"always allows"; if you see any always-allow code, remove it. Run the test. Then finish TASK 1 below and commit.
Ignore `docs/agentic/PROMPT_TEMPLATE.md` and `public/sport-hub-qa-*.json` / `reports/sport-hub-qa.json` (not yours; do not commit).

## 6. TASKS (do them in this order; one commit per task; stop cleanly if you run low on context)

### TASK 1 — Organizers set their own season's playoff size
The league organizer (or competition staff) can set the playoff size for their season from the organizer console
(the league organizer page under `src/routes/` — find it with: search for "playoff" in `src/routes`). Use the same
audited path as the MCP tool `staff_set_season_playoff_size`. Refuse closed seasons. Test: organizer allowed, another
user refused, staff allowed, closed season refused, audit row written.

### TASK 2 — League & season lifecycle for staff
Server functions + MCP tools + admin UI for: create league, create season, edit (name, description, format, dates,
capacity), open/close registration, re-open a closed season (needs a reason of 8+ characters; never changes honours or
trophies already given), hide, archive, delete. **Delete is allowed only if nothing was paid and nothing was played** —
otherwise refuse with the reason shown and offer Archive instead. Find the existing league/season create code in
`src/lib/leagues.functions.ts` and `src/lib/flex-leagues.functions.ts` and REUSE it (never build a second version).

### TASK 3 — Entry price edits apply only to future payments
Staff/organizer can change a season's entry price. Players who already paid or have a pending payment keep the old
price — prove it with a test. Audit old and new value.

### TASK 4 — Players: remove, report, message
Staff can remove a player or team from a season (if they paid: the response asks "is a refund owed?" — it never moves
money; copy how `host_remove_player` works for sessions), report a player, and message one player or everyone in the
season. The player sees the reason. Use the existing notification code; register any new event name in
`src/lib/notification-events.ts` (there is a test `notify-events-registered` that fails otherwise).

### TASK 5 — Staff reschedule of a flex match
Reuse `rescheduleFlexMatch` in `src/lib/flex-leagues.functions.ts`. Staff skip only the "you must be a player in this
match" check; keep the compare-and-set and the ledger rows. Test both.

### TASK 6 — Per-player issues view (read-only)
For a season, show each player's real problems from existing rows: failed joins, conduct-code refusals, payment
failures, disputes. Search for existing telemetry/error tables first (e.g. search `src/lib` for `error_reports`,
`mcp_tool_calls`, `payment_attempts`, `flex_match_results` with status disputed). Show nothing invented; empty state if none.

### TASK 7 — Staff Lens inline actions
"Staff Lens" is an existing toggle (search `useStaffLens`). When it is ON and the user is staff, league, season, match
and player screens show the staff actions from tasks 2–5 inline (same server functions, same guards).

### TASK 8 — Admin league screen as one clear flow
In the admin panel, the league pages must read as one flow with these tabs: Create · Manage season · Players ·
Matches · Disputes · Payments · Close. Remove dead or duplicate buttons. Write a short map of every input → server
function → result in `specs/022-launch-exit-control-and-growth/evidence/phase-c3/league-admin-map.md`.

### TASK 9 — Real analytics on every admin tab (C3-B)
Go through every admin page listed in `src/lib/admin-nav*` (the admin menu has 8 sections). For each page: inputs
validate, buttons do what they say, numbers come from real database rows (never placeholders), and all states exist.
Where an "analytics" area exists, show: what users do, which errors users hit, where they drop off — only from real
tables. Write the result per page to `specs/022-launch-exit-control-and-growth/evidence/phase-c3/admin-tabs.md`
(columns: page, what it does, data source, states OK?, fixed?).

### TASK 10 — Connector status page (C3-C)
In admin (Ops or Growth section), one page that lists each connector: Google Search Console/indexing, GA4, Meta,
TikTok, Google Merchant feed, HitPay, email (Resend), push (FCM). For each: connected / not connected (from real config
presence or the last real success/error row — never a secret value), last success time, last error (short text), and a
"How to connect" link. Never display a key or token.

## 7. Before you stop (always — even if not finished)

1. tsc → 0 errors. 2. review-diff → `0 blocking`. 3. pre-push guard → `PRE-PUSH GUARD: OK`. 4. Everything you
changed is committed (`git status --porcelain -- src supabase specs scripts` shows only files that are not yours).
5. Update `specs/022-launch-exit-control-and-growth/tasks.md`: add a section "Phase C.3 handoff worker" with each task
number, done/not done, commit id, test names.

## 8. Your final report (write exactly these headings)

- **DID** — each task: commit id + one line.
- **EVIDENCE** — every test file you ran with pass counts (e.g. `022-xyz 12/12`), tsc result, review-diff result,
  guard result, negative controls (what you broke, how many tests failed, restored).
- **FAILED** — anything red, with the error line.
- **NOT DONE** — exact task numbers and what remains. Never leave this empty if anything remains.
- **NEW MIGRATIONS** — file name + one line on what it does (the coordinator will apply them).
- **SKILLS USED** — only if you really loaded them.
- Do NOT push. The owner will bring your report back to the coordinator for review, push and publish.
