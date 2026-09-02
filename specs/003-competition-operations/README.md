# Competition Operations — Ownership & Architecture Mapping

Feature: `003-competition-operations` (Workstream B / Phase B)

## 1. Tournament Progression Boundaries

- **Tournament Match Score & Winner Advancement:**
  - Owner: `src/lib/tournaments.functions.ts` (`updateMatchScore`, `generateBracket`)
  - Consumer / Route: `src/routes/tournaments.$tournamentId.tsx`, `src/routes/tournaments.$tournamentId.console.tsx`
  - Gap addressed in T003-013: When a single-elimination match completes, the winning team must be advanced into `next_match_id` (`home_team_id` if bracket slot is even, `away_team_id` if odd) rather than silently leaving the next round empty.

- **Tournament Bracket Idempotency & Refusal Guard:**
  - Owner: `src/lib/tournaments.functions.ts` (`generateBracket`)
  - Requirement (T003-012): Refuse to regenerate if matches already exist; remove destructive `replace_completed` bypass.

- **Tournament Origin Contract:**
  - Owner: `src/lib/tournaments.functions.ts` (`createTournament`), `supabase/migrations/20260903020600_tournament_origin.sql`
  - Fields: `origin_type` (`"direct"` | `"league_playoff"`), preserving `league_season_id` FK.

## 2. Dispute Lifecycle Boundaries

- **Tournament Score Disputes:**
  - Submission Owner: `src/lib/tournaments.functions.ts` (`submitTournamentMatchDispute`)
  - Resolution Owner: `src/lib/tournaments.functions.ts` (`resolveTournamentMatchDispute`)
  - Surface: `src/routes/tournaments.$tournamentId.console.tsx`, `src/components/admin/MatchExceptionsCenter.tsx`
  - Audit Trail: Logged to `admin_audit_log` with action `"tournament.match_dispute_resolved"`, including actor, reason, before/after scores, and timestamp.

- **Flex Ladder Match Disputes:**
  - Submission Owner: `src/lib/flex-leagues.functions.ts` (`reportFlexResult`, `counterFlexResult`)
  - Organizer Resolution Owner: `src/lib/flex-leagues.functions.ts` (`organizerResolveDispute`)
  - Staff Resolution Owner: `src/routes/admin.flex-disputes.$matchId.tsx`, `src/lib/admin.functions.ts`
  - Surface: `src/components/admin/MatchExceptionsCenter.tsx`, `src/routes/leagues.$leagueId.console.tsx` (`DisputesTab`)

- **Team League Score Sheet Disputes:**
  - Captain Objection Owner: `src/lib/leagues.functions.ts` (`disputeMatchSheet`)
  - Sign-off Owner: `src/lib/leagues.functions.ts` (`confirmMatchSheet`)
  - Surface: `src/components/leagues/SheetSignOff.tsx`, `src/components/leagues/ScoreSheet.tsx`, `src/routes/leagues.$leagueId.console.tsx`
