# PRD — Membership (Free / Plus / Pro / Elite)

**Owning specs**: 016, 019, 021 (Scenarios B–E) | **Status**: partial — perks partly built, paid purchase blocked (plan IDs NULL)
**Code anchors**: `src/lib/membership-perks.ts` (RANK, perk→tier map, `UNBUILT_PERKS` lines 176–206, `isPerkUnbuilt` line 208), `src/routes/membership*.tsx`, `memberships.tsx`, `admin.memberships.tsx`

## 1. Goal

Honest tiered membership: every listed perk either works or says "Coming soon"; every paid button either works or says "unavailable".

## 2. Tiers

`free(0) < plus(1) < pro(2) < elite(3)`. Built boosts: `boost.24hMonthly` (Pro), `boost.7dMonthly` (Elite).
Unbuilt (must show "Coming soon"): leagues.coachTools, host.featured, host.spotlight7d, host.proTools, host.topOfSessions, host.topOfHome, clubs.featured, missions.membersOnly, voices.all, themes.custom, support.priority, vip.
Removed: Barakah Fund (2026-09-06) — must be absent.

## 3. Journeys / Scenarios (Phase D)

- **B Free**: sees upgrade paths, correct prices, no paid action succeeds without rail → honest unavailable state.
- **C Plus**: Plus perks active; Pro/Elite shown as upgrades.
- **D Pro**: BLOCKED (no QA Pro account) — report honestly.
- **E Perk truth**: every UNBUILT perk renders "Coming soon"; Barakah absent on every membership surface.

## 4. Requirements

- MB-1 Perk display derived from `membership-perks.ts` only; no hardcoded perk copy elsewhere.
- MB-2 NULL plan ID ⇒ fail closed (021 FR-032).
- MB-3 Tier change events appear in admin user journey (021 FR-018).

## 5. Metrics

Free→Plus conversion (post-LIVE); 0 perk claims that do not work; 0 Barakah mentions.

## 6. Open items

Plan IDs (owner), HitPay LIVE (owner), build order of unbuilt perks.
