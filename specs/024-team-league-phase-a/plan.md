# Implementation Plan: Team League Phase A

**Spec**: `specs/024-team-league-phase-a/spec.md` (clarified 2026-10-26 on coordinator defaults O-1..O-3)
**Tasks**: `specs/024-team-league-phase-a/tasks.md` (T001–T058)
**Branch**: `cloud/023` · **Date**: 2026-10-26 · **Status**: Plan. No code changed in this phase.

## Summary

Extend the existing league product (public league page, captain sheet, staff confirmation, organizer console, admin pages) to the futbola-style public page, captain entry of their own team's events, a per-league scoped staff role, pasted media links, and a "Clubs may create leagues" toggle with staff approval. Reuse existing tables and workflows. Four forward-only migrations add only what is new: two tables (`league_fixture_media`, `league_staff_grants`), one column (`league_seasons.tiebreak_version`), and RPCs. Flex League is not touched.

## Technical context

- **Stack (existing)**: TanStack Start (file routes under `src/routes`, server functions under `src/lib/*.functions.ts`), React, Supabase (Postgres with RLS, SECURITY DEFINER RPCs), Cloudflare Workers runtime, Capacitor, Lovable build. No new dependencies planned (no `bun.lock` change expected).
- **Data**: Postgres. Existing league tables listed under Verified names.
- **Testing**: Vitest (`src/test/*.test.ts(x)`), React Testing Library for components, PGlite for local RLS probes (local evidence only).
- **Build**: no local `vite build` (AGENTS.md owner rule 2026-10-11). Lovable builds after push.
- **Target**: mobile-first, 375 px primary, MYT times, Malaysian English plus locale strings (FR-019 of spec 023 applies to new strings only if the league pages are localised; league pages today use the existing strings).

## Constitution check

| Principle | Check | Result |
|---|---|---|
| III RLS + column grants are the security boundary | New tables get RLS on. Public reads go through a sanctioned SECURITY DEFINER projection (`list_public_league_fixture_media`), as `list_public_league_teams` does. Row policies filter silently, so every public read is tested in PGlite and on the target DB. | Pass (design) |
| IV Verify with live evidence | Local PGlite and unit tests are not proof. Target-database SELECT and live browser checks are required (T055, T056). | Pass (gated) |
| VI Owner-gated actions | Migrations are authored, not applied. Apply needs the owner gate (T055). Coordinator defaults O-1..O-3 are marked for owner override. | Pass |
| X No paid door without a payment rail | No payment, fee or HitPay change. "Clubs may create leagues" is free and pending staff approval. | Pass |
| AGENTS.md: sessions, check-in, QR | Not touched. `league_fixtures.session_id` is read-only in this plan. | Pass; T053 records it |
| AGENTS.md: Flex | Not touched. `staff_flex_match_action` and `flexmatch.*` routes are out of scope. | Pass |
| AGENTS.md: XP truth | No XP write. T051 is a static check. | Pass |
| AGENTS.md: SECURITY DEFINER rules | AGENTS.md has no explicit SECURITY DEFINER text. The rules used are constitution Principle III plus the HANDOFF.md precedent: pinned `search_path = public, pg_temp`, EXECUTE revoked from PUBLIC and anon, granted to authenticated only, own-row or `has_role(auth.uid(),'admin')` checked inside the body. | Pass (stated source) |
| AGENTS.md: migrations | Forward-only, `lock_timeout 8s`, dry-run in a rolled-back block, batch when no idle-in-transaction sessions (MERGE LAW 4). | Pass |
| DRIZZLE MIRROR LAW | Bot-written `drizzle/migrations/*.sql` mirrored after any bot merge (T002). | Pass (process) |

**Gate result**: no unjustified violation. Gates are conditional on owner acceptance of the defaults and on the owner-gated apply (T055).

## Verified names (grep evidence, 2026-10-26)

| Name | Kind | Evidence |
|---|---|---|
| `leagues` | table | 46 migrations; has `review_status` used by public read policy `leagues public read approved` (`supabase/migrations/20260620224824_2a05c582-e6fe-407c-a19c-763808ec8c5d.sql` lines 30–37: `USING (review_status = 'approved' AND status <> 'draft')`) |
| `league_seasons` | table | 46 migrations; public read scoped in `supabase/migrations/20260906060000_public_read_league_seasons.sql` |
| `league_teams`, `league_team_players` | table | 21 and 8 migrations |
| `league_fixtures` | table | 13 migrations; `round`, `status`, `sheet_status`, `session_id` |
| `league_fixture_squads` | table | 4 migrations |
| `league_match_events` | table | 3 migrations; file `supabase/migrations/20260831060000_league_match_events.sql`; kinds goal, own_goal, assist, yellow, red; minute 0–200; note ≤200 |
| `league_fixture_status` | enum | scheduled, played, postponed, void |
| `sheet_status` values | column values | `pending_confirm` (19 refs), `confirmed` (79), `disputed` (29) |
| `league_mvp_votes`, `suggest_mvp_candidates` | table, RPC | 2 migrations each |
| `league_conduct_acceptances`, `accept_league_conduct` | table, RPC | 3 and 1 |
| `league_standings`, `recompute_league_standings` | table, RPC | 11 and 6 migrations |
| `confirm_league_match_sheet`, `dispute_league_match_sheet` | RPC | 4 and 2 migrations |
| `lock_league_fixture_squad`, `request_league_fixture_postponement` | RPC | 1 each |
| `register_league_team`, `list_public_league_teams` | RPC | 3 and 4 migrations |
| `manage_league_lifecycle` | RPC | 2 migrations |
| `season_close_jobs` | table | 4 migrations |
| `admin_audit_log` | table | `CREATE TABLE IF NOT EXISTS public.admin_audit_log` (found in migrations) |
| `feature_flags` | table | `CREATE TABLE IF NOT EXISTS public.feature_flags`; registry imported by `src/routes/admin.features.tsx` line 10 from `@/lib/feature-flags` (exact file: T001) |
| `has_role` | function | referenced by 187 migration files |
| `app_role` | enum | `admin`, `moderator`, `user` (`supabase/migrations/20260510100008_*.sql` line 7). No league role. |
| `clubs` | table | `create table public.clubs` (found in migrations) |
| `src/lib/leagues/standings-order.ts` | file | `ORDERING_VERSION = "v1-pts-gd-gs-h2h"` (line 15); `buildHeadToHeadIndex`, `compareStandings` |
| `src/lib/leagues/season-close.ts`, `season-auto-close.server.ts` | files | season close flow |
| `src/lib/league-match-events.functions.ts` | file | `listMatchEvents`, `addMatchEvent`, `removeMatchEvent`, `getSeasonScorers` (server functions) |
| `src/lib/league-sheet-confirm.functions.ts`, `src/lib/league-postponement.functions.ts` | files | sheet confirm and postponement |
| `src/lib/public-league-teams.ts` | file | `listPublicLeagueTeams` |
| `src/lib/leagues.functions.ts`, `src/lib/league-analytics.functions.ts` | files | registration, standings analytics |
| `src/lib/mcp/tools/staff-team-league-action.ts` | file | MCP tool file |
| `src/lib/notification-events.ts` | file | notification types (used for staff and club notices) |
| `src/routes/leagues.$leagueId.tsx` | route | tabs `overview`, `standings` (label "Honours"), `fixtures`, `teams`, `scorers` |
| `src/routes/leagues_.$leagueId.team.$teamId.tsx` | route | public `/leagues/{leagueId}/team/{teamId}` |
| `src/routes/leagues.$leagueId.console.tsx`, `leagues.$leagueId.register.$seasonId.tsx`, `leagues.new.tsx`, `leagues.index.tsx` | routes | existing |
| `src/routes/admin.leagues.tsx`, `admin.leagues.index.tsx`, `admin.leagues.$leagueId.tsx` | routes | existing |
| `src/routes/admin.features.tsx`, `admin.roles.tsx`, `admin.competitions-queue.tsx` | routes | existing |
| `src/routes/session_.$slug.review.tsx`, `sessions_.$sessionId.checkin.tsx` | routes | spec 023 (not touched by spec 024) |
| `scripts/verify-session-core-contract.cjs`, `src/test/session-core-contract.test.ts` | guard | present |
| Latest migration | file | `supabase/migrations/20261026130200_session_articles.sql` |

**Not found (UNVERIFIED, owned by a task)**:
- Team league fixture generator RPC: no league-specific generator found (T001). `session-fixtures.functions.ts` and `competition-format.ts` are not league-specific.
- Approve-registration RPC: not located (T001, T041).
- `league_teams` crest and short-code columns: not confirmed (T001, T034).
- Whether `admin.competitions-queue` lists league drafts (T001, T049).
- Whether `confirmed` is set by captain confirmation or staff publish (T024).
- Veo share-link host (T004).
- Whether a PGlite harness exists under `src/test` (T001; HANDOFF.md cites PGlite evidence).

## Data model

### Reused, no schema change

- Events: `league_match_events` (kind, minute, note, team_id, user_id). Events affect attribution only, never the table.
- Sheet: `league_fixtures.sheet_status` (`pending_confirm` → `confirmed` / `disputed`), `status` (`played`, `void`, `postponed`).
- Standings: `league_standings` recomputed by `recompute_league_standings`. Only confirmed scorelines feed it (T024, T030).
- MVP: `league_mvp_votes` (per match). The season MVP board is derived (T032), no new votes.
- Club-created leagues: `leagues.review_status` (approved, pending and rejected family; exact enum type confirmed in T001). The public read policy already requires `approved`, so pending leagues are absent from the public read. This replaces the earlier idea of a separate `league_creation_requests` table.

### New (M1–M4)

**`league_fixture_media`** (M1 table, M3 RPCs)
- `id uuid pk`, `fixture_id uuid not null references league_fixtures(id) on delete cascade`, `kind text not null check (kind in ('full_match','veo','gallery'))`, `url text not null check (url like 'https://%')`, `label text not null check (char_length(label) between 1 and 60)`, `added_by uuid not null references auth.users(id)`, `is_published boolean not null default true`, `created_at timestamptz not null default now()`.
- Host allow-list enforced in SQL by `league_media_host_allowed(text)` (immutable function, list matches `LEAGUE_MEDIA_HOST_ALLOWLIST` in `src/lib/leagues/media-url.ts`, T004). The TypeScript list and the SQL list must match; a test compares them (add to T003).
- RLS on. No direct SELECT for anon or authenticated. Public reads only through `list_public_league_fixture_media`. Writes only through `staff_add_league_fixture_media` and `staff_remove_league_fixture_media`.

**`league_staff_grants`** (M1 table, M4 RPCs)
- `id uuid pk`, `league_id uuid not null references leagues(id)`, `user_id uuid not null references auth.users(id)`, `stages text[] not null` (subset of `setup, teams, fixtures, results, disputes, media, close`; `admin` is never allowed by a check constraint), `granted_by uuid not null`, `expires_at timestamptz null`, `revoked_at timestamptz null`, `created_at timestamptz not null default now()`.
- Partial unique index: `(league_id, user_id) where revoked_at is null`.
- RLS on. SELECT own rows only (`user_id = auth.uid()`). No direct INSERT, UPDATE or DELETE policy. Writes through `grant_league_staff` and `revoke_league_staff` (ILWIR admin only).
- `is_league_staff(p_league_id, p_stage)` (M1): true when an active grant (not revoked, not expired) contains the stage for that league. Called by every league-staff RPC.

**`league_seasons.tiebreak_version`** (M1 column)
- `text not null default 'v1-pts-gd-gs-h2h'`, check in (`'v1-pts-gd-gs-h2h'`, `'v2-pts-gd-gs-h2h-fair'`). Changed only by ILWIR admin (T043). Existing rows get the default; no backfill job.

**Feature flag** `clubs_may_create_leagues`
- A row in the existing `feature_flags` table, registered in the existing key registry. No row means OFF (FR-028). No schema change.

## RLS and SECURITY DEFINER rules (used in every new function)

1. `language plpgsql` or `sql`, `SECURITY DEFINER`, `STABLE` where read-only.
2. `SET search_path = public, pg_temp` (pinned; HANDOFF.md search_path finding).
3. `REVOKE EXECUTE ... FROM PUBLIC, anon`; `GRANT EXECUTE ... TO authenticated` (or to anon only for the public projection RPC, which returns published rows only).
4. Inside the body: `auth.uid()` checked. Staff functions call `is_league_staff(league, stage)` or `has_role(auth.uid(), 'admin')`. Own-row functions filter on `user_id = auth.uid()`.
5. Every staff write inserts one `admin_audit_log` row (actor, action, league, fixture, before and after summary, reason).
6. Reasons (grant revoke, decisions) are checked server-side at 8+ characters, not only in the UI.
7. Errors return a fixed message and no SQL detail.

## Captain entry and the sheet gate (design)

- Captains write `league_match_events` through `addMatchEvent` (server function). The server checks: the caller is the captain of the event's `team_id` (`league_teams.captain_user_id`), the player is in `league_fixture_squads` for that team, the fixture is `played`, and the sheet stays `pending_confirm`.
- Confirmation: both captains confirm (existing `confirm_league_match_sheet`). A captain's submission is visible to the other captain before they confirm (O-1).
- Staff review and publish (M2 `league_staff_decide_sheet`): staff can edit events, uphold, amend, void or resolve a dispute. Each decision needs a reason of 8+ characters and an audit row.
- Only sheets that reach the staff-published state feed standings and leaders (FR-022). Whether `confirmed` is that state is settled by T024. If the existing `confirmed` is set by the captain step alone, the publish flag is added in M2 (decision recorded in T024), and standings and leaders read only the published state.

## Public page design

- Overview: header (FR-001), status line from `matchweek-status.ts` (FR-002), latest results and next up (FR-003).
- Table: from `league_standings` ordered by `standings-order.ts`, form chips from `form.ts`, tie-break note from the season's `tiebreak_version` (FR-006).
- Fixtures: matchweek picker from `round` (FR-005), pending scores hidden (FR-003).
- Match detail (`src/components/leagues/MatchDetail.tsx`): score, FT, timeline sorted by minute, MVP, lineups (names only), media links (FR-012). No stats (FR-013).
- Leaders: four boards from confirmed events (FR-014, FR-015), season MVP board (FR-038), "View all" route (NEW `src/routes/leagues.$leagueId.leaders.tsx`).
- Team page: `src/routes/leagues_.$leagueId.team.$teamId.tsx` (squad names, results) (FR-008, FR-034).

## Routes

**Existing routes changed**
- `src/routes/leagues.$leagueId.tsx`: Overview, Table (relabelled from Honours), Fixtures with matchweek picker, Leaders (scorers tab). Mobile-first.
- `src/routes/leagues_.$leagueId.team.$teamId.tsx`: squad, results, captain panel mount.
- `src/routes/leagues.new.tsx`: toggle gate (T048).
- `src/routes/admin.leagues.$leagueId.tsx`: tiebreak control (T043), grant UI (T044).
- `src/routes/admin.features.tsx`: flag toggle (T047).
- `src/routes/admin.competitions-queue.tsx`: approval list for pending leagues, only if T001 confirms (T049).

**New routes**
- `src/routes/leagues.$leagueId.admin.tsx`: League Admin shell, seven stages (T040).
- `src/routes/leagues.$leagueId.leaders.tsx`: full leaders list (T033).

**New components**
- `src/components/leagues/MatchDetail.tsx`, `src/components/leagues/CaptainMatchReport.tsx`, `src/components/leagues/admin/ResultsReview.tsx`, `src/components/leagues/admin/Disputes.tsx`, `src/components/leagues/admin/MediaLinks.tsx`.

**New pure modules**
- `src/lib/leagues/matchweek-status.ts`, `form.ts`, `leaders.ts`, `media-url.ts`, `match-entry-validation.ts`, `decision-reason.ts`, `staff-stages.ts`.

**MCP**: no new MCP write tools in Phase B (spec.md Out of scope). T045 reviews the existing `staff-team-league-action.ts` write paths for the stage check.

## Migration plan (owner-gated)

| File | Contents | Gate |
|---|---|---|
| M1 `<ts>_league_phase_a_foundation.sql` | `league_fixture_media` table, `league_staff_grants` table with RLS, `is_league_staff`, `league_seasons.tiebreak_version`, `league_media_host_allowed` | T009 static test, T010 dry-run, T011 PGlite, T055 apply |
| M2 `<ts>_league_staff_sheet_decision.sql` | `league_staff_decide_sheet` RPC, audit writes, publish flag only if T024 requires it | T029 static and PGlite, T055 apply |
| M3 `<ts>_league_fixture_media_rpcs.sql` | `staff_add_league_fixture_media`, `staff_remove_league_fixture_media`, `list_public_league_fixture_media` | T035 static, T055 apply |
| M4 `<ts>_league_staff_grants_rpcs.sql` | `grant_league_staff`, `revoke_league_staff`, `my_league_staff_grants` | T039 static, T055 apply |

Rules for all four: forward-only (no edits to applied files), header comment names the source task and the live verification query, `SET lock_timeout = '8s'`, dry-run first in a rolled-back `BEGIN ... ROLLBACK`, apply only with the owner gate, batch the four in one call only when `pg_stat_activity` shows no `idle in transaction` sessions (MERGE LAW 4). No `TRUNCATE`, no table-wide rewrite. Each `CREATE POLICY` or grant is additive; no existing policy is dropped.

Lovable: after a Lovable publish, check whether the bot wrote matching `drizzle/migrations/*.sql` files and mirror them (T002).

## Testing strategy

- Pure modules: unit tests first (T003, T005, T007, T012, T013, T021, T026, T031, T032).
- Components: React Testing Library tests with empty, loading, error and success states (T014–T016, T019, T023, T027, T033, T034, T036, T040, T043, T044, T047, T048).
- Server functions and RPC shape: mocked-client tests (T022, T045). Static migration tests (T009, T029, T035, T039).
- RLS and standings: PGlite probes (T011, T030, T046). Local evidence only. The report must say "local PGlite".
- Target proof: owner-gated apply, then `query_database` SELECTs (T055) and live browser checks on `https://ilwirsports.app` at 375 px (T056). Measured SC-003 (T057) and state review (T058).
- Gates before push: `tsc --noEmit`, eslint on touched files, `scripts/review-diff.cjs`, `scripts/pre-push-main-guard.cjs` = OK (T052, T054). No local build.

## Deploy and verify

1. Push to `cloud/023` (not `main`), then merge to `main` only with `--ff-only` after `git fetch origin main` and `git log HEAD..origin/main`, and `pre-push-main-guard` OK (T054).
2. Lovable builds from the repo. Owner Publishes.
3. Verify separately: `/version.json` shows the pushed SHA (or the build is unknown, then fingerprint by behaviour), then `scripts/live-smoke.mjs`, then the four pages `/`, `/leagues`, `/sessions`, `/about` 10 times each, all 200 under 5 s, and `cron.job_run_details` slow or failed jobs in the last hour.
4. Migrations applied by the owner gate (T055) before any live league check.

## Risks and mitigations

- **R1 Standings leak** (pending score shown). Mitigation: T024, T030, one public projection, and a PGlite test.
- **R2 Captain writes for another team or non-squad player.** Mitigation: server guard in T022 and refusal tests.
- **R3 Staff-role scope leak** (league A's staff see league B). Mitigation: `is_league_staff` in every RPC; T038 and T041; SC-005 tests.
- **R4 Tie-break change alters live tables.** Mitigation: v1 stays default; v2 is per season and admin-only; points, GD and GS maths unchanged (T005, T006, T051).
- **R5 Public exposure of `added_by` or member data via media**. Mitigation: projection returns three columns (T035).
- **R6 Club league visible before approval**. Mitigation: reuse `review_status` and its public policy; T046 proves absence.
- **R7 Lock contention on apply.** Mitigation: `lock_timeout 8s`, dry-run, no table rewrite, owner gate (T055).
- **R8 Veo host wrong.** Mitigation: allow-list entry only after a real link is checked (T004).
- **R9 Unverified existing names.** Mitigation: T001 resolves them before the dependent task starts.

## Out of plan (explicit)

Flex League; shots and possession; uploads; payments and HitPay; XP; MCP writes for league media or grants; changes to session, check-in or QR code.

---

## Analyze

Method: `/spec-analyze` read-only pass across `spec.md`, `plan.md`, `tasks.md`, `journey.md`, `clarifications.md`, after the spec was clarified and the plan written. Coverage numbers were computed by a script over the FR and SC tags in `tasks.md` (run on 2026-10-26), not estimated.

### Coverage

| Measure | Result |
|---|---|
| Functional requirements in spec | 39 (FR-001..FR-039) |
| FR with at least one task | 39 of 39 (100%) |
| FR with two or more tasks | 25 of 39 (14 FRs have exactly one task) |
| Success criteria in spec | 9 (SC-001..SC-009) |
| SC with at least one task | 9 of 9 (100%) |
| Tasks in tasks.md | 58 (T001..T058), unique IDs, no duplicates |
| Tasks with an FR tag | 50 of 58 |
| Tasks without an FR tag | 8: T001, T002 (setup); T053, T054 (guards); T052, T056, T057, T058 (SC-tagged). T055 (owner-gated apply) names FR-035 in its text, so it counts as FR-035 coverage. |
| Tasks with an unknown FR or SC reference | 0 |

Note: T052, T056, T057, T058 carry SC tags only. T001, T002, T053, T054 are setup or guard tasks with no FR by design.

### Findings and how each was resolved

| ID | Category | Severity | Location | Finding | Resolution |
|---|---|---|---|---|---|
| A-01 | Contradiction | HIGH | spec.md scope boundary and Out of Scope | "Changes to standings maths" is out of scope, but FR-037 requires fair play as a tie-break. | Resolved in spec: Out of Scope now says points, GD and GS calculation is unchanged; the tie-break order may change per FR-037. T005, T006, T051 enforce it. |
| A-02 | Contradiction | HIGH | spec.md A-3, journey C4, clarifications Q2 | The owner's Q2 wording says captains submit then staff confirm. The existing rule needs both captains to confirm. | Resolved as default O-1 (both captains confirm, then staff review and publish). Recorded for owner override. |
| A-03 | Ambiguity | HIGH | spec.md FR-022, A-3 | The meaning of `confirmed` is not settled (captain step or staff publish). Standings must not move on a pending sheet. | Open until T024 reads the existing RPC. T024 decides whether M2 needs a publish flag. |
| A-04 | Underspecification | MEDIUM | spec.md Key Entities (club-created league) | Spec offered a new table or a status column "PLAN decides". | Decided: reuse `leagues.review_status`. Verified the public read policy gates on `approved` (`20260620224824…` lines 30–37). |
| A-05 | Coverage gap | HIGH | spec.md User Story 8 | US8 (conduct gate) had no FR, so it had no traceability. | Added FR-039. T050 covers it. |
| A-06 | Inconsistency | MEDIUM | journey.md P6 vs spec FR-038 | Journey said MVP is per match only; the owner default O-3 adds a read-only season board. | Journey P6 updated; FR-038 added; T032, T033 implement it. |
| A-07 | Inconsistency | MEDIUM | spec.md FR-006 vs FR-037 | The tie-break note cited `ORDERING_VERSION` only, which would not record per season. | Resolved: `league_seasons.tiebreak_version` (M1); the note reads the season's version (T015). |
| A-08 | Coverage gap | MEDIUM | spec.md FR-035 | "Every new table must have RLS" did not say how public media is read without leaking `added_by`. | Resolved: projection RPC returns three columns (T035); PGlite and static tests. |
| A-09 | Underspecification | MEDIUM | spec.md Key Entities (feature flag) | "Store to be confirmed in plan." | Resolved: existing `feature_flags` table and `FEATURE_KEYS` registry (verified). Default OFF when no row (T047). |
| A-10 | Unverified | MEDIUM | spec.md §Unverified | Fixture generator RPC, approve-registration RPC, crest columns, queue listing, PGlite harness. | Each is owned by T001 (or T034, T041, T049). Still UNVERIFIED until T001 writes the answer into this file. |
| A-11 | Unverified | MEDIUM | spec.md A-1, FR-032 | Veo and Google Photos share-link hosts are not verified. | Allow-list starts with YouTube and Google Photos hosts; Veo host added only after a real link is checked (T004). |
| A-12 | Ambiguity | LOW | spec.md SC-003 | "Under 3 minutes" needs a prepared fixture. | T057 defines the measurement. |
| A-13 | Ambiguity | LOW | journey Pl2 | "One vote per user per fixture (existing table constraints [U])" is unverified. | Outside the spec's new FRs (existing MVP voting). Recorded here; not built in Phase B. |
| A-14 | Ambiguity | LOW | spec.md SC-009 | "Every state checked in review" is not a test. | T058 makes it a checklist with evidence. |
| A-15 | Process | MEDIUM | spec.md Status | Clarify was meant to run interactively. The owner was unavailable. | Recorded: 0 interactive questions asked in this round. Four owner answers (Q1–Q4) came from `clarifications.md`. Q5, Q6, O-1, O-2, O-3 are coordinator defaults. |

### Constitution alignment

No MUST violation found. Principle III is satisfied by the design (RLS on, projection RPCs, column limits). Principle IV is satisfied only after T055 and T056 run; until then the plan makes no live claim. Principle VI is satisfied by the owner gate on migrations and by O-1..O-3 being marked for override.

### Unmapped tasks

None. Every task is either FR-tagged, SC-tagged, or a named setup, guard or process task (see the table above).

### Remediation offered

Highest-impact items to settle before Phase B: A-03 (T024 decides the meaning of `confirmed`), A-02 (owner confirms or overrides O-1), A-10 (T001 writes its answers), A-11 (Veo host). Offer to produce concrete edits for these on request. No file outside `specs/024-team-league-phase-a/` was changed in this pass.

### Reality check (testing-reality-checker)

Verdict: **NEEDS WORK** (default for a spec with no built or live evidence).

- What is proven: names in the Verified names table (grep counts and file:line cited above); route files exist; the policy that gates public league reads; the constitution rules cited.
- What is not proven: anything in journey.md is a design. The futbola.my reference page was not fetched (network); its layout is from the owner's screenshot only (`research.md` tags). Competitor claims are secondhand.
- Required before "ready": T001 answers the UNVERIFIED names; T024 settles `confirmed`; owner accepts or overrides O-1..O-3; T055 apply; T056 live evidence at 375 px; T057 measured.
- Not claimed here: any live behaviour, any deployed build, any test pass in the target database.

## T001/T002 findings (024-A1 lane, 2026-10-26)

Worker: lane 024-A1, branch `cloud/023`. Evidence is grep and file reads only; no tsc, no build, no install, no commit. Local vitest runs only.

### T001 — UNVERIFIED names resolved

| Name | Finding | Evidence (file:line) | Status |
|---|---|---|---|
| Feature-flag registry behind `@/lib/feature-flags` | Resolves to `src/lib/feature-flags.tsx`. `FEATURE_KEYS` is declared there; `admin.features.tsx` imports it. Sibling modules: `feature-flags.functions.ts`, `feature-flag-cache.ts`. | `src/routes/admin.features.tsx:10`; `src/lib/feature-flags.tsx:17` (`export const FEATURE_KEYS`) | Verified |
| Fixture generator RPC for team leagues | Still not found. No league-specific generator exists in SQL or TS. The generation action is `generate_fixtures` in the staff MCP tool. | `src/lib/mcp/tools/staff-team-league-action.ts:42,47` | Verified absent. Owner task: T034/T041 |
| Approve-registration | Not an RPC. It is a server function that updates `league_teams` directly with `.update({status:"confirmed", approved_by, approved_at})`. It applies only when the team is `pending_payment` and the season fee is 0. The MCP tool calls it. | `src/lib/leagues.functions.ts:520` (`approveRegistration`), `:541` (guard), `:547` (update); `src/lib/mcp/tools/staff-team-league-action.ts:14,47,123,212` | Verified. The name for the RPC in the spec is wrong. |
| `league_teams` crest and short-code columns | Absent. The base table has no crest, logo, badge or short-code column. The only later additions are `club_id`, `featured`, `currency`. | Table def `supabase/migrations/20260617211958_eb330809-d3ed-41fe-87b9-cdebddbacb66.sql:95-109`; `20260903010000_league_teams_club_id.sql:24`; `20260704192948_6f528f03-76ec-4457-83ee-88191900f563.sql:1-2`; `20260926101000_team_registration_authority.sql:3` | Verified absent. Crest work in T033 needs a new column in M-series or a later migration. |
| `league_mvp_votes` result shape | Not re-read in this lane (not in T001's acceptance path beyond the table above). Still UNVERIFIED for shape; the table name exists per the verified-names table. | plan.md §Verified names | Still UNVERIFIED (owner: T001 follow-up) |
| `admin.competitions-queue` lists league drafts | Yes, when the league is submitted. The queue calls `listCompetitionsPendingReview`, which filters on `review_status` (default `pending_review`), not on the draft `status` column. Non-admin league creation sets `review_status = "pending_review"`. Admin creation sets `approved`. A league that is still an unsubmitted draft with `review_status` other than `pending_review` is not listed. | `src/routes/admin.competitions-queue.tsx:49-50`; `src/lib/organizer.functions.ts:830` (export), `:835` (status enum), `:846` (`reviewStatus = data.status ?? "pending_review"`), `:851-859` (`.eq("review_status", reviewStatus)` on `leagues`); `:642` (non-admin → `pending_review`) | Verified (yes, for submitted leagues) |
| `sheet_status` confirm semantics | `confirmed` is set by captain confirmation, never by staff publish. `confirm_league_match_sheet` sets `confirmed` only when both `home_sheet_confirmed_at` and `away_sheet_confirmed_at` are set. A single captain's sign leaves the fixture `pending_confirm`. The enum is `draft, pending_confirm, confirmed, disputed`. Staff publish is a separate path. This settles spec A-3 and T024. | `supabase/migrations/20260831070000_league_sheet_confirmation_and_mvp.sql:21` (enum), `:87` (RPC), `:110-127` (both-sides rule, `_status := 'confirmed'` at `:126`); `src/lib/league-sheet-confirm.functions.ts:123,126` | Verified |
| PGlite harness path | `@electric-sql/pglite` is imported directly in each `*.pglite.test.ts`; there is no shared harness module. Examples: `src/test/022-c3-league-lifecycle.pglite.test.ts:9`, `src/test/022-sec-rpc-exposure.pglite.test.ts:18`. `src/test/_helpers/` has no PGlite helper (`fcm-timers.ts`, `redirect-contract.ts`). | as cited | Verified: per-file import, no shared helper |
| Veo and Google Photos share-link hosts | Not checked (no network fetch in this lane). Allow-list uses the five initial hosts only. Veo host still UNVERIFIED (owner: T004 follow-up with a real link). | spec.md §Unverified | Still UNVERIFIED |
| Futbola/Sofascore/FotMob/LeagueApps/TeamSnap/Spond pages | Not fetched (network). Out of scope for T001. | spec.md §Unverified | Still UNVERIFIED |

Note on the `www.` host: the spec allow-list is exact-match. `www.youtube.com` is refused by `validateLeagueMediaUrl` (only `youtube.com`, `m.youtube.com`, `youtu.be`, `photos.app.goo.gl`, `photos.google.com` pass). Whether `www.` should be added is an owner or coordinator decision, not made here.

### T002 — migration baseline and M1–M4 timestamps

- Latest `.sql` in `supabase/migrations/`: **`20261026130300_marketing_email_consent.sql`**. tasks.md says `20261026130200_session_articles.sql` is the latest. That is stale: `130300` exists and is newer.
- Reserved timestamps, all after `20261026130300`:
  - M1 `20261026140000` league_phase_a_foundation (present in the worktree as an untracked file from the other worker; not touched in this lane)
  - M2 `20261026140100`
  - M3 `20261026140200`
  - M4 `20261026140300`
- Drizzle mirror: `drizzle/migrations/` has one `.sql` (`0000_club_verification_audit_admin_read.sql`). `supabase/migrations/20261022080000_mirror_drizzle_club_verification_audit_admin_read.sql` mirrors it. A bot commit `fa7a98d88 "Changes"` touched `drizzle/migrations`. Mirror files: none outstanding.

### Baseline (existing league, standings, flex, fixture, season tests), run once each on the current tree

Command per file: `npx vitest run src/test/<file>`. Reds are baseline and were not fixed. 79 files, 6 with reds.

| File | Test Files | Tests |
|---|---|---|
| `015-flex-ops.test.tsx` | Test Files 1 passed (1) | Tests 7 passed (7) |
| `015-flex-qualifier.test.ts` | Test Files 1 passed (1) | Tests 10 passed (10) |
| `015-flex-scan.test.ts` | Test Files 1 passed (1) | Tests 14 passed (14) |
| `021-d6-season-readiness-flex.test.ts` | Test Files 1 passed (1) | Tests 7 passed (7) |
| `021-ver-flex-authority.test.ts` | Test Files 1 passed (1) | Tests 4 passed (4) |
| `021-ver-flex-set-score.test.ts` | Test Files 1 passed (1) | Tests 13 passed (13) |
| `022-c-flex-close-resume.test.ts` | Test Files 1 passed (1) | Tests 4 passed (4) |
| `022-c3-e-admin-close-season.test.ts` | Test Files 1 passed (1) | Tests 6 passed (6) |
| `022-c3-e-admin-league-flow.test.ts` | Test Files 1 passed (1) | Tests 3 passed (3) |
| `022-c3-e-league-delete-guard.test.ts` | Test Files 1 passed (1) | Tests 12 passed (12) |
| `022-c3-e-season-close-dispute-overridable.test.ts` | Test Files 1 passed (1) | Tests 6 passed (6) |
| `022-c3-e-season-close-override.test.ts` | Test Files 1 passed (1) | Tests 18 passed (18) |
| `022-c3-e1-season-auto-close.test.ts` | Test Files 1 passed (1) | Tests 16 passed (16) |
| `022-c3-f-standings-review.test.ts` | Test Files 1 passed (1) | Tests 6 passed (6) |
| `022-c3-league-lifecycle.pglite.test.ts` | Test Files 1 passed (1) | Tests 29 passed (29) |
| `022-c3-mcp-league-lifecycle.test.ts` | Test Files 1 passed (1) | Tests 21 passed (21) |
| `022-c3-public-flex-visibility.test.ts` | Test Files 1 passed (1) | Tests 5 passed (5) |
| `022-c3-season-reopen-guard.test.ts` | Test Files 1 passed (1) | Tests 9 passed (9) |
| `022-lg-d6-flex-flow.test.ts` | Test Files 1 passed (1) | Tests 24 passed (24) |
| `022-lg-d6-flex-readiness.test.ts` | Test Files 1 passed (1) | Tests 13 passed (13) |
| `022-lg-flex-journey-deleted.test.ts` | Test Files 1 passed (1) | Tests 12 passed (12) |
| `022-lg-flex-rules.test.ts` | Test Files 1 failed (1) | Tests 1 failed |
| `022-lg-flex-steps.test.ts` | Test Files 1 failed (1) | Tests 1 failed |
| `022-mcp-staff-flex.test.ts` | Test Files 1 passed (1) | Tests 13 passed (13) |
| `022-mcp-staff-team-league.test.ts` | Test Files 1 passed (1) | Tests 9 passed (9) |
| `022-ux-leagues-cls.test.tsx` | Test Files 1 passed (1) | Tests 6 passed (6) |
| `022-w4-flex-reschedule.test.ts` | Test Files 1 passed (1) | Tests 9 passed (9) |
| `022-w4-flex-route-ui.test.ts` | Test Files 1 passed (1) | Tests 11 passed (11) |
| `022-w4-flex-walkover-season.test.ts` | Test Files 1 passed (1) | Tests 6 passed (6) |
| `022-w4-league-quick-guide.test.tsx` | Test Files 1 passed (1) | Tests 4 passed (4) |
| `022-w4-season-close-flex-unplayed.test.ts` | Test Files 1 passed (1) | Tests 9 passed (9) |
| `023-flex-visuals.test.tsx` | Test Files 1 passed (1) | Tests 27 passed (27) |
| `admin-league-season1-seed.test.ts` | Test Files 1 failed (1) | Tests 1 failed |
| `admin-telemetry-club-fixtures.test.ts` | Test Files 1 passed (1) | Tests 23 passed (23) |
| `club-league-entry.test.ts` | Test Files 1 passed (1) | Tests 23 passed (23) |
| `confirm-flex-match-repair.test.ts` | Test Files 1 passed (1) | Tests 5 passed (5) |
| `flex-attendance-integrity.test.ts` | Test Files 1 passed (1) | Tests 12 passed (12) |
| `flex-club-affiliation.test.ts` | Test Files 1 passed (1) | Tests 29 passed (29) |
| `flex-entry-discount-badge.test.ts` | Test Files 1 passed (1) | Tests 8 passed (8) |
| `flex-entry-member-discount-server.test.ts` | Test Files 1 passed (1) | Tests 6 passed (6) |
| `flex-league-team-security.test.ts` | Test Files 1 passed (1) | Tests 4 passed (4) |
| `flex-links.test.ts` | Test Files 1 passed (1) | Tests 27 passed (27) |
| `flex-match-result-guard.test.ts` | Test Files 1 passed (1) | Tests 5 passed (5) |
| `flex-player-exit.test.ts` | Test Files 1 passed (1) | Tests 4 passed (4) |
| `flex-pro-insights.test.ts` | Test Files 1 passed (1) | Tests 6 passed (6) |
| `flex-rating-history-access.test.ts` | Test Files 1 passed (1) | Tests 7 passed (7) |
| `flex-rating-history-server-boundary.test.ts` | Test Files 1 passed (1) | Tests 7 passed (7) |
| `flex-representation-states.test.ts` | Test Files 1 passed (1) | Tests 12 passed (12) |
| `flex-scan-attendance-race.test.ts` | Test Files 1 passed (1) | Tests 8 passed (8) |
| `flex-set-score.test.ts` | Test Files 1 passed (1) | Tests 24 passed (24) |
| `flex-settled-results.test.ts` | Test Files 1 passed (1) | Tests 12 passed (12) |
| `flex-write-authority-postgres.test.ts` | Test Files 1 passed (1) | Tests 39 passed (39) |
| `lane-a-flex-integrity.test.ts` | Test Files 1 passed (1) | Tests 12 passed (12) |
| `league-fixture-regeneration.test.ts` | Test Files 1 passed (1) | Tests 12 passed (12) |
| `league-formats-and-club-cta.test.ts` | Test Files 1 failed (1) | Tests 1 failed |
| `league-match-events.test.ts` | Test Files 1 passed (1) | Tests 32 passed (32) |
| `league-postponement.test.ts` | Test Files 1 passed (1) | Tests 26 passed (26) |
| `league-publish.test.ts` | Test Files 1 failed (1) | Tests 2 failed |
| `league-roster.test.ts` | Test Files 1 passed (1) | Tests 48 passed (48) |
| `league-sheet-confirm.test.ts` | Test Files 1 passed (1) | Tests 57 passed (57) |
| `league-team-club-claim.test.ts` | Test Files 1 passed (1) | Tests 3 passed (3) |
| `leagues-fixes-1008.test.ts` | Test Files 1 passed (1) | Tests 25 passed (25) |
| `leagues-honours-lock.test.ts` | Test Files 1 passed (1) | Tests 55 passed (55) |
| `phase-c-flex-doubles.test.tsx` | Test Files 1 passed (1) | Tests 5 passed (5) |
| `public-league-seasons-permission.test.ts` | Test Files 1 passed (1) | Tests 5 passed (5) |
| `season-close-blocks-on-dispute.test.ts` | Test Files 1 passed (1) | Tests 1 passed (1) |
| `season-close-dispatch.test.ts` | Test Files 1 passed (1) | Tests 4 passed (4) |
| `season-close-finals.test.ts` | Test Files 1 passed (1) | Tests 13 passed (13) |
| `season-close-idempotency.test.ts` | Test Files 1 passed (1) | Tests 3 passed (3) |
| `season-close-idempotent.test.ts` | Test Files 1 passed (1) | Tests 1 passed (1) |
| `season-close-notification-contract.test.ts` | Test Files 1 passed (1) | Tests 2 passed (2) |
| `season-close-readiness-surface.test.ts` | Test Files 1 passed (1) | Tests 3 passed (3) |
| `season-close-readiness.test.ts` | Test Files 1 failed (1) | Tests 2 failed |
| `season-close-scheduler.test.ts` | Test Files 1 passed (1) | Tests 3 passed (3) |
| `season-qualification-copy.test.ts` | Test Files 1 passed (1) | Tests 2 passed (2) |
| `season1-seed-migration.test.ts` | Test Files 1 passed (1) | Tests 14 passed (14) |
| `standings-h2h-real-status.test.ts` | Test Files 1 passed (1) | Tests 6 passed (6) |
| `standings-head-to-head-wired.test.ts` | Test Files 1 passed (1) | Tests 5 passed (5) |
| `standings-order.test.ts` | Test Files 1 passed (1) | Tests 12 passed (12) |

Baseline reds (pre-existing, not caused by this lane):
- `022-lg-flex-rules.test.ts`: T039 R1 divisions, default set E/A/B/C/V.
- `022-lg-flex-steps.test.ts`: T035 "the season row wires the flex close through the shared close path".
- `admin-league-season1-seed.test.ts`: SEED-2, generated Supabase types vs migration enum (drift detector).
- `league-formats-and-club-cta.test.ts`: "stamps it from the sport rather than leaving the column empty".
- `league-publish.test.ts`: createLeague "still creates a draft" and "sets organizer_user_id".
- `season-close-readiness.test.ts`: two admin-checklist cases (checklist rendering and close-control enabled).

### T003–T008 record (this lane)

| Task | File | Result |
|---|---|---|
| T003 red | `src/test/league-media-url.test.ts` | Failed to resolve `@/lib/leagues/media-url` before T004 |
| T004 green | `src/lib/leagues/media-url.ts` | 25/25 |
| T005 red | `src/test/league-tiebreak-v2.test.ts` | 3 v1 cases plus v2 cases failed, `orderStandings` and `ORDERING_VERSION_V2` missing |
| T006 green | `src/lib/leagues/standings-order.ts` (additive) | 17/17. The v1 code is unchanged: the diff against the pre-change copy has 0 removed lines |
| T007 red | `src/test/league-staff-stages.test.ts` | Failed to resolve `@/lib/leagues/staff-stages` before T008 |
| T008 green | `src/lib/leagues/staff-stages.ts` | 13/13 |

v1 unchanged proof: existing `standings-order.test.ts` 12/12, `standings-h2h-real-status.test.ts` 6/6, `standings-head-to-head-wired.test.ts` 5/5, `w3-team-entry-guards.test.ts` 12/12, `competition-entry-rail-and-playoffs.test.ts` 16/16. Plus the v1 cases in `league-tiebreak-v2.test.ts`.

Negative controls (mutate, run, restore, md5 check): media scheme (http allowed) red after the fixture fix; media 60-char cap removed red; stage revocation ignored red; stage league scope ignored red; v2 fair play removed red (2 cases); v2 staff flag inverted red (2 cases); v2 head-to-head removed red (1 case). All restored; md5 matched.

Honest gaps: local vitest only. No tsc (coordinator). No target database, no PGlite of M1, no live. Lint on the six new/changed files shows one error, at `standings-order.ts:113`, in the untouched v1 `compareStandings` signature. It already exists at HEAD and was not changed.

### T045 record — MCP guard review (2026-10-28)

Scope: every write branch of `src/lib/mcp/tools/staff-team-league-action.ts`, plus the league
server function each branch delegates to. No MCP call is made; the review is a static read plus
pins in `src/test/league-mcp-guard.test.ts` (12/12).

Tool-level boundary (all five branches): `requireStaff(ctx, COMPETITION_ROLES)`, an audit reason
of at least 8 characters, a preview that mints a `confirm_token`, and redemption of that token
before any write. A league grant is not a staff role, so it never satisfies the tool gate.

Delegated authority, per branch:

| Branch | Server function | Authority check |
|---|---|---|
| `generate_fixtures` | `generateFixtures` (`src/lib/leagues.functions.ts:631`) | organizer **or** `holdsLeagueStage(leagueId, "fixtures")` |
| `approve_registration` | `approveRegistration` (`:544`) | organizer **or** `holdsLeagueStage(…, "teams")`, plus the paid-registration guard (`pending_payment` + zero fee) |
| `reject_registration` | `rejectRegistration` (`:593`) | **organizer only** — `organizerId !== userId` throws `Forbidden`; no stage grant, no admin bypass |
| `enter_result` | `enterResult` (`:751`) | organizer **or** `holdsLeagueStage(…, "results")` |
| `reopen_sheet` | `reopenMatchSheet` (`src/lib/league-sheet-confirm.functions.ts:179`) | `assertOrganizer` — organizer **or** `has_role(admin)`, called before the fixture write |

Findings:

- **No unguarded path.** Every branch reaches a function that resolves the season's organizer and
  refuses a caller who is neither the organizer nor (where allowed) a stage holder or admin.
- **F-045-1 (asymmetry, not a hole).** `approve_registration` honours a `"teams"` stage grant but
  `reject_registration` does not, even though both decide the same registration. The stricter side
  is the reject path, so this cannot over-grant; it does mean a teams-stage staffer can approve a
  registration they cannot reject. Pinned as-is. Changing it is an authorization decision for the
  owner, not a defect fix.
- **F-045-2 (admin bypass is sheet-only).** `reopen_sheet` admits an admin through `has_role`;
  the four `leagues.functions.ts` branches do not. Also pinned as-is: an admin who needs to act on
  a registration can hold the organizer account or a stage grant.
- **No league-scoped grant is trusted.** The tool source contains no reference to `league_staff`,
  `is_league_staff` or `league_staff_grants`.

Negative control: neutralising the `reject_registration` organizer guard (`if (false)`) reddens
the organizer-only pin and leaves the other 11 green; the file was restored byte-identically
(md5 `1632a050c01f376d72110c38610d3680`).

Evidence class: LOCAL_TESTED (static source pins). Not LIVE_DB_PROVEN.

### T024 convergence record — 2026-10-29

The 57 unticked rows were not an unbuilt phase. Every named file already existed: the four
migrations (`20261026140000`–`20261026140300`), `src/lib/leagues/*` (27 files), the league and team
routes, the admin shell, and 65 of the 66 test files the tasks name. The boxes had never been
ticked, so the ledger read as if none of it existed.

What was actually run:

- **66 league files / 933 tests green** — `src/test/league-*.test.{ts,tsx}`, `022-c3-*league*`,
  `022-mcp-staff-team-league`, `club-league-entry`, `flex-league-team-security`,
  `public-league-seasons-permission`.
- **Three tests were red, all stale pins rather than defects.** `league-publish` and
  `league-formats-and-club-cta` still asserted the shape of `createLeague` before it moved behind
  `createLeagueWithLifecycleAudit`. The guarantees are unchanged and the assertions now follow them
  to the layer that owns them: the SQL engine sets `status = 'draft'` and
  `organizer_user_id = p_actor_id` in the same transaction as the audit row, and
  `defaultTeamLeaguePlayFormat` still delegates to `sanitizeLeaguePlayFormat`.
- **One test was genuinely missing:** T051 `src/test/league-no-xp-change.test.ts`. It walks 27 lib
  files, 34 components, 9 `league-*.ts` helpers, 8 routes and the four migrations for `award_xp`,
  `xp_events`, `xp_boosts`, `product_xp_rules` and `get_my_total_xp`, and asserts the surface size
  first so a broken glob cannot pass by finding nothing. Negative control: an `award_xp` call
  appended to a league file turns it red.
- **Gates:** `node scripts/verify-session-core-contract.cjs` PASS (39 assertions);
  `node scripts/review-diff.cjs` 0 blocking (1 pre-existing minor in `session-qa-rule.test.ts`);
  `node scripts/pre-push-main-guard.cjs` passes 8 local checks including `tsc --noEmit`, and is
  blocked only at `git fetch origin main` because this worktree is offline.

Still open, and deliberately not ticked:

| Row | Why |
|---|---|
| T054 | The guard cannot print `PRE-PUSH GUARD: OK` without a networked `git fetch`. Everything it checks locally passes. |
| T055 | Migrations are authored, not applied. Applying needs the owner gate. |
| T056 | Needs a deployed SHA and a 375 px browser pass on `ilwirsports.app`. |
| T057 | A human must time a captain entering a match on a phone. |
| T058 | Needs every journey screen open in a browser. |

Evidence class: LOCAL_TESTED for everything above. Nothing here is LIVE_DB_PROVEN, and no
migration has been applied.
