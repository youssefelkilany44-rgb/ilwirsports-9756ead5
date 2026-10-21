# Feature Specification: Launch exit, full staff control, HitPay live and AdSense growth

**Feature Branch**: `fix/017-launch-blockers` (spec 022; lanes run on `phase-e/<lane>` branches)
**Created**: 2026-10-21
**Status**: Phase A — ready for implement
**Input (owner, 2026-10-21):**
- finish everything left from Phase D;
- flip HitPay to live;
- the MCP must take full control of the app ("see everything, see what users are doing, the store, head to toe");
- admins and staff lens control everything, down to the tiny details;
- zero errors on store, sessions, flex league and team league;
- user journeys and code of conduct for flex and team leagues;
- articles running automatically (daily or every 2 days) with the humanizer skill, for AdSense approval;
- fold every unfinished task from every older spec into this one.

**Sources, each with its own ID prefix:**

| Prefix | Source |
|---|---|
| `PD` | Phase D ledger (`specs/021-trust-admin-mcp-closure/evidence/phase-d/PHASE_D_LEDGER.md`) |
| `HP` | HitPay preconditions (`src/lib/hitpay-mode.ts`, `specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md`) |
| `MC` | MCP / admin gap map (2026-10-21 repo scan) |
| `LG` | league journey and conduct scan |
| `AD` | AdSense / SEO gap scan |
| `LED` | cross-spec open-items inventory: 202 open tasks across specs 001–020, 368 RUNTIME_GAP dispositions, 140 checklist items, 27 owner-ledger rows |

---

## User Scenarios & Testing

### US1 — Zero customer-visible errors on the four core journeys (P1)

A player or buyer completes **store**, **sessions**, **flex league** and **team league** journeys on
`https://ilwirsports.app` at 375 px, in EN and AR, and never sees an error boundary, raw technical text, a dead button,
or a stuck state.

**Independent test:**
- re-run the Phase D lane scripts (`scripts/qa/d2-*`, `d3-*`, `d5-*`, `d678-*`) on the published SHA;
- the `admin_get_recent_store_errors` and `client_errors` diff against the G5 baseline is **0 new groups**.

**Acceptance:**
1. **Given** the deployed fixes in `e74ec359d`, **when** the lanes run, **then** D3-F4, D3-F6, D4-F2, D8-F1/F2,
   D12-F1 and P0-1/3/4/7 are LIVE-PROVEN.
2. **Given** a flex season with a real fixture, **when** two players propose → accept → check in → report → confirm
   (and separately dispute → staff resolves), **then** standings update once and the timeline shows every step
   (PD D6-F1).
3. **Given** a team league season, **when** the organizer generates fixtures → captains sign the sheet → a dispute is
   resolved → the season closes, **then** standings equal a server recompute (PD D7).
4. **Given** `/sessions`, **when** a user taps a tab or filter, **then** INP p98 < 200 ms (PD D11-F1b), and `/info`
   and `/recap` show no scaffold copy (PD D5-F2).

### US2 — Staff and the MCP can see and act on everything, safely (P1)

The owner, as admin, uses the ilwirsports MCP connector (and the admin UI / staff lens) to see what users do, see every
error, and act on every domain. Each action:
- is permission-checked on the server;
- requires a stated reason;
- is preview → confirm for destructive or money changes;
- writes one audit row.

**Independent test:**
- for each domain in FR-020..FR-036, call the MCP tool as admin (allowed + audit row) and as a player (refused, no
  row written);
- check that worship data never appears.

**Acceptance:**
1. **Given** a user id, **when** the admin calls `admin_user_activity_timeline`, **then** they get the user's journey
   events (signups, sessions, orders, joins, errors). There are no worship events, no raw tokens, and phone/email are
   masked unless the contact-directory tool is used with a purpose.
2. **Given** a disputed flex match, **when** staff calls `staff_flex_match_action{action:'resolve'|'void'|'force_confirm'}`
   with a reason, **then** the same server path as `/admin/flex-disputes/$matchId` runs and the audit row exists.
3. **Given** `admin_select` on `profiles`, **then** sensitive columns are masked or denied (MC privacy gap).

### US3 — HitPay goes live safely (P1, owner-gated)

Real customers pay with Card / FPX / DuitNow in MYR. Rollback to sandbox takes one secret change.

**Independent test:** the runbook gates G1–G6 are green. Then an RM 1 live purchase reaches `paid` only through the
verified webhook, refunds end to end, and `/admin/payments-health` reads `live`.

**Acceptance:**
1. **Given** the gates are green and the owner has pasted `HITPAY_LIVE_API_KEY`, `HITPAY_LIVE_SALT` and
   `HITPAY_LIVE_WEBHOOK_SALT` into Lovable Secrets, **when** the owner sets `HITPAY_MODE=live` and Publishes,
   **then** checkout lands on the live HitPay host with no "sandbox" in the URL.
2. **Given** a webhook with a wrong HMAC, **then** 4xx and no order change.
3. **Given** a refund larger than the remaining paid amount, **then** it is refused (FR-012).

### US4 — Fair-play rules every player actually agrees to (P2)

Flex players and team captains see the season's code of conduct in their language. Their acceptance is recorded on the
**server** (today it is a client checkbox plus localStorage only), and staff can see who accepted which version.

### US5 — AdSense approval through real, people-first content (P2)

The site passes Google's people-first and low-value-content review.
- **Trust and policy pages:** about, contact, privacy, terms, cookies, disclaimer and editorial policy.
- **Crawler access:** `Mediapartners-Google` allowed; QA JSON files not public.
- **Content:** 15–20 strong articles published on a drip schedule by the `ilwir-article-engine` skill, with a mandatory
  humanizer pass and real ILWIR data in every article.

**Independent test:** the MCP `site_adsense_readiness` tool returns all checks green. 15+ published articles exist,
each with readiness ≥ 60 and `metadata.sources` present.

### US6 — Nothing from older specs is silently lost (P2)

Every open item from specs 001–021 (and the owner ledgers) ends with one disposition:
`CLOSED-PROVEN` (with evidence), `STALE` (with the superseding commit/spec), `OWNER`, or a new spec-022 task.

### Edge cases

- **HitPay:** webhook arrives before the redirect; replayed 3×; out of order; live salt vs sandbox salt; the
  `payment_mode` of old sandbox orders after the flip (`mode_unknown` must not fall back to ambient env, HP B11).
- **Memberships:** two active rows; a row active past `period_end` (PD 7a).
- **Flex:** a match with no venue; a no-show; a walkover; a timeout auto-confirm; a duplicate result submit from two
  devices.
- **Team league:** a cross-season duplicate player; captain transfer mid-season; a disputed sheet after auto-confirm.
- **MCP:** a stale preview token; a rate limit; a token without `offline_access`; a call on a deleted record.
- **Articles:** the scheduled slot is already taken; `published_at` is null with status scheduled (AD gap 6); a product
  is deleted and its article stays published (PD D11-F9).

---

## Requirements

### A. Phase D exit (zero errors) — US1

- **FR-001 (PD A0).** After the owner Publishes `fix/017-launch-blockers`, prove every FIXED-UNDEPLOYED ledger row
  live, binding the evidence to `/version.json`.
- **FR-002 (PD D6-F1).** The flex match flow is reachable end to end. Readiness refuses READY on an empty season.
  A real flex fixture is created through the app's own propose flow.
- **FR-003 (PD D11-F1b).** `/sessions` INP p98 < 200 ms. Also measure `/` and `/leagues`.
- **FR-004 (PD D5-F2, D5-F1, D5-F3).** No scaffold copy on session info/recap; a private host never gets a dead join
  link; no "account changed" race.
- **FR-005 (PD D5 journeys).** Paid join (DuitNow QR), host decision, refund on a paid seat, waitlist promotion,
  leave/removal and QR check-in, all proven live.
- **FR-006 (PD D7).** Fixture → team sheet → two-captain sign-off → dispute → result → standings → close, proven live.
- **FR-007 (PD D2-F2, D3-F1/F2/F3/F5/F7/F8, D4-F3/F4).** The store defects are fixed:
  - `member_discount_pct` recorded;
  - publish idempotent;
  - package errors specific;
  - variants not unlinked;
  - store_manager denial notice;
  - preview empty state not logged;
  - no paid orders without items;
  - consistent store_manager gating.
- **FR-008 (PD D10-F1..F5).** anon/authenticated EXECUTE revoked where not needed:
  - AOV and GWP RPCs;
  - `has_role` answers only for `auth.uid()`;
  - tier lookup self-only;
  - `session_participants` column grants;
  - no security comments in the client bundle.
- **FR-009 (PD D11-F1a/F2..F7).** `/leagues` CLS < 0.1, `/` LCP < 2.5 s, a11y fixes (aria, named map markers,
  44 px targets, labels, heading order), and an owner decision on public session indexing.
- **FR-010 (PD D9-F1, D9-F2b, D8-F3).** MCP hints are consistent, the consent page has no console error, and
  `nearest_mosque_retry` carries `attempt`.
- **FR-011 (PD 7a).** The tier picker is proven for duplicate and stale rows. An expiry job flips stale rows. A new
  subscription supersedes the old one.
- **FR-012 (PD P0 #5).** Refunds are enforced in the DB:
  - only when the order or payment status allows it;
  - cumulative refunds ≤ amount paid;
  - concurrency-safe (two parallel refunds cannot exceed it).
  - The rule text is the owner's (clarify Q1).
- **FR-013 (PD D12).** The TestSprite suite covers every CUJ on the live URL, then `speckit-converge` for 021 + 022.

### B. HitPay live — US3 (owner-gated per Constitution VI)

- **FR-014 (HP B13).** Runbook gates G1–G6 proven:
  - fixes published;
  - no stuck paid-delivery jobs;
  - cron secret rotated;
  - QA admin roles removed;
  - one sandbox refund;
  - one sandbox purchase each of physical, digital and membership.
- **FR-015 (HP B25–B27).** Fix the stale docs: the ledger's `HITPAY_API_KEY` instruction (it must be
  `HITPAY_LIVE_*`), and the wrong line citations in the runbook.
- **FR-016 (HP B6, B17).** `/admin/payments-health` and a new MCP `admin_payments_health` show
  `live credentials present: yes/no` (names only) before the flip.
- **FR-018 (HP, owner Q4).** The flip happens only after the Phase D report shows **100%** of non-owner checks
  passing. It runs as the separate occasion prompt `HITPAY_FLIP_PROMPT.md`. Before it, research the latest official
  HitPay docs, API changes, CLI, the HitPay MCP connector and agent skills, and record them in
  `docs/hitpay-latest.md` (T114).
- **FR-017 (HP B18–B20).** The flip and rollback are executed by the **owner**. The agent verifies:
  - live host;
  - RM 1 purchase paid via webhook;
  - refund;
  - a membership test;
  - rollback documented.

### C. Full staff and MCP control — US2

Every tool listed in FR-020..FR-036 must be:
- server-authorized (`requireAdmin` / `requireStaff` from `src/lib/mcp/_admin.ts` / `_staff.ts`);
- reason-required;
- preview→confirm for writes;
- logged (`mcp_tool_calls` plus `admin_audit_log` or `store_audit_log`).

None may expose worship data. None may unmask phone or email except via `admin_user_contact_directory`.

- **FR-020** `admin_user_activity_timeline` wraps `listUserJourney` and `getPlayerActivity`.
- **FR-021** `admin_live_pulse` (`getLivePlayerPulse`) and `admin_recent_signups`.
- **FR-022** `admin_errors`: client_errors for all routes, plus server `getErrorOccurrences`, SW and RPC errors,
  grouped, with a baseline diff.
- **FR-023** `admin_sessions`: list or search all sessions; `admin_session_action` to cancel any session with a
  reason (via `cancelStaffSession`). The generic admin_* writes to `sessions` stay blocked; verify and enforce.
- **FR-024** `staff_flex_match_action`: resolve / void / force_confirm (`adminResolveFlexDispute`, `voidFlexMatch`,
  `forceConfirmFlexMatch`). Also `staff_close_flex_season` (`closeFlexSeason`).
- **FR-025** `staff_team_league_action`: generate fixtures, approve or reject a registration, enter or confirm a
  result, reopen a sheet.
- **FR-026** `staff_club_action`: feature / suspend / listing kind.
- **FR-027** `store_create_article` (draft → readiness gate → schedule) and `store_delete_article`.
  `store_set_article_status` runs `buildReadinessReport` and requires `published_at` for scheduled (AD gap 6).
- **FR-028** `admin_qa_data_cleanup`: dry-run list of QA / test / probe rows across products, articles, sessions,
  clubs, leagues and tournaments; apply only after the owner confirms per batch.
- **FR-029** `seo_route_audit`: sitemap plus key routes, giving status, title, meta, word count, canonical, robots,
  JSON-LD and the AdSense tags. Also `site_adsense_readiness`: ads.txt, robots `Mediapartners-Google`, trust pages
  200, loader present, article count.
- **FR-030** `admin_membership_action`: view / grant / revoke / reset test (`membership-admin.functions.ts`).
- **FR-031** `admin_campaign_action`: create / update / cancel / schedule campaigns and broadcasts.
- **FR-032** `admin_feature_flags`: read and set via a new server function. The browser-direct writes in
  `admin.features.tsx` move to that server function with an audit row.
- **FR-033** `admin_user_action`: suspend / classify; role grant and revoke are **super_admin only**, with a second
  confirmation.
- **FR-034** `admin_payments_action`: approve or reject a manual payment, payout mark paid/failed, webhook retry.
- **FR-035** `admin_security_findings`: list / update.
- **FR-036 (MC privacy).** `admin_select` masks or denies sensitive `profiles` columns (phone, email, country, bank)
  and every worship table. A test enumerates the denied and masked set.
- **FR-037 (MC staff lens).** Every `staff-surfaces.functions.ts` action proves a **server-side** role check. Add
  tests for player → refused with no write.
- **FR-038 (MC admin UI gaps).** Add these admin surfaces:
  - an all-sessions list (`/admin/sessions`) with search, cancel (with reason) and roster view;
  - a promo-codes admin page;
  - a recent-signups view;
  - a UI for `archiveCompetitionTestData` (owner-confirmed).

### D. League journeys and code of conduct — US4

- **FR-040 (LG).** A server-side conduct acceptance record: table `league_conduct_acceptances` (user, season, role
  player/captain, conduct version hash, accepted_at).
  - `joinFlexDivision` and `registerForLeagueSeason` refuse without an acceptance for the current version.
  - The localStorage honours flag stays a UX cache only.
- **FR-041 (LG).** The conduct and honours-code text is localized in the 7 app languages via `src/lib/i18n.tsx`. A
  season's `code_of_conduct_md` overrides the default.
- **FR-042 (LG).** Flex steps with no UI or server path are each built or explicitly declared out of scope with an
  owner decision:
  - reschedule;
  - walkover / no-show / expiry;
  - the organizer's flex season close;
  - archive and honours finalize.
- **FR-043 (LG).** One `autoConfirmStaleMatchSheets` (there are duplicates today, in `league-sheet-confirm.functions.ts`
  and `leagues.functions.ts`); all callers point at the kept one.
- **FR-044 (LG).** The team organizer's dispute-resolution action is reachable in the console and audited.
- **FR-046 (LG, owner Q3).** The flex ladder conforms to `10-COMPETITION-SYSTEM.md` §5–§6. Each rule is proven by a
  test; any mismatch is fixed or recorded as an owner decision:
  - divisions E/A/B/C/V (V plays only V);
  - Honours scoring: Win 5, super-tie-break loss 3, at least 3 games in a lost set 1, loss 0;
  - cross-division: beating a higher division ×2, a lower one ×0.5, and B = C;
  - same-opponent cap: 2 (singles) / 4 per pair (doubles) per season;
  - no result without complete match-QR attendance;
  - the winner reports, the opponent confirms or disputes within 48 h, and an hourly auto-confirm runs;
  - a dispute goes to the organizer with both submissions side by side;
  - the top N per division seed a playoff tournament; promotion and relegation are suggested;
  - Quick Guide tap-to-open sheets on the league and match pages;
  - conduct per season with an "I commit" gate (step 3 of the join flow);
  - zero tolerance for harassment; a guardian is required under 18.
- **FR-045 (LG).** `docs/journeys/flex-league.md` and `docs/journeys/team-league.md`: screen-by-screen journeys (route,
  server function, states, conduct step), generated from the code and checked by a test that each route exists.

### E. AdSense and the content engine — US5

- **FR-050 (AD B1).** `public/robots.txt` gets an explicit `Mediapartners-Google` group. The QA JSON files are
  removed from `public/`, or disallowed and moved.
- **FR-051 (AD).** Standalone `/cookies`, `/disclaimer` and `/editorial-policy` pages, linked in the footer. `/faq`
  becomes indexable.
- **FR-052 (AD).** A named founder author page plus `Person` JSON-LD (the owner supplies the bio). Articles link the
  editorial policy.
- **FR-053 (AD gap 4).** Price ranges and counts on programmatic city/sport pages come from real session data (no
  hard-coded "RM10–RM30"); the FAQs are data-driven.
- **FR-054 (AD gap 5, PD D11-F9).** Template product articles are noindex until enriched. Deleting a product
  unpublishes its article.
- **FR-055 (AD).** The publish cron uses the production host, not a hard-coded lovable.app host.
- **FR-056 (AD).** The `ilwir-article-engine` skill (`.claude/skills/ilwir-article-engine/SKILL.md`) runs on a
  schedule (default every 2 days, 20:00 MYT). Every run:
  - takes the topic from `docs/content/article-queue.md`;
  - uses real data;
  - passes humanizer → `no-ai-slop` (0 flags) → readiness ≥ 60;
  - schedules one slot.
- **FR-057 (AD).** The AdSense review-window loader: the owner sets the env flag to load the verification script
  site-wide while no ad units render (`src/lib/ads-config.ts`).

- **FR-058 (AD, owner Q2): AEO / GEO.** Pages AI answer engines can cite:
  - answer-first summary blocks on guides and city hubs;
  - `FAQPage` and `HowTo` JSON-LD where real;
  - `SportsEvent` JSON-LD on indexable public sessions;
  - `Organization` `sameAs` (Instagram, WhatsApp channel) kept consistent;
  - `llms.txt` covering published articles, hubs and public sessions;
  - entity names consistent (ILWIR SPORTS, KILANY (M) SDN BHD).
  - Experts: `wb-expert-seo-expert`, `wb-expert-brand-geo-visibility-analyst`. Skills: `marketing-aeo-foundations`,
    `marketing-agentic-search-optimizer`, `marketing-ai-citation-strategist`, `seo`.
- **FR-059 (AD, owner Q2).** Public session SEO: open, public, upcoming session pages are indexable and listed in
  `sitemap-sessions.xml`. Private, past, cancelled and QA sessions are `noindex` and excluded.

### F. Reconciliation of older specs — US6

- **FR-060 (LED).** Each of the 202 open tasks, 140 checklist items, 27 owner-ledger rows, 7 store-first rows and
  368 RUNTIME_GAP dispositions gets one disposition in `specs/022-launch-exit-control-and-growth/reconciliation.md`,
  with evidence (file:line, a test, or a live SELECT).
- **FR-061 (LED).** The known stale claims get closed with proof:
  - HANDOFF says the spec-021 migrations are "not applied", but all 15 were applied live 2026-10-19/20, so it is
    proven via a `schema_migrations` SELECT;
  - the ledger's N1 says 70/72, but tasks.md has all 75 ticked.
- **FR-062 (LED).** Items that are still real become new tasks appended to `tasks.md` by `speckit-converge`, never
  silently dropped.

### Key entities

- `league_conduct_acceptances` (new).
- `mcp_tool_calls` (existing; add `args_hash` and `reason`, never raw args).
- `admin_audit_log` (existing).
- `articles` (existing; uses `metadata.sources` and `published_at`).
- `memberships` (expiry and supersede).
- `orders` and refunds (the FR-012 ceiling).

## Success criteria

- **SC-001:** 0 new error groups vs the G5 baseline after the full lane re-run on the published SHA.
- **SC-002:** D1–D8 and D13 (non-owner steps) DEPLOYED_BROWSER_PROVEN; D10 0 open; D11 budgets met.
- **SC-003:** 100% of FR-020..FR-036 tools pass the allowed, refused and audited test triple.
- **SC-004:** HitPay live RM 1 purchase → paid via webhook → refunded (owner-run).
- **SC-005:** 15+ articles published by drip, each with readiness ≥ 60, humanizer pass and sources; the AdSense
  readiness tool is all green.
- **SC-006:** `reconciliation.md` has 0 rows without a disposition.

## Owner backlog: add, delete, make sure (2026-10-22; ✅ = folded into tasks, 🟡 = needs owner OK)

| # | Kind | Item | Why | State |
|---|---|---|---|---|
| 1 | delete | The Adsterra native banner on `/play` (`PlaySponsorSection.tsx:175-183`) during the AdSense review | Running a second ad network next to AdSense during review is a policy risk | 🟡 recommend OFF until approval (one env/DB toggle in `admin.sponsors`) |
| 2 | delete | `src/lib/flex-journey.ts` stage machine (not wired; only `FLEX_SPORTS` is imported) | A duplicate system that drifts from the real flow | ✅ LG self-audit T038: wire it or delete the unused parts |
| 3 | delete | The duplicate `autoConfirmStaleMatchSheets` | Two sources of truth | ✅ T033 |
| 4 | delete | QA data: 8 indexable QA sessions, 3 QA products, club `KLlll…`, tournament `klklkk`, league `QA Team League v4`, article `QA D3 Lifecycle Probe` | Thin and junk pages hurt AdSense and trust | 🟡 MCP `admin_qa_data_cleanup` dry run (T059), then owner OK per batch |
| 5 | delete | Stale ledgers: `docs/ai/TASK_LEDGER_CURRENT.md` (2026-09-13) and the old HANDOFF "not applied" claims | They mislead agents | ✅ REC T121 marks them superseded |
| 6 | make sure | Email deliverability (SPF / DKIM / DMARC on the sending domains) before live receipts | Receipts must reach the inbox, not spam | ✅ added to the Phase D EMAIL lane: `src/lib/email/dual-domain-health.functions.ts` + an inbox-vs-spam check in Gmail |
| 7 | make sure | DB backup / point-in-time-restore window confirmed before the HitPay live flip | Rollback for money data | ✅ added to the HITPAY_FLIP preflight (owner confirms in the Lovable/Supabase dashboard) |
| 8 | make sure | Cron secret rotated and QA admin roles removed (runbook G3/G4) | Security before real money | ✅ HITPAY_FLIP preflight |
| 9 | add | **Tier perks for the new features** (owner preference: always proposed with the feature) | — | 🟡 proposals, see below |
| 10 | add | Owner daily digest: errors, new signups, sales, disputes (MCP tools, read-only) as a scheduled report | See the app's health without opening admin | 🟡 after MCP lane; uses the `schedule` skill |

**Tier perk proposals** (🟡 owner decides; never "pay to win" in competition):
- **Flex reschedules per match:** Free 1, Plus 1, Pro 2, Elite 3. Fair play is untouched; it is convenience only.
- **Public session pages (FR-059):** Pro/Elite hosts' public sessions get the "Featured" chip on city hubs. This
  reuses the existing tier-ranker (`specs/tier-ranker`).
- **Articles:** Elite clubs can request a club spotlight article (still written through the engine with real data
  and readiness ≥ 60).
- **Disputes:** every tier gets the same rules and the same organizer. Elite gets a faster staff-review target (e.g.
  24 h vs 48 h) as a service level, never a different outcome.

## Out of scope

- Native app store releases.
- The AdMob integration (the repo has no AdMob code). The owner checks the payee identity of the two publisher IDs.
- Redesigns of stable surfaces (Constitution XIV, "don't redesign for sport").

---

## Clarifications (Phase A)

### Answered from repo or live data

- **Test accounts.** The registry lives in PHASE_D_PROMPT §1. Saved states are in `D:/qa-auth`, re-minted per
  lane. Passwords are never committed (the history was rebuilt on 2026-10-21).
- **HitPay env names.** The code requires `HITPAY_LIVE_API_KEY`, `HITPAY_LIVE_SALT` and `HITPAY_LIVE_WEBHOOK_SALT`
  (`hitpay-mode.ts:79-83, 187-197`). The ledger text naming `HITPAY_API_KEY` is stale (T110).
- **Article cadence.** Default every 2 days at 20:00 MYT; the owner can switch to daily in
  `docs/content/article-queue.md`. The owner chose fully automatic publishing (2026-10-21).
- **OpenSEO.** `github.com/every-app/open-seo` has an MCP server and a seo-audit skill and needs a DataForSEO API
  key. It is optional and owner-connected.

### Owner answers (2026-10-22): binding

- **Q1 Refund rule (FR-012).** A refund is allowed only when the order is paid, fulfilled or partially refunded.
  Cumulative refunds never exceed the amount actually paid. Enforced in the DB with a row lock.
- **Q2 Public session pages (D11-F7).** **Indexable:** open, public, upcoming sessions. **noindex:** private, past,
  cancelled and QA sessions. Add AEO/GEO work (FR-058) with WorkBuddy experts and skills.
- **Q3 Flex steps (FR-042).** **Build all now, secure, every journey tested:** reschedule, walkover/no-show
  (staff-confirmable), the organizer's season close, archive and honours finalize.
  - Benchmark the flex and team journeys and their UI/UX against the owner-approved references from 2026-06-18:
    **Kotam League** (code of conduct, divisions, scoring) and **DeuceLeague.com**.
  - The canonical rules are `C:\Users\joo\Downloads\New folder\ILWIR-AUDIT\10-COMPETITION-SYSTEM.md` §5–§6
    (FR-046).
  - **UI copy rule:** never show the word "Kotam" to users. Points are "Honours"; standings are the "Honours Board".
- **Q4 HitPay live flip.** **Only after Phase D passes 100%** of the non-owner checks. The flip is its own one-time
  "occasion" prompt, `HITPAY_FLIP_PROMPT.md`, which the owner runs when the Phase D report shows 100%. Before the
  flip, research the latest HitPay docs, CLI, MCP and agent skills (T114).
- **Phase D scope (owner, 2026-10-22).**
  - Test every scenario, screen by screen.
  - Click everything, front end to back end, including admin store, orders and **every admin tab**.
  - Check every email in Gmail.
  - Think, feel and react like real users (personas).
  - The report gives **percentages** per lane and overall, and ends with the exact next prompt to run, so the owner
    never has to ask what is next.
