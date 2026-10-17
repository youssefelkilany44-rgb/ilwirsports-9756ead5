# PRD 06 — Team League & Tournaments (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 001, 003, 004, 007, 008, 015, 016, 018, 020, 021 · Owner gates: fixtures, competition rules, fees, playoff trigger, migrations, exact-ID cleanup, Publish
Live baseline: e9d1a328 (recorded by Spec 021; current live not re-measured in this documentation task) · Supersedes: _superseded-2026-10-16/prds/06-team-league-tournaments.md (historical draft, not source of current truth)

## 0. TL;DR (5 lines max)
Captains need trustworthy registration, rosters, fixtures, signed results, standings and linked tournaments; staff need governed recovery and season closure.
Phase 021 is verification only for this domain under the current assignment; only Sessions radius recovery is approved implementation in this remit.
Current source already includes Team HQ, roster/captain transfer, pending-payment resume, bracket generation, several close/readiness paths and staff/MCP controls.
Those paths have source-level inconsistencies that require evidence and gated follow-up, not “SOURCE_GAP 0 therefore no defects” or an automatic rebuild.
Fees, no-shows, forfeits, tie-break changes, playoff trigger/automation, cleanup and production actions remain explicit owner decisions; none is performed here.

## 1. Business context (BRD)
### 1.1 Problem statement
REQ-TLG-01..05 covers Futsal 5v5/6v6 and Football11v11, captain transfer, fee discount, automatic playoffs and capacity/withdrawal (`evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:71-79`).
ORL I1/I2 repeatedly requests league/tournament/staff audit and test identities; guidance copy remains outstanding (`OWNER_REQUEST_LEDGER.md:85-87,203-205`).
R1 reports historical Team journeys blocked on fixtures and no current end-to-end tournament walkthrough (`research/R1-user-evidence.md:299-327`).
The present source contains manual and scheduled closing code, so REQ-TLG-04 backlog cannot be translated to “no playoff code”; current trigger/schema/governance/runtime need reconciliation.
### 1.2 Business objectives
O1: Every accepted registration has actual roster/season/identity and truthful payment state; no unpaid priority entrant becomes paid by entitlement alone.
O2: Every official result/standings/qualifier/bracket is authorized, attributable and duplicate-safe, with one explicit chosen rule/trigger contract.
O3: Captains, roster members, organizers and staff can find the correct next action at 375px/desktop without false emptiness, lost identity or hidden operations.
### 1.3 Why now / unlocks / cost of not doing
Captains carry group coordination and payment responsibility; ambiguous registration or standings undermines an entire team, not one browser user.
Connected club/team/season identity and signed results enable credible sporting history and future paid competition; source presence is not enough to invite teams confidently.
### 1.4 Constitutional constraints
I/IV separate main/live/database/browser/provider/delivery claims; III forbids widening captain-only RLS as a query fix; V forbids failed-as-empty reads (`.specify/memory/constitution.md:35-116`).
II requires authoritative monetary truth; VI gates production operations; VIII/IX protect legitimate ownership and reachable actions.
XII requires explicit approved affiliation and stable sporting identity; Independent is a real answer, never inferred from organizing club.
XIII requires staff confirmation/reason/audit/notification impact and idempotent close/qualification/bracket behavior; the trigger must be stated explicitly (`constitution.md:209-244`, same directory).
VII/XIV/XV preserve modest imagery, clear mobile operation and honest evidence; neither a mock nor a scheduled hook file is LIVE proof.

## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Guest/observer | Understand league/tournament before commitment | Team/Flex ambiguity, hidden rules | Correct sport/format/status/price and actual teams |
| Team captain | Register real roster and manage competition | Fronting fee, lost pending entry | Immutable server quote, resume path, capacity truth |
| Rostered player | See team, fixture and locked squad | Captain-only RLS falsely looks missing | Public projection plus private roster permissions |
| Incoming captain | Take over an existing rostered team | Transfer races/hidden state | Roster-only transfer and authority refresh |
| Community organizer | Arrange permitted competition operations | Review/governance ambiguity | Bounded scope, explicit status and no false publish |
| Competition staff | Approve, correct, postpone, close and audit | Divergent UI/MCP/cron readiness | Canonical governed authority with evidence |
| QA/owner | Prove two-account paid/organize journeys | No eligible fixture/auth/Pro | Named blockers and per-action approval, not invented fixtures |

## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
| Item | Inspected source / dated evidence | Status and limit |
|---|---|---|
| League list/detail | `src/routes/leagues.index.tsx:18-40`; `leagues.$leagueId.tsx:46-81,107-117` | All/Team/Flex + real child Outlet; cap50 not exact inventory |
| Registration | `src/lib/leagues.functions.ts:306-445` | Season-open, roster, fee/club and atomic RPC guards present |
| Paid priority | `leagues.functions.ts:384-388` | Explicitly not a payment waiver; verify actual paid gate |
| Team HQ | `src/routes/leagues_.$leagueId.team.$teamId.tsx:27-29,57-98` | Uses public team projection; roster/matchday/results source exists |
| Captain transfer | `src/lib/league-roster.functions.ts:288-313` | Rostered target and conditional captain update; affected-row/reload race needs proof |
| Two-sided sheets | `src/lib/league-sheet-confirm.functions.ts:10-17`; `src/test/league-sheet-confirm.test.ts:37-69` | Source/model present; unsigned != confirmed |
| Manual close/playoff | `src/lib/leagues.functions.ts:1032-1186` | Existing-final guard + seeding source; race/live completeness UNVERIFIED |
| Scheduled close | `src/routes/api/public/hooks/season-close-scheduler.ts:16-56,88-94` | Registered and cron-authenticated source; queries end_date |
| Close readiness | `src/lib/season-close-readiness.functions.ts:41-109`; MCP `admin-season-close-readiness.ts:43-84` | Different predicate sets; not automatically equivalent |
| Season-close jobs RLS | `supabase/migrations/20260904020100_season_close_jobs_rls.sql:13-46`; `20260905020100_season_close_jobs_rls_guard.sql:7-36` | Source policies exist; actual catalog/grants unverified |
| Tournament discovery/detail | `src/routes/tournaments.index.tsx:39-55`; `tournaments.$tournamentId.tsx:31-40,55-133` | Open/live list, teams/bracket/standings/leaderboard; per-query error gaps require verification |
| Tournament bracket | `src/lib/tournaments.functions.ts:469-527` | Stable seed order and refuse-if-present guard; concurrent regeneration needs engine proof |
| Master statuses | REQ-TLG-01/02/03/05 DONE, 04 backlog (`master ledger:75-79`) | Historical claims, not current runtime verdict |
| Historical live | R1 `:304-320` D-255 Team HQ/D-257 readiness PASS; Team G1-G5 BLOCKED, D-158/238/262 hydration | Dated evidence; scope of each PASS is narrow |
Source-risk reconciliation SR1: scheduler/workflow selects end_date (`season-close-scheduler.ts:38-40`; `src/lib/leagues/season-close.ts:85-88`), while types/readiness use ends_at (`src/integrations/supabase/types.ts:4293`; readiness `:45-55`). Actual catalog is UNVERIFIED.
SR2: scheduled workflow inspects league_matches (`src/lib/leagues/season-close.ts:130-145`), readiness and current Team UI inspect league_fixtures; do not certify both from a fixture-only mocked test.
SR3: app isReady ignores disputedSheets/playedWithoutConfirmedSheet (`season-close-readiness.functions.ts:75-88`), MCP blocks those but does not check unpaid/end-date in its isReady (`mcp/tools/admin-season-close-readiness.ts:57-68`). Retain parity/security finding, no repair authorized here.
SR4: direct manual close still reads league_teams through caller client (`leagues.functions.ts:1087-1092`) despite captain-only RLS; Team HQ uses sanctioned RPC. Verify actual noncaptain/staff behavior before claiming full qualifier set.
SR5: getSeasonCloseReadiness uses authentication then service-role core without owning-staff check in that wrapper (`season-close-readiness.functions.ts:101-109`); inspect actual authorized data disclosure as a source finding, not silently upgrade ordinary member authority.
Historical SOURCE_GAP 0 does not refute SR1-SR5 or future defects; frozen OL rows are claims with warning (`specs/020-release-journey-closure/open-ledger.json:1-5`).

## 4. Competitive & best-practice benchmark (matrix vs 4–7 products + patterns to copy + anti-patterns) [cite]
Legend: present = documented by cited R2 research; partial = conditional; unknown = unsupported comparison. Examples are not adopted rules.
| Capability | ILWIR source | Playtomic | LeagueApps | TeamSnap | Challonge | Metahub |
|---|---|---|---|---|---|---|
| Registration contract/details | Present, verify completeness | Documented [1] | Present [2] | Present [3] | Present [4] | Partial local process [5] |
| Paid entry | Sandbox source only | Present [1] | Present [2] | Present [3] | Stripe [4] | Fee/deposit [5] |
| Installments | UNVERIFIED | Unknown | Documented [2] | Unknown | Unknown | Unknown |
| Availability/roster | Team HQ source | Opponent scheduling [1] | Present [2] | RSVP [3] | Substitutions [4] | Unknown |
| Published tie-break options | Comparator source | Points system [1] | Unknown | Unknown | Documented [4] | Unknown |
| Conduct deposit | Not a claim | Unknown | Unknown | Unknown | Unknown | Documented [5] |
Copy competition detail as a readable contract: format, dates/deadline, eligibility, fee/recipient, points/tie-break order, refund terms and actual registered teams.
Copy explicit opponent-approved scheduling state and transparent unpaid status; do not adopt installments/deposits just because competitors offer them.
Avoid standings with no rule explanation, organizer-only off-app refund ambiguity, misleading “live” creation copy and fake team-count social proof.
Toornament was not verified in R2; no features inferred from an inaccessible vendor page.
Research lineage: `research/R2-competitive-consumer.md:233-285`; current author does not claim a fresh market or pricing survey.

## 5. Scope
### 5.1 In scope (v1 = spec 021 slice)
Verify current route/function/security/state contracts and document exact failed evidence across Team/Tournaments/shared operations.
No Team/Tournament application implementation or schema/data/flag/policy change under this assignment; source findings are retained, not automatically repaired.
### 5.2 Next (v2, future spec)
Proposed `025-team-tournament-governance-and-proof` retains SR1-SR5, failed CUJ-3/4, automatic/manual playoff reconciliation, identity/directory and owner-approved operational gaps.
Identifier is a proposal, not a reserved approved spec number; every retained ask needs original ledger/source lineage and explicit owner gate.
### 5.3 Non-goals
No automatic fee/service charge, discount harmonization, no-show/forfeit sanctions, tie-break change, playoffs trigger, captain invitation feature, production competition seed or cleanup.
No invoking close/seed/archive/publish/notify/approve/score/refund endpoints or applying existing migrations on production.
### 5.4 Parking lot
Team directory/public identity, cross-season continuity, captain invite/accept (D-258), installment/deposit and enhanced opponent scheduling remain separately gated.
Where current code partially covers an ask, specify verification/remaining behavior rather than rebuilding or discarding it.

## 6. Key features (feature list with one-paragraph behaviour each)
F1 Competition discovery/contract: distinguish Team League, Flex and tournament, show actual public status and terms, preserve correct season and avoid overclaiming returned-list totals.
F2 Registration/fees: season-open capacity guard, actual roster, explicit independent/approved club identity and server-resolved fee; paid entry remains pending until verified provider authority.
F3 Team operation: Team HQ uses public team projection and scoped roster data, roster-only captain transfer, matchday squad and existing lock semantics; unauthorized users never receive write power from viewability.
F4 Results/standings: organizer draft, both-captain signoff or authorized recovery, accurate points and shared ordering; raw entered score is not necessarily official counted result.
F5 Tournament lifecycle: actual confirmed entrants, deterministic bracket/byes/progression, no destructive regeneration, governed disputes and preserved linked sporting history.
F6 Close/readiness: surface actual blockers, define trigger and actor explicitly, preserve audit/qualification/bracket/notification exactly once; app/MCP/scheduler parity is verified, not assumed.
F7 Staff recovery/Arena: real competition exceptions and two-step operations are governed; standalone offline staff timer is not official attendance/result settlement.

## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
1. Visitor browses /compete or /leagues, chooses Team format/season, reviews terms and selects Register; authentication preserves target.
1a. Alternate: no open season offers discovery/guidance; future /teams directory is not advertised as an existing screen.
1b. Failure: query/RLS error shows unavailable/restricted; cap50 or empty first slice cannot imply no competitions exist.
2. Captain enters team name and actual players, agrees to approved conduct, reviews server total, submits atomic registration and pays through existing allowed rail.
2a. Alternate: saved pending entry resumes checkout rather than duplicating team/registration.
2b. Failure: full/closed/invalid roster/membership unresolved/refused manual receipt rail blocks before false confirmed state.
3. Captain/player opens Team HQ, reads roster, picks fixture, sets authorized squad, locks/signs or transfers captain to rostered player.
3a. Alternate: noncaptain member still reads permitted team projection but cannot change squad/ownership.
3b. Failure: kickoff lock or role change rechecks server authority; stale client edit does not overwrite official squad.
4. Organizer records result as draft; both captains sign or dispute; official standings update under authoritative signed-sheet rule.
4a. Alternate: postponement/void follows reasoned authorized operation; no invented score to clear a fixture.
4b. Failure: one signature, dispute, invalid actor or score edit resets/retains proper state; no silently counted unsigned result.
5. Staff reviews season-close blockers, confirms only approved rule/trigger, obtains existing or single new playoff, verifies qualifiers/bracket/history/delivery separately.
5a. Alternate: early close/override requires actual allowed authority/reason/audit; no agent selects this sporting exception.
5b. Failure: concurrent manual/cron/MCP calls or partial insert never produce duplicate/misleading completed season; retain actual failure for gated repair.
6. Tournament entrant reviews/registers, follows bracket and match schedule, sees final result/progression; captain/staff dispute paths preserve reason and history.
6a. Alternate: bye or odd entrant count uses actual deterministic bracket logic, not a phantom opponent/winner.
6b. Failure: existing bracket refuses regeneration; withdrawn/unpaid entrant is not silently included; callback replay never duplicates team.

## 8. Screen-by-screen UX spec
All requirements below describe acceptance, not a claim every current state already passes.
Shared S: loading = skeleton/no false zero; empty = authorized absence plus next action; error = plain words/retry; restricted = resolved role/auth/feature; success = persisted truth; offline = stale/read-only with retained draft and no fake queued mutation.
Shared A: >=44px targets, visible labels, semantic headings/tabs/table headers, accessible score input/bracket list, logical focus/return, reduced motion, AA light/dark and no color-only payment/result meaning.
Shared L: en/ms/id/ar/ur/tr/fr, server dir/content parity, RTL navigation/logical margins, LTR-isolated money/score/date/URL; locale switch preserves competition/season/team identity.
Each route and embedded panel below inherits S/A/L and specializes actions, layout and trust states.
### /compete — `src/routes/compete.tsx:35-95`
Primary Open relevant current competition, secondary browse/create if authorized; entry tab/home; 375px explainer, current entries and cards, desktop restrained card grid.
States: S; distinguish no personal entry from no active competition; format and players-versus-teams count explicit; shared duplicate-h1 finding stays verification, not a local 021 fix.
Trust: no QA/test activity sold as growth or paid entitlement used as official verification badge.
### /leagues — `src/routes/leagues.index.tsx:18-40,74-101`
Primary Open league, secondary All/Team/Flex/search/create; 375px filter tabs/cards, >=1024px list/grid with readable format context.
States: S; filtered-empty and query failure differ; cap50 is returned set, not exact league count; allowed organizer creation remains reachable on empty list.
Trust: correct Team format and real club affiliation; no “team leagues absent” conclusion from unclear labels.
### /leagues/:leagueId — `src/routes/leagues.$leagueId.tsx:46-81,83-117,129-148`
Primary Register/current team task, secondary season/tab/scoring sheet; mobile header/season/status/one CTA/tabs/body, desktop summary plus wider work area.
Actual Team tab union: overview/standings/fixtures/teams/scorers/mvp; child route Outlet is required for console/registration reachability.
States: S; malformed id true notFound; failed league/seasons fan-out must not become genuine empty; success reads actual selected season/status.
Components: PublicLeagueTeams projection, ClubAffiliationBadge, ScoreSheet integration, HonoursPodium; never direct team SELECT as global truth.
### Standings / “How scoring works” — same route; `src/lib/leagues/standings-order.ts:14-15,105-111`
Primary Inspect standings/rules, secondary head-to-head and fixtures; mobile compact table with named horizontal scroll, desktop full columns and rule sheet.
States: S; no signed results != no teams; order version identifies points/GD/goals/H2H/name/ID behavior, not a new ranking policy.
Trust: public table order and playoff seeding use same selected comparator and official result inputs; display current configured rules before commitment.
### /leagues/new — `src/routes/leagues.new.tsx:12-26,41-69`
Primary Create reviewed draft league, secondary cancel/back; mobile labeled fields/sport choices, desktop bounded form; actual listed sports futsal/football/basketball/volleyball.
States: S; unauthenticated sign-in gate; invalid club link explicitly explained, authority to attach club checked server-side; success means saved draft unless publication proven.
Trust: creation is not a published public competition; no fictional city or roster generated to fill fields.
### /leagues/:leagueId/register/:seasonId — `src/routes/leagues.$leagueId.register.$seasonId.tsx:34-64,84-150`
Primary Continue/register or Resume payment, secondary Back/edit roster; 375px roster -> conduct -> review, desktop roster/review context.
Components: PendingEntryResume, MemberFeeDiscount, rosterRule, searchTeamRegistrationCandidates; actual selected players not just roster_size number.
States: S plus pending_payment/confirmed/rejected/withdrawn/expired as returned; full/closed/unresolved membership blocks; failed season read cannot render fee0/free.
Trust: source DEFAULT_CONDUCT includes a forfeit statement (`:39-44`); verify owner-approved contract, do not treat text as implemented automatic forfeit or change penalty here.
### /clubs/:clubId/teams/new — `src/routes/clubs_.$clubId.teams.new.tsx:28-48,71-75`
Cross-owned with PRD04; primary register selected eligible season/team, secondary save/back; mobile WizardShell steps, desktop club/roster/review context.
States: S; no open eligible season is explained; no orphan team created as fallback; success binds explicit represented-club claim and real season.
Trust: club that organizes league is not automatically team affiliation; Independent remains valid.
### /leagues/:leagueId/team/:teamId — `src/routes/leagues_.$leagueId.team.$teamId.tsx:27-29,57-138,172-179`
Primary current roster/matchday/result action for actual actor, secondary fixture choice/back/league; mobile team/season badge then tabs/work, desktop roster plus fixture context.
Tabs: roster/matchday/results; components RosterBoard, MatchdaySquadSheet, SquadLockChip, ScoreSheet, MvpVote, PostponeRequest (`:17-24`).
States: S; public-team RPC allows member to see legitimate team, not roster write; failed fixture read not “No upcoming fixtures”; unauthenticated sign-in explicit.
Trust: distinguish official roster and selected matchday squad; two-hour lock is existing behavior to verify, not an approved new lock policy.
### Team HQ roster / captain transfer — same route; `src/lib/league-roster.functions.ts:288-313`
Primary authorized roster edit/transfer, secondary cancel; mobile individual player controls and confirmation, desktop roster table; selected new captain must be on same roster.
States: S; empty permitted roster/action, unresolved manager no write; same-captain transfer no-op; actual concurrent conditional update result must agree after reload.
Trust: team read permission != captain permission; membership/role changes invalidate stale controls.
### Team HQ matchday / results — same route; `src/lib/league-sheet-confirm.functions.ts:10-17`
Primary lock/confirm/dispute according to actual state; secondary MVP/postpone; mobile fixture picker, squad/score summary and one action; desktop evidence and signature context.
States: S plus draft/pending_confirm/one-signed/both-signed/disputed/confirmed; one captain signature is never both; failed opponent embed not absent captain.
Trust: official standings follow signed-sheet rule; no host-only or timer result substitutes.
### /leagues/:leagueId/console — `src/routes/leagues.$leagueId.console.tsx:52-59,99-138`
Primary current registration/fixture/dispute task, secondary earnings/season selection/back; mobile scrollable tabs and stacked rows, desktop list/detail with blocker summary.
States: S; sign-in, organizer-only and unresolved/failed league distinct; empty active season offers create only to permitted actor.
Trust: review/publish status explicit; Close button previews readiness, reason/override and consequences; cannot infer existing manual close means approved automatic trigger.
### /tournaments — `src/routes/tournaments.index.tsx:13-36,39-55,84-115`
Primary Open tournament, secondary authorized Create/guidance; 375px title/status cards, desktop grid; FeatureGate disabled is not no inventory.
States: S; lists open/live only, cap50 not exact total; success preserves actual format/time/team count; error has retry, no draft/test promotion.
Trust: creation guidance matches organizer ability; empty state must not promise everyone can host if gate says otherwise.
### /tournament/:id — `src/routes/tournament.$id.tsx:16-29,31-71`
Public crawlable landing via PublicTournamentPage; primary Open/register intended event, secondary browse; mobile factual hero/format/date/fee, desktop bounded facts layout.
States: S; malformed id notFound; private/timeout redirect is current source behavior, not reliable deleted-record proof; no invented venue/prizes.
Trust: public visibility and canonical point at actual event; “not found” copy cannot conceal transient read failure.
### /:locale/tournament/:id — `src/routes/$locale.tournament.$id.tsx:14-29,31-53`
Localized landing; primary same event action; mobile/desktop same factual hierarchy; invalid locale/id denied safely.
States: S; language-neutral tournament identity preserved, ar/ur chrome and SSR agree; metadata localized without inventing sporting facts.
Trust: canonical/hreflang and link target verified from actual rendered HTML, not merely source arrays.
### /tournaments/:tournamentId — `src/routes/tournaments.$tournamentId.tsx:31-40,55-133`
Primary Register/current participation, secondary overview/teams/bracket/standings/leaderboard and permitted manage; mobile tabs/body, desktop bracket or table with context rail.
Components: Bracket, MatchCard, StandingsTable, LeaderboardList, MvpDrawer, TournamentOnboardingSheet, MemberFeeDiscount (`:18-28`).
States: S; main tournament errors captured, secondary teams/matches need independent failure handling; guest leaderboard query currently disabled rather than 401.
Trust: confirmed teams vs saved pending entries explicit; registered-name celebration does not prove provider settlement or public bracket.
### Tournament bracket / standings — same route `:107-120`; `src/lib/tournaments.functions.ts:469-527`
Primary Open match, secondary round/list/rules; mobile choose round with linear match alternative, desktop wider bracket.
States: S; bracket ungenerated vs loading vs failed; byes are byes, not fabricated team; existing bracket refuses destructive regenerate.
Trust: actual scheduled_at displayed, deterministic seeds, history preserved and no automatic playoff qualification changed.
### /tournaments/new — `src/routes/tournaments.new.tsx:12-28,31-81`
Primary Create after explicit review, secondary cancel/back; mobile labeled form and sticky action, desktop bounded review; single_elim/round_robin actual choices.
States: S; invalid club explicit, auth/capability checked; failure retains fields; success reflects actual open/review/visibility, not presumed public release.
Trust: source CompletionScene says Tournament live/bracket open (`:71-76`); verify against actual created row/review status instead of certifying from copy.
### /tournaments/:tournamentId/register — `src/routes/tournaments.$tournamentId_.register.tsx:30-65,78-129`
Primary Register/Resume existing pending payment, secondary Back; mobile team-name/terms/fee/review, desktop bounded summary.
States: S plus pending_payment/confirmed/expired/refused/full/closed; failed tournament read cannot be “free”; no duplicate registration from repeated tap/resume.
Trust: existing rail HitPay, retired manual receipt closed; early-bird client display at `:90-99` must match server quote; no new discount policy selected.
### /tournaments/:tournamentId/manage — `src/routes/tournaments.$tournamentId_.manage.tsx:25-32,43-115`
Primary Review selected registration/fixture, secondary earnings/schedule/back; mobile tabs and record sheets, desktop list/detail.
States: S; creator mismatch restricted, unresolved/failed tournament finite settle; empty registration list not evidence nobody paid if query failed.
Trust: approve/schedule creates real effects and is never clicked in this documentation/read-only lane; source has actual schedule-as-session reuse.
### /tournaments/:tournamentId/matches/:matchId — `src/routes/tournaments.$tournamentId.matches.$matchId.tsx:19-47,61-92`
Primary current allowed score/dispute/vote action, secondary Back/details; mobile schedule/score/status/action, desktop evidence/score work area.
States: S plus completed/disputed/resolved/pending vote; wrong tournament/match pairing must be refused; failed reads not blank scores0/0.
Trust: RPC has_role admin UI check is current authority dependency; super_admin parity owned by Admin lane, not a broad local role rewrite.
### /admin/competitions — `src/routes/admin.competitions.tsx:12-44`
Primary Inspect actionable exception, secondary review queue/new competition; mobile exception strips stacked, desktop bounded operational lists.
Component MatchExceptionsCenter; S includes loading/empty/error per exception, not fabricated zero KPI; all sensitive actions preview reason/audit/notification impact.
Trust: operational roles checked server-side, ordinary club owner not global staff; one-click publish wording is not permission to publish here.
### /admin/competitions/new — `src/routes/admin.competitions.new.tsx:2-26,54-88`
Primary advance/review confirmed final action, secondary Back/cancel; mobile seven steps Type/Basics/Format/Schedule/Registration/Review/Publish, desktop same progressive disclosure.
States: S; actual Team/Flex draft versus immediately-open Tournament behavior explained; registration-window review metadata not claimed persisted season columns.
Trust: explicit irreversible confirmation for tournament creation; no automatic publish or fixture generation, labels reflect saved state.
### /admin/competitions-queue — `src/routes/admin.competitions-queue.tsx:26-75`
Primary Review one competition, secondary filter/support/back; mobile record cards with reason dialog, desktop queue/detail; statuses pending_review/approved/rejected.
States: S; failed query not “No pending reviews”; restricted nonstaff; success rereads actual decision, audit and notifications independently.
Trust: rejection reason and affected event visible; no approval/message action authorized during verification.
### /admin/leagues — `src/routes/admin.leagues.tsx:3-7`; `src/routes/admin.leagues.index.tsx:17-49,63-90`
Outlet shell with list/create/seed/archive controls; primary inspect record in current read-only lane, secondary refresh; mobile rows/cards, desktop operational table.
States: S; error distinct from empty and cap/returned count explicit; seed button performs writes and must never be used to unblock QA without authorization.
Trust: seed Klang Valley Season1 and archiveCompetitionTestData exist; not invoked, not evidence those fixtures are current or authorized.
### /admin/leagues/:leagueId — `src/routes/admin.leagues.$leagueId.tsx:10-35,47-68,99-115`
Primary current authorized season operation, secondary refresh/back/archive; mobile season cards and blocker/action sheet, desktop contextual detail/work area.
States: S; current loading/not-found must distinguish query failure/auth; empty seasons has create only to authorized staff; close/void/postpone/notify confirm explicitly.
Trust: inspect app/MCP/readiness mismatch SR3 and staff role; no default fee/TopN/override policy chosen by analyst.
### /staff/arena — `src/routes/staff.arena.tsx:1-14,57-74`
Standalone staff timer/scoreboard, primary Start/Pause timer, secondary reset/audio/back; mobile large digits/44px controls, desktop full scoreboard plus clear controls.
States: loading asset/auth gate; empty local initial scoreboard is setup not official 0-0; error local storage/audio explicit; restricted staff gate; success local saved state; offline supported after load.
Trust: no session/roster/server sporting dependency in this standalone source; local score never becomes official fixture, attendance or standings.
### Historical /teams and /teams/:teamId obligations — future, not current screens
OL L013/L014 name these routes; current `teams*.tsx` Glob returned none and `createFileRoute("/teams|teamDirectory|team_profile` content search found no matching route (only club team creation path noise).
Existing Team HQ and club team wizard are partial positive controls, not equivalent proof of a public team directory/history requirement.
Any future directory gets S/A/L and 375px search/filter/cards versus desktop list/detail; route allocation/identity reuse requires explicit owner approval first.
Indexing/cron endpoints are not customer screens; cron/readiness/scheduler proof remains in data/PIP sections, not invented interactive routes.

## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty)
Keep semantic obsidian/gold/emerald tokens and one current-stage primary CTA; operational clarity beats ornamental tiny labels.
Use 4/8px spacing rhythm, readable mixed-script typography, 200% zoom and explicit status chips with text rather than color-only meaning.
Motion <=200ms; reduced-motion eliminates rank/bracket takeovers without losing success/error text.
Brackets/tables remain accessible via linear list and named scroll regions; never force page-level horizontal overflow at 375px.
Knees covered in generated sports imagery; no invented clubs, player portraits, prize promises or fake cheering participation.
Money/irreversible operations show inline terms and deliberate confirmation, no promotional pop-ups or implicit retry purchase.

## 10. Functional requirements
| ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
|---|---|---|---|---|---|
| TLG-FR-01 | MUST preserve actual format/roster constraints | P0 | REQ-TLG-01; ORL I1 | Given futsal5/6 or football11 intent, When UI/server validate actual player_ids, Then owner-approved format/min/max agree; current futsal5-only helper mismatch is retained, not silently “supported” | 021 verification; format choice next |
| TLG-FR-02 | MUST allow rostered captain transfer only | P0 | REQ-TLG-02; L015/L016 | Given current captain and rostered/nonrostered targets, When transfer runs in approved fixture, Then only valid target gets authority once and stale previous captain cannot edit | 021 verification; repair next |
| TLG-FR-03 | MUST preserve server quote/paid entitlement boundary | P0 | REQ-TLG-03; REQ-MEM-03; C15 | Given paid Elite entry, When registration/approval/webhook retries, Then priority does not waive money and stored server amount/discount drives payment | 021 verification; repair next |
| TLG-FR-04 | MUST preserve atomic capacity/withdrawal/resume | P0 | REQ-TLG-05; L138 | Given one last slot and two captains, When concurrent entry/resume occurs, Then at most one confirmed place and no duplicate pending team; withdrawal follows current authorized rules | 021 verification; repair next |
| TLG-FR-05 | MUST verify public projection/private roster separately | P0 | L015/L016/L050; Constitution III | Given noncaptain member/visitor/staff, When Team HQ/roster/close reads run, Then public team readable through sanctioned projection and unauthorized private IDs stay restricted | 021 verification; repair next |
| TLG-FR-06 | MUST maintain signed-sheet result authority and explicit dispute | P0 | ORL I1; 015 T073 | Given organizer draft and one signature, When standings recompute, Then unsigned result is not counted; both signatures or approved recovery needed, outsider denied | 021 verification; repair next |
| TLG-FR-07 | MUST use same declared standings/seeding rules | P0 | L139; Constitution XIII | Given tied played fixtures, When table and qualifiers render, Then selected versioned comparator and official inputs yield same order, including head-to-head and stable final discriminator | 021 verification; policy changes next |
| TLG-FR-08 | MUST reconcile manual/MCP/scheduled close without choosing new trigger | P0 | REQ-TLG-04; L006/L049; SR1-SR5 | Given unpaid/disputed/unplayed/not-ended fixture, When each readiness/close path is verified, Then mismatches are reported with exact source and no auto-close behavior is added without owner approval | 021 verification; repair/automation next |
| TLG-FR-09 | MUST preserve one qualifier/bracket/history outcome under replay | P0 | REQ-TLG-04; L139; Constitution XIII | Given concurrent/retried approved close/generation, When executed in disposable state, Then one intended tournament/seed set and notification key survive; source precheck alone is insufficient | 021 verification; repair next |
| TLG-FR-10 | MUST verify queue RLS/grants and scheduler access | P0 | OL L049/L050 | Given anon/member/staff/service actors, When queue and RPC access is probed read-only/disposable, Then unauthorized denied/restricted and actual staff/scheduler capability is evidenced without widening policies | 021 verification; migrations owner-only |
| TLG-FR-11 | MUST retain connected team identity/history and explicit affiliation | P1 | L013..021; Constitution XII | Given later season and Independent/approved club, When team registers/qualifies, Then identity/history is preserved as approved and not inferred from organizer; missing public directory stays a named future ask | 021 verification; directory/reuse next |
| TLG-FR-12 | MUST verify tournament entry/bracket/match/dispute authority | P0 | ORL I1/I2; L138/L139 | Given unpaid/withdrawn/outsider/existing bracket, When entry/score/dispute/generate is attempted, Then existing authorized confirmed rules hold and no destructive bracket restart or phantom entrant appears | 021 verification; repair next |
| TLG-FR-13 | MUST provide truthful responsive multilingual states | P0 | REQ-UUX-01..04; ORL J1/J3; PHD5-003; L189 | Given 375px/desktop ar/ur and failed data, When each screen settles/navigates back, Then error/restricted != empty, correct identity/focus/labels remain and no permanent spinner | 021 verification; repair next |
| TLG-FR-14 | MUST preserve staff governance and MCP two-step boundaries | P0 | ORL K1/I1; Constitution XIII | Given changed state after preview or wrong role, When confirmed staff action is attempted in disposable tests, Then refusal is explicit; authorized action captures reason/actor/audit/notification impact | 021 verification; repair next |
| TLG-FR-15 | MUST retain exact-ID cleanup and two-account CUJs | P1 | ORL B2/I2; L138/L139; R10/R13 | Given historical junk tournament/QA fixture claims, When QA/cleanup proposed, Then exact IDs/approval/survivor impact recorded and no prod seed/delete/publish occurs here | next authorized owner/QA lane |
| TLG-FR-16 | MUST reserve fees/no-show/forfeit/playoff policy to owner | P0 | OL L003; REQ-TLG-04; R2 research | Given proposed service fee/deposit/forfeit/trigger, When implementation plan is reviewed, Then owner choice precedes behavior; existing text/default is not new authorization | next, owner-gated |

## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance, SSR, i18n, a11y, observability, idempotency)
Honor captain-only league_teams RLS; show public identity via list_public_league_teams, never widen policies to fix joins/embeds.
Roster/member contact and audit data stay within authorized projection; public user IDs concern in L050 gets exact current denied controls, not broad “all IDs secret” redesign.
Readiness using service-role data needs owning authorization evidence; authenticated middleware alone does not imply legitimate staff/season authority.
Duplicate entry/close/generation/score/webhook/fan-out require database-enforced idempotency; precheck/query plus insert is not concurrency proof.
Failed fan-out queries must surface separately; current source risk is retained even where an error component exists but no error was propagated.
Target p75 LCP <=2.5s, control feedback <=200ms, useful error finite settle; targets are not current measurements or service SLA promises.
Deterministic SSR time/locale and stable route children; PHD5-003 C14 requires request HTML/hydration proof, not dir-only pass.
WCAG 2.2 AA includes bracket alternative, score labels, keyboard dialogs, focus return and >=44px controls in all seven locales/light/dark.
Logs exclude private rosters/contact/payment proof/secrets; audit records sensitive action reason and affected scope without leaking it publicly.

## 12. Data & technical design (tables/columns, RPCs, server fns, MCP tools, events; what changes)
`league_seasons` has currency/entry_fee/max_teams/starts_at/ends_at/status/conduct (`src/integrations/supabase/types.ts:4288-4301`).
`league_teams` has captain/club/season/status/amount/currency/discount/featured (`types.ts:4433-4451`, same file); public projection helper throws explicit RPC error (`src/lib/public-league-teams.ts:38-47`).
`league_fixtures`, `league_fixture_squads`, `tournament_matches`, `tournament_registrations`, `tournament_teams` are typed at `:4016,3974,11476,11628,11722`; actual policies/triggers not proven by types.
`season_close_jobs` includes attempts/dedupe/status/last_error (`types.ts:8210-8220`); RLS migrations exist, so L049 requires catalog/denied/scheduler evidence rather than assertion no source exists.
`tournaments` has origin_type/league_season_id/review/status/registration_closes_at/fee/commission/time fields (`types.ts:11752-11783`).
`register_league_team` RPC receives real players and authoritative quote after open-season/club validation (`src/lib/leagues.functions.ts:324-427`).
Captain transfer and squad functions remain `src/lib/league-roster.functions.ts:288-313,318-458`; two-hour lock current rule verified separately from format policy.
Bracket generation has stable seed/id and refuses any existing matches (`src/lib/tournaments.functions.ts:501-527`); actual DB unique/race guard needs proof.
Three close surfaces are not one authority by name: `closeLeagueSeason`, `executeSeasonCloseWorkflow`, MCP `admin_close_season` must be compared for schema/input/authorization/readiness/idempotency.
App readiness uses ends_at/unpaid/unplayed; MCP readiness uses disputed/unconfirmed/unplayed; scheduled core uses end_date/league_matches. SR1-SR5 preserve these exact mismatches for gated follow-up.
Events `league_season_closed`/dedupeKey exist (`leagues.functions.ts:1167-1175`); scheduled helper emits season_closed with different recipient/key (`src/lib/leagues/season-close.ts:22-46`). Delivery and double-fan-out parity remain unproven.
MCP `competition_staff_action` uses HMAC-bound preview/confirm; `admin_close_season` uses explicit boolean confirm in inspected source, so do not assert all tools share the two-step token protocol.
021 changes: no app/schema/RLS/role/rule/data edits; retain each source-linked finding for future exact design and owner approval.

## 13. Edge cases & alternative scenarios
1. Last slot with concurrent captains: locked registration/constraint prevents overbooking; returned UI total is not a lock.
2. Paid Elite priority slot: never waives fee or counts pending as paid; repeated webhook settles once.
3. Saved pending entry after failed checkout redirect: Resume existing row, no duplicate team reservation.
4. Season/tournament read fails and fee becomes undefined: must not infer free entry from falsy value.
5. Duplicate player IDs/omitted player_ids/forged roster_size: actual roster count and server minimum win.
6. Owner asks Futsal6 while shared helper says5: explicit format reconciliation, not silently claiming6v6 implemented.
7. Captain transfer to nonrostered/deleted player: refuse; stale simultaneous captain transfers need affected-row/readback control.
8. Member can see public Team HQ but not roster mutation: projection does not grant captain authority or expose private IDs.
9. Role revoked or kickoff lock lands mid-edit: server rejects stale squad update, preserves draft and explains reason.
10. Unscheduled fixture: no invented countdown; moving kickoff re-evaluates current authorized lock behavior.
11. Organizer edits score after signatures: unsigned draft reset and official table recalculation according to current gate.
12. One signed captain or disputed sheet: no false both-signed/official-confirmed status; authorized recovery audited.
13. Table ties/head-to-head missing fixture embed: never silently claim definitive published tie-break unless data scope verified.
14. Staff close reads captain-scoped league_teams: filtered qualifiers are not zero valid teams; use sanctioned projection in approved repair.
15. Two manual/cron/MCP closes race: one final/seed/history outcome, no partial season completed with missing teams.
16. Readiness disagreement between app/MCP/cron: show blocked/unverified and source lineage, not auto-select more permissive path.
17. end_date versus ends_at or league_matches versus league_fixtures catalog drift: precise query failure; no policy change or new migration guessed.
18. Odd entrants/byes/null or duplicate seeds: deterministic bracket and no phantom team/winner; no destructive restart.
19. Withdrawn/unpaid team still has bracket/history references: owner-approved lifecycle handling, no ad hoc delete.
20. Match id from different tournament: verify ownership pairing before score/dispute/vote; no cross-event update.
21. Postponement/request during prayer/rain: respectful schedule context and reason, no fabricated venue prayer-space or automatic forfeit.
22. Deleted member or affiliation changes after season start: preserve approved frozen history and audit staff correction.
23. Offline staff Arena increments local score: never mutates official result/attendance or becomes recorded match proof.
24. QA junk tournament cleanup overlaps playoff/FK history: exact owner survivor/reference review, not name-based bulk purge.

## 14. Dependencies (other areas/PRDs, owner gates, external providers)
Clubs supplies explicit approved affiliation/owner enrichment, not inferred organizing identity; Sessions supplies linked fixture activity and attendance trust.
Flex shares hubs, admin creation, payments and dispute/close infrastructure; coordinate tests without assuming same sporting rules.
Auth/i18n handles actor restoration, return target and first-render locale; Admin lane owns canonical admin/super_admin authority corrections.
Store/Membership owns platform entitlement and product-specific discounts; competition pricing source explicitly differs from Store, no silent harmonization.
Payments/HitPay sandbox owns real callbacks/replay/refund; no LIVE keys/fee switch or sandbox production-app payment request under this task.
Notifications owns actual queue/inbox/device delivery, quiet-hours and dedupe; staff operation success never proves delivered message.
Owner authorizes QA fixture/environment, each production action, migration apply, exact-ID cleanup, Publish and any policy/automation change.

## 15. Metrics (North Star, inputs, guardrails; each with source table/event exists file:line or missing)
North Star: official completed fixtures with correctly signed/resolved results and stable participating identity; derive from league_fixtures plus sheets, not raw score-entry count (`types.ts:4016`; `league-sheet-confirm.functions.ts:27-41`).
Input: entry funnel by stored team/registration payment status and amount (`types.ts:4435-4450,11628`); current totals/analytics views UNVERIFIED.
Input: readiness blockers by same canonical fixture/payment/date scope; app/MCP disagreement is currently a guardrail signal, not an invented unified metric.
Guardrail: zero duplicate final/bracket/qualifier/notification per stable season identity in disposable race tests.
Guardrail: zero private roster/payment/audit leakage to guest/member/wrong staff in denied controls; public-team projection remains readable as intended.
Guardrail: zero money-success claim from click, pending save, source test or simulated callback alone.
Existing events `league_season_closed` and `season_closed` have different source keys/recipients; do not invent one complete reporting stream.
UI task success at375/desktop and p75 targets need actual actor/locale/network samples; no fabricated captain conversion or demand count.

## 16. Risks (likelihood × impact, mitigation)
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Divergent close/readiness/schema paths | High × Critical | SR1-SR5 exact current probes and separate approved convergence |
| RLS hides teams/qualifiers silently | High × High | Sanctioned projection and noncaptain/staff positive control |
| Auto progression declared absent or complete from stale status | High × High | Manual/scheduled/MCP trigger and actual runtime reconciled independently |
| Paid priority bypasses settlement | Medium × Critical | Stored server total + paid approval/replay controls |
| Concurrent bracket/close partial state | Medium × Critical | Actual DB race/partial-failure tests, no source-precheck certification |
| New fee/forfeit/playoff rules adopted from research | Medium × High | Owner explicit policy choice and separate release scope |
| Test fixture/cleanup damages real history | Medium × Critical | No writes here; exact IDs/FKs and per-action owner approval later |

## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
REQ-TLG-04: is intended progression staff-triggered, scheduled, both, or backlog? Existing code paths are facts, not permission to activate/change automation.
Which rule handles disputes, unsigned sheets, unpaid teams, end date, override reason and TopN across all three close surfaces (SR1-SR5)? Choose governance before consolidation.
REQ-TLG-01 calls Futsal5v5/6v6; shared roster helper currently defines Futsal5..14 (`roster-rules.ts:25-29`). Which format-specific rule/season configuration is authoritative?
OL L003: does a service fee apply to competition entries? Existing optional serviceFee field is not a product decision; no fee added here.
C15 source resolves competition Pro10/Elite25 versus Store Pro5/Elite10 as separate perks (`competition-pricing.ts:25-31`); any harmonization is a new owner choice, not a bug fix.
What exact current catalog evidence settles L049/SR1/SR2, and which owner-approved migrations, if any, are truly unapplied?
Do L013/L014 public team directory and L018 cross-season identity stay in next release, or require explicit new scope? Team HQ is not an automatic replacement.
Who supplies two-account fixture/auth/paid-provider approval for L138/L139? Pro remains BLOCKED unless owner provides a legitimate path.
ORL B2: exact junk tournament IDs and survivor/history plan? Name alone is insufficient deletion authorization.
No automatic no-show debt, forfeit, deposit, fee, bracket reset or playoff rule is selected; current conduct text is a verification input, not an automation mandate.

## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
| Owner/master/frozen lineage | Destination | Disposition |
|---|---|---|
| REQ-TLG-01 | TLG-FR-01 | Verify actual format/roster contract; Futsal6 gap retained, no default change |
| REQ-TLG-02 | TLG-FR-02 | Existing rostered transfer, concurrency/authority verification |
| REQ-TLG-03; REQ-MEM-03; C15 | TLG-FR-03 | Product-specific server pricing, no Store harmonization |
| REQ-TLG-04 | TLG-FR-08/09/16 | Existing manual/scheduled source versus historical backlog; trigger/automatic behavior owner-gated |
| REQ-TLG-05 | TLG-FR-04 | Atomic capacity, withdrawal and pending resume |
| ORL I1/I2; R10 | TLG-FR-01..15 | Arena/league/tournament/staff audit and QA fixture obligations retained |
| ORL B2; R13 | TLG-FR-15 | Exact-ID owner junk tournament cleanup only |
| ORL guidance `OWNER_REQUEST_LEDGER.md:203-205` | TLG-FR-13 | State/rule copy verified; repairs next |
| ORL K1; REQ-ADM-01/04 | TLG-FR-14 | Staff/MCP authority and audited two-step where actually supported |
| ORL J1/J3; REQ-UUX-01..04; R6/R11 | TLG-FR-13 | Responsive/light-dark/keyboard/RTL/back/context |
| OL L003 (001 T007) | TLG-FR-16 | Service fee + motion measurement owner question retained |
| OL L013/L014 (004 T091/T092) | TLG-FR-11 | Public /teams routes explicitly future, no false existing screen |
| OL L015/L016 (004 T093/T094) | TLG-FR-05/11 | Visitor count/leaders versus member list; trustEmpty false when unauthorized |
| OL L017 (004 T095) | TLG-FR-01/04/11 | Season-first registration, actual roster, no orphan team |
| OL L018 (004 T096) | TLG-FR-11 | Later-season stable identity/history retained, verification then gated design |
| OL L019 (004 T097) | TLG-FR-11/13 | Seven-locale future directory strings; current Team HQ verified separately |
| OL L020/L021 (004 T098/T099) | TLG-FR-11; PIP gates | Identity test/full verification obligation retained; alternate test names not proof all behavior complete |
| OL L049 (004 S-Y01) | TLG-FR-10 | RLS source exists; actual grants/staff/scheduler denied-positive catalog proof |
| OL L050 (004 S-Y03) | TLG-FR-05/10/14 | Roster IDs scoped here; SSRF/search-path cross-area security owner dependency, not silently dropped |
| OL L138 (007 T075) | TLG-FR-03/04/12/15 | CUJ-3 real sandbox paid + registration + notification; unsigned callback refusal |
| OL L139 (007 T076) | TLG-FR-07..09/12/15 | CUJ-4 organize one account, see/enter second; draft not enterable; writes separately gated |
| OL L189 (018 T034) | TLG-FR-13 | D-158/238/262 hydration retained; unrelated cart/library portion stays respective owning lane |
| OL L006/L008/L032/L033 | TLG-FR-08..10/15 | Schema/cron/payment/device owner prerequisites, no migration/QA writes here |
| OL L030/L031/L045/L046/L053 | TLG-FR-11/13; PIP | RTL/360-375px/context/public identity parity and deployed-release dependencies |
| OL L081/L128/L186 | TLG-FR-05/13/15 | Approved fixtures, identity badge coverage, canonical/404 current verification |
| D-255/D-257/D-258; PHD5-003/PHD5-002 | TLG-FR-08/11/13 | Narrow dated TeamHQ/readiness PASS; invitation deferred; shared hydration/h1 findings not new implementation scope |
| SR1-SR5, newly inspected source lineage in §3 | TLG-FR-05/08/10/13/14 | Retained gated follow-up with current exact surfaces, not erased by historical SOURCE_GAP 0 |
Frozen IDs retain original objective/source/line in open-ledger.json; this map assigns acceptance/disposition, never rewrites a frozen row or claims completion.

## 19. Sources
Root: `D:/app/ilwirsports2/_codex_work/phase-c-0929/`; types references mean `src/integrations/supabase/types.ts`; research references mean Spec021 research directory.
Standard `specs/021-trust-admin-mcp-closure/research/_prd-pip-standard.md:9-118`; scope `specs/021-trust-admin-mcp-closure/spec.md:39,181` and current user radius-only restriction.
Owner `OWNER_REQUEST_LEDGER.md:25-30,85-95,101,203-205`; master `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:71-91`.
R1 `research/R1-user-evidence.md:290-332,657,680`; R2 `research/R2-competitive-consumer.md:233-285`.
Frozen lineage `specs/020-release-journey-closure/open-ledger.json:1-5` + named keys; `HANDOFF.md:98-111` historical classification limits.
Current source SR1-SR5: `src/routes/api/public/hooks/season-close-scheduler.ts:35-55`; `src/lib/leagues/season-close.ts:85-145`; `src/lib/season-close-readiness.functions.ts:41-109`; `src/lib/mcp/tools/admin-season-close-readiness.ts:43-84`; `src/lib/leagues.functions.ts:1087-1092`.
[1] Playtomic leagues/rescheduling, as researched in R2: https://playerhelp.playtomic.com/hc/en-gb/articles/19831998047633-How-to-Join-a-League ; https://playerhelp.playtomic.com/hc/en-gb/articles/19831461521681-How-to-reschedule-a-League-Match
[2] LeagueApps payments, R2:242: https://leagueapps.com/youth-sports-management-platform/payments/
[3] TeamSnap teams, R2:244: https://www.teamsnap.com/teams
[4] Challonge tie-break/registration reference, R2:246-248: https://kb.challonge.com/en/article/rank-and-tie-break-statistics-1p5f7y4/ ; https://kb.challonge.com/en/category/registration-c1s5r6/
[5] Metahub Malaysian league context, R2:252: https://metahub.my/
[6] RTL design reference, R2:295-314: https://m3.material.io/foundations/layout/bidirectionality-rtl
