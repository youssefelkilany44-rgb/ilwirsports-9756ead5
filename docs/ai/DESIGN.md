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
All colors use OKLCH color space for perceptually uniform gradients and high-dynamic-range depth.

**Source of truth is `src/styles.css`.** The values below are copied from it; if the two ever
disagree, the CSS wins and this table is the bug.

* **Backgrounds & Surfaces**:
  * `--obsidian`: `oklch(0.18 0 0)` — Primary card, surface, and container background.
  * `--onyx`: `oklch(0.13 0 0)` — Root canvas and deepest background.
  * `--graphite`: `oklch(0.23 0 0)` — Elevated cards, dropdowns, sheets, borders.
  * Note the naming inversion: the *darker* neutral is `--onyx`, the *lighter* one is
    `--obsidian`. Roles are wired correctly (`--background: var(--onyx)`,
    `--card: var(--obsidian)`); only the words are counter-intuitive, and renaming them
    would churn every surface for no visual change.
* **Emerald Energy (Action & Vitality)**:
  * `--emerald-core`: `oklch(0.68 0.16 158)` — Primary brand accent, primary buttons, active indicators.
  * `--emerald-glow`: `oklch(0.78 0.17 156)` — Interactive hover, active borders, subtle rim glows.
  * `--emerald-deep`: `oklch(0.42 0.12 160)` — Badge fills, soft translucent backdrops.
* **Gold Prestige (Elite, Tier, Heritage)**:
  * `--gold`: `oklch(0.78 0.12 82)` — VIP badges, elite competition badges, currency diamond.
  * `--gold-soft`: `oklch(0.86 0.08 84)` — Subdued gold borders, secondary highlights.
* **Text & Contrast**:
  * `--pearl`: `oklch(0.97 0.005 90)` — High-contrast primary headings and hero text.
  * `--mist`: `oklch(0.72 0.005 90)` — Secondary body copy, timestamps, captions, metadata.
* **Semantic roles** (never hard-code a neutral): `--background: var(--onyx)`,
  `--foreground: var(--pearl)`, `--card: var(--obsidian)`, `--border: oklch(1 0 0 / 8%)`,
  `--ring: var(--emerald-core)`.

### Day mode
`.day` overrides the same *semantic roles*, not the brand accents: `--onyx` becomes a cool
pearl canvas, `--obsidian` a crisp white card, and `--pearl` / `--mist` invert to dark text.
Consequence for authors: `--pearl` means "primary text", **not** "white". A surface that
paints `text-pearl` on a `bg-gold` fill must be re-checked in day mode.

### Contrast floor
`src/test/contrast-wcag-aa.test.ts` fails the build on any sub-4.5:1 alpha text class
(`text-mist/70` and below, `text-pearl/20`, …). Placeholders count. SVG paint that only
looks like a text class must use an explicit `stroke` / `fill` colour, not `text-*`, so a
decorative 20 %-alpha pitch line is not read as body copy.

---

## 3. Typography Hierarchy
Fonts are loaded once in `src/routes/__root.tsx` (Google Fonts, `display=swap`):
`Space+Grotesk:wght@500;600;700`, `DM+Sans:wght@400;500;600;700`,
`JetBrains+Mono:wght@400;500;700`, `Amiri:wght@400;700`.

* **Display Font**: `Space Grotesk` (`--font-display`), geometric, athletic, technical.
  * Headings: Uppercase tracking (`tracking-wider` / `tracking-tight`), tight line-heights.
  * **Weight ceiling is 700.** Space Grotesk ships 300–700; there is no 800 or 900, so
    `font-extrabold` / `font-black` on display text is browser-synthesised (a smeared
    pseudo-bold, and it collapses to 700 on platforms that refuse synthesis). Use
    `font-bold` for display headings and let size + tracking carry the emphasis.
* **Body Font**: `DM Sans` (`--font-body`), humanist sans-serif with high legibility.
  * Same ceiling: 700. `font-black` body copy is synthesised.
* **Monospace Font**: `JetBrains Mono` (`--font-mono`), timestamps, coordinates, prices, SKUs, stats.
* **Arabic Font**: `Amiri` / `Scheherazade New` (`--font-arabic`), Quranic / Hadith / Deen typography.
  * Amiri is loaded at 400/700 only. Do not apply `tracking-*` to Arabic — letter-spacing
    breaks the cursive joins.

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
* **Icons — vector only.** UI chrome uses `lucide-react` at a fixed 3.5/4/5/6 px scale step.
  Never use an emoji as an interface icon: it renders as Apple / Noto / Segoe colour art
  depending on platform, ignores the token palette, and reads as a chat message rather
  than a control. Emoji remain correct in exactly three places:
  * message bodies sent to WhatsApp / share sheets (emoji are native there);
  * user-authored content and reaction pickers;
  * `src/lib/sport-icons.ts` + `src/lib/allowed-sports.ts` sport glyphs (a deliberate,
    single-sourced sport language, always rendered `aria-hidden`).
  Icon-only controls carry `aria-label`; decorative icons carry `aria-hidden`.
* **Cards**: `bg-card` (obsidian) with `border-white/10` and `hover:border-emerald-core/40`.
  No heavy shadows; rely on luminous borders and the `shadow-gold-soft` / `shadow-emerald-soft`
  tokens for prestige surfaces.
* **Chips & Pills**:
  * Never truncate primary navigation chips on viewports >= 360px.
  * On mobile `< 400px`, multi-chip groups must wrap gracefully (`flex-wrap` or 2-row grid), never truncate core words into `Flex L...`.
  * A chip that carries a warning or a risk statement never truncates — `whitespace-normal break-words`, `rounded-2xl`, and grow vertically instead.
* **Buttons**:
  * Primary: High-contrast Emerald Core with dark text or white text, rounded corners (`rounded-xl` or `rounded-2xl`). Touch target minimum `44x44px` (`min-h-11`).
  * Ghost/Outline: Subtle graphite borders, emerald or pearl text.
  * Accessibility: Every icon-only button must have `aria-label`, and every button a visible
    `focus-visible:ring-2` ring offset against its own surface.
  * An icon in the label must not be repeated as an emoji inside the label text.
* **Sheets & Modals**:
  * Always bind `Escape` key listener on `window` to dismiss.
  * Trap focus while open; restore focus on dismiss.
  * Dismissible by clicking backdrop or dragging sheet down.
* **Maps**:
  * Leaflet/MapLibre must use reliable basemap tile providers (OSM or Carto anonymous CDN without requiring broken private API keys).
  * Map canvas clicks must NOT bubble into external link redirects.
  * Outbound directions use Google Maps / Waze universal links built by
    `src/lib/venue-directions.ts`. Never the OpenStreetMap `/directions` endpoint — it is
    Varnish-rate-limited and answers `429` to real users.

---

## 7. Anti-Slop Writing & UI Directives
* **No AI Clichés**: Banned words: `delve`, `leverage`, `seamless`, `game changer`, `cutting-edge`, `robust`, `tapestry`.
* **Concrete & Punchy**: State facts directly. "8 courts available" beats "A cutting-edge facility catering to your sporting needs."
* **No Broken Pluralization**: Use clean string formatters (`1 player`, `2 players`, never `0 player s`).
* **Deterministic Sequences**: Always sort apparel sizes canonically: `XS → S → M → L → XL → 2XL → 3XL → 4XL → 5XL → 6XL`. Never display arbitrary DB query ordering.
