---
name: ilwir-competitive-design
description: Locked ILWIR design for Clubs · Leagues · Tournaments — synthesis of Kotam + DeuceLeague + Sportall + Olok references with the QR-verified trust system as the unique ILWIR insight
metadata: 
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR Competitive Stack — Clubs · Leagues · Tournaments (locked design)

User-approved 2026-06-18 from references: Kotam league (PDF + Code of Conduct + KotamLeague.com), DeuceLeague.com, Sportall app screenshots, Olok.ing (/team, /team/[id], /game/[id]/position).

## One-line architecture
Clubs are *who you belong to*, Leagues are *how you compete week-to-week*, Tournaments are *what you compete FOR* — and league standings auto-feed tournament brackets (playoff feeder).

## The three sport-family models

**1. INDIVIDUAL FLEX LEAGUE** (Kotam model) — Tennis · Padel · Pickleball · Badminton, singles + doubles.
- Player joins a **division** (E / A / B / C / V; promote/relegate end of season).
- Players self-arrange match (chat → schedule → meet).
- **Per-sport scoring** via `sport_config` jsonb on the league.
- **Cross-division weighted scoring** (Kotam): beat someone above = doubled points; below = halved. Genius engagement mechanic.
- 4–6 month seasons → top of standings auto-feed a season **playoff Tournament** (Round of 64/32/16/QF/SF/F).

**2. TEAM LEAGUE** (Step 19 spec) — Futsal · Football · Basketball · Volleyball.
- Team registers, round-robin fixtures, fixtures scheduled as **sessions** (QR reuse).
- W/D/L standings, promotion/relegation.
- Per-sport scoring via same `sport_config`.

**3. POSITION-BASED PICKUP** (Olok model) — for clubs' own match days.
- Players pick a **position** (GK/DEF/MID/FWD; PG/SG/SF/PF/C) when joining a session.
- Auto-balance teams. Sits inside existing sessions engine; just adds `position_id` on `session_participants`.

## THE killer ILWIR insight: QR-verified match trust (USER LOCKED: MANDATORY)
**No QR, no points.** Both players MUST QR-check-in at the venue for a league/tournament match to count. Reuses existing session QR engine — zero new attendance code. Trust is mathematical, not honor-based; no fakes possible.

Flow: agree → schedule → BOTH scan QR (trust-locked) → winner reports score → opponent confirms in 48h (auto-confirm on timeout) → standings update. Disputes route to organizer with both submissions.

This is what differentiates ILWIR from Kotam (photo upload, trust honor), DeuceLeague (trust honor), Sportall (honor). It's also the most natural use of the QR engine that already exists.

## Per-sport `sport_config` registry
- Tennis/Padel/Pickleball: 2 sets + super-TB; Win=5 / SuperTB-loss=3 / ≥3-games-in-loss=1 (Kotam); NTRP 1.0–7.0.
- Badminton: 2/3 games to 21; A/B/C.
- Futsal/Football: goals + W/D/L; 3-1-0; Team Elo.
- Basketball: points + W/D/L; 2-1-0.
- Volleyball: sets won.
- Running/Cycling: time + distance / km; personal best.
Adding a sport = config change, not new code.

## Clubs redesign (Olok-style, after Leagues land)
Hero · tier-ring members · upcoming sessions · standings (if in a league) · trophies (tournaments won) · sponsors · **social links** (WhatsApp · Instagram · Facebook · Discord — add `club_social_links` table additive; whatsapp_groups already exists). Position registry per sport. Club reliability % from attendance_status. Featured Club Elite perk.

## Route structure (locked)
```
/clubs · /clubs/[slug] · /clubs/[slug]/manage · /clubs/new
/leagues · /leagues/[slug] · /leagues/[slug]/seasons/[id]
        · /leagues/[slug]/seasons/[id]/{standings,fixtures,playoffs,manage,register}
/tournaments · /tournaments/[id]/{register,manage,bracket}
/match/[id] · /match/[id]/confirm    ← single match page (flex leagues)
/u/[handle]/competitions             ← my leagues + tournaments + matches
```

## Build order (locked)
1. Finish Step 19 (Leagues — team model) when Lovable returns.
2. Extend Step 19/20 follow-up prompt with: flex-league individual model (Kotam divisions + weighted scoring + per-sport `sport_config` + winner-reports + 48h confirm + MANDATORY QR gate).
3. THEN Clubs redesign (Olok-style + social links + premium shell + position registry) — built on top of the proven league/tournament spine so club Competitions tab plugs in for free.

## Code of Conduct
Lift Kotam's full Code of Conduct (in `kotam league.txt`), ILWIR-flavor (Iman/Respect language). Auto-shown on first league entry; gates RESPECT pillar visibly into the UX. Stored as additive `league_terms` or `league_seasons.code_of_conduct_md`.

## Tier perks per surface (per feedback-tier-perk-proactive rule)
- **Free**: join/browse (core).
- **ILWIR+**: saved searches, branded match-card export, 24h early-access browse.
- **Pro**: 10% off entry, Top-of-Teams/Players placement, Coach tools, advanced standings/analytics, 3 clubs cap.
- **Elite**: 25% off entry, Priority slot (auto-confirm), Featured Team/Crest gold ring, unlimited clubs, custom theme, Barakah Fund line on every paid entry.

## See also
- [[ilwir-tier-forged-ascension]] — palette + AvatarTier component.
- [[feedback-tier-perk-proactive]] — proactive tier-perk wiring rule.
- [[ilwir-roadmap-state]] — current playbook position.
