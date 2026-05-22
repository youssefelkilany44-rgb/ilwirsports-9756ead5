
# Phase 8 — Profile Ecosystem Completion

Goal: connect everything that already exists (EliteIdentityCard, QuickSheet, /u/$handle, AthleteRadar, Heatmap, Progression, Achievements, social graph, presence) into one coherent, luxury, social-flex experience — without breaking the static-premium motion policy.

## What's already shipped (keep as-is)
- `EliteIdentityCard` (sheet + full variants, metallic gradients, one-shot shimmer)
- `PlayerAvatar` everywhere (presence dot, click → QuickSheet)
- `PlayerQuickSheet` (identity card, sports, clubs, mutual ground, friend/follow actions)
- `/u/$handle` premium public page
- `getAthleteStats` (ATT/PAC/STA/ENG/DIS/IMM + heatmap + progression + achievements)
- Friend / follow / presence / mutual-context infra
- AI insights, MVP history, achievement badges, session heatmap, progression chart

## What's missing → this phase delivers

### 1. QuickSheet: from preview → mini-reputation card
Enrich `PlayerQuickSheet` with the missing reputation signals the brief asks for:
- Add a compact **AthleteRadar mini** (small, 140px) sourced from `getAthleteStats` — lazy-loaded only when sheet opens (separate query, doesn't block initial render).
- Add **streak + level + dynamic sports title** chips below the identity card (computed from stats).
- Add a **"How this grows" affordance**: tapping any stat in the radar opens `StatInfoSheet` stacked above QuickSheet.
- Add **Recent activity line** ("Joined 3 sessions this week", "Hosted last Friday") from existing data.

### 2. Wire the real actions (today they're disabled / "Coming soon")
- **Message** button → navigates to existing DM route (`/sessions_/$sessionId/dm/$participantUserId` pattern doesn't fit 1:1; use the existing chats DM entry — find or create `dm.functions.ts` ensureDirectThread, then route to `/chats` filtered to that thread). Read `_tabs.chats.tsx` to confirm shape before wiring.
- **Share Card** / **Download Card** / **Story Export**: new component `ProfileCardExport.tsx` that uses `html-to-image` (or canvas via existing OG endpoint `/api/public/og/user/$handle`) — reuse the OG image URL for one-tap share via `navigator.share`, fallback to download.
- **Challenge to future session**: light CTA in QuickSheet that opens session picker (defer if complex — ship as `/sessions/new?invite=<userId>` deeplink only).

### 3. /u/$handle: full reputation layout
The route currently shows identity + extras but doesn't wire the athlete-stats engine. Add:
- **AthleteRadar (full)** with tap-to-explain via `StatInfoSheet`.
- **SessionHeatmap** (12-week).
- **ProgressionChart** (last 8 weeks XP).
- **AchievementBadges** grid.
- **AI Insights strip** (3 dynamic lines derived from stats: hosting consistency, attendance vs peers, time-of-day pattern). Pure derived text, no LLM call.
- **Dynamic sports title** ("Court Architect", "Night Runner", …) derived from sport + stat pattern.
- **Share / Export** buttons in the hero (own profile only).

### 4. Profile photo quality fix
The brief calls out host photos rendering poorly. Audit avatar render width in: session room header, chat headers, attendee rows, search results, notifications. Ensure every `PlayerAvatar` / `SmartImage` passes a `width` ≥ the rendered CSS size × 2 and uses `quality={70-80}`. Add a single `RES` const map (sm=32, md=48, lg=72, xl=112) to enforce consistency, and replace ad-hoc sizes.

### 5. Presence dot polish
- Already on `PlayerAvatar`. Add a softer "active today" gold variant (currently only emerald "online now"). Threshold props already exist — extend to render gold dot for 5m–24h window.
- Apply `lastSeenAt` plumbing in: chat headers, attendee rows, search rows (today most don't pass it). Use existing `getPresenceBatch` in lists.

### 6. Stat-growth guidance (everywhere)
`StatInfoSheet` already exists with `how` / `tip` copy. Wire it from both:
- /u/$handle radar (already implied)
- QuickSheet mini-radar
- `_tabs.profile.tsx` (own profile)

### 7. Achievement copy refresh
Extend `achievements` list in `athlete-stats.functions.ts` with the brand-aligned titles requested: Iron Attendance, Host Debut, Community Builder, Reliable Player, Ramadan Warrior, Night Runner, Weekend Captain, Squad Leader, Silent Assassin, Brotherhood Builder. Derive unlock criteria from existing signals (xp_events reasons, time-of-day, day-of-week, referrals, hosted count). No schema change.

## Files

**New**
- `src/components/identity/ProfileCardExport.tsx` — share / download / story export buttons; uses OG endpoint URL + `navigator.share`.
- `src/components/identity/QuickSheetRadarMini.tsx` — small radar for QuickSheet (lazy `useQuery` for `getAthleteStats`).
- `src/components/identity/SportsTitle.tsx` — pure helper that derives dynamic title from sport + stats.
- `src/lib/dm-thread.functions.ts` — `ensureDirectThread(userId)` → returns thread id for routing (only if no existing helper found during exploration).

**Edited**
- `src/components/identity/PlayerQuickSheet.tsx` — mini-radar, streak/title chips, wire Message + Share, recent activity line, stat-tap → StatInfoSheet.
- `src/components/identity/EliteIdentityCard.tsx` — add gold "active today" presence dot variant; small CSS-only touch shimmer on press (no infinite loop).
- `src/components/identity/PlayerAvatar.tsx` — gold "active today" tier in presence dot.
- `src/routes/u.$handle.tsx` — inject AthleteRadar / Heatmap / Progression / Achievements / AI insights / SportsTitle / Share buttons (own profile only).
- `src/lib/athlete-stats.functions.ts` — extended achievements list + time-of-day signals.
- A handful of list components to pass `lastSeenAt` and consistent avatar widths: `src/components/sessions/SessionAccessRequestsSection.tsx`, `src/components/sessions/SessionInvitesSection.tsx`, `src/components/tournaments/LeaderboardList.tsx`, chat/attendee rows in `_tabs.chats.tsx` and `sessions.$sessionId.tsx`.

## Non-goals (explicitly out of scope)
- No new tables / migrations (everything derives from existing signals).
- No infinite animations or particle systems (motion policy enforced).
- No LLM calls — AI insights are derived rules, not generated.
- No realtime presence subscription beyond existing heartbeat.

## Risk + verification
- DM wiring depends on the actual chats DM contract — explore `_tabs.chats.tsx` + any `dm.functions.ts` before implementing; fall back to a `/chats?with=<userId>` deeplink if the existing DM flow doesn't expose a 1:1 helper.
- Share export: prefer reusing the existing `/api/public/og/user/$handle.ts` so the shared image matches preview exactly (no client-side canvas fragility).
- After implementation: verify QuickSheet open is still <200ms (radar mini must NOT block first paint — wrap in Suspense with skeleton), and /u/$handle hero doesn't shift layout when stats arrive (reserve heights).
