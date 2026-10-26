# Spec 024 — Team League Phase A: screen journey

Date: 2026-10-26 · Branch: cloud/023 · Docs only (no code changed by this file).
Owner answers used: `clarifications.md` Q1–Q4. Coordinator defaults used for Q5–Q6 (see clarifications.md, "Defaults applied").

## 0. How to read this file

- **Route** = the TanStack route file that exists today (verified with `ls src/routes | grep -i league` and `grep -rn 'createFileRoute("/leagues' src/routes`). `NEW` = no route yet.
- **Data** = the table, RPC, server function or MCP tool used. Each name was checked by grep in `supabase/migrations` (count = number of migration files mentioning it) or in `src/lib`. `NEW` = does not exist.
- **Verification tags**: `[V]` verified by grep in this pass. `[U]` UNVERIFIED (named in the brief or a file, not confirmed in this pass; check in plan).
- **PROPOSAL** = a suggestion for the owner to accept or reject. Nothing marked PROPOSAL is decided.

### 0.1 Verified existing names (reference index)

| Kind | Name | Evidence |
|---|---|---|
| Table | `leagues` (46 migrations), `league_seasons` (46), `league_divisions` (4), `league_teams` (21), `league_team_players` (8), `league_fixtures` (13), `league_fixture_squads` (4), `league_match_events` (3), `league_standings` (11), `league_mvp_votes` (2), `league_season_celebrations` (1), `league_conduct_acceptances` (3), `season_close_jobs` (4) | `grep -rl <name> supabase/migrations` |
| Column | `league_fixtures.round integer` (used as matchweek number), `home_score`, `away_score`, `scheduled_at`, `session_id`, `status` | `supabase/migrations/20260617211958_*.sql` lines 145–156 |
| Column | `league_fixtures.sheet_status` values `pending_confirm` (19 refs), `confirmed` (79), `disputed` (29) | grep counts, supabase/migrations |
| Enum | `league_fixture_status` = `scheduled`, `played`, `postponed`, `void` | grep, supabase/migrations |
| Enum | `league_match_event_kind` = `goal`, `own_goal`, `assist`, `yellow`, `red` | `supabase/migrations/20260831060000_league_match_events.sql` |
| Table cols | `league_match_events`: fixture_id, team_id, user_id, kind, minute (0–200), note (≤200), created_by | same file |
| Enum | `app_role` = `admin`, `moderator`, `user` (no league role) | `supabase/migrations/20260510100008_*.sql` line 7 |
| RPC | `confirm_league_match_sheet` (4), `dispute_league_match_sheet` (2), `lock_league_fixture_squad` (1), `request_league_fixture_postponement` (1), `register_league_team` (3), `list_public_league_teams` (4), `manage_league_lifecycle` (2), `suggest_mvp_candidates` (2), `accept_league_conduct` (1), `recompute_league_standings` (6), `delete_league_if_unused` (1) | `grep -rl` supabase/migrations |
| Not found | `close_league_season` as an RPC: 0 migrations. Season close runs through `src/lib/leagues/season-close.ts`, `season-auto-close.server.ts` and MCP `admin_close_season` | grep |
| Server fn | `getAdvancedStandings` (`src/lib/league-analytics.functions.ts:38`), `listPublicLeagueTeams` (`src/lib/public-league-teams.ts:38`), `getMyLeagueRegistration` (`src/lib/leagues.functions.ts:1192`), league-match-events, league-sheet-confirm, league-postponement functions | grep |
| Ordering | `src/lib/leagues/standings-order.ts`, `ORDERING_VERSION = "v1-pts-gd-gs-h2h"`: points → goal difference → goals scored → head-to-head (optional index) → name | file read |
| MCP tools | `staff_team_league_action`, `staff_manage_league_lifecycle`, `competition_staff_action`, `admin_standings_review`, `admin_season_close_readiness`, `admin_close_season`, `staff_flex_match_action` (out of scope) | `src/lib/mcp/tools/*.ts` file names and `name:` fields |
| Public tabs | `overview`, `standings` (label "Honours"), `fixtures` (label "Fixtures"), `teams`, `scorers`, plus further tabs after line 321 | `src/routes/leagues.$leagueId.tsx` lines 316–322 |
| Tier perks (existing) | Captain `AvatarTier` rings; "FEATURED" chip on Elite team; celebration colour by tier (elite violet, pro gold, plus mixed) | `src/routes/leagues.$leagueId.tsx` header comment; `src/components/leagues/LeagueSeasonCelebrationsHost.tsx` lines 56–58 |

**Route naming note.** The brief writes `/leagues/$id/team/$teamId`. The file is `src/routes/leagues_.$leagueId.team.$teamId.tsx` with `createFileRoute("/leagues_/$leagueId/team/$teamId")`. The `_` escapes the parent layout, so the public URL is `/leagues/{leagueId}/team/{teamId}`. Both spellings refer to the same page.

---

## 1. Public visitor (guest or signed-in, no role on the league)

### P1. Leagues index — `/leagues`
- **Route**: `src/routes/leagues.index.tsx` (`createFileRoute("/leagues/")`) [V]
- **Purpose**: discover live leagues.
- **Inputs → validation → output**: optional city/sport filter (existing). Output: league cards (name, season, status).
- **Data**: `leagues`, `league_seasons`; `listPublicLeagueTeams` for counts [V].
- **States**: loading skeleton · empty ("No leagues running yet") · error (retry button) · success.
- **Reuse**: existing. No change in Phase A except the league status line (see P2).

### P2. League Overview — `/leagues/$leagueId` tab `overview`
- **Route**: `src/routes/leagues.$leagueId.tsx` (`createFileRoute("/leagues/$leagueId")`) [V]
- **Purpose**: the futbola-style header: league name, season, format line ("6 teams · double round-robin · 10 matchweeks"), and a **status card**.
- **Status card (gap, PROPOSAL)**: "Matchweek N complete · next matches DD MMM". Derived from `league_fixtures.round` and `status` (`played` / `scheduled`). No new column.
- **Also shows**: latest results (last complete round) and next up (next scheduled round), both read from `league_fixtures`.
- **Data**: `league_fixtures` [V], `league_seasons` [V]. Format line uses season settings [U — confirm fields in plan].
- **States**: loading · no season yet ("Season opens soon") · no fixtures yet · error · success.
- **Validation**: none (read only).

### P3. Table (tab label "Honours") — `/leagues/$leagueId` tab `standings`
- **Route**: same file [V]. Note: the tab is labelled "Honours" in code; PROPOSAL rename to "Table" to match futbola.
- **Purpose**: league table.
- **Columns (PROPOSAL, futbola parity)**: Pos, Team, P, W, D, L, GF, GA, GD, Pts, Form (last 5 chips).
- **Data**: `league_standings` (derived by `recompute_league_standings`) [V]; ordering by `standings-order.ts` [V]. Form chips: NEW derived read from `league_fixtures` last 5 played matches per team (no new table).
- **Tie-break note**: shown under the table: the rule in force (see §7 open point, default order). Existing note on the futbola page says "provisional… until official tie-break rules are added" — ours must state the real rule from `ORDERING_VERSION`.
- **States**: loading · no matches played ("Table opens after the first result") · error · success · provisional (before MW1 complete).
- **Gap**: the comparator's head-to-head index is optional. Whether every caller supplies it is UNVERIFIED in this pass.

### P4. Fixtures & Match Centre — `/leagues/$leagueId` tab `fixtures`
- **Route**: same file [V].
- **Purpose**: pick a matchweek, see its matches, open one.
- **Matchweek picker (NEW UI, PROPOSAL)**: a select with options "MW N · date" built from distinct `league_fixtures.round` [V field].
- **Match list**: home crest/short code, score, away crest/short code, status (`played` → FT, `scheduled` → time, `postponed`, `void`) [V enum].
- **Data**: `league_fixtures`, `league_teams` [V]. Crest/short code on `league_teams`: UNVERIFIED (check the `logo_url` columns in plan).
- **States**: loading · no fixtures ("Fixtures are not published yet") · empty matchweek · error · success.
- **Only published results**: a match shows a score only when `sheet_status = 'confirmed'` (or legacy NULL, per `20261003108500_team_sheet_standings_gate.sql`) [V].

### P5. Match detail — `/leagues/$leagueId` fixtures → selected match (drawer or sub-route, PROPOSAL)
Tabs: **Details** and **Lineups**. The brief rules out shots and possession. A **Stats** tab is NOT in scope.
- **Details**:
  - Score header and FT label.
  - **Goal timeline** ordered by `minute` (rows with no minute go last). Events: goal, own_goal, assist, yellow, red [V].
  - **MVP** from the chosen MVP vote result [V `league_mvp_votes`].
  - **Media links** (owner Q3): Full Match, Veo, Gallery. Each is a pasted https URL with a label (default Q5). **NEW** table `league_fixture_media` (fixture_id, kind enum full_match|veo|gallery, url https, label, added_by, published flag). Not in any existing table [V: no media URL column on `league_fixtures`].
- **Lineups**: from `league_fixture_squads` (named squad per fixture) [V]. Shows players named in the squad; no contact or PII fields.
- **Data reads only**: `league_fixtures`, `league_match_events`, `league_fixture_squads`, `league_mvp_votes`, `league_fixture_media` (NEW).
- **States**: loading · no events yet ("No goals recorded yet") · no lineup submitted · no media ("No media added") · error · success · sheet pending ("Result awaiting captain confirmation" — score hidden until confirmed).
- **Privacy**: player display names only. No phone, email, DOB, or any private profile data (AGENTS.md).

### P6. Season Leaders — `/leagues/$leagueId` tab `scorers` (extend to a leaders board)
- **Route**: same file [V tab key `scorers`].
- **Purpose (owner Q3 + brief §4)**: four boards like futbola: Top scorers, Top assists, Yellow cards, Red cards. Top 5 each with "View all".
- **Data**: aggregate of `league_match_events` by `kind` per `user_id` within the season, joined to `league_fixtures` for season scope. **Derived query only**, no new table. Ties: show equal rank (PROPOSAL).
- **View all page**: NEW route `/leagues/$leagueId/leaders` (PROPOSAL), or a "view all" expand inside the tab.
- **States**: loading · no events ("Leaders appear after the first recorded event") · error · success.
- **MVP board (resolved O-3, default)**: MVP is decided per match. A read-only season board "most MVP awards" is derived from the per-match results (spec FR-038). No new vote.

### P7. Teams — `/leagues/$leagueId` tab `teams`
- **Route**: same file [V tab key `teams`]. Data: `listPublicLeagueTeams` / `list_public_league_teams` [V].
- **Purpose**: grid of teams. Each tile: crest, name, short code, link to the team page.
- **States**: loading · no teams yet · error · success.

### P8. Team page — `/leagues/{leagueId}/team/{teamId}`
- **Route**: `src/routes/leagues_.$leagueId.team.$teamId.tsx` [V].
- **Purpose**: a team's squad, results, and stats.
- **Sections (PROPOSAL)**: header (crest, short code, captain avatar), team results (played fixtures list), squad list (names from `league_team_players` [V]), team stats from `league_standings` and events (goals for/against, cards).
- **States**: loading · team not found · no squad yet · no results yet · error · success.

### P9. Register a team for a season — `/leagues/$leagueId/register/$seasonId`
- **Route**: `src/routes/leagues.$leagueId.register.$seasonId.tsx` [V].
- **Purpose**: club or player registers a team. Calls `register_league_team` [V], which requires conduct acceptance (`accept_league_conduct` [V], table `league_conduct_acceptances` [V]).
- **Inputs → validation**: team name, captain, roster, conduct checkbox (required; hash must match season conduct version [V per HANDOFF]). Missing conduct → refused.
- **States**: loading · registration closed · already registered · error · success ("Registered — awaiting staff approval" if the league needs approval).

### P10. Guest or no-access states (all public pages)
- Private or unpublished league → "Not available" (no data leaked).
- Unknown id → not-found page.

---

## 2. Player (signed-in, on a team roster, not captain)

### Pl1. My team and my card
- **Route**: team page P8 with a "You" marker; NEW `/leagues/{leagueId}/me` (PROPOSAL) or a section on P8.
- **Data**: `league_team_players` [V] for own rows only; own `league_match_events` by `user_id` [V]. RLS: only own row reads for personal data.
- **States**: not on a roster · on roster, no matches · error · success.
- **PROPOSAL (Plus/Pro/Elite perk)**: player stat card (season goals, assists, cards, MVP count) — shareable image. Tier gate reuses existing tier model. Not decided.

### Pl2. MVP vote
- **Route**: P5 match detail, "Vote MVP" (PROPOSAL placement).
- **Data**: `suggest_mvp_candidates` [V], `league_mvp_votes` [V], `log_mvp_suggestion_view` [V].
- **Inputs → validation**: pick one candidate from the squads of the match; one vote per user per fixture (enforced by existing table constraints [U — confirm unique index in plan]).
- **States**: voting open · closed after N hours [U] · already voted · not eligible · error · success.

### Pl3. Conduct acceptance
- **Route**: inside P9 registration. Data: `accept_league_conduct` [V].
- **States**: needs acceptance · accepted · error.

---

## 3. Team captain

### C1. Register and manage the team
- **Route**: `src/routes/clubs_.$clubId.teams.new.tsx` [V, club team wizard] and P9.
- **Data**: `register_league_team` [V], `league_teams` [V], `league_team_players` [V].
- **States**: as P9.

### C2. Squad for a fixture (lock window)
- **Route**: NEW panel in the captain area `/leagues/{leagueId}/team/{teamId}/fixtures/{fixtureId}/squad` (PROPOSAL) or a drawer from P5.
- **Inputs → validation**: pick players from `league_team_players` of this team; max squad size [U — set by season]; cannot change after lock.
- **Data**: `league_fixture_squads` [V], `lock_league_fixture_squad` [V].
- **States**: squad open · locked ("Squad locked at kickoff") · no players on roster · error · success.

### C3. Enter my team's match events (captain submit — owner Q2)
- **Route**: NEW panel "Match report" for a played fixture (PROPOSAL), reachable from the captain team page.
- **Inputs → validation**:
  - kind: goal, own_goal, assist, yellow, red [V].
  - player: must be in this fixture's squad for this team [V rule in brief §2: credit only for named players]. Else refused.
  - minute: optional, integer 0–200 [V CHECK].
  - note: optional, ≤200 chars [V CHECK].
  - Only events for the captain's own team. A captain cannot write the opponent's events (PROPOSAL, enforced server-side).
- **Output**: events saved, sheet state `pending_confirm` or the submit step (see C4). Events never change the table (brief §2).
- **Data**: `league_match_events` [V], `league-match-events.functions.ts` [V file], `staff` review via `staff_team_league_action` [V file] (UNVERIFIED which action name covers "review").
- **States**: loading · no squad yet ("Name the squad first") · event saved · invalid player · fixture not played yet ("Enter events after the match is played") · error · success.
- **MVP**: captain may open the MVP vote for the match (PROPOSAL).

### C4. Confirm the sheet
- **Route**: P5 match detail, banner "Confirm the result".
- **Data**: `confirm_league_match_sheet` [V, 4 migrations]. Owner Q2 says: captains submit → staff review → confirmed. The existing rule also requires **both captains** to confirm (brief §2). See open point O-1.
- **States**: awaiting other captain · confirmed · disputed · error.

### C5. Dispute
- **Route**: P5 banner "Dispute this result".
- **Inputs → validation**: reason text (min length [U], max length [U]); cannot dispute a confirmed sheet after close [U].
- **Data**: `dispute_league_match_sheet` [V, 2 migrations]. Dispute goes to staff (owner Q2).
- **States**: disputed (waiting staff) · resolved · error · success.

### C6. Request a postponement
- **Route**: P5 action "Request postponement" (captain only).
- **Inputs → validation**: new date/time, reason. Future date only [U].
- **Data**: `request_league_fixture_postponement` [V, 1 migration]; `league_fixtures.status` `postponed` [V enum].
- **States**: requested · approved by staff · declined · error.

---

## 4. League staff (scoped role) — NEW role (owner Q4)

Scope: staff have rights for **one league only** and cannot see other leagues' admin tools. Granted by ILWIR admin (A6). Least privilege: each action below is a separate permission bit [PROPOSAL].

### S0. League admin sub-panel home — `/leagues/{leagueId}/admin`
- **Route**: NEW (PROPOSAL). Base on the existing organizer console `src/routes/leagues.$leagueId.console.tsx` [V].
- **Purpose**: one page with the stages in order: **Setup → Teams → Fixtures → Results/Sheets → Disputes → Media → Close**. Each stage shows a count and a status chip.
- **Data**: `leagues`, `league_seasons` [V]; the scoped role check: NEW table `league_staff_grants` (league_id, user_id, permissions, granted_by, revoked_at) with RLS (PROPOSAL).
- **States**: loading · no permission ("You do not have league staff access") · error · success.

### S1. Setup — league and season
- **Data**: `manage_league_lifecycle` [V, 2 migrations], `staff_manage_league_lifecycle` [V file].
- **Inputs → validation**: name, season label, format (double round-robin, etc.), number of matchweeks, dates [U field list].
- **Output**: league/season saved in draft; published only after approval (see A4 for club-created leagues).
- **States**: draft · published · error · success.

### S2. Teams
- **Data**: `register_league_team` [V], approve/reject registration [U — confirm RPC in plan], `league_teams` [V].
- **Inputs**: approve/decline with reason (≤200 chars PROPOSAL).
- **States**: pending registrations (count) · none pending · error · success.

### S3. Fixtures
- **Data**: `league_fixtures` [V]. Fixture generator RPC: UNVERIFIED (not located in this pass; check `staff_team_league_action` actions in plan).
- **Inputs → validation**: pairing, round number (integer ≥1, [V column]), kickoff time, venue/session link (`session_id` [V nullable]).
- **States**: no fixtures · generated · edited · error · success.

### S4. Results and sheets review
- **Data**: `league_fixtures.sheet_status` [V], `league_match_events` [V], `confirm_league_match_sheet` [V], `staff_team_league_action` [V file].
- **Actions**: review captain submission → confirm, or edit any field (owner Q2: staff can edit anything). Each edit writes an audit row [U — confirm audit table].
- **Output**: sheet `confirmed` → recompute standings with `recompute_league_standings` [V].
- **States**: nothing to review · pending · confirmed · error · success.

### S5. Disputes
- **Data**: `dispute_league_match_sheet` [V], `league_fixtures.sheet_status = 'disputed'` [V].
- **Actions**: uphold submission, amend events, or void the match (`status = void` [V enum]). Each decision requires a reason ≥8 chars (AGENTS/MCP pattern [U]).
- **States**: queue empty · open disputes (count) · resolved · error.

### S6. Media
- **Data**: NEW `league_fixture_media` (see P5). Staff paste URLs (default Q5).
- **Inputs → validation**: https only; kind in full_match | veo | gallery; label ≤60 chars; host allow-list [PROPOSAL: youtube, youtu.be, veo, Google Photos share hosts]; no uploads.
- **States**: none added · added · invalid URL · error · success.

### S7. Close the season
- **Data**: `admin_season_close_readiness` [V file], `admin_close_season` [V file], `season_close_jobs` [V], `admin_standings_review` [V file].
- **Actions**: readiness check (all fixtures confirmed or void, no open disputes) → close. Closing is a staff action; auto-close cron exists [V `season_close_jobs`].
- **States**: not ready (list of blockers) · ready · closing · closed · error.

### S8. Staff Lens inline actions (existing)
- **Route**: inline actions across league pages (brief §2, C3-E-h) [U — file not verified in this pass].
- **Scope**: visible only for league staff of that league.

---

## 5. ILWIR admin (full rights)

### A1. Leagues list — `/admin/leagues`
- **Route**: `src/routes/admin.leagues.tsx` + `admin.leagues.index.tsx` [V].
- **Purpose**: list all leagues, filter by status (draft, pending approval, live, closed).
- **States**: loading · empty · error · success.

### A2. League detail — `/admin/leagues/$leagueId`
- **Route**: `src/routes/admin.leagues.$leagueId.tsx` [V].
- **Purpose**: detail, staff grants (A6), status changes, and jump to S0.
- **Data**: `leagues`, `league_seasons` [V]; `admin_standings_review` [V file].

### A3. Competitions (7-tab one-flow admin) and queue
- **Routes**: `/admin/competitions` (`admin.competitions.tsx`) [V], `/admin/competitions/new` [V], `/admin/competitions-queue` [V].
- **Purpose**: create and approve competitions. The queue is the approval point for club-created leagues (A4) [U — confirm the queue lists league drafts].
- **Data**: `competition_staff_action` [V file].

### A4. "Clubs may create leagues" toggle (owner Q1; default OFF)
- **Route**: NEW setting. PROPOSAL: a toggle on `src/routes/admin.features.tsx` [V file exists].
- **Behaviour**: OFF → only ILWIR staff create leagues (today's state). ON → a club can create a league, saved as **pending approval**; it goes live only after staff approve in A3 or Staff Lens.
- **Data**: existing `feature_flags` table and the `FEATURE_KEYS` registry (imported by `admin.features.tsx` from `@/lib/feature-flags`) [V]. New key `clubs_may_create_leagues`, OFF when no row exists. Pending status reuses `leagues.review_status` (not a new table).
- **States**: OFF · ON · approval pending (count) · approved · rejected · error.

### A5. Standings and season close review
- **Data**: `admin_standings_review` [V file], `admin_season_close_readiness` [V file], `admin_close_season` [V file].

### A6. Grant league staff (scoped role)
- **Route**: NEW panel, PROPOSAL inside `/admin/roles` (`admin.roles.tsx` [V file exists]) or `/admin/leagues/$leagueId`.
- **Inputs → validation**: user search (existing user lookup) → league → permissions bits → optional expiry. Cannot grant `admin` (least privilege).
- **Data**: NEW `league_staff_grants` [see S0]. `app_role` [V] is not changed. Each grant and revoke is audit-logged [U — confirm audit table name].
- **States**: none granted · granted · revoked · error · success.

---

## 6. PROPOSAL — tier perks that fit (owner decides)

All perks are PROPOSALS. None is decided. Paid perks follow AGENTS.md: additive, active only after confirmed payment, never change XP truth, never touch the table math.

| Tier | Proposed perk | Why it fits | Existing hook |
|---|---|---|---|
| Plus | Player stat card (season goals, assists, cards, MVP) | Fits the futbola player-leaders view; no extra data | Pl1 |
| Pro | Match report card (goal timeline + MVP image for sharing) | Fits Details tab | P5 |
| Elite | Full season player-leaders history and captain analytics (aggregates only) | Uses events already recorded | P6, C3 |
| Existing | Captain AvatarTier rings, FEATURED team chip (Elite), celebration colour by tier | Keep as is | P2, P7 |

---

## 7. Open points (also in spec.md §Open questions)

- **O-1 (captain sign-off)**: RESOLVED by coordinator default. Both captains confirm the sheet (existing `confirm_league_match_sheet` rule), then staff review and publish. A captain's own-team events are visible to the other captain before confirming. Disputes go to staff. Owner may override.
- **O-2 (tie-break)**: RESOLVED by coordinator default. Fair play = fewest total cards, red counts as three yellows, used only after head-to-head. Current code: points → GD → GS → H2H (optional index) → name. Fair play and staff decision are NOT in code yet (spec FR-037, plan T005-T006).
- **O-3 (video)**: default applied, pasted URLs only.

## 8. Screen count

| Role | Screens listed |
|---|---|
| Public visitor | P1–P10 (10) |
| Player | Pl1–Pl3 (3) |
| Captain | C1–C6 (6) |
| League staff | S0–S8 (9) |
| ILWIR admin | A1–A6 (6) |
| Total | 34 |
