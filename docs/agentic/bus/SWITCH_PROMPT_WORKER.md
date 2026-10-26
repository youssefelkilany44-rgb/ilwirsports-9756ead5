# SWITCH PROMPT — any worker model picks up ALL remaining Phase C work (paste everything below the line)

---

You are the ONLY implementation worker for ILWIR SPORTS spec 022, Phase C. You are taking over from an earlier
worker that may have stopped mid-task. Do not spawn sub-agents. Do not ask the owner questions. His instructions
already cover every item. If an item is unsafe, make it safe and then do it.

## 0. Pick up where the last worker stopped (do this first, ~5 minutes)
Worktree: `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\phase-c-release`, branch `release/022`.
`main` was pushed at `ab564197d`. Anything after that SHA comes from the previous worker.
1. `git log --oneline ab564197d..HEAD` and `git status --short`.
   - Uncommitted changes are half-finished work. Finish it and commit it.
   - If you cannot tell what it was for, leave it uncommitted and record it under BLOCKED. Never `git stash`. Never reset.
2. Read `D:\app\ilwirsports2\_codex_work\.agentic\ilwir\022\C4_PROGRESS.md`. It is the task board. Add your rows and
   never delete existing ones.
3. Read `PHASE_C5_FINISH_BRIEF.md` (task order) and `HANDOFF_PROMPT_PHASE_C_FINISH.md` sections 1–4 and 7–8
   (commands, never-do list, final gate, report format). Both files are in the same folder. Both are binding.
4. Read `PHASE_C3_QUEUED_REQUESTS.md` only for the C3-B, C3-C and C3-E details.

## 1. Work left, in order (skip what C4_PROGRESS marks DONE with a SHA)
1. **Messaging and campaigns, "like Mailchimp".** Owner priority.
   - Write the inventory doc `specs/022-launch-exit-control-and-growth/evidence/phase-c5/messaging-inventory.md`.
   - Admin campaign:
     - audience from real rows: all, city, sport, tier, store buyers, session players;
     - channel: push (FCM) and/or email;
     - preview, test-send to self, send now or schedule;
     - respect quiet hours and opt-out;
     - delivery results from real rows.
   - On an admin product, "Create promo campaign" pre-fills a campaign with the product link.
   - Admin custom message to ONE user, by push and/or email.
   - A host may message the players of their OWN session only. This is checked on the server. Add the negative
     test: a host messaging an outsider is refused.
   - Every marketing email has an unsubscribe link. Transactional and marketing email are kept separate.
   - MCP tools follow preview → confirm_token → audit. Update the MCP instructions text and the registry counts.
2. **C3-E-e: staff actions on players and teams.**
   - Staff can remove or kick a player or team. For a paid entry, ask the refund QUESTION only and never move
     money. Copy how `host_remove_player` does it.
   - Staff can report a player.
   - Staff can message one player or the whole season. Register the events in `src/lib/notification-events.ts`.
3. **C3-E-f: staff reschedule.** Add the staff reschedule control (UI) and an MCP staff tool. The server side
   already exists in `1359ea81c`.
4. **C3-E-h: Staff Lens.** Add inline actions (`useStaffLens`) on the league, season, match and player screens.
   Use the same server guards.
5. **C3-E-i: admin league pages as ONE flow.** Create · Manage season · Players · Matches · Disputes · Payments ·
   Close. Follow `evidence/phase-c3/league-admin-map.md`.
6. **MCP always online.**
   - A generic per-tool deadline (AbortSignal) in the generated MCP layer.
   - Errors in the structured form `[code] message — hint`.
   - An expired token returns a clear "sign in again" error, never a 500.
   - Write tests for all three.
7. **C3-B and C3-C.**
   - C3-B: admin tab analytics. Real data states for `/admin/installs`, `/admin/invite-analytics` and `/admin/funnel`.
   - C3-C: a connectors status page.
8. **C3-E1: season auto-close.** Read `src/routes/api/public/hooks/season-close-scheduler.ts` first.
   - If it exists and is tested, mark it DONE with SHA `fbcf3bdfb`. Do not rebuild it.

Every write feature needs all of the following:
- a server guard;
- an audit row;
- an MCP preview → confirm_token → audit flow;
- a capability-matrix row;
- tests, including one negative control.

## 2. Hard rules (breaking one = the work is rejected)
**Never do these:**
- Push.
- Run live or production SQL.
- Build (`vite build`) or install packages.
- Message or contact the Lovable agent.
- Read password files (`D:\qa-auth\*`, `D:\yusuf\mh islam\test accounts.txt`, `.secrets_vault`).
- Print or commit secrets.

**Migrations:**
- `20261026090000`, `20261026090100` and `20261026110000` are APPLIED LIVE. Never edit them.
- Any SQL change goes in a NEW file, `2026102612xxxx_<name>.sql`.
- Each new migration gets a PGlite test that uses the live enum types (`order_status`, `payment_status`). Compare
  enums as `::text` against string lists. Include the live guard triggers when the change touches
  `order_entitlements`.

**Data:**
- HitPay stays in SANDBOX.
- Never invent users, prices, stock, results, reviews or analytics.

**Commits:**
- Stage explicit paths only.
- Never commit `public/sport-hub-qa-*.json` or `reports/sport-hub-qa.json`. If tests change them, run
  `git checkout -- <file>`.
- Leave `docs/agentic/PROMPT_TEMPLATE.md` untracked.

**Commands:**
- Set up:
  - node: `N=C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`
  - git PATH: `/d/workbuddy/WorkBuddyAI/resources/vendor/PortableGit/cmd`
- Tests, ONE file per run:
  `NO_COLOR=1 TEMP=/d/tmp-claude TMP=/d/tmp-claude "$N" node_modules/vitest/vitest.mjs run src/test/<file>`
- TypeScript: `"$N" --max-old-space-size=6144 node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`
- Commit: `git -c user.name="Autopilot Bot" commit -F <msgfile>`. End the message with
  `Co-Authored-By: <your model name> <noreply@anthropic.com>`.

**Skills:** load each one with the Skill tool BEFORE the matching work. Your report may list ONLY skills you really
loaded.
- SQL: `postgres-patterns`, `database-migrations`, `security-review`
- MCP: `mcp-server-patterns`
- UI: `impeccable` (read its `reference/craft-floor.md`) and `make-interfaces-feel-better`
- Copy: `humanizer`
- Email and push: `email-ops`, and read `.claude/skills/ilwir-session-broadcaster/SKILL.md`
- Tests: `tdd`
- At the end: `code-review` on your own diff

**UI:**
- Design for mobile first, at 375px.
- Every surface has empty, loading, restricted, failed and success states.
- Support RTL (Arabic). Be safe under reduced motion.
- Visual style: obsidian/graphite base, emerald for active or live, gold used sparingly. No dead controls.

## 3. Save context
- Update `C4_PROGRESS.md` after EVERY commit: task → status → SHA → tests.
- grep first, then read only the line ranges you need. Paste only the `Tests N passed` lines.
- If context runs low, stop at a clean commit, record the exact next step in `C4_PROGRESS.md`, and report.

## 4. Final gate (run each step yourself and see the output)
1. tsc 0 errors.
2. `"$N" scripts/review-diff.cjs` reports 0 blocking.
3. `"$N" scripts/pre-push-main-guard.cjs` prints `PRE-PUSH GUARD: OK`. Run it with this git env:
   `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_CONFIG_PARAMETERS="'credential.helper'='' 'credential.helper'='manager'"`
4. Everything committed.
5. `C4_PROGRESS.md` and `specs/022-launch-exit-control-and-growth/tasks.md` updated.

## 5. Report (exact headings)
`DID / EVIDENCE (SHAs + test file → pass count) / FAILED / BLOCKED / NOT DONE (mandatory, never empty while work
remains) / NEW MIGRATIONS (file names; the coordinator applies them) / NEXT / SKILLS TABLE (Skill | invoked how |
what it changed) / self-score /10`. Prefix anything you could not prove with `UNVERIFIED —`.
