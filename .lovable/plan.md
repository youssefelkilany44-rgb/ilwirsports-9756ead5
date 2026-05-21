# ILWIR Stability & Performance Pass — "No Ego" UI Reset

## Goal
Shift ILWIR from animated-premium to **static-premium**. Eliminate infinite/looping motion, reduce GPU/JS load, fix flicker and tab-switch jank, and lock in 60fps scrolling — without touching business logic, data layer, auth, payments, or routes.

## Scope (UI/presentation only)
- Remove or neutralize continuous animations (loops, pulses, drifting particles, animated gradients, shimmer spam, animated shadows/blurs).
- Keep only interaction-meaningful motion: tap feedback, modal/sheet open-close, route fade (~120ms), skeleton → content swap.
- Honor `useMotionPreference()` everywhere; treat it as "off by default for ambient effects".
- Do **not** change data fetching, RLS, server functions, schema, or feature behavior.

---

## Phase 1 — Kill ambient/atmosphere loops
Convert these from animated to static (or render-null in low-power mode):

1. `src/components/barakah/BarakahBackdrop.tsx` — remove 18 floating particles + `ilwir-float` keyframe usage. Keep the two static radial-gradient washes only. Render nothing if `useMotionPreference().reduced`.
2. `src/components/deen/GoldDrift.tsx` — drop particle map; keep the single static gold halo div. Same reduced-motion early return.
3. Audit `src/styles.css` for `@keyframes` used only by ambient layers (`ilwir-float`, breathing glows, infinite shimmer washes, animated gradient backgrounds). Remove the keyframes and any `.animate-*` utilities that aren't referenced by interaction feedback.
4. Sweep for `animation: ... infinite` in inline styles across `src/components/**` and replace with static styling. Priority files: `AccessChip`, anything under `components/sessions/*`, `components/home/*`, `components/clubs/*`, `components/store/*`, `components/profile/*`, `components/deen/*`.

## Phase 2 — Skeletons & loading
1. `src/components/ui/Shimmer.tsx` — replace the always-on translating gradient with a static low-opacity tinted block. Drop the `motion.div` entirely; export a plain `<div>`. Saves a Framer animation per skeleton row.
2. Audit skeleton components (search `Shimmer`, `animate-pulse`) — keep at most a single subtle `opacity` pulse via CSS (not Framer), and only when not reduced-motion. No staggered shimmer waves.
3. Replace any spinning `RefreshCw`/loader icons inside cards with a static dimmed state to fix the SSR-hydration mismatch seen in console (`animate-spin` class diff on PersonalMotivation).

## Phase 3 — Navigation & page transitions
1. `src/components/ui/page-transition.tsx` — already opacity-only; reduce duration to 80ms and remove `willChange: opacity` after mount (it pins a GPU layer). Verify no per-route wrapper adds y/scale.
2. `src/components/layout/BottomNav.tsx` — keep `LayoutGroup` for the active pill, but:
   - Remove the gradient top hairline that uses `color-mix` per render (replace with a static border color).
   - Drop `glow-emerald-sm` class on the active pill (static bg only).
   - Change `tapStrong` → `tap` and use `transitions.fast` instead of spring to reduce per-tap layout work.
3. Confirm `preload={false}` stays (it does); no prefetch storms.

## Phase 4 — Lists & cards (scroll perf)
1. Session/club/store card components: remove hover-scale, animated borders, animated gradient overlays, and any `motion.*` wrapper that only does an entrance animation inside a virtualized list. Use plain `div` + CSS `:active` for tap.
2. Replace `AnimatePresence` inside list item maps (causes per-item exit measuring) with conditional render.
3. Add `content-visibility: auto` + `contain: layout paint style` to card root classes where safe (long lists on Sessions, Clubs, Store, Notifications).
4. Ensure list keys are stable IDs (audit for `key={index}` in feeds).

## Phase 5 — Celebrations & one-shot effects
1. `ApprovalCelebration`, `XpFlyUpLayer` — keep, but: shorten durations, drop blur-heavy backdrops (`backdrop-blur-2xl` → `backdrop-blur-sm`), and respect `useMotionPreference().reduced` to render a static toast variant.
2. Remove emerald 480px blurred burst (huge composited layer); replace with a 1-frame scale-in ring.

## Phase 6 — Global CSS cleanup
1. `src/styles.css`: delete unused `@keyframes` (`ilwir-float`, `access-chip-breathe*`, any "glow-loop", "drift", "sheen-loop"), unused `--gradient-barakah` shimmer composites, and any `animation: ... infinite` utility classes.
2. Demote heavy `box-shadow` tokens used inside list items (e.g. `0 20px 80px -20px rgba(...)`) to lighter ones; reserve dramatic shadows for modals only.
3. Replace `backdrop-blur-2xl/3xl` in frequently-mounted surfaces (nav, cards, sheets headers) with `backdrop-blur-md` or solid background.

## Phase 7 — Hydration & remount fixes
1. Fix the SSR/CSR mismatch from console: `PersonalMotivation` reroll icon mounts with `animate-spin` on client but not server. Make the spin class deterministic (driven by a state that starts `false` on both server and client, flipped in `useEffect`).
2. Audit `Math.random()` / `Date.now()` in render paths under `src/components/**` (particle generators are the main offenders — removed in Phase 1).
3. Verify `_tabs.tsx` outlet wrapper doesn't remount on tab change (check key usage); page state should persist across tabs.

## Phase 8 — Verify
- Build passes.
- Run targeted Vitest:
  - `skeletons-reduced-motion-virtualization.test.ts`
  - `clubs-feed-skeleton-no-spinner.test.ts`
  - `session-detail-skeleton-no-spinner.test.ts`
  - `orders-notifications-skeleton.test.ts`
- Open preview, sanity-check Home / Sessions / Chats / Clubs / Deen / Store / Profile tab switches feel instant; scroll a long list; confirm no hydration error in console.
- Document the new motion policy in `mem://design/motion-policy.md` and add the core rule to `mem://index.md`.

---

## Technical notes
- **Reduced-motion gate**: `useMotionPreference()` already exists. New rule: every ambient/decorative animation must early-return when `reduced === true`. We extend that to "no ambient animation at all by default" — even non-reduced users get a static UI; only interaction feedback animates.
- **No new deps**. Pure removals + small refactors.
- **No route, loader, server-fn, or schema changes**. RLS, payments, realtime untouched.
- **No layout changes**. Only animation/blur/shadow weight reductions; visual hierarchy preserved.

## Out of scope (this pass)
- Refactoring data fetching, query keys, or Supabase calls.
- Image format conversion or LCP preloads.
- Map (Leaflet/osmdroid) virtualization or marker culling — separate pass if still janky after this.
- Capacitor/native shell tuning.

## Deliverable
A noticeably calmer, faster ILWIR with the same features and design language — static premium, smooth scroll, instant tabs, no hydration warnings, no continuous loops running in the background.