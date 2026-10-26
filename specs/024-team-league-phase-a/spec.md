# Feature Specification: Team League Phase A — public league page, captain results, scoped league admin

**Feature Branch**: `cloud/023` (docs only; no code in this phase)
**Spec dir**: `specs/024-team-league-phase-a/`
**Created**: 2026-10-26
**Status**: Draft — clarified 2026-10-26 (round 2, coordinator defaults for O-1..O-3; owner may override). Planned (`plan.md`), tasked (`tasks.md`) and analysed (`plan.md` §Analyze). Not approved for build until the owner accepts the defaults.
**Inputs**: `BRIEF.md`, `clarifications.md` (owner answers Q1–Q4; coordinator defaults Q5–Q6 and O-1..O-3), `journey.md`, `research.md`.
**Companion**: `plan.md` (design, new tables, routes), `tasks.md` (Phase B build tasks).

## Clarifications

### Session 2026-10-26

- Q: Who creates a Team League? → A: ILWIR staff only now. Clubs join with their own team. An admin toggle "Clubs may create leagues" (default OFF) lets clubs create a league that stays pending until staff approve it (owner Q1).
- Q: Who enters results and stats? → A: Each captain enters their own team's events (scorers, assists, cards, MVP vote). Staff review and publish; staff may edit anything (owner Q2).
- Q: How deep is match detail? → A: Score, goal timeline, scorers, assists, cards, MVP, lineups, and pasted links to full match video, Veo and a gallery. No shots or possession (owner Q3).
- Q: Does a league get a scoped admin panel? → A: Yes, a League Admin sub-panel per league with a scoped league-staff role that ILWIR can grant without full admin rights (owner Q4).
- Q: How are match videos and galleries hosted? → A: Pasted https URLs only, no uploads (default, Q5, owner may override).
- Q: What is the tie-break order? → A: Points, goal difference, goals scored, head-to-head, fair play (fewest cards), staff decision (default, Q6, owner may override).
- Q: Does the captain sign-off rule change? → A: Keep the existing rule: both captains confirm the sheet, then staff review and publish. A captain's submission is visible to the other captain before confirming. Disputes go to staff (default, O-1, owner may override).
- Q: How is fair play counted? → A: Fewest total cards, where a red card counts as three yellows. Fair play is a tie-break after head-to-head only (default, O-2, owner may override).
- Q: Does MVP count across the season? → A: MVP is decided per match. A read-only season board "most MVP awards" is derived from the per-match votes. No new voting (default, O-3, owner may override).

## Scope boundary

- **In scope**: public league page (Overview, Table, Matches, Leaders, Teams, match detail), captain entry of their own team's match events, staff review and publish, a scoped League Admin sub-panel, a "Clubs may create leagues" toggle (default OFF) with staff approval, match media links (pasted URLs), tier perk proposals.
- **Out of scope**: **Flex League** (owner: "Flex is good"). Shots, possession and any team match-stat beyond goals, assists, cards, MVP. **Uploads** of any video or image for league media. Any payment or HitPay live-mode change. Any change to XP truth. Any change to how points, goal difference or goals scored are calculated (the tie-break order may change only as FR-037 allows).
- Reuse existing tables and workflows. New data lives only in NEW tables listed in Key Entities.

## Assumptions (defaults and reasoning)

- **A-1 Video hosting (Q5, default, owner may override)**: match video, Veo and photo gallery are pasted https URLs (YouTube, Veo, Google Photos and similar). No uploads.
- **A-2 Tie-break order (Q6, default, owner may override)**: points → goal difference → goals scored → head-to-head → fair play (fewest cards, red = 3 yellows, O-2) → staff decision. Current code (`src/lib/leagues/standings-order.ts`, `ORDERING_VERSION = "v1-pts-gd-gs-h2h"`) implements points → GD → GS → head-to-head (optional index) → name. Fair play and staff decision are not implemented. Fair play and staff decision are tie-breaks only; they never change points, GD or GS.
- **A-3 Sheet flow (O-1 default, owner may override)**: each captain enters their own team's events. The sheet uses the existing `sheet_status` flow (`pending_confirm` → `confirmed` / `disputed`): both captains confirm, then staff review and publish. Staff may edit anything. A dispute goes to staff. Whether the existing `confirmed` value is set by captain confirmation or by staff publish is UNVERIFIED and is checked in `plan.md` (task T024).
- **A-4 Public visibility**: a league and its published results are public. Pages show player display names only. No contact, DOB, payment, or private profile data.
- **A-5 Worship and faith content**: not part of this feature.
- **A-6 Existing features**: the tabs `overview`, `standings`, `fixtures`, `teams`, `scorers` already exist on the public league page. This spec extends them.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Public visitor reads a league page like futbola (Priority: P1)

A visitor opens a league and sees the season header, a status line ("Matchweek N complete · next matches DD MMM"), the latest results and the next round, then opens the table, the matchweek fixtures, and a match.

**Why P1**: this is the front door of the league and the owner's stated reference.

**Independent Test**: open a league with at least one confirmed matchweek; confirm the header status, latest results and next-up card match the confirmed data; open a match and confirm the timeline and links.

**Acceptance Scenarios**:
1. **Given** a season with confirmed results in matchweek 8 and fixtures in matchweek 9, **When** a visitor opens Overview, **Then** the status shows "Matchweek 8 complete" and the next matches date, and both cards list only confirmed scores.
2. **Given** a fixture whose sheet is `pending_confirm`, **When** a visitor opens Fixtures, **Then** the score is hidden and the match shows "Result awaiting confirmation".
3. **Given** no fixtures yet, **When** a visitor opens Fixtures, **Then** the page shows "Fixtures are not published yet" and no error.
4. **Given** a visitor is not signed in, **When** any public league tab loads, **Then** only public fields are shown and no private profile data is returned.

### User Story 2 — Captain enters their own team's match events (Priority: P1)

After a match, a team captain enters goals, own goals, assists, yellow and red cards (with optional minute) for their own team, only for players named in the fixture's squad. The other captain sees the submission and confirms it. Staff review before results count.

**Why P1**: owner Q2 makes captain entry the model; it removes staff as a data bottleneck.

**Independent Test**: as captain of team A, enter one goal for a squad player; confirm it is saved as pending, is not in the public timeline until staff confirm, and that it cannot be entered for team B.

**Acceptance Scenarios**:
1. **Given** a played fixture and a named squad, **When** the captain adds a goal for a squad player with minute 44, **Then** the event is saved in `pending_confirm` and the table is unchanged.
2. **Given** a player not in the squad, **When** the captain tries to credit them, **Then** the entry is refused with "Player is not in this match squad".
3. **Given** the captain of team A, **When** they try to write an event for team B, **Then** the write is refused.
4. **Given** the minute is 201 or the note is over 200 characters, **When** the captain submits, **Then** validation refuses it with the field named.

### User Story 3 — Staff review, confirm, and resolve disputes (Priority: P1)

League staff review a captain submission, confirm it, edit anything, and resolve disputes. Only confirmed sheets change the table.

**Why P1**: staff settle the truth; the table must only move on confirmed results.

**Independent Test**: confirm a disputed sheet after an edit; confirm the standings change once and the audit records the edit.

**Acceptance Scenarios**:
1. **Given** a captain disputes a sheet, **When** staff open the dispute, **Then** staff can amend events or uphold the submission, and each decision requires a reason of at least 8 characters.
2. **Given** staff confirm a sheet, **When** standings recompute, **Then** the table reflects only that scoreline.
3. **Given** a void match, **When** it is saved, **Then** it counts for neither team and is labelled "Void" publicly.

### User Story 4 — Season leaders and team pages (Priority: P2)

A visitor sees the top scorers, assists, yellow cards and red cards, with "View all", the season MVP board, and opens any team page with crest, short code, squad and results.

**Why P2**: the futbola leaders board is the second strongest engagement point, but the results must work first.

**Independent Test**: open leaders on a season with events; verify the top-five ranking, equal-rank handling and "View all".

**Acceptance Scenarios**:
1. **Given** events recorded for players, **When** a visitor opens Leaders, **Then** four boards show the top five each, with ties at equal rank.
2. **Given** no events yet, **When** a visitor opens Leaders, **Then** the page shows "Leaders appear after the first recorded event".

### User Story 5 — Match media links (Priority: P2)

Staff paste a full-match video, Veo link or gallery link to a fixture. Visitors see them as labelled links on the match detail.

**Acceptance Scenarios**:
1. **Given** a pasted URL that is not https, **When** staff save it, **Then** it is refused.
2. **Given** a valid YouTube or Veo https link, **When** staff save it, **Then** a labelled link appears on the match for visitors.
3. **Given** a file upload is attempted, **Then** there is no upload control (out of scope).

### User Story 6 — Scoped League Admin sub-panel (Priority: P1)

A league staff member, granted for one league only, runs setup, teams, fixtures, results, disputes, media and close for that league, and nothing else.

**Why P1**: owner Q4 asks for it; it reduces full-admin dependence.

**Independent Test**: grant staff access to league L1; confirm they can open L1's admin panel, cannot open L2's, and cannot reach `/admin/*` pages.

**Acceptance Scenarios**:
1. **Given** a user with a league-staff grant for L1, **When** they open L1's admin panel, **Then** all seven stages appear with counts.
2. **Given** the same user, **When** they open L2's admin panel, **Then** they see "You do not have league staff access".
3. **Given** a league-staff user, **When** they try an ILWIR-only action (create a competition, change a flag, grant a role), **Then** the action is refused.

### User Story 7 — "Clubs may create leagues" toggle with staff approval (Priority: P2)

ILWIR admin turns on "Clubs may create leagues" (default OFF). When ON, a club creates a league that stays pending until staff approve it.

**Acceptance Scenarios**:
1. **Given** the toggle is OFF, **When** a club opens league creation, **Then** the page says leagues are created by ILWIR and offers a contact path, and nothing is saved.
2. **Given** the toggle is ON, **When** a club creates a league, **Then** it is saved as "pending approval" and is not public.
3. **Given** staff approve it, **When** the approval is saved, **Then** the league becomes public and the club is notified.

### User Story 8 — Team registration and conduct gate (Priority: P3, existing behaviour)

A club or player registers a team for a season; conduct must be accepted at the current version before registration.

**Acceptance Scenarios**:
1. **Given** conduct text changed since the club last accepted, **When** the club submits, **Then** registration is refused until they accept the current version.

### Edge Cases

- A fixture postponed after squads are locked: squad lock stays; the postponement request is staff-approved.
- Two leagues with the same team name: teams are scoped to their league; names do not merge.
- A player removed from a roster after events were recorded: events remain, attributed to the player's display name.
- A standings tie with no head-to-head and no fair-play difference: staff decision applies and is recorded.
- Clock or time-zone: times are shown in Malaysia time (MYT) per AGENTS.md.

## Requirements *(mandatory)*

### Functional Requirements

**Public page**
- **FR-001**: The public league page MUST show a season header with league name, season label, and a format line (teams, format, matchweeks, matches) derived from stored season data.
- **FR-002**: The public page MUST show a status line "Matchweek N complete · next matches DD MMM" derived from the fixture round and status.
- **FR-003**: Latest results and Next up cards MUST show only confirmed scores; a pending score MUST be hidden.
- **FR-004**: The table MUST be public and MUST show Pos, Team, P, W, D, L, GF, GA, GD, Pts, and last-five form.
- **FR-005**: Fixtures MUST be grouped by matchweek with a matchweek picker.
- **FR-006**: The table MUST show a tie-break note that states the rule actually applied (`ORDERING_VERSION` / the season's `tiebreak_version`), not a provisional placeholder.
- **FR-007**: The tab label "Honours" MUST be renamed to "Table" (PROPOSAL; owner may decline).
- **FR-008**: Team pages MUST be reachable from the table, fixtures and teams grid.

**Match detail**
- **FR-009**: Match detail MUST show a score header, FT label, and a goal timeline ordered by minute.
- **FR-010**: Match detail MUST show the MVP for the match when one is decided.
- **FR-011**: Match detail MUST show a Lineups tab from the fixture squad.
- **FR-012**: Match detail MUST show Full Match, Veo and Gallery links when staff have added them; each link opens in a new tab with a labelled text.
- **FR-013**: Match detail MUST NOT show shots, possession or other team stats (out of scope).

**Leaders**
- **FR-014**: The leaders board MUST show Top scorers, Top assists, Yellow cards and Red cards for the season, top five each, with a "View all" view.
- **FR-015**: Leaders MUST derive from confirmed events only.
- **FR-038**: The season MUST show a read-only "most MVP awards" board derived from the per-match MVP results. It MUST NOT add any new vote (O-3).

**Captain entry**
- **FR-016**: A captain MUST be able to enter goals, own goals, assists, yellow and red cards for their own team on a played fixture.
- **FR-017**: A captain MUST NOT be able to credit a player who is not in that fixture's squad for their team, and MUST NOT write events for another team.
- **FR-018**: A captain's entries MUST be saved as pending. Pending entries MUST NOT change the table, the public timeline or public leaders until the sheet is confirmed by both captains and published by staff (A-3).
- **FR-019**: Minute MUST be optional and between 0 and 200; note MUST be at most 200 characters.

**Staff review and disputes**
- **FR-020**: League staff MUST be able to review, edit and confirm any sheet in their league.
- **FR-021**: A dispute MUST route to league staff and require a reason of at least 8 characters for each decision.
- **FR-022**: Only confirmed (staff-published) sheets MUST affect standings, via the existing recompute path.
- **FR-023**: A void match MUST count for neither team and MUST be labelled "Void" publicly.

**Scoped league staff**
- **FR-024**: A league-staff grant MUST be scoped to exactly one league and MUST be revocable.
- **FR-025**: League staff MUST NOT receive `admin` or any ILWIR-only action; each stage of the League Admin panel MUST be a separate permission.
- **FR-026**: Every grant, revoke, edit and decision MUST be audit-logged in the existing `admin_audit_log` table.
- **FR-027**: The League Admin panel MUST show seven stages in order: Setup, Teams, Fixtures, Results/Sheets, Disputes, Media, Close, each with a count and a status.

**Clubs may create leagues**
- **FR-028**: A toggle "Clubs may create leagues" MUST exist in ILWIR admin with default OFF (a feature-flag key; no row means OFF).
- **FR-029**: With the toggle OFF, only ILWIR staff MUST create leagues.
- **FR-030**: With the toggle ON, a club-created league MUST be saved with `leagues.review_status` pending and MUST NOT be public until staff approve it.

**Media**
- **FR-031**: Media MUST be stored as pasted https URLs only, with kind (full_match, veo, gallery), a label of at most 60 characters, and no file uploads.
- **FR-032**: A media URL MUST be refused unless it is https and on the host allow-list set in the plan.

**Season close**
- **FR-033**: Season close MUST be refused until every fixture is confirmed or void and no dispute is open; the refusal MUST list the blockers.

**Privacy and access**
- **FR-034**: Public pages MUST show player display names only; they MUST NOT show contact details, date of birth, payment data or private profile data.
- **FR-035**: Every new table MUST have row-level security that grants least privilege; public reads MUST be limited to published rows, through a sanctioned SECURITY DEFINER projection where the viewer does not own the rows (constitution Principle III).
- **FR-036**: Tier perks in §Proposals MUST NOT change XP, standings or match results.

**Tie-break**
- **FR-037**: The tie-break order MUST be configurable only by ILWIR admin and recorded per season in `league_seasons.tiebreak_version` (default `v1-pts-gd-gs-h2h`, A-2). Fair play and staff decision MUST be implemented before a season that uses them is published. Fair play and staff decision MUST only order teams that are tied on points, GD and GS.

**Registration**
- **FR-039**: Team registration MUST be refused until the club or player has accepted the current conduct version (existing behaviour, User Story 8).

### Key Entities

Reused (exists, verified in migrations): `leagues` (has `review_status`; public read policy `leagues public read approved` gates on it), `league_seasons` (public read policy scoped by `20260906060000_public_read_league_seasons.sql`), `league_divisions`, `league_teams`, `league_team_players`, `league_fixtures` (uses `round`, `status`, `sheet_status`, scores), `league_fixture_squads`, `league_match_events` (kinds goal, own_goal, assist, yellow, red), `league_standings`, `league_mvp_votes`, `league_season_celebrations`, `league_conduct_acceptances`, `season_close_jobs`, `admin_audit_log` (audit), `feature_flags` (feature flag rows, registry `FEATURE_KEYS`).

NEW (none exists today; verified by grep in this pass):
- **`league_fixture_media`**: fixture_id, kind (full_match, veo, gallery), url (https), label (≤60), added_by, is_published, created_at. Owner: staff. Read: public through a projection RPC that returns kind, url and label only, for published rows. `added_by` is never exposed publicly.
- **`league_staff_grants`**: league_id, user_id, permissions (one bit per stage: setup, teams, fixtures, results, disputes, media, close), granted_by, expires_at, revoked_at, created_at. Read: the grantee (own rows) and ILWIR admin. Write: ILWIR admin only, through RPCs.
- **Club-created league status**: NOT a new table. Reuse `leagues.review_status` (decided in `plan.md`; the public read policy already gates on it).
- **`league_seasons.tiebreak_version`**: NEW column (text, default `v1-pts-gd-gs-h2h`) to record the order used per season (FR-037).
- **Feature flag key** `clubs_may_create_leagues`: a new row in the existing `feature_flags` table, registered in `FEATURE_KEYS`.

## Success Criteria *(mandatory)*

- **SC-001**: A first-time visitor finds a league's latest results and table within two taps on a 375 px phone.
- **SC-002**: 100% of public pages show only confirmed scores (no pending score ever visible in a test set).
- **SC-003**: A captain can enter a full match's events (goals, assists, cards, minutes) in under 3 minutes on a phone, measured on a prepared test fixture.
- **SC-004**: A captain cannot credit a non-squad player or another team's events in any test case (0 accepted).
- **SC-005**: A league-staff user cannot see or change any other league's admin data (0 leaks in tests).
- **SC-006**: Staff can resolve a dispute with an audit entry in one screen.
- **SC-007**: With "Clubs may create leagues" OFF, no club can create a league (0 created in tests).
- **SC-008**: Season close lists every blocker when it is refused.
- **SC-009**: Every new empty, loading, error and success state exists for every screen in `journey.md` (checked in the review, not assumed).

## Out of Scope (explicit)

- Flex League (any part).
- Shots, possession, xG and any team match-stat beyond events.
- Video, photo or gallery uploads; any media hosting.
- Payment changes, HitPay live mode, paid boost activation.
- Changes to XP truth, or to how points, goal difference or goals scored are calculated.
- Worship or prayer-related features.
- MCP write tools for league media and grants (Phase B keeps MCP as is; any later MCP write must use preview → confirm and the scoped role checks).

## Proposals (owner decides; not in scope until accepted)

- **PROPOSAL-P1** Plus: player stat card (season goals, assists, cards, MVP).
- **PROPOSAL-P2** Pro: shareable match report card (goal timeline and MVP).
- **PROPOSAL-P3** Elite: season captain analytics from confirmed events (aggregates only).

## Unverified

- futbola.my back-end and who enters results (`UNVERIFIED — not fetched (network)`).
- Sofascore, FotMob, LeagueApps, TeamSnap, Spond own pages (`UNVERIFIED — not fetched (network)`); secondhand search only.
- Existing league fixture generator RPC name: UNVERIFIED. A grep for a league-specific generator found none (`src/lib/session-fixtures.functions.ts` and `src/lib/competition-format.ts` are not league-specific). Checked in `plan.md`.
- Approve-registration RPC: UNVERIFIED (not located).
- Crest and short-code columns on `league_teams`: UNVERIFIED (checked in T033).
- Exact host names for Veo and Google Photos share links: UNVERIFIED (must be checked with a real share link before the allow-list is final, T004).
- Whether the existing `confirmed` sheet value is set by captain confirmation or by staff publish: UNVERIFIED (T024).

## Open questions (resolved by coordinator default; owner may override)

1. **O-1 Captain sign-off**: resolved, see Clarifications and A-3 (both captains confirm, then staff review and publish).
2. **O-2 Fair play**: resolved, see Clarifications and A-2 (fewest cards, red = 3 yellows, tie-break only).
3. **O-3 MVP**: resolved, see Clarifications and FR-038 (per match, plus read-only season board).
