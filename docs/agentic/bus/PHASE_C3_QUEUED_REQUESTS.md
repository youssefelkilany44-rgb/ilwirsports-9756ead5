# PHASE C.3 — queued owner requests (run AFTER the Phase C.2 Haiku worker reports; still Phase C)

Recorded 2026-10-24 by Opus from the owner's message. Do not start until C.2 is reviewed, migrations probed, pushed.
Same rules as PHASE_C2_HAIKU_PROMPT.md (one Haiku 5.5 worker, effort max, no sub-agents, no push, no live SQL).

## C3-A Admin navigation completeness (owner: "many admin URLs are reachable only by typing the URL")
- Inventory every `src/routes/admin*.tsx` route (incl. `admin.store.*`, articles, SEO, payments, reviews, features,
  growth, payments-health, …) vs. what the admin shell / sidebar / sub-tab bars actually link to. Every admin route must be
  reachable by clicks from `/admin` (tab → sub-tab), or be deliberately hidden with a written reason.
- Categorise admin into clear sections with one-line purpose per tab (owner wants to "easily understand what it should do"):
  e.g. Overview · Store (products, orders, refunds, promos, marketing, feeds, settings) · Content (articles, SEO, Google
  index) · Community (sessions, clubs, leagues, reviews, moderation) · Members (users, memberships) · Payments (HitPay
  settings from C2-05, health, webhooks) · Growth/Analytics · Ops (errors, feature flags, MCP, audit log).
- Admin STORE is the top priority, then articles / SEO / Google.
- Read Phase 0 (PRD/BRD + PIP) for the admin requirements first: search `specs/**`, `docs/**` for PRD/BRD/PIP and
  "admin" (brain query too) — use them as the source of what each tab must do.

## C3-B Every admin tab works "like professional apps"
- For each tab: inputs validate, actions do what the label says, outputs/analytics are REAL data (never invented, never
  placeholder numbers), empty/loading/error/restricted/success states exist, 375px usable, no dead controls.
- Analytics must answer: what users do, which errors users hit, where users get stuck (funnels/drop-offs), per surface.
  Use existing telemetry tables (error reporter, mcp_tool_calls, commerce events, notification history…) — find with grep;
  only build what is missing, from real rows.

## C3-C Connectors
- Review every connector the app uses (Google Search Console / indexing, GA4, Meta, TikTok, Google Merchant feeds,
  HitPay, Resend/email, FCM push, Lovable-provided integrations). Check Lovable docs/guide for each connector
  (https://docs.lovable.dev/integrations/introduction) and make sure the admin shows each one's status truthfully
  (connected / not connected / last success / last error) with a working "how to connect" link. No secrets displayed.

## C3-D Phase D additions (append to PHASE_D_ADDENDUM.md)
- Live admin crawl: every admin route reached by clicks only (no typed URLs), every tab/sub-tab, every action, real data
  check, per role (admin, store_manager, moderator, tournament_manager, plain user → refused). Evidence per route.
- User-behaviour/error analytics verified against real live rows.

## Also pending from earlier owner messages (do not forget)
- 095000 applies right AFTER owner Publish; then /version.json + 10x probes.
- 122 older untracked migration files → run C2-09 probe on live, apply only truly missing ones.
- Owner name: typed "Yusuf Hatim", CV file says "Hatem" → confirm spelling with owner.
- HitPay stays sandbox; sandbox webhooks are set in HitPay dashboard; live not set yet.
- Store is FINAL after C.2/C.3 — owner will not iterate on the store again.
- After all: push → owner Publish → apply 095000 → give owner the Phase D prompt.

## C3-E Flex League + Team League — full ILWIR staff control (owner 2026-10-24, "details matter")
Scope: ILWIR staff (admin/super_admin, competition staff roles) get FULL control of every Flex League and Team League,
both (a) in the app when Staff Lens is ON, and (b) in the admin panel sub-tabs, and (c) through the MCP connector.
- Lifecycle: create a league / season, edit everything (incl. entry price — only for future payments; paid entries keep
  their price; changes audited), open/close registration, re-open a closed season (reason + audit; standings/honours
  rules stay consistent), hide, archive, delete (delete only when nothing paid/played; otherwise archive — explain why).
- People: kick / remove a player or team (paid → refund question, same as sessions), delete, report, message players
  (single + all in season) with a reason that the player sees; staff see each player's errors/blocked actions
  (failed joins, conduct gate refusals, payment failures, disputes) from real telemetry rows.
- Matches: reschedule, void, set/override results, resolve disputes, walkovers, close season — reuse the existing server
  paths (flex-leagues.functions.ts, leagues.functions.ts, season-close-readiness) — never a second implementation.
- Admin UX: today's flex/team league admin sub-tabs are confusing. Map every input → backend → output, remove dead or
  duplicate controls, one clear flow per job (Create · Manage season · Players · Matches · Disputes · Payments · Close).
  Professional, premium, 375px, every state designed.
- Staff Lens: when ON, every league/season/match/player surface shows the staff actions inline (same server guards).
- MCP: admin accounts can do all of the above via tools (preview → bound confirm_token → audit), incl. create/delete
  league; update the server-instructions string with a clear "LEAGUES (staff)" playbook for connected agents.
- Security: every write server-guarded (staff role check server-side, never UI-only), RLS intact, no service role
  without a staff guard (T025), privilege-baseline entries for new definer RPCs, PGlite tests for new SQL.

## C3-F MCP completeness re-check (owner: "don't forget anything")
Re-verify the MCP covers everything asked earlier: store (C2-07), sessions (host + staff tools), leagues (C3-E),
articles/SEO, reviews, members, payments health, feature flags, errors. Produce a coverage table in
`specs/005-mcp-staff-operations/capability-matrix.md` (job → tool → guard → confirm → audit → test).

## Owner decision still pending
- `20260904030300_season_close_cron.sql` (daily auto-close of active seasons past end_date) — NOT applied; owner yes/no.

## C3-E1 Season auto-close scheduler — rebuild, then the coordinator enables the cron (owner: apply ALL SQL; decided)
Live evidence 2026-10-24: `src/routes/api/public/hooks/season-close-scheduler.ts` and `src/lib/leagues/season-close.ts`
(`executeSeasonCloseWorkflow`) read `league_seasons.end_date` (live column is `ends_at`) and table `league_matches`
(does not exist; real tables `league_fixtures`, `flex_matches`). Live statuses: `active` (1), `open` (4).
- Rebuild the scheduler on the canonical paths only: readiness = `getSeasonCloseReadiness` /
  `season-close-readiness.functions.ts` rules (W4: not confirmed/void = unplayed, pending_confirm counts, disputes block),
  close = `closeLeagueSeason` (team) / `closeFlexSeason` (flex, incl. resume-on-stranded-final). Never a second engine.
- Auto-close ONLY when readiness isReady (all played, no disputes, end date passed, has matches). Otherwise do nothing
  destructive: notify the organizer + ILWIR staff once per day what blocks the close (dedupe key per season per day).
- Seasons with status `active` or `open` and `ends_at <= now()`. Idempotent; a second run is a no-op.
- Tests: wrong-column/table negative control (old code fails), not-ready season untouched, ready season closed once,
  flex + team, cron auth required (requireCronAuth).
- When done, write in the report: "C3-E1 ready — coordinator may apply 20260904030300_season_close_cron.sql".
