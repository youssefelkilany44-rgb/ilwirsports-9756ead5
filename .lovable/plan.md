## Goal

Make global Barakah Mode (`useApp(s => s.barakah)`) the master switch that turns the **Sessions tab** (and its map + FAB) into a visibly cinematic, premium, sporty atmosphere. When OFF, keep the current cleaner look. Frontend/presentation only — no business logic, no data shape, no new routes.

> Note: there's already a per-user filter named `barakah` inside `SessionsFilterSheet` (prayer-break friendly). That stays untouched and is unrelated to the global mode being targeted here.

---

## Where the work lands

```text
src/styles.css                                   tokens + keyframes + .barakah-sessions scope
src/components/barakah/BarakahBackdrop.tsx       intensify when on /sessions; layered glows
src/components/barakah/SessionsBarakahAura.tsx   NEW — sessions-only ambient layer (stadium light sweep, drifting motes, emerald haze)
src/routes/_tabs.sessions.tsx                    add `data-barakah` scope wrapper, mount aura, upgrade search/tabs/list motion when on
src/routes/sessions.map.tsx                      cinematic dark map filter + glowing pin pulse + smoother transitions when on
src/components/sessions/SessionMapView.tsx       add CSS class hook on container so map tiles get the cinematic filter; pin pulse rings
src/components/sessions/SessionsCreateFab.tsx    breathing emerald glow + float idle when on
src/components/cards/PremiumSessionCard.tsx      opt-in `data-barakah` styles: breathing border, sweep highlight on live/hosting cards
```

No files added besides `SessionsBarakahAura.tsx`. No backend, no schema, no new routes.

---

## Plan

### 1. CSS tokens, keyframes, scoped styles (`src/styles.css`)

Add a sessions-scoped block gated by both `.barakah` (global mode) and `[data-barakah-scope="sessions"]` (sessions tree wrapper) so effects never leak into other tabs.

- New keyframes: `barakah-drift`, `barakah-sweep`, `barakah-breathe-border`, `barakah-pin-pulse`, `barakah-shine`, `barakah-haze`.
- New tokens: `--barakah-glow-soft`, `--barakah-glow-strong`, `--barakah-tile-filter` (e.g. `saturate(0.85) brightness(0.78) contrast(1.05) hue-rotate(-6deg)`).
- New utilities: `.barakah-aura`, `.barakah-card-breathe`, `.barakah-shine`, `.barakah-pin`, `.barakah-fab-pulse`.
- Wrap all motion in `@media (prefers-reduced-motion: reduce) { animation: none }`.
- Smooth scroll: `[data-barakah-scope="sessions"].on { scroll-behavior: smooth; }` plus `overscroll-behavior: contain` for the list virtualizer container.

### 2. Sessions scope wrapper (`_tabs.sessions.tsx`)

- Read `const barakah = useApp(s => s.barakah)`.
- Wrap the page root in `<div data-barakah-scope="sessions" data-barakah={barakah ? "on" : "off"} className={cn("relative", barakah && "barakah-on")}>`.
- Mount `<SessionsBarakahAura />` (renders only when `barakah` is true) just inside the wrapper, behind content (`z-0`, content `z-10`).
- Search bar: when `barakah`, add `barakah-shine` overlay + slow ambient glow ring (no change when off).
- Sport chips + Segmented + sub-pills: when `barakah`, swap transition to `transitions.springSoft` and bump pill glow (`glow-emerald-md` instead of sm).
- Tab transition `<AnimatePresence>`: when `barakah`, increase duration to 0.32s with spring + slight blur in/out for cinematic feel.
- Pass `barakah` to `PremiumSessionCard` via a `cinematic` prop OR rely on ancestor `data-barakah` selector (prefer the latter — zero prop plumbing).

### 3. New `SessionsBarakahAura.tsx`

Sessions-only ambient layer (separate from `BarakahBackdrop` so we don't change global feel for other tabs):

- Two large radial emerald gradients, one anchored top-left, one bottom-right, animated very slowly via `barakah-drift` (40–60s).
- A faint diagonal "stadium light" sweep using a wide gradient stripe at ~12% opacity, animated with `barakah-sweep` (18s).
- 14–22 motion particles using existing `ilwir-float`, slightly larger/brighter.
- Pure CSS, `pointer-events-none`, `position: absolute; inset: 0`, GPU transforms only.
- Memoize particle array; mount/unmount with framer's `AnimatePresence` for the magical on/off transition (fade + scale).

### 4. Card energy (`PremiumSessionCard.tsx`)

Use ancestor selector `[data-barakah-scope="sessions"][data-barakah="on"] .premium-session-card` in styles.css to apply:
- Breathing border via `barakah-breathe-border` (animates `box-shadow` between `--glow-emerald-sm` and `--glow-emerald-md`, 4.5s ease-in-out infinite).
- Diagonal shine sweep on `:hover` and on cards marked `[data-state="live"]` or `[data-host="true"]`.
- Slightly stronger depth shadow.

Add `data-state` / `data-host` attributes in the card render (single line each). No layout changes, no redesign.

### 5. FAB pulse (`SessionsCreateFab.tsx` + `FloatingActionButton.tsx`)

- Read global `barakah`; pass `className="barakah-fab-pulse"` when on.
- `.barakah-fab-pulse` adds layered breathing emerald box-shadow + 0.5px float (`translateY` 0 → -2px) at 3.2s.
- Tap motion already exists — keep.

### 6. Map cinematic mode (`sessions.map.tsx` + `SessionMapView.tsx`)

- `SessionMapView` accepts existing props; expose internal container with `data-barakah-map` if global `barakah` is on (read in the route, pass as a prop or via a wrapper class).
- styles.css: `[data-barakah-map="on"] .leaflet-tile { filter: var(--barakah-tile-filter); transition: filter 600ms var(--ease-spring); }`.
- Pin upgrade: when `data-barakah-map="on"`, pins get an SVG/CSS halo class `barakah-pin` (concentric emerald rings, `barakah-pin-pulse` 2.4s). Implement by setting circleMarker `className` and add a CSS rule.
- Route transition into map: use existing PageTransition; when barakah on, override variant to fade + slight scale-up (0.985 → 1) over 420ms.
- Bottom sheet items: inherit card breathing via the same ancestor selector.

### 7. Toggle transition (magic on/off)

- Wrap `<SessionsBarakahAura />` and the top scope wrapper class change with `motion` `initial/animate/exit` (opacity 0 → 1, blur 8px → 0, 520ms `ease-spring`).
- The `BarakahBackdrop` already exists globally — leave it unchanged; the sessions-scoped aura is the add-on so the difference is unmistakable on this tab.

### 8. Performance safety

- All animations use `transform`, `opacity`, `filter` only (GPU).
- Particles capped at ~20, opacity ≤ 0.5.
- Map tile `filter` is the only heavyweight effect; gated to map view only.
- Honor `prefers-reduced-motion: reduce` everywhere (single global media query disables keyframe utilities).
- No JS animation loops — all CSS keyframes + framer transitions already in use.

---

## Acceptance

- Toggling Barakah from the top bar while on `/sessions` instantly fades in: aura, card breathing, search shine, FAB pulse.
- Toggling off: everything smoothly fades back to current minimal look within ~500ms.
- Other tabs (`/clubs`, `/store`, `/deen`, etc.) remain visually unchanged — no leakage.
- No new business logic, no data fetching changes, no new routes, no card/layout redesign.
- Reduced-motion users see the static premium look without animation.
