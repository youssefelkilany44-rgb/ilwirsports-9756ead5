# WORKER PROMPT — lane RV2: Review reminders server pipeline: leftovers

> Paste EVERYTHING below the line into one worker (Haiku 5.5, effort max, or any Claude/Codex session on the PC clone of the repo, branch `cloud/023`). One lane = one worker. Do not run lanes in parallel unless the table in `docs/agentic/bus/pc-lanes/README.md` says they are disjoint.

---

You are a worker on ILWIR SPORTS (repo = the PC clone of `youssefelkilany44-rgb/ilwirsports-9756ead5`, branch `cloud/023`).
The worktree may be SHARED with other workers: touch ONLY your allow-list. Work at maximum effort. Exact and evidence-based.
**Do not** commit, push, stage, stash, reset or checkout; do not run `tsc`, `vite build` or any install unless the lane says so
(the coordinator runs them); never call the Lovable agent; never print or write secrets; never apply migrations or run live SQL.
Read first: `AGENTS.md`, `docs/agentic/CLOUD_SESSION.md`, `docs/ai/GUARDRAILS.md`, `docs/agentic/OWNER_DECISIONS_2026-10-26.md`,
and the SESSION_BACKLOG rows named in your lane (`specs/023-session-lineup-and-clarity/SESSION_BACKLOG.md` §2 and §2b).
**Rules that break the build or the product** (violating any = rejected):
- In a `*.functions.ts` file a `*.server` module may only be imported inside a `.handler(` body. No `node:*`/`crypto`/`fs`/`path`
  in client-reachable files. `src/test/guardrail-*.test.ts` must stay green.
- Never ALTER `session_participants`; sessions/join/check-in/QR changes keep `node scripts/verify-session-core-contract.cjs` and
  `npx vitest run src/test/session-core-contract.test.ts` green (run them when the lane says CONTRACT: YES, and when in doubt).
- New SQL = new forward-only migration file, first line `SET lock_timeout = '8s';`, additive, idempotent where possible, header naming
  the purpose and a live verification SELECT. Never edit an applied migration. No TRUNCATE in refresh/cron functions.
- Never invent users, sessions, attendance, prices, XP amounts, reviews or prayer/mosque claims. HitPay stays sandbox.
- i18n: strings in all 7 locales (en, ms, ar, id, tr, ur, fr). Domain files live in `src/lib/i18n/domains/*.ts` (max 700 lines, never a
  spread inside); register a new domain file with one import + entry in `src/lib/i18n-domain-resources.ts`. Old `src/lib/i18n.tsx`
  still holds some keys (each locale has its own block). Source-text tests read via `src/test/helpers/i18n-domain-source.ts`.
- UI: mobile-first (375px is first-class), accessible (semantic HTML, labels, 44px targets, visible focus, aria-live for results),
  RTL-safe (logical properties), motion only under `motion-safe:`. Tone: disciplined, premium, respectful (Iman, Leadership, Workrate,
  Ikhlas, Respect). Generative sports visuals must show compression bottoms that fully cover the knees.
- TDD: write each test red first, then green, then a NEGATIVE CONTROL (mutate the behaviour it pins, see it go red, restore
  byte-identical, prove with `cmp`/md5). Prefer behaviour tests; say which of yours are source pins.
- New routes: do not edit `src/routeTree.gen.ts`; tell the coordinator to run `node scripts/regen-route-tree.mjs .`.
- Lint only your files: `npx eslint --fix <your files>`.
- Prefix anything you did not prove with `UNVERIFIED —`. Never claim tsc/build passed unless you ran it.

---

## YOUR LANE: RV2 — Review reminders server pipeline: leftovers

Already built (do NOT redo): `src/lib/session-review/{window,reminders,copy,reminders.server}.ts`, hook `src/routes/api/public/hooks/session-review-reminders.ts`, email templates `session-review-{host,player,headsup}.tsx` + registry entries, tests `023-review-reminders-plan/-copy/-hook`, `023-review-email-templates`. Planner windows: host_headsup [start-24h,start); player_headsup [start-12h,start); host_share_prompt [end+10m,end+6h); host_followup [end+24h,end+3d) only if <50% reviewed; player_review_prompt [end+30m,end+3d); player_final_reminder [end+3d,end+14d). 25 sessions / 200 deliveries per run. Email prefs: `profiles_private.notif_sessions`, `notif_session_emails`, `notif_minimal_mode`, quiet hours via `src/lib/quiet-hours.ts`.
YOUR TASKS:
1. `src/lib/session-reviews.nudges.server.ts` (`requestSessionReviewNudgesForHost`): select `moderation_status`; eligible = status `joined` OR (`attended` AND `attended_at`), and `(moderation_status ?? 'active') === 'active'`; still max one push per attendee, host-only, window-bound. Make `src/test/022-rv-nudges.test.ts` 13/13 green (2 red now).
2. MCP: `src/lib/mcp/tools/get-session-review-link.ts` and `host-request-reviews.ts`: select title, end_at, status. Before end: `review_status:'not_open'`, `review_url:null`, `whatsapp_text:null`, `reviews_open_at`, `reviews_open_label`, message containing the label and "when the session ends"; host_request_reviews returns `ok:false reason:'reviews_not_open_yet'` ("link will be available then") WITHOUT calling the nudge. Open: `review_status:'open'`, `review_url`, `whatsapp_text` from `buildReviewWhatsAppMessage` (includes the SESSION TITLE and says players earn XP). Closed: `'closed'`, no url, message contains "closed"; host_request_reviews → `errorResult code review_window_closed` without nudging. Cancelled: `'cancelled'`. Authorization unchanged. No new tools (MCP registry count stays 140... check the count test; it was 150 earlier in a different count, trust the test). Make `src/test/023-review-mcp-outputs.test.ts` 9/9 green (7 red now) and keep `022-rv-review-link`, `023-mcp-review-links`, `022-rv-mcp-content` green.
3. Add the three template names to `TRANSACTIONAL_TEMPLATES` in `src/lib/email/router.ts`.
4. Run the negative controls that were NOT run: quiet hours (planner+runner), cancelled/QA exclusion, 50% follow-up, dedupe, 25-session cap, counts-only response, email failure isolation, dedupe as idempotencyKey. Then guardrail test, session-core-contract, `api-hook-routes-registered`, `push-gate-r2-server-routes`, eslint on your files.
5. Humanizer/no-ai-slop pass on the three email bodies and `copy.ts` strings (load the skills; they were not run).
Coordinator after: `node scripts/regen-route-tree.mjs .`; cron SQL after Publish (below).
Cron SQL (apply after Publish; same style as `20261022096000_publish_cron_host.sql`): guard `pg_cron`, `pg_net`, vault `cron_secret`; `cron.schedule('ilwir-session-review-reminders','*/10 * * * *', $cmd$ SELECT net.http_post(url := 'https://ilwirsports.app/api/public/hooks/session-review-reminders', headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 60000) AS request_id; $cmd$)` (unschedule an existing job of that name first). NOTE `timeout_milliseconds := 60000` is mandatory (pg_net default 5 s).
Allow-list: those files + tests + `src/lib/email/router.ts`. CONTRACT: YES (nudges touch participants read path).

---

**Report format (final message):** `DID / EVIDENCE (red-first proofs, negative controls with counts, exact test lines) / FAILED /
BLOCKED / NOT DONE / NEXT / FILES (absolute paths) / SKILLS TABLE (only skills really loaded with the Skill tool) / self-score /10`.
