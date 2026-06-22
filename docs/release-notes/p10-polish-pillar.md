# Polish Pillar (P10) — Release Notes

Build: `p10-polish-pillar-part7-audit`

## What changed

### Part 1 — Data wiring
- `/clubs` placeholders ("League Div —", "Reliability —%") now resolve to real
  `club_rankings.current_division` and attendance-reliability values; fall back
  to "No league yet" / "New club" instead of "—".
- Tournament champion + League season-end one-shot `ChampionCelebration`
  (`src/components/celebrate/ChampionCelebration.tsx`), idempotent per user.
- Notification-event copy hardened in `src/lib/notification-events.ts`.

### Part 2 — Universal PlayerChip
- New `src/components/identity/PlayerChip.tsx` with `sm | md | lg` sizes and
  `card | inline | hero` variants, built on `AvatarTier` + `VerifiedTick`.
- Migrated row/card surfaces: `ClubXpStandings`, tournaments `LeaderboardList`,
  `HonoursPodium`.

### Part 3 — Club polish
- Club console parity, club hero, club-organized league/tournament create
  buttons gated to owners, new notification kinds wired into the bell.

### Part 4 — Tournament premium pass
- Responsive `Bracket.tsx` (mobile stacks per round with auto "Final" labelling;
  desktop side-by-side with horizontal scroll).
- One-shot `TournamentOnboardingSheet` gated by
  `localStorage:ilwir:onboarding:tournament:v1`.

### Part 5 — League premium pass
- League hero (gold eyebrow, display title, sport/city/status pills, dual
  emerald + gold halos).
- New `HonoursPodium.tsx` — 2-1-3 podium reading `league_standings` +
  `league_teams` + captain profile, rendered via `PlayerChip`.

### Part 6 — Empty + loading primitives
- Reused `EmptyState`, `Skeleton`, static `Shimmer` already in
  `src/components/ui/`. No new ambient animation introduced.

### Part 7 — Motion audit
- No code change required. `AvatarTier` already carries the owner-approved
  bounded tier-ring sheen/spin with `prefers-reduced-motion` fallback.
- Placeholder-string sweep: 0 leaks of "S1" / "Paid Proof" / lone "A" on
  user-facing surfaces.

## Motion policy

Unchanged. ILWIR remains static-premium: no ambient/looping animations except
the documented AvatarTier tier-ring exception (sheen/spin, reduced-motion
gated).

## Rollback

Each part edited a small, named file set (see chat summary). Revert per part by
restoring the listed files; `public/version.json` carries the build tag.
