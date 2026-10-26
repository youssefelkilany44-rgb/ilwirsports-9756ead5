# PHASE C — C5 FINISH BRIEF (single Haiku 5.5 worker, effort max) — 2026-10-26

Base rules: `HANDOFF_PROMPT_PHASE_C_FINISH.md` (same folder) sections 1–4 and 7–8 are BINDING. Task detail for
C3-B/C/E: `PHASE_C3_QUEUED_REQUESTS.md`. Previous worker's state: `C4_PROGRESS.md` (read the board, then continue it —
add your rows, do not delete theirs). Worktree `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\phase-c-release`,
branch `release/022`. Do NOT push, do NOT run live SQL, do NOT build/install, do NOT contact Lovable.

Migrations 20261026090000 / 090100 / 110000 are APPLIED LIVE by the coordinator. Never edit an applied migration —
any SQL change is a NEW forward migration with a later timestamp (`2026102612xxxx_…`).

## Skills — you MUST load with the Skill tool and list truthfully (the last worker loaded none; that is a defect)
- Before any SQL/RLS: `postgres-patterns`, `database-migrations`, `security-review`.
- Before MCP tools: `mcp-server-patterns`.
- Before UI: `impeccable` (read its `reference/craft-floor.md`), `make-interfaces-feel-better`; copy: `humanizer`.
- Before email/push: `email-ops` (or `marketing-email-strategist`) + read `.claude/skills/ilwir-session-broadcaster/SKILL.md`.
- Tests: `tdd`. At the end review your diff with `code-review`.

## Context-saving
Update `C4_PROGRESS.md` after EVERY commit. grep first, read line ranges. Paste only `Tests N passed` lines.

## Order (stop at a clean commit boundary if context runs low; record exactly where)
1. **Messaging & campaigns ("like Mailchimp")** — FIRST, owner priority. Inventory first (write
   `specs/022-launch-exit-control-and-growth/evidence/phase-c5/messaging-inventory.md`: what exists for
   `notification_campaigns`, `admin_send_promo_campaign`, `admin_campaign_action`, `host_message_players`,
   `sendPush`/FCM, Resend/email, opt-out/unsubscribe, quiet hours). Then close the gaps, with tests:
   - Admin campaign: audience from REAL rows (all / city / sport / tier / store buyers / session players), channel push
     and/or email, preview, test-send to self, send now or schedule, quiet hours respected, opt-out respected,
     delivery results from real rows (sent/failed; opened only if tracked).
   - Store promo: "Create promo campaign" on an admin product pre-fills the campaign with the product link.
   - Custom message to ONE user (push and/or email) by admin; a session HOST may message players of their OWN
     session only (server-checked; negative test: host → outsider refused).
   - Email: unsubscribe link in every marketing email; transactional vs marketing separated; no secrets in UI.
   - MCP: admin campaign create/preview/send + custom user message (preview → confirm_token → audit), host tool scoped
     to own sessions. Update MCP server instructions text + registry counts/pins.
2. **C3-E-e** staff remove/kick player or team (paid → refund QUESTION only, never moves money, like
   `host_remove_player`), report a player, message one player / whole season (register events in
   `src/lib/notification-events.ts`; reuse the step-1 sender).
3. **C3-E-f UI + MCP**: staff reschedule control on match/admin screens + MCP staff tool (server side exists, 1359ea81c).
4. **C3-E-h** Staff Lens inline actions (`useStaffLens`) on league/season/match/player screens — same server guards.
5. **C3-E-i** admin league pages as ONE flow (Create · Manage season · Players · Matches · Disputes · Payments · Close),
   following `evidence/phase-c3/league-admin-map.md`.
6. **MCP always-online remainder**: generic per-tool deadline (AbortSignal) in the generated MCP layer; structured
   `[code] message — hint` errors; expired token → clear re-auth error, not 500. Tests.
7. **C3-B** admin tab analytics (`evidence/phase-c3/admin-tabs.md`; known defects `/admin/installs`,
   `/admin/invite-analytics`, `/admin/funnel` data states) then **C3-C** connectors status page.
8. **C3-E1** season auto-close scheduler only if PHASE_C3_QUEUED_REQUESTS.md says it is still open (the coordinator
   believes fbcf3bdfb built it — verify by reading `src/routes/api/public/hooks/season-close-scheduler.ts` first;
   if it exists and is tested, mark DONE with that SHA, do not rebuild).

Each item: server guard + audit + MCP preview→confirm_token→audit + capability-matrix row + tests + a negative control.

## Final gate
tsc 0 · `node scripts/review-diff.cjs` 0 blocking · pre-push guard `PRE-PUSH GUARD: OK` (env from HANDOFF §2) ·
all committed (explicit paths; never commit `public/sport-hub-qa-*.json` / `reports/sport-hub-qa.json`) ·
C4_PROGRESS.md + specs tasks.md updated. Report per HANDOFF §8 incl. NEW MIGRATIONS + a real SKILLS TABLE.
