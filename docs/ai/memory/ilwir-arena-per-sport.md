---
name: ilwir-arena-per-sport
description: "How the ILWIR Arena scoreboard/timer + leaderboards must adapt per sport — the locked 3-engine model + leaderboard rules (researched 2026-06-26)"
metadata:
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR Arena — per-sport scoring model (LOCKED, researched 2026-06-26)

Deep web research (subagent) + grounded in real config (`src/lib/allowed-sports.ts` ALLOWED_SPORTS + SPORT_META). Drives Phase C3.5 (multi-sport Arena). See [[ilwir-arena-mode-timer]].

## Three engines (one Arena component, config-driven via ARENA_SPORT_CONFIG)
- **clock_goal** (countdown + buzzer, integer +score, scorer/assist attribution, King Stay rotation): Futsal, Football, Basketball (+1/+2/+3), Netball (+1/+2), Handball, Rugby (+5/+3/+2). Cricket is a variant (run pad 1/2/3/4/6 + wicket + extras, overs not clock).
- **target_set** (NO clock, play-to-target win-by-2, sets, auto-buzz on set/match win, NO scorer attribution, NO King Stay): Volleyball (25, bo3), Sepak Takraw (21, bo3), Tennis/Padel (0/15/30/40/deuce engine; padel golden-point; set to 6, tiebreak 7), Badminton (21 cap 30, bo3), Pickleball (11, bo3), Table Tennis (11, bo5).
- **solo_none** (NO scoreboard — check-in/attendance instead): Running, Cycling, Hiking, Gym/Fitness.

## Leaderboard rules
- **Generalize `top_scorers`** = sum scoring unit (goals/points/tries), **sport-filterable** (scope by sport so futsal-goals ≠ basketball-points). Keep **`top_assists`** (goal-sports only).
- **Add cricket-only:** `top_run_scorers` + `top_wicket_takers`.
- **NO global boards** for volleyball aces/blocks, basketball rebounds/3PT — too inflatable → session-local only, shown in post-game summary.
- **Racquet (tennis/padel/badminton/pickleball/TT) → Flex Honours (Glicko) owns ranking.** Arena records result only (→ Flex if session linked); arenaOwnsRanking=false; never build a racquet board.
- Existing boards: xp, sessions_hosted, attendance, mvp, streak, club (BoardType in leaderboards.functions.ts:4; BOARDS array in leaderboards.tsx:36).

## Anti-gaming (light)
- Gate every GLOBAL-board write behind QR match verification (unverified games stay session-local).
- Soft-flag implausible inputs (e.g. >15 goals/player in a 7-min game); don't hard-block.
- Cricket: team total must reconcile sum(batter runs)+extras.
- Racquet: Glicko self-corrects — just feed result.

## UX patterns (from GameChanger/Spond/padel tap-to-score)
- One-tap score + always-visible UNDO (reverts last action in order) + audible chime per point (so host needn't look).
- Stats are a by-product of scoring taps, reviewed by player/game/session/all-time — config `feedsBoards[]` derives from the same taps that move the score.
- Spond's "track goals + vote Player of Match" == ILWIR's existing scorer+MVP flow (validates keeping attribution to ≤2 taps).

## Build verdict
ONE Arena component + `ARENA_SPORT_CONFIG` map (fields: engine, scoreUnitLabel, incrementOptions[], hasClock, clockDefaultSeconds, targetScore, winBy, setsToWin, tracksScorer, tracksAssist, extraStats[], feedsBoards[], arenaOwnsRanking, allowKingStay). Score buttons DATA-DRIVEN from incrementOptions (no per-sport JSX branches). 17 sports total incl. Sepak Takraw + Rugby (Malaysian context). Research agent id a04a360cf15a47760 (resumable).
