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

### G. Owner additions (2026-10-22, round 2): reviews, recaps, premium content, diagnostics, MCP final stage

**US7 — Verified session reviews and match recaps (P1).** After a session ends, players who were **QR-verified at
the session** rate it and its host:
- 1–5 stars, quick tags (on time, fair, organised, friendly, good level) and an optional short text.
- Hosts are nudged to collect reviews: a premium share card and a "thank your players" message.
- A **match recap page** is built from real data: attendance, sport, venue, MVP votes, review excerpts with
  consent, and host photos.
- The recap can be turned into a full article through the article engine.

**US8 — Admins understand problems at a glance (P1).** Today the "Home feed diagnostics (admin)" panel shows raw
table names and milliseconds. Diagnostics become plain language, per user and mobile-friendly, and appear only when
the staff lens is ON. The staff lens toggle becomes obvious: on/off, what it shows, and back to member view.

**US9 — The MCP connector really controls the store and sessions end to end (P1).** Every product type and every
session action done through the ilwirsports MCP takes effect everywhere it should, with no errors.

**Requirements:**

- **FR-070 Reviews.**
  - **Table:** `session_reviews` (session, reviewer, host, stars 1–5, tags[], text ≤ 500, consent_public,
    status visible/hidden/flagged, created_at); unique (session, reviewer).
  - **Who can review:** only reviewers with a QR-verified attendance row for that session; only inside 14 days after
    the end; no self-review; the host may reply once.
  - **Moderation:** a profanity/PII filter; report; staff hide (audited).
  - **Display:** the host profile aggregate shows only at ≥ 3 visible reviews.
  - **Skills:** `database-migrations`, `security-review`.
- **FR-071 Review reward.** +XP for submitting a review, **the same for any star rating**. Shown before submitting
  ("you earn N XP for honest feedback; any rating"). Once per session. Through the existing XP authority (no new
  XP path).
  - **Rule:** a reward that depends on a positive rating is banned (FTC / consumer-review rules; Google's review
  policies).
  - The N value is owner-tunable (default 10).
- **FR-072 Host review nudges (premium).**
  - After the session ends, the host gets an animated "Collect reviews" card with a one-tap WhatsApp share.
  - Players get a gentle in-app prompt plus one push; never more than 2 reminders.
  - The star picker is an interactive animated UI with haptics on native and reduced-motion respected.
  - **Skills:** `awwwards-ui`, `motion-ui`, `emil-design-eng`, `design-ux-architect`, `no-ai-slop`, `apple-design`.
- **FR-073 Match recap page** `/sessions/$id/recap`, upgraded from the existing route.
  - A premium layout: hero with the sport visual, the attendance count, MVP, the review wall, host photos and a
    share card.
  - **Indexable only when real content exists:** ≥ 3 visible consented reviews, OR a host write-up ≥ 150 words plus
    ≥ 1 photo. Otherwise `noindex`. This avoids scaled thin pages.
  - **JSON-LD:** `SportsEvent` plus `aggregateRating` only when Google's review-snippet guidelines allow it (no
    self-serving ILWIR-run sessions; ≥ 3 reviews). Verify with the Rich Results Test in Phase D. **Never promise
    stars in Google.**
  - The host can press "Turn into article", which runs the `ilwir-article-engine` with the recap facts
    (humanizer + gate).
- **FR-074 Article social.**
  - Share (WhatsApp/IG/X deep links with an OG image).
  - Reactions (one per user).
  - **Comments:** signed-in only; rate-limited; profanity/PII filter; report; staff moderation (audited); `noindex`
    on comment fragments.
  - Article pages get the premium reading layout: progress bar, answer-first box, related sessions/products rail,
    ILWIR intro block, an upcoming-sessions rail, a store promotion (live products only), a Deen link and a
    leaderboard teaser.
  - Ad slots go only where AdSense policy allows (never next to buttons; clearly separated).
- **FR-075 `/journal` hub** (the upgraded blog index).
  - It introduces ILWIR (what it is, the five pillars, how sessions and leagues work), then shows: featured articles,
    match recaps, the store promo, upcoming sessions, the Deen tab entry and a leaderboard.
  - Premium, mobile-first, fast (LCP < 2.5 s). No fake numbers; every count is live.
- **FR-076 MCP tools for content.** All of these are server-authorized and audited:
  - `get_session_reviews` (public view);
  - `host_request_reviews` (host only; sends the nudge, respecting the 2-reminder cap);
  - `admin_reviews_moderate` (list, hide, restore, with a reason);
  - `share_article` (returns share links and an OG card);
  - `admin_article_comments_moderate`.
  - Also an in-app **connector guide** at `/settings/account/connections` (from the old ledger D2/D4): what the
    ILWIR MCP can do, the tool list by role, and example prompts per role (player, host, staff, admin).
- **FR-077 Diagnostics redesign** (from the screenshot: "Home feed diagnostics (admin)").
  - Every admin diagnostics panel uses one `DiagnosticsCard` component. Each row reads: a plain-language name ("Clubs
    loaded"), a status chip (OK / Slow / Failing), the time in seconds with a threshold ("0.45 s · fast"), the count
    ("114 clubs"), and on failure "What this means" + "What to do" + a copy-error button.
  - A **per-user error view** in the staff lens on a member profile: "This member hit 2 errors today", with
    human-readable causes from `client_errors` (no stack traces, no PII).
  - Mobile-first, collapsible, 44 px targets.
  - Rendered only when the staff lens is ON **and** the server confirms a staff role.
- **FR-078 Staff lens UX.**
  - An obvious pill toggle in the top bar ("Staff view: ON / OFF") with a 1-line explanation sheet the first time.
  - A persistent thin banner while ON, with a "Back to member view" button.
  - Keyboard and screen-reader accessible; remembers the choice per device.
  - The kill switch still works.
  - **Skills:** `better-interface`, `accessibility`, `make-interfaces-feel-better`.
- **FR-079 MCP store final stage.** A contract-test matrix plus a Phase D live matrix covering every product type:
  physical (variants + packages), digital download, bundle, XP power-up, free claim, preorder, and personalised if
  supported.
  - **Actions through MCP:** create draft → media add/reorder/primary/alt → variants → publish → edit live (title,
    description, **price**, compare-at, stock, images, tags, SEO) → share links → unpublish → archive → restore →
    delete (refused when orders exist).
  - **Each action must propagate to:** the PDP, store grid, search, cart/checkout quote (new price), the Google/Meta/
    TikTok feeds, the sitemap, JSON-LD, the auto article (published / unpublished / noindex), admin views, the audit
    row (exactly one).
  - Cache invalidation is proven (no stale price after an edit).
  - No raw DB error ever reaches the caller.
- **FR-080 MCP sessions final stage.** The same matrix for sessions: create (5 steps, venue confirm, paid with QR
  read-back) → edit (time, venue, fee, capacity, visibility) → lock/unlock → message → roster add/remove (paid →
  refund prompt) → payments decide → check-in code → cancel → delete (never-used only).
  - **Each action must propagate to:** the session page, discovery tabs, the map, notifications/emails, share
    preview, calendar/ICS, public SEO (FR-059) and the recap.
- **FR-081 Refactor (no behaviour change).**
  - Remove dead and duplicate systems found in this spec: `flex-journey.ts` unused stages, the duplicate
    auto-confirm, duplicate email-sending helpers if any, unused admin panels.
  - Merge diagnostics panels into the `DiagnosticsCard`.
  - Tests stay green; bundle size is measured before and after.
  - **Skills:** `code-simplifier`, `refactor-cleaner` agent.
- **FR-082 Audience research.** Deep research on ILWIR's audience: Malaysian and SEA Muslim recreational athletes,
  hosts and club organisers. Cover motivations, trust triggers, money anxiety, privacy (sisters), faith fit, what
  they love and hate in WhatsApp-group organising, Kotam/Deuce/Playtomic patterns, and review psychology
  (reciprocity, social proof, loss aversion without dark patterns).
  - Output: `docs/research/audience-2026-10.md` with sources. It feeds copy, nudges and the tier perks.
  - Experts: `wb-expert-user-experience-researcher`, `design-ux-researcher`, `product-trend-researcher`,
    `wb-expert-malaysia-marketing-expert`, `marketing-skills`.
- **FR-083 AdSense: legitimate speed only.**
  - **Banned:** buying visits or "search my title" micro-worker campaigns (SproutGigs, WorkersHub and similar).
    AdSense counts that as invalid traffic and can disable the account permanently.
  - **Allowed accelerators:**
    - Search Console URL inspection plus sitemaps;
    - internal linking from high-traffic pages (home, sessions, store) to the journal;
    - real community distribution (the ILWIR WhatsApp groups, IG, club pages);
    - the 15–20 strong articles + recaps rule;
    - the trust pages;
    - 2–4 weeks before (re)applying.

### H. Owner additions (2026-10-22, round 3): guest reviews, blue tick, gallery, auto recaps

- **FR-084 Guest and signed-in reviews.**
  - **Signed-in reviewers:** if they hold a QR-verified attendance row for the session, their review gets the **blue
    tick** ("Verified attendance" badge, the same visual language as the existing VerifiedTick).
  - **Signed-in, joined but not scanned:** the review posts without the tick. They see one plain-text line:
    > Your review is posted. To get the blue tick next time, open the session page about 30 minutes before kickoff and
    > show your check-in QR to the host.
  - **Guests (no account):** they can review using a name + email + Turnstile (reuse `src/lib/turnstile.ts` and
    `turnstile-widget.tsx`), rate-limited per IP/email.
    - No XP, no tick.
    - Held as `pending` until auto-checks pass (Turnstile ok, profanity/PII filter clean, not a duplicate) or staff
      approves.
    - **Shown with the label "Guest".**
  - **Sign-in nudge** (psychology, no dark patterns): on the review form a calm line, "Sign in to get the blue tick,
    +10 XP and keep this in your Memories", with a one-tap sign-in that returns them to the form with the text kept.
    Never block a guest; never use fake urgency.
  - **Aggregates:** the public star average and the Google `aggregateRating` count **verified reviews only**. Guest
    and unverified reviews are visible but not counted. This keeps the rating honest (Ikhlas) and protects against
    review spam.
- **FR-085 Review photos → Gallery.**
  - Signed-in reviewers can attach up to 4 photos. They are stored through the existing gallery
    (`src/lib/gallery.ts`, tables `gallery_albums` / `gallery_items`) in an album linked to that session; the
    `session` album type already exists on `/gallery`.
  - Modesty and brand rules apply; staff can hide.
  - After upload, one plain-text line:
    > Saved to your Memories. Find your photos anytime in Profile → Gallery (Memories & Moments).
  - Photos show on the recap only with consent.
- **FR-086 Review links via MCP and the share card.**
  - `get_session_review_link(session_id)`: for the host or any participant. It returns the premium review link
    `https://ilwirsports.app/sessions/<id>/review` (opens the review sheet directly), a WhatsApp share text and the
    OG card image.
  - The host's "Collect reviews" card uses the same link.
- **FR-087 Auto recap for every ended session**, plus the honest SEO rules.
  - When a session ends, the app **always** builds its recap page (title, sport, venue, date, attendance, MVP,
    reviews, photos). This is good for users and memories.
  - **Indexing is earned, not automatic:** the recap is `index` only when it has real unique content (FR-073
    threshold). Otherwise `noindex`, and it is listed in the sitemap only once it qualifies.
  - When it qualifies: added to `sitemap-recaps.xml`, an IndexNow ping (Bing / Yandex), and internal links from the
    host profile, the city hub and `/journal`.
  - **Correction recorded:**
    - Google cannot be forced to index a page. Its Indexing API only covers JobPosting and livestream BroadcastEvent
      pages (developers.google.com/search/apis/indexing-api/v3/quickstart, read 2026-10-22).
    - Mass-producing near-identical pages where only the title changes is "scaled content abuse" under Google's spam
      policies (developers.google.com/search/docs/essentials/spam-policies#scaled-content).
    - So uniqueness must come from the session's real reviews, photos and the host write-up, not from the title.
  - A qualifying recap can be promoted to a full article via the engine (humanizer + gate).
- **FR-088 Traffic truth for AdSense.**
  - AdSense review is about policy compliance, original valuable content, site navigation and trust pages; there is
    no published minimum traffic.
  - **Real** visitors (the ILWIR community via WhatsApp/IG, players opening recaps and review links) help, because
    they make the site alive and produce real content (reviews, photos).
  - Bought or bot traffic is forbidden (FR-083).
  - The verified review + recap loop is the main real-traffic engine: every ended session sends players back to the
    site.

- **FR-089 Inline review moderation in the staff lens.** When the staff lens is ON and the server confirms a staff
  role, every review (on the session page, recap, host profile, article comments) shows a small staff chip:
  - **Hide / Restore** for staff (moderator and up);
  - **Delete** for admins only.
  - Each action needs a short reason and a confirm sheet, writes one audit row, and updates the star aggregate at
    once.
  - Delete first soft-deletes (recoverable for 30 days from `/admin/reviews`); an admin may then purge.
  - Hidden and deleted reviews disappear from public pages, the sitemap counts and JSON-LD immediately.
  - Players never see the chips, even if they force the lens flag locally.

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

**Round-2 defaults** (decided per the owner's "decide, recommend, act" preference; the owner can override):
- the review XP is 10, for any rating;
- the review window is 14 days;
- reminders are capped at 2;
- article comments are on (signed-in, moderated);
- the recap index threshold is ≥ 3 reviews, or a 150-word write-up + a photo.

**Tier perk proposals** (🟡 owner decides; never "pay to win" in competition):
- **Reviews:** Pro/Elite hosts get a "Review insights" panel (tag trends, monthly average). Every host sees their
  reviews; Pro/Elite get the analytics.
- **Recaps:** Elite hosts get the premium animated recap theme and a custom cover photo. Every host gets the standard
  premium recap.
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
