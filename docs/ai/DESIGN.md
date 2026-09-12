# ILWIR SPORTS — CANONICAL DESIGN SYSTEM (DESIGN.md)
*Version: 2026-09-12 · Luxury Athletic · Matte Black · Emerald · Gold*

## 1. Brand Truth & Philosophy
* **Identity**: Premium Muslim performance sports community platform (Padel, Football, Tennis, Running, Martial Arts, Badminton, Golf, Basketball).
* **Tagline**: `NO EGO. JUST ILWIR.`
* **Core Pillars**:
  * **IMAN**: Faith, intentionality, and moral groundedness.
  * **LEADERSHIP**: Serving others, taking responsibility, setting standards.
  * **WORKRATE**: Relentless discipline, excellence in practice.
  * **IKHLAS**: Sincerity of action, pure intent.
  * **RESPECT**: Brotherhood, modesty, sportsmanship, and chivalry.
* **Atmosphere**: AMOLED depth, matte black obsidian surfaces, restrained emerald energy glow, brushed gold prestige accents. Not a generic SaaS dashboard; an elite sports club lounge.

---

## 2. Color Tokens (OKLCH Native)
All colors use OKLCH color space for perceptually uniform gradients and high-dynamic-range depth:

* **Backgrounds & Surfaces**:
  * `--color-obsidian`: `oklch(0.12 0.01 250)` — Root canvas and deepest background.
  * `--color-onyx`: `oklch(0.16 0.015 250)` — Primary card, surface, and container background.
  * `--color-graphite`: `oklch(0.22 0.02 250)` — Elevated cards, dropdowns, sheets, borders.
* **Emerald Energy (Action & Vitality)**:
  * `--color-emerald-core`: `oklch(0.68 0.22 152)` — Primary brand accent, primary buttons, active indicators.
  * `--color-emerald-glow`: `oklch(0.78 0.18 152)` — Interactive hover, active borders, subtle rim glows.
  * `--color-emerald-deep`: `oklch(0.38 0.14 152)` — Badge fills, soft translucent backdrops.
* **Gold Prestige (Elite, Tier, Heritage)**:
  * `--color-gold`: `oklch(0.82 0.14 85)` — VIP badges, elite competition badges, currency diamond.
  * `--color-gold-soft`: `oklch(0.72 0.10 85)` — Subdued gold borders, secondary highlights.
* **Text & Contrast**:
  * `--color-pearl`: `oklch(0.96 0.01 250)` — High-contrast primary headings and hero text.
  * `--color-mist`: `oklch(0.65 0.02 250)` — Secondary body copy, timestamps, captions, metadata.

---

## 3. Typography Hierarchy
* **Display Font**: `Space Grotesk` (`--font-display`), geometric, athletic, technical.
  * Headings: Uppercase tracking (`tracking-wider` / `tracking-tight`), tight line-heights.
* **Body Font**: `DM Sans` (`--font-body`), humanist sans-serif with high legibility.
* **Monospace Font**: `JetBrains Mono` (`--font-mono`), timestamps, coordinates, prices, SKUs, stats.
* **Arabic Font**: `Amiri` / `Scheherazade New` (`--font-arabic`), Quranic / Hadith / Deen typography.

---

## 4. Layer & Z-Index Scale
Defined canonically in `src/styles.css`:
* `--z-nav: 40`: Persistent bottom tab navigation (`BottomNav`).
* `--z-overlay: 100`: Floating action buttons (`FAB`), bottom sheets, backdrops, drawers.
* `--z-dialog: 110`: Modal dialogs, full-screen popovers, QR attendance scanners.
* `--z-toast: 200`: Notification toasts, network banners.

---

## 5. Mobile Geometry & Offsets
* **Bottom Navigation Height**: `--bottom-nav-h = calc(68px + env(safe-area-inset-bottom, 0px))`.
* **Sticky Action Offset**: Floating buttons, Ask ILWIR pill, and sticky bottom CTAs MUST clear `--bottom-nav-h` plus breathing room:
  * Default Floating Action Button bottom: `calc(var(--bottom-nav-h) + 1.25rem)`.
  * Mobile PDP Sticky Purchase Bar: Replaces or cleanly overlays the navigation; content must have `pb-36` padding to avoid hiding behind sticky actions.
* **Safe-Area Insets**: Every mobile viewport (360px–430px) must respect `env(safe-area-inset-bottom)` and `min-h-[100dvh]` to avoid iOS Safari jumping.

---

## 6. Components & Interaction Rules
* **Cards**: Obsidian/Onyx background with subtle `border-white/10` and `hover:border-emerald-500/30`. No heavy shadows; rely on luminous borders.
* **Chips & Pills**:
  * Never truncate primary navigation chips on viewports >= 360px.
  * On mobile `< 400px`, multi-chip groups must wrap gracefully (`flex-wrap` or 2-row grid), never truncate core words into `Flex L...`.
* **Buttons**:
  * Primary: High-contrast Emerald Core with dark text or white text, rounded corners (`rounded-xl` or `rounded-2xl`). Touch target minimum `44x44px`.
  * Ghost/Outline: Subtle graphite borders, emerald or pearl text.
  * Accessibility: Every icon-only button must have `aria-label`.
* **Sheets & Modals**:
  * Always bind `Escape` key listener on `window` to dismiss.
  * Trap focus while open; restore focus on dismiss.
  * Dismissible by clicking backdrop or dragging sheet down.
* **Maps**:
  * Leaflet/MapLibre must use reliable basemap tile providers (OSM or Carto anonymous CDN without requiring broken private API keys).
  * Map canvas clicks must NOT bubble into external link redirects.

---

## 7. Anti-Slop Writing & UI Directives
* **No AI Clichés**: Banned words: `delve`, `leverage`, `seamless`, `game changer`, `cutting-edge`, `robust`, `tapestry`.
* **Concrete & Punchy**: State facts directly. "8 courts available" beats "A cutting-edge facility catering to your sporting needs."
* **No Broken Pluralization**: Use clean string formatters (`1 player`, `2 players`, never `0 player s`).
* **Deterministic Sequences**: Always sort apparel sizes canonically: `XS → S → M → L → XL → 2XL → 3XL → 4XL → 5XL → 6XL`. Never display arbitrary DB query ordering.
