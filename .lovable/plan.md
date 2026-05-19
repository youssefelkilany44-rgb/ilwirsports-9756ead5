# Luxury Athlete Identity Upgrade

Scope: upgrade the existing `/profile` (route `_tabs.profile.tsx`) and `PlayerCard.tsx` into a cohesive luxury identity system. No new tables — wire to existing data (`xp_events`, `session_participants`, `user_sport_prefs`, `profiles`). Keep the existing obsidian + gold + neon-green palette already in `styles.css`.

## 1. ILWIR Sports logo asset
- Copy `user-uploads://ILWIR_SPORTS_Logo_120x120.png` → `src/assets/ilwir-sports-logo.png`.
- Use in:
  - Profile page header (top-left, next to "Identity" title), with subtle gold glow.
  - PlayerCard top-right corner as a holographic watermark (low opacity + drop-shadow).
  - Achievement badges as the brand seal.

## 2. New server function: `getAthleteStats` (`src/lib/athlete-stats.functions.ts`)
Returns the six core stats + supporting data, derived from real signals. No fake numbers.

Stats (0–99 scale, clamped):
- **ATT — Attack**: count of `xp_events.reason in ('mvp','session_hosted')` × weight + recent attended sessions where user was active.
- **PAC — Pace**: 30-day session frequency (sessions / 30 normalized).
- **STA — Stamina**: attendance consistency over 60 days (attended / joined ratio × volume).
- **ENG — Engagement**: prayer logs + plan completions + share activity counts.
- **DIS — Discipline**: streak length + no-show penalty (joined-not-attended lowers score).
- **IMM — Impact/Mindset**: MVP count + hosting count + referrals.

Also returns:
- `streak` (current + best)
- `wins` (MVP count)
- `consistency` (% attended of joined, last 60 days)
- `heatmap` (last 12 weeks × 7 days, session counts)
- `progression` (last 8 weeks XP totals)
- `explanations` (per-stat short calc breakdown for tooltip)

Realtime: subscribe in the component to `xp_events` and `session_participants` filtered by `user_id`; on insert/update, invalidate `["athlete-stats", userId]`.

## 3. PlayerCard upgrade (`src/components/profile/PlayerCard.tsx`)
- Replace synthetic `useMemo` stats with `getAthleteStats` data.
- Metallic gold frame with conic gradient (already exists, refine), animated **shine sweep** every 5s, floating glow pulse.
- Add ILWIR logo watermark, **verified badge** (when `profile.verified` or referrals ≥ N), **ILWIR ID** (short `#XXXX` derived from user id).
- **Live status dot** (green pulse if active session today, gold if upcoming, mist otherwise).
- Each stat tile is tappable → opens **StatInfoSheet** (radix Drawer/Sheet) showing:
  - What it measures
  - How it's calculated (from `explanations`)
  - Recent progression sparkline
- Spring transitions on bar fills (framer-motion `spring`).

## 4. New components (`src/components/profile/`)
- `AthleteRadar.tsx` — SVG radar chart (6 axes for ATT/PAC/STA/ENG/DIS/IMM), animated polygon draw.
- `StatInfoSheet.tsx` — bottom sheet with stat explanation + tip text.
- `SessionHeatmap.tsx` — 12×7 grid, emerald intensity scale.
- `ProgressionChart.tsx` — minimal area chart of last 8 weeks XP.
- `LevelUpToast.tsx` — fires once when level increases (compare cached vs new), cinematic gold burst.
- `AchievementBadges.tsx` — pulls from `xp_events` aggregates (First MVP, 7-day streak, 10 sessions, First host, etc.) — purely derived, no schema changes.

## 5. Profile route changes (`src/routes/_tabs.profile.tsx`)
- Header: ILWIR logo + "ATHLETE IDENTITY" title in display font.
- Order: Logo header → PlayerCard (with watermark, verified, live, ID) → AthleteRadar → Stats grid (in card) → Streak/Wins/Consistency triple-stat strip → AchievementBadges → SessionHeatmap → ProgressionChart → AI Insights (existing) → existing sections below.
- Realtime subscription wired once at page level; invalidates `athlete-stats` and `identity` query keys.

## 6. AI insights tone (`src/lib/player-insights.functions.ts`)
- Tighten prompt: encouraging, sporty, professional; reference real stat strengths (pass top-2 stat labels into the prompt).
- Keep fallback intact.

## 7. Out of scope
- No DB migrations (all derived from existing tables).
- No changes to onboarding, chat, club, sessions.
- No redesign of other tabs.

## Technical details
- Realtime via `supabase.channel('athlete-' + userId).on('postgres_changes', {event:'*', schema:'public', table:'xp_events', filter:`user_id=eq.${userId}`}, ...)`.
- Stat normalization helpers kept inside `athlete-stats.functions.ts`.
- Tooltips on desktop hover via `@/components/ui/tooltip`; on mobile tap opens Sheet.
- All animations use framer-motion springs `{stiffness: 180, damping: 22}`; respect `useReducedMotion`.
- Use existing tokens (`--gold`, `--emerald-glow`, `--emerald-core`, `--onyx`, `--pearl`, `--mist`).

After approval I'll implement in this order: logo asset → `athlete-stats.functions.ts` → small components → PlayerCard rewrite → profile page wiring → realtime → AI prompt tweak.
