# PRD — Flex League

**Owning specs**: 003, 015, 017, 018 | **Status**: shipped, disputes in admin
**Code anchors**: `src/routes/flexmatch.$leagueId.$matchId.tsx`, `admin.flex-disputes.index.tsx`, `admin.flex-disputes.$matchId.tsx`; Flex standings RPC/trigger (separate from Team standings)

## 1. Goal

Individual/small-group competition played at flexible times: players arrange matches inside a window, report scores, and climb a standings table, with ILWIR staff resolving disputes.

## 2. Users

Player, opponent, ILWIR competition staff (`tournament_manager`, admin).

## 3. Journeys

1. Register into season → get fixtures/pairing.
2. Arrange time with opponent → play → both confirm score.
3. Disagreement → dispute → staff decision at `/admin/flex-disputes/$matchId` → standings recalculated.
4. Season close → final standings → rewards/XP.

## 4. Requirements

- FL-1 Flex standings use their own RPC/trigger; never reuse Team standings logic.
- FL-2 Score confirmation requires both sides or staff decision; audit every staff override.
- FL-3 Season close only via readiness check (`admin_season_close_readiness`) then close.
- FL-4 `tournament_manager` scoped to competitions; no admin authority (021 FR-014).

## 5. Metrics

Matches reported within window ≥ 80%; dispute rate ≤ 5%; median dispute resolution < 48 h.

## 6. Open items

- Auto-forfeit policy for unplayed matches (owner decision).
- `leagues.coachTools` perk UNBUILT → "Coming soon".
