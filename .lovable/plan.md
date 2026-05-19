## Goal

Rebuild `/profile` into ONE unified luxury athlete identity system. Same tokens, same radii, same glow, same spacing everywhere. Remove duplicates and confusing labels. Connect every section to real activity with realtime sync.

## Global design system (locked, used by every section)

Centralize tokens in `src/styles.css` so every card on the page renders identically:

```text
--profile-radius:      28px   (cards) / 16px (chips)
--profile-border:      1px solid color-mix(in oklab, var(--gold) 22%, transparent)
--profile-bg:          linear-gradient(160deg, oklch(0.12 .02 160 / .85), oklch(0.07 .005 160 / .85))
--profile-glow-gold:   0 14px 30px -14px oklch(.86 .08 84 / .35)
--profile-glow-emerald:0 14px 30px -14px oklch(.78 .17 156 / .35)
--profile-pad:         20px
--profile-gap:         20px (between sections), 12px (inside)
Type: display BLACK uppercase tracking-[0.22em] for section labels,
      mono [10px] tracking-[0.28em] for meta, pearl for primary, mist for secondary.
Accent rule: gold = identity/prestige, emerald = activity/progression. No purple, no red.
```

A new wrapper `<ProfileSection title eyebrow icon>` (in `src/components/profile/ProfileSection.tsx`) standardizes border / background / padding / header. Every existing section is migrated to it so there is exactly ONE card style.

## Header (one settings icon only)

`src/routes/_tabs.profile.tsx` header rewritten to:

```text
[ILWIR logo] [username · ✓ verified · Lv N]      [🔔]  [☪ Barakah]  [⚙ Settings]
```

- Logo + username/level on left, three icon-buttons on right.
- The Settings button INSIDE the hero card is removed (line ~294-300 in current file).
- Bell links to `/notifications`, Barakah to `/deen`, Settings to `/settings`.
- Notification dot wired to existing `useRealtimeNotifications` unread count.

## Hero card (merged identity + progression + KPIs)

One card replacing both the current "Identity Hero" and the separate "Player Card luxury" + ring grid. Layout:

```text
┌─ Hero (gold conic frame, emerald aura) ─────────────────┐
│  AVATAR   Display name  ✓                                │
│  Lv 12    @username · ILWIR-A3F9K                        │
│  ▸ Rank: Silver Striker      LIVE · UPCOMING · —         │
│                                                          │
│  Motivational subtitle (AI taglines, 1 line)             │
│                                                          │
│  XP  ████████████░░░░  340 / 600    "60 XP to Lv 13"     │
│                                                          │
│  ┌──── Streak ────┬──── Wins ────┬── Consistency ──┐    │
│  │  🔥 7 days     │  🏆 12 MVPs  │  📈 84%          │    │
│  └────────────────┴──────────────┴──────────────────┘    │
└──────────────────────────────────────────────────────────┘
```

- Removes the separate `<PlayerCard>` rectangle (the "luxury card" with logo watermark + "IDLE" label).
- Live status pill: only show when state ≠ idle ("LIVE NOW" emerald pulse, "TODAY" gold). When idle → omit entirely.
- Floating subtle vertical bob (`y: [0,-3,0]`, 6s) + metallic shine sweep across XP bar (already exists, kept).
- ILWIR ID rendered as small mono tag next to username, copy-on-tap.

## Player card cleanup (`src/components/profile/PlayerCard.tsx`)

Since the hero now carries identity, the old PlayerCard is REPLACED by a slimmer "Athlete tier badge strip" that lives ONLY where it adds value (top of Stats section). It shows: rank title · tier crest · top sport · position. Removes: floating logo watermark, "IDLE" pill, misaligned right column.

## Stats system (radar + 6 bars, with tooltips)

One unified card:

```text
STAT RADAR                      tap a stat for details
   [hex radar SVG, 6 axes]
ATT ████████░░ 78   PAC ███████░░░ 65
STA █████████░ 82   ENG ██████░░░░ 60
DIS ████████░░ 74   IMM ███████░░░ 68
```

- Each bar is a `<button>` opening the existing `StatInfoSheet` with `tip` + `how` from `getAthleteStats`.
- Add a small `(i)` icon next to the label for affordance.
- Strings unified: ATT=Attack, PAC=Pace, STA=Stamina, ENG=Engagement, DIS=Discipline, IMM=Impact. Tooltip copy already returned by server fn — extend `tip` to include 1 line "How to improve" derived from the same reasons table.
- Color logic: bar fill = emerald→gold gradient based on value (<40 mist, 40–70 emerald, 70+ gold). Consistent across radar dots.

## AI Insights (shorter, sportier)

In `src/lib/player-insights.functions.ts`, tighten the prompt:

```text
You are an elite athletics coach. In ≤ 35 words total, write:
- 1 archetype line (e.g. "Tempo Setter")
- 1 strength line referencing the user's top 2 stats
- 1 actionable next-step line
Tone: confident, warm, sporty. No emojis. No fluff.
```

Render as 3 stacked one-liners in the hero card subtitle area (replacing PersonalMotivation here; PersonalMotivation moves down to the Weekly Momentum section to avoid duplication).

## Unified Achievements (ONE section, no duplicates)

- Delete the `<MvpHistorySection>` achievement grid (it duplicates badges).
- Keep `<AchievementBadges>` as the single source, upgraded:
  - Locked: greyscale icon + progress ring (have/need)
  - Unlocked: tier color (bronze/silver/gold) + subtle glow
  - Tap → modal sheet (reuse `StatInfoSheet` pattern) showing: title, "How to unlock", XP reward, current progress
- Reward XP per tier added to `AthleteAchievement` in `src/lib/athlete-stats.functions.ts` (bronze 25, silver 75, gold 200 — no DB change, derived).

## Heatmap & Progression chart

- Move into ONE "Activity" section card (heatmap above, chart below, shared header).
- Standardize axis labels (week labels become short `Mon W23` style; days become S M T W T F S).
- Glow color = emerald to match Activity accent.

## Community Builder

Simplify `src/components/profile/...` (current builder section is inline in route): three rows only — Referrals count, Share Streak, Latest link with single "Copy" button. Remove the breakdown chart from this section; surface it inside the Activity section if needed.

## Weekly Momentum

Single card containing:
- AI plan (sport + deen missions, checkable)
- Weekly progress bar (done/total)
- PersonalMotivation strip
Drop the duplicate "AI plan card" rendered separately.

## XP Activity feed

- Group by day (`Today`, `Yesterday`, `Mon Dec 9`).
- Each row: icon · label · `+N XP` (gold) · time-ago.
- Animated count-up on new realtime XP (reuse `<XpFlyUpLayer>`).
- Filter chips kept (All / Attendance / Hosting / MVP / Prayer / Plan).

## Companion section

Trim `<ReminderCompanionCard>` props/layout: one toggle row (Reminders on/off) + one inline time + timezone chip. Remove redundant copy.

## Bottom links (Rewards / Match history / Gallery / Membership)

Replace ad-hoc list with the standard `<ProfileSection>` containing four uniform rows: icon · title · subtitle · chevron, same hover/active state as the rest of the page.

## Realtime wiring (already partly in place — extend)

Existing channel subscribes to `xp_events` + `session_participants`. Extend to invalidate:
- `community-builder-*` keys
- `ai-plan`, `plan-completions`
- `mvp-history`
- Notifications unread

No DB migrations required — all signals already exist.

## Section order (final)

```text
1. Header (logo · name · 🔔 · ☪ · ⚙)
2. Hero card (avatar · ID · level · rank · live · XP bar · streak/wins/consistency)
3. AI Insights (3 one-liners, inside hero subtitle slot)
4. Stats (radar + 6 tappable bars + tier strip)
5. Achievements (unified grid, tap = modal)
6. Activity (heatmap + XP chart, one card)
7. Weekly Momentum (AI plan + progress + motivation)
8. XP Activity feed (grouped, filterable)
9. Community Builder (referrals · streak · copy link)
10. Companion (reminders · time · timezone)
11. Quick links (Rewards · History · Gallery · Membership)
12. Sign out
```

## Files changed

```text
src/styles.css                                 (+ profile tokens)
src/components/profile/ProfileSection.tsx      (new — shared wrapper)
src/components/profile/HeroIdentityCard.tsx    (new — merged hero)
src/components/profile/StatsPanel.tsx          (new — radar + tappable bars)
src/components/profile/AchievementBadges.tsx   (upgrade: modal + XP reward + progress)
src/components/profile/StatInfoSheet.tsx       (reused for achievements modal)
src/components/profile/PlayerCard.tsx          (slimmed to tier strip OR removed)
src/components/profile/ReminderCompanionCard.tsx (trim layout)
src/lib/athlete-stats.functions.ts             (+ xpReward per achievement, + howToImprove per stat)
src/lib/player-insights.functions.ts           (prompt tightened to ≤35 words / 3 lines)
src/routes/_tabs.profile.tsx                   (full restructure to section order above)
```

No DB migrations. No backend schema changes. No new dependencies.

## Out of scope

- Onboarding, chat, clubs, sessions tabs
- New stat formulas (existing ATT/PAC/STA/ENG/DIS/IMM math kept)
- Auth, payments, notifications backend
