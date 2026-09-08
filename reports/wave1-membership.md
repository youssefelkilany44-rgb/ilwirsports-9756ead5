# Wave 1 Membership and Competition Evidence

Date: 2026-09-08
Worktree: `D:\app\ilwirsports2\_codex_work\luna-0908-membership`
Branch: `codex/luna-0908-membership`

## Consumer map

The non-test import scan found no runtime consumer of these four pure modules:

| Pure module                 | Current server path observed                                                                               | Persistence boundary                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `membership-transitions.ts` | `membership-lifecycle.functions.ts` and the `apply_membership_event` RPC use a separate lifecycle contract | Existing membership rows/events; pure lifecycle rows are not persisted by this module |
| `team-league.ts`            | `leagues.functions.ts` creates leagues/teams; `league-roster.functions.ts` owns roster writes              | `league_team_players` and `league_fixture_squads`                                     |
| `tournament-bracket.ts`     | `tournaments.functions.ts` owns bracket generation and score progression                                   | `tournament_matches`                                                                  |
| `competition-entry.ts`      | League/tournament entry functions use `entry-checkout.server.ts` directly                                  | Existing entry checkout/order path                                                    |

## Proposed executable wiring contract

Root approval is required before changing the server boundary. The exact proposed
file is `src/lib/tournaments.functions.ts`:

`generateBracket(tournament_id)` already checks for existing matches and writes
`tournament_matches`. It should consume the deterministic single-elimination
shape from `src/lib/tournament-bracket.ts`, and `updateMatchScore` should use the
same pure winner/invalid-result guard before persisting advancement. This keeps
the existing tables, RPCs, auth boundary, and payment policy unchanged.

The team-roster path is a separate already-persisted contract: the migration has
`UNIQUE (team_id, user_id)` and the squad trigger enforces the two-hour lock and
roster membership. No new schema or RPC is proposed here.

## Verified in this worktree

- Existing focused baseline: 6 files, 95 tests passed.
- Wave-1 helper tests cover deterministic seeding, invalid advancement inputs,
  duplicate roster rejection, and the two-hour roster lock boundary.
- Wave-1 source-contract tests cover existing `tournament_matches` writes,
  bracket regeneration refusal, knockout-draw refusal, roster writes, the lock
  RPC, and the database duplicate/lock guards.

## Not proven

- The pure bracket helper is not yet imported by the runtime tournament server
  path; root authorization is pending for that semantic wiring change.
- No live Supabase/PostgREST execution, migration apply, browser flow, or
  deployed verification was performed.
- No membership lifecycle persistence was changed; its schema/event contract is
  intentionally left for root review.
