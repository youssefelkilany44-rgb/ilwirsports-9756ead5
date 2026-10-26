# PHASE C — FINISH BRIEF (single Haiku 5.5 worker, effort max) — 2026-10-26

Base rules: `HANDOFF_PROMPT_PHASE_C_FINISH.md` (same folder) sections 1–4 and 7–8 are BINDING (commands, never-do
list, change rules, final gate, report). Task detail for C3-B/C/E: `PHASE_C3_QUEUED_REQUESTS.md`.
Worktree: `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\phase-c-release`, branch `release/022`.

## Context-saving (owner asked)
Keep a running progress file `D:\app\ilwirsports2\_codex_work\.agentic\ilwir\022\C4_PROGRESS.md`
(task id → status → commit → tests). Update it after EVERY commit. Read only the parts of files you need (grep first,
then read line ranges). Never paste whole test output — only the `Tests N passed` line. If your context feels large,
write the progress file, commit, and continue from it.

## Skills & experts to load (Skill tool) and WHEN — list them truthfully in the report
- Before SQL/RLS: `postgres-patterns`, `database-migrations`, `security-review`.
- Before MCP tools: `mcp-server-patterns`.
- Before any UI: `impeccable` (read its `reference/craft-floor.md`), `make-interfaces-feel-better`; copy: `humanizer`.
- Before email/FCM work: `email-ops` or `marketing-email-strategist`, plus repo skill `.claude/skills/ilwir-session-broadcaster/SKILL.md` (read the file).
- Before store checks: repo skills `.claude/skills/ilwir-admin-orders/SKILL.md`, `.claude/skills/ilwir-product-media-standard/SKILL.md`.
- Tests: `tdd`. Review your own diff at the end: `code-review`.

## 0. Pick up the half-done correction (FIRST)
Uncommitted in the worktree (another agent stopped mid-way): `src/lib/admin-league-lifecycle.functions.ts`,
`src/lib/mcp/tools/staff-manage-league-lifecycle.ts`, `src/routes/admin.leagues.$leagueId.tsx`,
`src/test/022-c3-league-lifecycle.pglite.test.ts`, `src/test/022-c3-mcp-league-lifecycle.test.ts`, new
`supabase/migrations/20261026110000_league_lifecycle_season_delete_and_confirm_state.sql`.
Finish the three review findings, then commit:
1. Re-open refuses hidden/archived/draft parent leagues and hidden seasons.
2. MCP confirm binds EVERY editable field and the SQL function re-checks the expected state under the row lock
   (`SELECT … FOR UPDATE`) before writing.
3. Season delete: guarded + audited preview → confirm (server fn, MCP, admin UI with localized control). Refuse when
   any paid/pending payment, entrant, played or scheduled match exists — show why and offer Archive.
Run both test files + tsc + review-diff. Update `specs/022-launch-exit-control-and-growth/tasks.md` (C3-E-c) with the
real SHAs (the earlier "completion" note bc30a783e is stale — correct it).

## 1. C3-E remainder (d–i), in order
d. Entry price edit → future payments only (paid/pending keep their price; test proves it), audited old/new.
e. Staff remove/kick player or team (paid → refund QUESTION, never moves money, like `host_remove_player`), report a player,
   message one player or the whole season (reason visible to player; register new events in `src/lib/notification-events.ts`).
f. Staff flex-match reschedule via `rescheduleFlexMatch` (staff skip only the participant check; keep CAS + ledger).
g. Per-player issues view from REAL rows only (failed joins, conduct refusals, payment failures, disputes).
h. Staff Lens inline actions (`useStaffLens`) on league/season/match/player screens — same guards.
i. Admin league pages as ONE flow: Create · Manage season · Players · Matches · Disputes · Payments · Close; doc
   `specs/022-launch-exit-control-and-growth/evidence/phase-c3/league-admin-map.md`.
Each: server guard + audit + MCP preview→confirm_token→audit + registry counts + capability-matrix row + tests + negative control.

## 2. Messaging & campaigns (owner: "like Mailchimp")
Inventory what exists first (search: `campaign`, `broadcast`, `notification_campaigns`, `sendPush`, `fcm`, `resend`,
`admin_send_promo_campaign`, `host_message_players`, `ilwir-session-broadcaster`). Then make sure, with tests:
- Admin campaigns page: audience picker (all users / segment: city, sport, tier, store buyers, session players — from real
  rows), channel FCM push and/or email, preview, test-send to self, schedule or send now, quiet hours respected,
  opt-out respected (never message users who opted out), delivery results (sent / failed / opened if tracked) from real rows.
- Store promo: from an admin store product, "Create promo campaign" pre-fills a campaign with that product link.
- Custom message to ONE user (push and/or email) by admins — and by a session HOST to players of their own session only.
- MCP: admin tools for campaign create/preview/send and custom user message (preview → confirm_token → audit; host tool
  scoped to own sessions). Update the MCP server instructions text.
- Email: unsubscribe link in every marketing email; transactional vs marketing separated. No secrets in UI.

## 3. MCP connector "always online" (owner)
Check `src/lib/mcp/index.ts`, the MCP route(s) under `src/routes/api/**/mcp*` and auth/OAuth handling: health endpoint
answers fast; tool errors return structured `[code] message — hint` (never crash the server); token expiry returns a clear
re-auth error (not a 500); timeouts on outbound fetches; no tool can hang the request (AbortSignal). Add tests. Add a
Phase D row to verify uptime/re-auth live.

## 4. Double-check (owner: shared links + store) — run, fix any red, record results
Sessions (most shared links): run every test file matching `src/test/*session*`, `*join*`, `*share*`, `*checkin*`, `*qr*`,
`*waitlist*` one at a time; run `node scripts/verify-session-core-contract.cjs`. Session share links: `/session/$slug`
and `/sessions/$sessionId` OG/preview, join as guest → sign-in → back to session, full/locked/cancelled/past states.
Store, every product kind (physical, digital, power-up/boost, bundle/package, free claim, membership): run every
`src/test/*store*`, `*product*`, `*commerce*`, `*checkout*`, `*order*`, `*hitpay*`, `*refund*` test file. Fix real
failures (compare with origin/main baseline worktree `D:/tmp-claude/basewt` before calling anything pre-existing).
Write `specs/022-launch-exit-control-and-growth/evidence/phase-c4/regression.md` (file → result → fixed?).

## 5. C3-B admin tabs analytics + C3-C connectors page — as in PHASE_C3_QUEUED_REQUESTS.md
Known likely defects (from a prior audit): `/admin/installs`, `/admin/invite-analytics`, `/admin/funnel` data states.

## Final gate (always)
tsc 0 · review-diff 0 blocking · pre-push guard `PRE-PUSH GUARD: OK` (if `git fetch` fails inside the guard, run it
with the exact env from HANDOFF_PROMPT §2; never claim OK without seeing the line) · everything committed ·
C4_PROGRESS.md + tasks.md updated. Report per HANDOFF_PROMPT §8 incl. NEW MIGRATIONS. Do NOT push.
