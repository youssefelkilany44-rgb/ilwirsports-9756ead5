# Spec 028 — "Forged Ascension" luxury design system

Athletic luxury: obsidian calm, emerald life, gold earned. Premium = restraint + precision + motion that confirms, never decorates.

## 0. Reuse first
Before adding tokens run `rg -n "0B0E14|--ilwir|emerald|obsidian" src` and reuse what exists. Add missing tokens to the existing token file only (single source). Never fork a second theme.

## 1. Tokens
| Token | Value | Use |
|---|---|---|
| obsidian | `#0B0E14` | app background |
| surface-1 / surface-2 | `#11151D` / `#161B25` | cards / raised |
| hairline | `rgba(255,255,255,0.08)` | 1 px borders |
| text / muted | `#F5F7FA` / `#9AA4B2` | body / secondary |
| emerald | `#10B981` | success, live, primary CTA |
| gold / gold-deep | `#F59E0B` / `#D97706` | Honours, premium tiers, sandbox amber |
| danger | `#EF4444` | errors, destructive |
Radius 12 (cards) / 999 (chips). Shadow `0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.35)`. Money, scores, timers use `font-variant-numeric: tabular-nums`. Contrast ≥ 4.5:1 for text.

## 2. Layout
375 px first · 16 px gutters · 8 pt grid · 44 px minimum targets · sticky bottom CTA with `padding-bottom: env(safe-area-inset-bottom)` · no overflow at 320 px · skeletons match the final geometry (no CLS) · images carry width/height or aspect-ratio.

## 3. Motion catalogue
Durations 120 / 200 / 320 ms. Easing `cubic-bezier(0.2,0.8,0.2,1)`. Animate only transform and opacity (60 fps).
| Name | Spec | Where |
|---|---|---|
| press | scale 0.97, 120 ms | every button and tile |
| lift | translateY(-2px) + shadow, 200 ms, pointer devices only | product cards |
| success-check | stroke draw 320 ms, hold 600 ms | AsyncButton success |
| error-shake | translateX ±4 px twice, 200 ms, plus inline message | AsyncButton error |
| live-pulse | dot opacity 1→0.4, 2 s loop | telemetry badge, LIVE chips |
| row-flash | emerald 8 % background fading out over 1.2 s | new order or payment row |
| number-tick | old value slides up and out, new one in, 200 ms | scores, counters, GMV |
| drawer | slide in from the right (cart) or bottom (team sheet), 320 ms, backdrop fade 200 ms | CartDrawer, TeamSheetDrawer |
| gold-sheen | one diagonal sheen pass per view, 900 ms | Elite/Pro badges, Pillar card |
| meter-fill | width transition 320 ms | free-shipping meter |
| shimmer | skeleton gradient, 1.4 s | loading states |
Reduced motion (`prefers-reduced-motion: reduce`): replace everything with an opacity change ≤ 120 ms, no loops, no shake (the inline message stays), no sheen.

## 4. Component states (every interactive component needs all of them)
Idle · hover (pointer only) · focus-visible (2 px emerald ring, 2 px offset) · pressed · pending (spinner + `aria-busy`, disabled) · success · error (message + retry) · disabled (with a reason tooltip or helper text) · empty (illustration-free icon, one line, one CTA) · offline ("Reconnecting…" amber chip).

## 5. Signature surfaces
- **Telemetry header**: pulsing badge, amber for `[ ACTIVE: SANDBOX ]`, emerald for `[ ACTIVE: LIVE (REAL MONEY) ]`, tabular counters, "updated 3 s ago".
- **Rail tile**: emerald "Ready", amber "Enabled · Not configured", muted "Off".
- **Pillar Guarantee card**: obsidian card with a gold hairline and one gold-sheen pass. Text "100% Halal Manufacturing · Tested by High-Performance Athletes · Deen First" (only when D5 flag is set).
- **Arena**: giant `ArenaDigits` `clamp(64px, min(20vw, 34vh), 440px)`, bottom 56 px control bar [+1 Goal] [Pause] [-1].

## 6. Voice and five pillars
Tagline "No Ego. Just ILWIR." Pillars: Iman · Leadership · Workrate · Ikhlas · Respect. Copy is short, confident, humble, never hype or fear. Say "Honours" (never Kotam), "clubs" (never communities), "features" (never perks), and show `display_name` (never email). Never regenerate Arabic, logos, faces or product geometry; use existing assets.

## 7. Acceptance per UI task
Screenshot or recorded description at 375 px and 768 px, keyboard path works, reduced-motion path checked, zero console errors, no layout shift on load.
