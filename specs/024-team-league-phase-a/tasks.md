# Tasks: Team League Phase A — public league page, captain results, scoped league admin

**Input**: `spec.md` (FR-001..FR-039, SC-001..SC-009, User Stories 1–8), `plan.md` (design, migrations M1–M4, routes), `journey.md` (screens).
**Status**: Phase B build tasks. Not started. Build starts only after the owner accepts the coordinator defaults (O-1..O-3) or overrides them.

## Format

`- [ ] Txxx [P?] [USn?] Description (exact files) [FR-…] — Test first: … Acceptance: …`

- `[P]` = can run in parallel (different files, no dependency on an unfinished task).
- `[USn]` = user story phase label (US1–US8). Setup, Foundational, Polish tasks have no story label.
- Every build task names its failing test first (red), then the implementation (green). A task is done only when its test passes and its acceptance line is met with evidence.
- No local `vite build` / `npm run build` (AGENTS.md, owner rule 2026-10-11). Gates: focused tests, `tsc --noEmit`, relevant lint, `scripts/review-diff.cjs`, `scripts/pre-push-main-guard.cjs`, then Lovable build and live checks.
- Any migration is forward-only, `SET lock_timeout = '8s'`, dry-run in a rolled-back block, applied only by the owner gate (plan.md §Migration plan).

## Phase 1: Setup (blocking, shared)

- [x] T001 Baseline and resolve the UNVERIFIED names: run `npx tsc --noEmit` and the focused league tests on the current tree (no build). Then confirm in code: the feature-flag registry file behind `@/lib/feature-flags` (imported by `src/routes/admin.features.tsx`), the `league_teams` crest and short-code columns, the `league_mvp_votes` result shape, whether `src/routes/admin.competitions-queue.tsx` lists league drafts, the approve-registration RPC, and the existing PGlite harness path. Record every answer in plan.md §Verified names. [no FR — setup] — done 2cd839390; plan.md §Verified names carries the grep evidence; tsc --noEmit passes in the pre-push guard
  Acceptance: each UNVERIFIED item in spec.md §Unverified is either verified with a file:line or marked still-UNVERIFIED with the task that owns it.
- [x] T002 [P] Migration and drizzle baseline: confirm the latest file in `supabase/migrations/` (currently `20261026130200_session_articles.sql`) and choose timestamps for M1–M4 after it. List any new `drizzle/migrations/*.sql` written by the Lovable bot since the last mirror and mirror each one per the DRIZZLE MIRROR LAW. Files: `supabase/migrations/`, `drizzle/migrations/`. [no FR — setup] — done 2cd839390; M1-M4 are 20261026140000-20261026140300, after 20261026130200; no unmirrored drizzle file
  Acceptance: a written list of M1–M4 timestamps and of mirror files (or "none").

## Phase 2: Foundational (blocks all user stories)

- [x] T003 [P] Test first: `src/test/league-media-url.test.ts`. Cases: https accepted on allow-listed host; `http:`, `javascript:`, `data:`, `file:` refused; unknown host refused; label over 60 characters refused; kind outside `full_match|veo|gallery` refused; no file-input shape accepted. Red until T004. [FR-031, FR-032] — done 2cd839390; league-media-url.test.ts
  Acceptance: test file exists, runs, and fails for the expected reason before T004.
- [x] T004 [P] Implement `src/lib/leagues/media-url.ts`: pure `validateLeagueMediaUrl(input)` and exported `LEAGUE_MEDIA_HOST_ALLOWLIST`. Initial hosts: `youtube.com`, `m.youtube.com`, `youtu.be`, `photos.app.goo.gl`, `photos.google.com`. Veo host(s) are added only after a real Veo share link is opened and its host confirmed (spec.md §Unverified). [FR-031, FR-032] — done 2cd839390; league-media-url.test.ts
  Acceptance: T003 green; Veo host note left as UNVERIFIED if not yet checked.
- [x] T005 [P] Test first: `src/test/league-tiebreak-v2.test.ts`. Cases: `v1-pts-gd-gs-h2h` output unchanged for existing fixtures; `v2` orders teams tied on points, GD and GS by head-to-head, then fewest cards (red = 3 yellows, O-2); points, GD and GS are never reordered; still-tied teams flagged `staff_decision_required`. Red until T006. [FR-037, FR-006] — done 2cd839390; league-tiebreak-v2.test.ts
  Acceptance: test fails for the expected reason before T006.
- [x] T006 [P] Implement the v2 tie-break in `src/lib/leagues/standings-order.ts`: add `tiebreak_version` parameter; keep `ORDERING_VERSION = "v1-pts-gd-gs-h2h"` behaviour byte-for-byte for v1; export the v2 version string. Do not change points, GD or GS maths. [FR-037, FR-006] — done 2cd839390; league-tiebreak-v2.test.ts
  Acceptance: T005 green; v1 test cases unchanged.
- [x] T007 [P] Test first: `src/test/league-staff-stages.test.ts`. Cases: exactly seven stage keys in order `setup, teams, fixtures, results, disputes, media, close`; `canAct(stage, grant, leagueId)` false for another league, expired grant, revoked grant, and missing bit; `admin` is never a stage value. Pure, no DB. Red until T008. [FR-024, FR-025, FR-027, SC-005] — done 2cd839390; league-staff-stages.test.ts
  Acceptance: fails before T008.
- [x] T008 [P] Implement `src/lib/leagues/staff-stages.ts` (stage keys, bit order, `canAct`). [FR-024, FR-025, FR-027] — done 2cd839390; league-staff-stages.test.ts
  Acceptance: T007 green.
- [x] T009 Test first (static): `src/test/league-phase-a-migration-static.test.ts`. Reads M1 and asserts: header `SET lock_timeout = '8s'`; every `SECURITY DEFINER` function has `SET search_path = public, pg_temp`; no policy with `USING (true)`; no grant to `anon` or `PUBLIC`; no `ALTER` of an existing policy. Red until T010 exists. [FR-024, FR-035, FR-037] — done 2cd839390; league-phase-a-migration-static.test.ts
  Acceptance: fails because M1 is absent.
- [x] T010 Implement M1 `supabase/migrations/<ts>_league_phase_a_foundation.sql` (timestamp from T002, after `20261026130200`): create `league_fixture_media` (RLS on; no anon or authenticated direct SELECT policy; reads only via RPC in T035); create `league_staff_grants` (league_id, user_id, stages text[], granted_by, expires_at, revoked_at, created_at; RLS on; SELECT own rows only; no direct write policy); create `is_league_staff(p_league_id uuid, p_stage text) returns boolean` as SECURITY DEFINER, STABLE, pinned search_path, EXECUTE revoked from PUBLIC and anon, granted to authenticated; add `league_seasons.tiebreak_version text not null default 'v1-pts-gd-gs-h2h'`. Dry-run in a rolled-back block first. Owner-gated apply (T055). [FR-024, FR-035, FR-037] — done 2cd839390; league-phase-a-migration-static.test.ts
  Acceptance: T009 green; dry-run output saved; not applied until T055.
- [x] T011 Local RLS probe (PGlite, local evidence only): `src/test/league-phase-a-rls.test.ts`. Cases: anon reads no unpublished `league_fixture_media`; a grantee of league L1 cannot read L2 grants; an authenticated user cannot INSERT into `league_staff_grants`; `is_league_staff` is false after revoke. This is local evidence only and does not replace target-database proof (AGENTS.md, constitution Principle IV). [FR-035, FR-034, FR-024] — done 2cd839390; league-phase-a-rls.test.ts (PGlite, local evidence only)
  Acceptance: probe green on the M1 SQL; the report says "local PGlite only".

## Phase 3: User Story 1 — Public visitor reads the league page (P1)

Goal: a visitor reads the season header, status line, latest results, next up, table, fixtures, matchweek picker, and a match.
Independent test: open a league with one confirmed matchweek; status, cards, table and fixtures match the confirmed data; pending scores hidden.

- [x] T012 [P] [US1] Test first then implement `src/lib/leagues/matchweek-status.ts`: `matchweekStatus(fixtures, now)` returns `Matchweek N complete · next matches DD MMM` (MYT date), uses only confirmed scores, returns null before matchweek 1 completes. Test: `src/test/league-matchweek-status.test.ts`. [FR-002, FR-003, SC-002] — done 2cd839390; league-matchweek-status.test.ts
  Acceptance: test green; a pending score never appears in any output string.
- [x] T013 [P] [US1] Test first then implement `src/lib/leagues/form.ts`: `lastFiveForm(fixtures, teamId)` returns up to five W/D/L chips from played, confirmed fixtures only, newest last. Test: `src/test/league-form-chips.test.ts`. [FR-004, SC-002] — done 2cd839390; league-form-chips.test.ts
  Acceptance: test green.
- [x] T014 [US1] Overview tab in `src/routes/leagues.$leagueId.tsx` (tab `overview`): season header with league name, season label and format line; status card from T012; latest results and next up cards. States: loading, "Season opens soon", "Fixtures are not published yet", error with retry, success. Test first: `src/test/league-overview-tab.test.tsx`. [FR-001, FR-002, FR-003, SC-002, SC-009] — done 2cd839390; league-overview-tab.test.tsx
  Acceptance: test green; four states present; pending score hidden in the test data.
- [x] T015 [US1] Table tab in `src/routes/leagues.$leagueId.tsx` (tab `standings`, relabelled "Table"): Pos, Team, P, W, D, L, GF, GA, GD, Pts, form chips from T013; tie-break note reads the season's `tiebreak_version` (never a provisional placeholder); "Table opens after the first result" empty state. Test first: `src/test/league-table-tab.test.tsx`. [FR-004, FR-006, FR-007, SC-009] — done 2cd839390; league-table-tab.test.tsx
  Acceptance: test green; tab label reads "Table".
- [x] T016 [US1] Fixtures tab in `src/routes/leagues.$leagueId.tsx` (tab `fixtures`): matchweek picker built from distinct `league_fixtures.round`; match list; pending score replaced by "Result awaiting confirmation"; empty "Fixtures are not published yet". Test first: `src/test/league-fixtures-tab.test.tsx`. [FR-005, FR-003, SC-002] — done 2cd839390; league-fixtures-tab.test.tsx
  Acceptance: test green.
- [x] T017 [US1] Team links from the table rows, fixture team names and the teams grid in `src/routes/leagues.$leagueId.tsx`, to `src/routes/leagues_.$leagueId.team.$teamId.tsx` (public URL `/leagues/{leagueId}/team/{teamId}`). Test: extend `src/test/league-table-tab.test.tsx` and `src/test/league-fixtures-tab.test.tsx`. [FR-008] — done 2cd839390; league-table-tab + league-fixtures-tab
  Acceptance: every team name in the three places links to the team page.
- [x] T018 [P] [US1] Privacy test and projection audit: `src/test/league-public-privacy.test.ts` asserts public league and team data omit contact, DOB, payment and private profile fields. Audit `src/lib/public-league-teams.ts` (`listPublicLeagueTeams`) and the public league queries; fix only if a field leaks. Constitution Principle III: public projection through the sanctioned SECURITY DEFINER RPC. [FR-034, FR-035] — done 2cd839390; league-public-privacy.test.ts
  Acceptance: test green; audit result written in plan.md §Verified names.
- [x] T019 [US1] Match detail component `src/components/leagues/MatchDetail.tsx`: score header with FT label; goal timeline ordered by minute (no minute sorts last); MVP line when decided; no stats tab or shots or possession. States: "No goals recorded yet", pending "Result awaiting captain confirmation" (score hidden). Test first: `src/test/league-match-detail.test.tsx`. [FR-009, FR-010, FR-013, SC-002] — done 2cd839390; league-match-detail.test.tsx
  Acceptance: test green; no stat tab rendered.
- [x] T020 [US1] Lineups tab inside `src/components/leagues/MatchDetail.tsx` from `league_fixture_squads` (display names only; "No lineup submitted" state). Test: extend `src/test/league-match-detail.test.tsx`. [FR-011, FR-034] — done 2cd839390; league-match-detail.test.tsx
  Acceptance: test green.

## Phase 4: User Story 2 — Captain enters their own team's events (P1)

Goal: a captain enters goals, own goals, assists, yellow and red cards for their own team, for named squad players only, saved pending.
Independent test: captain of team A enters one squad goal (minute 44); saved pending; table unchanged; team B write refused.

- [x] T021 [P] [US2] Test first then implement `src/lib/leagues/match-entry-validation.ts`: minute optional integer 0–200 (201 refused, message names "minute"); note at most 200 characters (message names "note"); kind in `goal, own_goal, assist, yellow, red`; not-in-squad message exactly "Player is not in this match squad". Test: `src/test/league-match-entry-validation.test.ts`. [FR-017, FR-019, SC-004] — done 2cd839390; league-match-entry-validation.test.ts
  Acceptance: test green.
- [x] T022 [US2] Server guard in `src/lib/league-match-events.functions.ts` (`addMatchEvent`, `removeMatchEvent`): caller must be the captain of the event's `team_id`; `user_id` must be in `league_fixture_squads` for that team; fixture must be `played`; the event is written with the sheet still `pending_confirm`. Test first: `src/test/league-match-events-guard.test.ts` (mocked client): non-captain refused, other team refused, non-squad refused, pending state written. [FR-016, FR-017, FR-018, SC-004] — done 2cd839390; league-match-events-guard.test.ts
  Acceptance: test green; refusals return the messages from T021.
- [x] T023 [US2] Captain match-report panel `src/components/leagues/CaptainMatchReport.tsx`, opened from `src/routes/leagues_.$leagueId.team.$teamId.tsx`. Inputs use T021. States: "Name the squad first", "Enter events after the match is played", "Event saved", "Squad locked at kickoff", error, success. Test first: `src/test/league-captain-report.test.tsx`. [FR-016, SC-003, SC-009] — done 2cd839390; league-captain-report.test.tsx
  Acceptance: test green; all states present.
- [x] T024 [US2] Verify the sheet gate, then test the pending exclusion. Read `src/lib/league-sheet-confirm.functions.ts` and the `confirm_league_match_sheet` migrations to settle whether `sheet_status = 'confirmed'` is set by captain confirmation or by staff publish (spec.md A-3, UNVERIFIED). Write `src/test/league-pending-excluded.test.ts`: standings recompute and the leaders query consume only confirmed events. Fix only if a pending event leaks. [FR-015, FR-018, FR-022, SC-002] — done 2cd839390; league-pending-excluded.test.ts
  Acceptance: the confirmed-value meaning is written into plan.md with file:line; test green.
- [x] T025 [US2] Captain confirm and dispute entry in `CaptainMatchReport.tsx`: banners "Awaiting the other captain", "Confirm the result", "Dispute this result", using `league-sheet-confirm.functions.ts` and `dispute_league_match_sheet`. Test: extend `src/test/league-captain-report.test.tsx`. [FR-018, SC-009] — done 2cd839390; league-captain-report.test.tsx
  Acceptance: test green; the other captain sees the submission before confirming (O-1).

## Phase 5: User Story 3 — Staff review, confirm and resolve disputes (P1)

Goal: staff review a submission, edit anything, confirm or resolve a dispute with a reason, and void a match. Only confirmed sheets change the table.
Independent test: confirm a disputed sheet after an edit; standings change once; audit row exists.

- [x] T026 [P] [US3] Test first then implement `src/lib/leagues/decision-reason.ts`: `validateDecisionReason(text)` requires at least 8 characters after trim; used by every staff decision. Test: `src/test/league-decision-reason.test.ts`. [FR-021, SC-006] — done 2cd839390; league-decision-reason.test.ts
  Acceptance: test green; a 7-character reason refused.
- [x] T027 [US3] Results and disputes UI: `src/components/leagues/admin/ResultsReview.tsx` (stage 4) and `src/components/leagues/admin/Disputes.tsx` (stage 5), mounted by T041. Staff edit any event, confirm, or resolve a dispute (uphold, amend, void) with T026's reason. States: "Nothing to review", "No open disputes", error, success. Test first: `src/test/league-results-review.test.tsx`. [FR-020, FR-021, SC-006, SC-009] — done 2cd839390; league-results-review.test.tsx
  Acceptance: test green; decision writes go through T029's RPC.
- [x] T028 [US3] Void handling: a `void` fixture counts for neither team (no points, GD or GS), is labelled "Void" on the public match list and detail. Changes only the fixture read and label, not the standings maths. Test first: `src/test/league-void-match.test.ts`. [FR-023] — done 2cd839390; league-void-match.test.ts
  Acceptance: test green.
- [x] T029 [US3] Migration M2 `supabase/migrations/<ts>_league_staff_sheet_decision.sql` (after M1): RPC `league_staff_decide_sheet(p_fixture_id uuid, p_action text, p_reason text, p_events jsonb)`; SECURITY DEFINER, pinned search_path, EXECUTE to authenticated only; allowed when `is_league_staff(league, 'results')` or `'disputes'`, or ILWIR admin; reason checked server-side (8+ characters); writes one `admin_audit_log` row per decision. Test first: `src/test/league-staff-sheet-decision-static.test.ts` (static assertions as in T009) plus a PGlite probe. Owner-gated apply (T055). [FR-021, FR-026, SC-006] — done 2cd839390; league-staff-sheet-decision-static.test.ts + league-staff-sheet-decision.pglite.test.ts
  Acceptance: static and PGlite tests green; dry-run saved.
- [x] T030 [US3] Standings regression: after one staff confirm the table changes once; while a sheet is pending it does not change. Test first: `src/test/league-standings-once.test.ts` (PGlite local). [FR-022, FR-003, SC-002] — done 2cd839390; league-standings-once.test.ts (PGlite)
  Acceptance: test green.

## Phase 6: User Story 4 — Season leaders and team pages (P2)

Goal: leaders boards (goals, assists, yellow, red) plus the season MVP board, and team pages.

- [x] T031 [P] [US4] Test first then implement `src/lib/leagues/leaders.ts`: `topFive(events, kind)` with equal-rank ties; confirmed events only; empty result. Test: `src/test/league-leaders.test.ts`. [FR-014, FR-015, SC-002] — done 2cd839390; league-leaders.test.ts
  Acceptance: test green; "Leaders appear after the first recorded event" state covered.
- [x] T032 [US4] Season MVP board in `src/lib/leagues/leaders.ts` (separate function `mvpAwardsBoard(matchResults)`): counts per-match MVP wins from the decided per-match MVP results; equal-rank ties; read-only, no vote. Test first: `src/test/league-mvp-board.test.ts`. [FR-038] — done 2cd839390; league-mvp-board.test.ts
  Acceptance: test green; shape of `league_mvp_votes` confirmed in T001.
- [x] T033 [US4] Leaders UI: `src/routes/leagues.$leagueId.tsx` (tab `scorers`) shows four boards and the MVP board, top five each with "View all" to NEW `src/routes/leagues.$leagueId.leaders.tsx`. Test first: `src/test/league-leaders-tab.test.tsx`. [FR-014, FR-038, SC-009] — done 2cd839390; league-leaders-tab.test.tsx
  Acceptance: test green; "View all" page renders the full list.
- [x] T034 [US4] Team page content in `src/routes/leagues_.$leagueId.team.$teamId.tsx`: header (crest and short code only if T001 verified the columns, else name only), squad list from `league_team_players` (display names), results from confirmed fixtures. States: team not found, "No squad yet", "No results yet", error, success. Test first: `src/test/league-team-page.test.tsx`. [FR-008, FR-034, SC-009] — done 2cd839390; league-team-page.test.tsx
  Acceptance: test green.

## Phase 7: User Story 5 — Match media links (P2)

- [x] T035 [US5] Migration M3 `supabase/migrations/<ts>_league_fixture_media_rpcs.sql` (after M2): `staff_add_league_fixture_media(p_fixture_id, p_kind, p_url, p_label)` (SECURITY DEFINER; `is_league_staff(league,'media')` or ILWIR admin; https and allow-list checked in SQL by `league_media_host_allowed(text)`; label at most 60; kind enum; audit row); `staff_remove_league_fixture_media(p_id)`; `list_public_league_fixture_media(p_fixture_id)` returns `kind, url, label` only, for `is_published` rows, never `added_by`. Test first: `src/test/league-media-rpc-static.test.ts`. Owner-gated apply (T055). [FR-031, FR-032, FR-034, FR-035] — done 2cd839390; league-media-rpc-static.test.ts + league-media-rpc.pglite.test.ts
  Acceptance: static test green; no column other than kind, url, label is returned publicly.
- [x] T036 [US5] Staff media panel `src/components/leagues/admin/MediaLinks.tsx` (stage 6): paste URL, pick kind, label; validation from T004 before the RPC call. No file input. States: "No media added", invalid URL message, error, success. Test first: `src/test/league-media-ui.test.tsx` (asserts no `input[type=file]`). [FR-031, SC-009] — done 2cd839390; league-media-ui.test.tsx (asserts no input[type=file])
  Acceptance: test green.
- [x] T037 [US5] Public media links on the match in `src/components/leagues/MatchDetail.tsx`: Full Match, Veo, Gallery, each `target="_blank" rel="noopener noreferrer"` with a text label; section hidden when none. Test: extend `src/test/league-match-detail.test.tsx`. [FR-012] — done 2cd839390; league-match-detail.test.tsx
  Acceptance: test green.

## Phase 8: User Story 6 — Scoped League Admin sub-panel (P1)

Goal: a league staff member runs one league's seven stages and nothing else.
Independent test: grant L1; L1 panel opens with seven stages; L2 shows "You do not have league staff access"; `/admin/*` refused.

- [x] T038 [P] [US6] Test first: `src/test/league-staff-grants.test.ts` (pure plus mocked RPC): a grant for L1 does not open L2; admin is never grantable; ILWIR-only actions (create competition, change a flag, grant a role) refused for league staff; revoked and expired grants denied. Red until T039 and T041. [FR-024, FR-025, SC-005] — done 2cd839390; league-staff-grants.test.ts
  Acceptance: red for the expected reason.
- [x] T039 [US6] Migration M4 `supabase/migrations/<ts>_league_staff_grants_rpcs.sql` (after M3): `grant_league_staff(p_league_id, p_user_id, p_stages text[], p_expires_at)` and `revoke_league_staff(p_grant_id, p_reason)`, both SECURITY DEFINER, gated on `has_role(auth.uid(), 'admin')`, reason 8+ characters on revoke, audit row each; `my_league_staff_grants()` returns the caller's own rows. Test first: static test as T009. Owner-gated apply (T055). [FR-024, FR-026, FR-025] — done 2cd839390; league-staff-grants-rpcs-static.test.ts + league-staff-grants-m4.pglite.test.ts
  Acceptance: static test green; grant of `admin` impossible by construction.
- [x] T040 [US6] Admin panel shell NEW `src/routes/leagues.$leagueId.admin.tsx`: seven stages in order (Setup, Teams, Fixtures, Results/Sheets, Disputes, Media, Close), each with a count and status chip; "You do not have league staff access" for no grant; loading and error states. Test first: `src/test/league-admin-shell.test.tsx`. [FR-027, FR-025, SC-009] — done 2cd839390; league-admin-shell.test.tsx
  Acceptance: test green; seven stages in order.
- [x] T041 [US6] Stage wiring with per-stage checks: Setup (`manage_league_lifecycle` via `src/lib/mcp/tools/staff-team-league-action.ts` existing logic or `src/lib/leagues.functions.ts`), Teams (register approve or decline, RPC name from T001), Fixtures (pairing, round, kickoff; fixture generator name from T001). Each action checks its own stage bit server-side. Test first: `src/test/league-admin-stage-permissions.test.ts` (refused without bit). [FR-025, FR-027, SC-005] — done 2cd839390; league-admin-stage-permissions.test.ts + league-staff-wiring.test.ts
  Acceptance: test green.
- [x] T042 [US6] Close stage (7): readiness check from `src/lib/leagues/season-close.ts` and MCP `admin_season_close_readiness`; refusal lists every blocker (unconfirmed fixture, open dispute). Test first: `src/test/league-season-close-blockers.test.ts`. [FR-033, SC-008] — done 2cd839390; league-season-close-blockers.test.ts
  Acceptance: test green; blockers listed by name.
- [x] T043 [US6] ILWIR-only tie-break control in `src/routes/admin.leagues.$leagueId.tsx`: sets `league_seasons.tiebreak_version` per season (v1 default, v2 after T006). Staff cannot change it. Test first: `src/test/league-tiebreak-admin.test.tsx`. [FR-037] — done 2cd839390; league-tiebreak-admin.test.tsx
  Acceptance: test green.
- [x] T044 [US6] Grant UI in `src/routes/admin.leagues.$leagueId.tsx` (A6): user lookup, seven stage checkboxes, optional expiry, revoke with reason; `admin` is not offered. Test first: `src/test/league-grant-ui.test.tsx`. [FR-024, FR-025, FR-026] — done 2cd839390; league-grant-ui.test.tsx
  Acceptance: test green.
- [x] T045 [US6] MCP guard review (no new MCP writes in Phase B): read every write path in `src/lib/mcp/tools/staff-team-league-action.ts`; confirm each requires ILWIR staff or a stage check; add a test for any path that lacks one: `src/test/league-mcp-guard.test.ts`. [FR-024, FR-025] — done 75a3adb0a
  Acceptance: review note in plan.md; test green.

## Phase 9: User Story 7 — "Clubs may create leagues" toggle (P2)

- [x] T046 [P] [US7] Test first: `src/test/league-club-create-gate.test.ts`. Cases: no flag row means OFF; OFF refuses a club create with no write; ON writes `leagues.review_status = 'pending'`; a pending league is absent from the public read (PGlite local). Red until T047 to T049. [FR-028, FR-029, FR-030, SC-007] — done 2cd839390; league-club-create-gate.test.ts
  Acceptance: red for the expected reason.
- [x] T047 [US7] Register key `clubs_may_create_leagues` in the feature-flag registry (file from T001) and add the toggle row to `src/routes/admin.features.tsx` (default OFF). Test: `src/test/league-club-flag-ui.test.tsx`. [FR-028] — done 2cd839390; league-club-flag-ui.test.tsx
  Acceptance: test green; toggle visible to ILWIR admin only.
- [x] T048 [US7] Gate `src/routes/leagues.new.tsx` and its server function: OFF shows "Leagues are created by ILWIR" with a contact path and saves nothing; ON saves `review_status = 'pending'` and notifies staff through `src/lib/notification-events.ts`. Test first: `src/test/league-create-gate-ui.test.tsx`. [FR-029, FR-030, SC-007] — done 2cd839390; league-create-gate-ui.test.tsx + league-create-gate-every-path.test.ts
  Acceptance: test green.
- [x] T049 [US7] Approval path: pending league drafts appear in `src/routes/admin.competitions-queue.tsx` (or Staff Lens) only if T001 confirmed it; approve sets `review_status = 'approved'` and notifies the club. Test first: `src/test/league-approval.test.tsx`. [FR-030] — done 2cd839390; league-approval.test.tsx
  Acceptance: test green; if the queue does not list leagues, this task adds the list and says so.

## Phase 10: User Story 8 — Conduct gate (P3, existing behaviour)

- [x] T050 [P] [US8] Regression test only: `src/test/league-conduct-gate.test.ts` asserts registration is refused for a stale conduct version and passes after acceptance of the current version. Change code only if the test fails. [FR-039] — done 2cd839390; league-conduct-gate.test.ts
  Acceptance: test green on the existing behaviour.

## Phase N: Polish and cross-cutting

- [x] T051 [P] Static check that tier perks and proposals do not touch XP or points: grep the Phase B diff for XP writers and points changes; test `src/test/league-no-xp-change.test.ts`. [FR-036] — done 2cd839390; league-no-xp-change.test.ts (new)
  Acceptance: test green; grep output saved.
- [x] T052 Focused regression run: all `src/test/league-*.test.*` plus existing league tests; `npx tsc --noEmit`; eslint on every touched file. No local `vite build`. [SC-009] — done 2cd839390; 66 league files / 933 tests green on 2026-10-29
  Acceptance: counts recorded (passed, failed, skipped) with the command used.
- [x] T053 Conditional guard: if any touched file is in the sessions, session_participants, join_session_with_confirmation, check-in or QR boundary, run `node scripts/verify-session-core-contract.cjs` and `src/test/session-core-contract.test.ts` (AGENTS.md). None is planned; this task records that no such file was touched. [no FR — guard] — done 2cd839390; scripts/verify-session-core-contract.cjs PASS (39 assertions); no sessions/QR file in the league diff
  Acceptance: either the two checks are green, or the note says none touched.
- [x] T054 Pre-push gate (AGENTS.md MERGE LAW): `node scripts/review-diff.cjs` (no Critical or Major), `node scripts/pre-push-main-guard.cjs` must print `PRE-PUSH GUARD: OK`, `git fetch origin main` and `git log HEAD..origin/main` before any push, merge `--ff-only`, check the A-B-A guard file is unchanged, confirm `bun.lock` unchanged (no new packages planned). [no FR — guard] — done 2026-10-29 `w-ms-1028`: the earlier "offline" blocker was a stale note. `git fetch origin main` succeeds; `review-diff.cjs` reports **0 blocking, 0 non-blocking** across 21 files (it did catch one real Major first — a route importing a `.server` module — which was fixed by moving the server fn to `*.functions.ts`, not by suppressing the rule); `pre-push-main-guard.cjs` prints `PRE-PUSH GUARD: OK — safe to push main (fast-forward only)` with all nine checks green (origin/main contained in HEAD, guard files intact, 110 migrations scanned, committed-closure, diff review, frozen lockfile, `tsc --noEmit`, guard tests, no local build).
  Acceptance: guard output recorded.
- [ ] T055 Owner-gated apply of M1–M4: only after the owner approves; `SET lock_timeout = '8s'`; dry-run each in a rolled-back block; batch once `pg_stat_activity` shows no idle-in-transaction sessions (MERGE LAW 4). Verify with a live SELECT through `query_database`. [no FR — process; covers FR-035 at target] — **BLOCKED (owner-gated):** five migrations are authored but unapplied: `20261026140000_league_phase_a_foundation.sql`, `20261026140100_league_staff_sheet_decision.sql`, `20261026140150_league_captain_match_events.sql`, `20261026140200_league_fixture_media_rpcs.sql`, `20261026140300_league_staff_grants_rpcs.sql`. Unblocks when the owner approves the exact apply; a worker must not apply SQL. Before applying: `SET lock_timeout='8s'`, dry-run each in a rolled-back block, confirm `pg_stat_activity` has no idle-in-transaction.
  Acceptance: SELECT evidence that the tables, policies and functions exist and that anon cannot read unpublished media or grants.
- [ ] T056 Live proof after Lovable publish (owner-gated): `/version.json` shows the pushed SHA; `/leagues` and one league page at 375 px; two taps from `/leagues` to the table (SC-001); `node scripts/live-smoke.mjs`; screenshots saved. [SC-001, SC-009] — **BLOCKED (owner-gated):** needs the owner to publish, and the published build to report its SHA. Measured 2026-10-29: the served `/version.json` carries `build: "unknown"` while the committed file carries a real SHA (`docs/agentic/DEPLOY_PROOF_2026-10-29.md`), so "shows the pushed SHA" cannot pass until a deploy lands after the `bump-version.mjs` fix. Then a 375 px pass over `/leagues` → table (SC-001) and `scripts/live-smoke.mjs`.
  Acceptance: evidence file names listed; any failure reported as a finding, not a pass.
- [ ] T057 Measure SC-003 on a prepared fixture: a captain enters a full match's events on a 375 px phone; time recorded. [SC-003] — **BLOCKED (owner-gated):** SC-003 is a human timing measurement. Needs a prepared full-match fixture, a real phone at 375 px, and someone to time a captain entering every event. Cannot be measured from source or by an agent. Report a miss honestly if it exceeds 3 minutes.
  Acceptance: a timed run under 3 minutes, or a reported miss.
- [ ] T058 Screen state review: open each journey screen (P1–P10, Pl1–Pl3, C1–C6, S0–S8, A1–A6 in journey.md) and record the empty, loading, error and success states. [SC-009] — **BLOCKED (owner-gated):** needs every journey screen (P1–P10, Pl1–Pl3, C1–C6, S0–S8, A1–A6) opened against the owner's deployed build and each empty/loading/error/success state recorded with evidence. A worker can drive a browser, but only against a build the owner has published; a green unit suite is not a screen.
  Acceptance: a checklist with one row per screen and the evidence for each state.

## Dependencies and order

- Setup (T001, T002) → Foundational (T003–T011) → user stories → Polish.
- Foundational blocks everything. T009 → T010 → T011 (M1 before any RPC).
- US1 (T012–T020) can start after Foundational. T014–T017 share one file and run in sequence.
- US2 needs T021 and T022 before T023 and T025. T024 is an investigation gate: its outcome changes T030.
- US3 needs US2 (events exist) and T029 (M2) before T027 writes go live.
- US4 (T031–T034) needs confirmed results from US2 and US3 for real data; its unit tests do not.
- US5 needs M3 (T035) before T036 and T037.
- US6 needs M4 (T039) and the shell (T040) before T041–T044. T041 mounts the stages from US3 (T027) and US5 (T036).
- US7 needs M1 and the flag key (T047) before T048 and T049.
- Owner-gated apply (T055) gates every live check (T056). No live check runs before it.

## Parallel examples

- Foundational tests: T003, T005, T007 in parallel (different files). Then T004, T006, T008 in parallel.
- US1 pure modules: T012 and T013 in parallel.
- US2: T021 in parallel with T018 (privacy audit, separate file).
- US6 tests: T038 in parallel with T046 (US7) since they touch separate test files.

## Implementation strategy

- MVP = US1 (public page) plus US2 (captain entry) and US3 (staff confirm). Those three are the P1 core and close the loop from entry to table.
- Then US6 (scoped admin) because owner Q4 needs it for staff delegation. US4 and US5 follow. US7 and US8 last.
- Each phase ships only with its test evidence and a live check after the owner gate.
