# ILWIR Unified Premium Design System

Goal: every screen feels visually connected and emotionally satisfying, with each tab keeping its own personality. Sporty & energetic motion baseline. Admin gets the same tokens but a calmer, denser variant.

## 1. Foundations — design tokens (`src/styles.css`)

Add a single source of truth so every component pulls from the same scales.

- **Motion tokens**: `--ease-spring`, `--ease-out-quart`, `--dur-fast` (140ms), `--dur-base` (220ms), `--dur-slow` (420ms), `--dur-cinematic` (700ms).
- **Glow scale**: `--glow-sm/md/lg/xl` (emerald + gold variants) used by buttons, cards, active tabs, modals.
- **Shadow scale**: `--shadow-1` (rest), `--shadow-2` (hover), `--shadow-3` (lifted/active), `--shadow-4` (modal/finale).
- **Surface scale**: `--surface-1` (onyx), `--surface-2` (obsidian), `--surface-3` (graphite), `--surface-glass`, `--surface-elevated`.
- **Border treatments**: `--hairline`, `--hairline-strong`, `--border-active-emerald`, `--border-active-gold`.
- **Radii**: standardize to `--radius-card` (1.25rem), `--radius-pill`, `--radius-sheet`.
- **Typography hierarchy**: `--text-display`, `--text-h1/h2/h3`, `--text-body`, `--text-meta`, `--text-overline` (with letter-spacing presets — overlines stay 0.2em uppercase).
- **Spacing rhythm**: lock card padding to `p-4`/`p-5`/`p-6` only; section gaps to `space-y-5`/`space-y-7`.
- **Tab accent map** (one accent per tab, used for active states & section motifs):
  - Home → emerald-glow + gold sparks
  - Sessions → emerald-core (energy)
  - Clubs → gold (brotherhood)
  - Deen → gold-soft (calm)
  - Store → pearl + emerald
  - Profile → emerald-deep
  - Onboarding → emerald + gold finale
  - Admin → graphite + cool emerald (no glow)

## 2. Shared interaction primitives (`src/components/ui/ilwir/`)

New thin wrappers over existing shadcn primitives so every tab uses the same building blocks.

- `PremiumButton` — variants `primary` (emerald gradient + glow), `gold` (CTA, breathing pulse), `ghost`, `danger`. Built-in framer-motion tap (`scale: 0.97`), shine sweep on primary, focus ring on `--ring`.
- `PremiumCard` — base card with `--shadow-1`, hover lifts to `--shadow-2`, optional `tone` prop (`emerald | gold | neutral`) controls accent border + glow.
- `PremiumTab` / `Segmented` — pill segmented control with sliding active indicator (shared layoutId).
- `PremiumIconButton` — 36/40/44 sizes, consistent ring + tap feedback.
- `PremiumInput` / `PremiumSelect` — focus emerald hairline, label float, subtle inner gradient.
- `PremiumModal` / `PremiumSheet` — shared backdrop blur, spring entry, gold underline on header.
- `SectionHeader` (refresh existing) — overline + display title + accent rule.
- `Sparkline` / `StatChip` — reusable telemetry chips.
- `MotionPresets` (`src/lib/motion.ts`) — exported variants: `fadeUp`, `pop`, `spring`, `cardEnter`, `staggerChildren`, `cinematic`. All other files import from here — no per-file timings.

## 3. Global chrome refresh

- **TopBar**: animated logo glyph (subtle breathing emerald), Barakah toggle uses `PremiumButton gold` variant, notification dot pulses with shared `pulse-ring`.
- **BottomNav**: shared `layoutId` underline that slides between tabs, active icon gets a soft glow tinted by the tab's accent (so the nav itself reinforces tab personality), spring tap feedback, prefetch unchanged.
- **PageTransition**: single shared transition (fade + 8px rise, spring) wrapping `<Outlet />` so route changes feel cohesive.

## 4. Per-tab personality pass

Each tab keeps shared primitives but gets a signature hero motif and one custom interaction.

- **Home (`_tabs.index.tsx`)** — emerald aurora hero, "Live Near You" upgrade with shared `pulse-ring`, horizontal scrollers use snap + edge fade.
- **Sessions (`_tabs.sessions.tsx`)** — energetic: capacity bars animate fill on mount, filter chips use segmented pill, "Quick join" CTA = `PremiumButton primary` with shine.
- **Clubs (`_tabs.clubs.tsx`)** — brotherhood: gold crest ring on hover, banner parallax tilt on tap, member-count chip uses gold accent.
- **Deen (`_tabs.deen.tsx`)** — calm motif: subtle gold particle drift behind hero, prayer cards use `--ease-out-quart` slow transitions, Arabic typography preserved, dua sheet uses `PremiumSheet`.
- **Store (`_tabs.store.tsx`)** — apparel feel: ProductCard hover does a soft fabric-shimmer sweep, price chip emerald, CTA pill gold.
- **Profile (`_tabs.profile.tsx`)** — emerald-deep header gradient, stat tiles use `StatChip`, settings rows use shared list item with chevron tap feedback.
- **Onboarding (`onboarding.tsx`)** — already premium; align step transitions, progress bar, and earlier-step cards to the new tokens so the finale doesn't feel like a different app. Reuse `FinaleAtmosphere` particle system as the shared `BarakahBackdrop` upgrade.

## 5. Modals, inputs, selectors everywhere

Sweep these files to use the new primitives (one PR-sized batch per area):
- Sheets/modals: `DuaSheet`, `DuaBeforeLeavingModal`, `ShareSheet`, `AttachmentMenu`, `GalleryLightbox`.
- Inputs across `login.tsx`, `forgot-password.tsx`, `reset-password.tsx`, `sessions.new.tsx`, `clubs.new.tsx`, `checkout.tsx`, `cart.tsx`.
- Selectors/segmented: `_tabs.sessions.tsx` filters, `tournaments.*` tabs, `gallery.tsx` album switcher.

## 6. Admin — lighter variant

- New CSS scope `.admin-shell` overrides motion to `--dur-fast`, disables breathing glows and particles, keeps shared tokens for color/typography.
- `AdminCard`, `AdminTable` reuse `PremiumCard` with `tone="neutral"` and tighter padding.
- Bottom nav hidden under `/admin/*` (already partially the case); top bar gets a "ADMIN" overline chip.
- No CTA pulses, no shine sweeps — feedback is limited to 120ms scale + border color change.

## 7. Sweep plan (execution order in one build pass)

1. Tokens + motion presets + `ilwir/` primitives (no visual regression yet — pure additions).
2. Refactor TopBar, BottomNav, AppShell, PageTransition to use them.
3. Onboarding — port to shared tokens and primitives (keeps current finale intent).
4. Home → Sessions → Clubs → Deen → Store → Profile (one tab per commit-sized chunk).
5. Modals/inputs sweep across remaining routes.
6. Admin lighter variant.
7. Visual QA at 390×844 (current preview), then 768 and 1280.

## Technical notes

- All animations go through `framer-motion` using variants from `src/lib/motion.ts`. Respect `prefers-reduced-motion` in the preset itself so individual files don't repeat the check.
- Color usage stays via semantic tokens — no raw oklch/hex in components.
- `BarakahBackdrop` becomes the canonical ambient layer; `FinaleAtmosphere` collapses into a `<BarakahBackdrop intensity="finale" />` prop.
- Keep all data fetching, server functions, RLS, and route structure unchanged — this is a presentation-layer pass.
- No new dependencies expected; framer-motion is already in use.

## Out of scope

- Backend, auth, RLS, server functions.
- New features or content.
- Light mode (project is dark-only by design).

Deliverable after approval: a single implementation pass following the order in section 7, with visual QA notes per tab.
