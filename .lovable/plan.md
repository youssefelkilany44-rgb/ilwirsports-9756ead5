# Phase 9 — Tournament System

Build the tournament module on top of the existing `tournaments` and `tournament_matches` tables (already in DB) and the `trg_match_settle` trigger that updates `club_rankings` on completion.

## Schema additions (migration)

- Add to `tournaments`: `format` enum (`single_elim`, `round_robin`), `status` enum (`draft`, `open`, `live`, `completed`), `max_teams INT`, `bracket_size INT`.
- New `tournament_teams(tournament_id, club_id?, name, seed, captain_id, created_at)` — registered teams (use `club_id` when a club enters, else free-text name).
- New `tournament_mvp_votes(match_id, voter_id, candidate_user_id, created_at, UNIQUE(match_id, voter_id))` — RLS: voter must be a participant of the match's clubs; one vote per match per user. A trigger sets `tournament_matches.mvp_user_id` to the highest-voted user once the match is completed and voting closes.
- Extend `tournament_matches`: add `bracket_slot INT`, `next_match_id UUID` (winner advances), `home_team_id`/`away_team_id` UUID refs to `tournament_teams` (kept alongside existing `home_club`/`away_club` for back-compat).
- Indexes on `(tournament_id, round)`, `(tournament_id, completed_at)`.
- Enable realtime for `tournament_matches` and `tournament_mvp_votes` (`REPLICA IDENTITY FULL` + add to `supabase_realtime`).

## Server functions (`src/lib/tournaments.functions.ts`)

- `createTournament` — name, club_id?, format, max_teams, dates, fee.
- `registerTeam` / `withdrawTeam` — captain or club admin.
- `seedAndGenerateBracket({ tournamentId })` — host/admin only. For `single_elim`: pad to next power of 2 with byes, create round-1 matches with `next_match_id` chain. For `round_robin`: circle-method round generation. Sets tournament `status = 'live'`.
- `updateMatchScore({ matchId, homeScore, awayScore, completed })` — host/club admin. When `completed`, sets `completed_at` (trigger handles ranking + winner propagation via separate trigger to fill `next_match_id`'s home/away slot).
- `castMvpVote({ matchId, candidateUserId })` — participant-only.
- `listTournaments({ filter })`, `getTournamentDetail(id)` (teams, matches by round, standings).
- `getStandings(id)` — round-robin: aggregate W/D/L/GF/GA/pts from matches; single-elim: derive current round + remaining teams.

## Triggers

- `tournament_match_advance_winner` (AFTER UPDATE on `tournament_matches`): when `completed_at` set and `next_match_id` not null, write winner's team into the next match's empty home/away slot.
- Reuse existing `tournament_match_settle` for club rankings.
- `tournament_mvp_resolve` (AFTER INSERT on `tournament_mvp_votes`): if match is completed, recompute top vote and set `tournament_matches.mvp_user_id`.

## Routes

- `src/routes/tournaments.index.tsx` — discovery: live / upcoming / completed tabs, filters by sport/club/region.
- `src/routes/tournaments.new.tsx` — multi-step create (basics → format → schedule → review). Club admins can attach to a club.
- `src/routes/tournaments.$tournamentId.tsx` — tabbed detail:
  - **Overview** — banner, dates, fee, host, register button.
  - **Teams** — list + captain controls; "Register team" CTA when `status='open'`.
  - **Bracket** (single-elim) — visual bracket using `src/components/tournaments/Bracket.tsx`; horizontally scrollable rounds with connector SVG lines.
  - **Schedule / Matches** — grouped by round; each row shows score input for admins (live).
  - **Standings** (round-robin) — table with rank, P/W/D/L/GF/GA/GD/Pts.
  - **Leaderboard** — top scorers and MVP votes aggregated across the tournament.
- `src/routes/tournaments.$tournamentId.matches.$matchId.tsx` — match detail with realtime score, MVP voting panel (open after `completed_at`), goal log.

## Components (`src/components/tournaments/`)

- `Bracket.tsx` — derives layout from matches list, renders rounds → matches → connectors with framer-motion fade-in.
- `MatchCard.tsx` — team rows, score, status pill, tap-through.
- `LiveScoreEditor.tsx` — admin-only inline +/- score controls with optimistic updates and Supabase realtime sync.
- `StandingsTable.tsx`, `LeaderboardList.tsx`, `MvpVotePanel.tsx`, `TeamRegistrationSheet.tsx`.

## Realtime

- Subscribe to `tournament_matches` filtered by `tournament_id` for bracket/standings live updates.
- Subscribe to `tournament_mvp_votes` for live vote tallies in `MvpVotePanel`.

## Integrations

- Sessions tab: tournament matches with `scheduled_at` show in user's upcoming list when their club is involved.
- Club detail "Match History" tab: reuse `tournament_matches` query filtered by `club_id`.
- Notifications (`create_notification`): registration confirmed, bracket published, match scheduled, score finalized, MVP awarded.

## Cuts (deferred)

- Group stage → knockout hybrid format (only single-elim + round-robin in v1).
- Per-player stat tracking beyond MVP/goals (assists, cards) → Phase 10+.
- Live commentary feed → later.
- Paid registration via Stripe → ties into Phase 10 payments.
- Public spectator share link → use existing session share utility on completion.

## Files (new)

- `supabase/migrations/<ts>_phase9_tournaments.sql`
- `src/lib/tournaments.functions.ts`
- `src/components/tournaments/{Bracket,MatchCard,LiveScoreEditor,StandingsTable,LeaderboardList,MvpVotePanel,TeamRegistrationSheet}.tsx`
- `src/routes/tournaments.index.tsx`, `tournaments.new.tsx`, `tournaments.$tournamentId.tsx`, `tournaments.$tournamentId.matches.$matchId.tsx`

## Open questions

1. Tournament formats v1 — confirm **single elimination + round robin** only? (Skip groups+knockout, double elim.)
2. Team model — allow **non-club teams** (free-text name + captain) in addition to club teams, or club-only?
3. MVP voting — vote opens **after match completion** for a fixed window (e.g., 24 h), or stays open until tournament ends?
