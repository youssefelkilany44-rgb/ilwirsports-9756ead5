# Create Session — Full Architecture Rebuild

Rebuild `/sessions/new` into a single premium 5-step flow where every sport shares the same chassis and only the Step 3 module swaps. Football/Futsal logic stays as the gold standard and gets adapted (not removed).

## The 5 Universal Steps

```
1. Basics            sport · title · description · cover · region · host visibility
2. Format            player count · match format · team style · scoring · rounds
3. Sport Settings    ONLY this step varies per sport (modular renderer)
4. Community & Access  payment · visibility · skill · gender · recurrence · QR · approval · photographer · attendance
5. Review            cinematic glass summary + AI encouragement + Five Pillars
```

Venue moves up into Basics. All universal toggles (visibility, payment, QR, gender, skill, recurrence, approval, photographer, attendance) move out of sport panels into Step 4 — no duplicates anywhere.

## Sport Settings Engine (Step 3)

Extend `src/lib/sport-settings.ts` so each sport entry contains:

- `groups` (already exists) — chips/toggles schema
- `formatGroups` — Step 2 sport-specific format fields (player count range, match format, team style, scoring, rounds)
- `motionProfile` — `{ accent, glow, signature }` (football=speed glow, cycling=trails, badminton=shuttle streak, basketball=pulse, hiking=mist, tennis=impact flash, …)
- `atmosphereProfile` — backdrop tone
- `aiHelper` — smart defaults + suggestion text
- `hostTips` — beginner guidance strings
- `encouragement` — pillar quotes (already exists)

Football/Futsal additions (kept advanced): AI balancing, substitute management, prayer break, hydration reminder, fair-play tracking, team chemistry indicator. Each sport gets its full settings list from the request (badminton shuttle type, basketball shot clock, cycling hydration stops, hiking weather warnings, etc.).

## Visual System (shared by every sport)

One set of primitives so no sport feels "separate":

- `StepShell` — header, progress, sticky action bar
- `SettingsSection` — card style, padding, hairline border, glow
- `SettingPill` / `SettingToggle` / `SettingStepper` — uniform chip height + motion
- `SportAccent` — only accent color + icon + motion signature change per sport
- Reduced-motion aware via existing `useMotionPreference()`

Tokens already in `src/styles.css` (emerald, gold, depth shadows). No new colors — only per-sport accent mapping already in `SPORT_META.tone`.

## Premium Review (Step 5)

New `ReviewScene` component:
- Glass panel stack with emerald → gold gradient frame
- Animated sport icon using the sport's motionProfile
- Energy meter (capacity fill + intensity)
- AI-generated encouragement line (deterministic hash, no flicker)
- Five Pillars reminder strip
- Venue mini-map, player capacity preview, payment summary

## File Plan

New:
- `src/components/sessions/create/StepShell.tsx`
- `src/components/sessions/create/SettingsSection.tsx` (+ Pill/Toggle/Stepper primitives)
- `src/components/sessions/create/BasicsStep.tsx`
- `src/components/sessions/create/FormatStep.tsx`
- `src/components/sessions/create/SportSettingsStep.tsx` (wraps existing `SportSettingsPanel`)
- `src/components/sessions/create/CommunityStep.tsx`
- `src/components/sessions/create/ReviewStep.tsx`
- `src/components/sessions/create/SportAccent.tsx` (motion signatures)
- `src/lib/sport-motion.ts` (motion profile registry)

Edited:
- `src/lib/sport-settings.ts` — add `formatGroups`, `hostTips`; expand per-sport coverage to match the brief (basketball foul tracking, badminton rotation queue, hiking weather warning, etc.)
- `src/components/sessions/SportSettingsPanel.tsx` — strip duplicate universal controls if any remain; keep visual shell
- `src/routes/sessions.new.tsx` — replace the current mixed wizard body with the new 5-step orchestrator; keep all existing server-side wiring (`createSession`, sanitizers, QR validators, sport_settings persistence)
- `src/routes/sessions_.$sessionId.settings.tsx` — reuse the new `SportSettingsStep` so edit flow matches create flow

Untouched: server functions, DB schema, sport_settings jsonb column, validators, venue picker (already premium), Lovable Cloud wiring.

## Non-goals

- No DB migration (schema already supports `sport_settings` jsonb)
- No changes to venue search (already shipped)
- No changes to auth, payments, QR backend
- No new dependencies

## Risks & mitigations

- Big diff to `sessions.new.tsx` (1774 lines): break into the smaller step components above so the route file shrinks to an orchestrator.
- Sport accent motion must respect `useMotionPreference()` — every new animated surface goes through that hook.
- Football/Futsal advanced features stay in their existing schema entries; only additive groups are appended.
