# T-014-208 / T-014-209 — Tap targets, and what `/profile` signed-out actually is

**Evidence class:** SOURCE+TESTED_LOCAL (browser-measured against the LOCAL
build). The DEPLOYED_BROWSER half is blocked by OG-204.

**Harnesses:** `scripts/store-matrix.mjs`, `scripts/ux-audit.mjs`,
`scripts/rtl-matrix.mjs`, `scripts/interaction-matrix.mjs`.

## T-014-208 — sub-44px tap targets: CLOSED

| Harness | Before | After |
|---|---|---|
| `store-matrix.mjs` (42 rows, 6 surfaces × 7 widths) | 20 rows with `targets` failures | **0 failures — 42/42 rows pass** |
| `ux-audit.mjs` (72 measurements, 6 surfaces × 6 widths × 2 themes) | 120 target offenders | **0 offenders** |
| `rtl-matrix.mjs` (30 rows, 5 RTL surfaces × 6 widths) | 30 rows failing | **0 failures — 30/30** |

13 controls were fixed across 9 components. Two deliberate strategies, chosen
per surface rather than uniformly:

- **`tap-44`** (grows only the hit area via an absolutely positioned
  pseudo-element) for controls inside dense rows where growing the box would
  break the layout: the four `HomeIntro` trust links, the `/checkout` sign-in
  link, the admin "Go to admin sign-in" link.
- **`min-h-[44px]` / `h-11`** (grows the control itself) where the control is
  not competing for horizontal space: the admin login inputs and buttons, the
  sessions search input and filter/map buttons, the clubs search input and
  tab pills, the empty-state CTAs, the `Back home` link, the Storefront Locker.

| File | Change |
|---|---|
| `src/components/home/HomeIntro.tsx` | 4 trust links → `tap-44` |
| `src/components/store/Checkout.tsx` | signed-out sign-in → `tap-44` |
| `src/routes/admin.tsx` | "Go to admin sign-in" → `tap-44` |
| `src/routes/admin.login.tsx` | 2 inputs + 2 buttons → `h-11` |
| `src/components/layout/TopBar.tsx` | press-animation wrapper → `tabIndex={-1}` |
| `src/routes/_tabs.clubs.tsx` | search input → `h-11`; tab pills + "More filters" → `min-h-[44px]` |
| `src/routes/_tabs.sessions.tsx` | search input, filters + map buttons → `h-11`; 3 empty-state CTAs → `min-h-[44px]` |
| `src/components/sessions/SessionBadgeLegend.tsx` | legend toggle → `min-h-[44px]` |
| `src/components/store/Storefront.tsx` | Locker → `sm:min-h-[44px] sm:inline-flex` |
| `src/routes/$locale.$sportCity.tsx` | "Back home" → `min-h-[44px] inline-flex` |

`TopBar.tsx` is the one that is not a size change: `motion.div` makes its
wrapper focusable, so the press-animation wrapper was itself a focusable 36px
box and a duplicate tab stop. `tabIndex={-1}` removes the phantom stop; the
inner `<Link>` keeps its own `tap-44` hit area and remains focusable.

### Test

`src/test/t208-home-intro-tap-targets.test.tsx` — 5 cases, including a
negative control proving the detector fails on an uncovered link, and a case
pinning the `tap-44` mechanism (44×44 `min-width`/`min-height`) so the utility
cannot be silently shrunk.

## T-014-209 — signed-out `/profile`: NO PRODUCT DEFECT

The original finding was "signed-out `/profile` drops the bottom tab bar
entirely (`navCount: 0`) — the user is stranded". That framing was wrong.

`/profile` signed-out redirects to `/login?redirect=%2Fprofile`. `/login` is
one of the routes where `hideBottomNav` is **true by design**
(`src/routes/__root.tsx:667`, alongside `/forgot-password`, `/reset-password`,
`/onboarding`, `/play`, `/auth`, `/admin`) — a nav-free auth surface.

The honest test is not "is a tab bar present" but **"can the visitor leave"**.
Measured on `/login` at 375px: **15 same-origin links** (brand mark, the full
footer link graph, forgot-password) plus the sign-in/sign-up controls. The
visitor is not stranded.

The harness now says exactly that instead of failing a correct design:

```
/profile@375 landed=/login -> { oneMain: PASS, bottomNav: "N/A(nav-free /login)",
                               navExits: PASS, overflow: PASS, rawError: PASS,
                               targets: PASS }
```

`N/A` carries its reason; a nav-free route with fewer than 3 exits would still
fail `navExits`, so the check has teeth.

## Four harness defects found and fixed while closing these

These are recorded because each one had been producing wrong numbers:

1. **Cross-origin measurement.** In `wrangler dev` the built `public/index.html`
   (the 2,027-byte native-app shell) shadows the home route and runs
   `window.location.replace("https://ilwirsports.app/?source=native")`. Every
   `/` measurement — in both harnesses — was silently measuring **PRODUCTION**
   while the report said LOCAL. Both harnesses now hard-fail a row that lands
   off-origin, and `--negative-control` proves the guard fires.
2. **Sub-pixel rounding.** A control with `min-height: 44px` measures 43.9999
   on a fractional layout; a bare `w < 44` rejected controls that already met
   the minimum (this is how two correct 188×44 auth buttons were flagged). Both
   harnesses now use a half-pixel tolerance.
3. **Gradient backgrounds.** `backgroundColor` is `rgba(0,0,0,0)` on any element
   painted by `background-image`, so walking colours up the tree measured text
   against the flat colour *behind* the gradient. The auditor now parses the
   gradient's declared stops and scores the text against every one, keeping the
   worst. Findings carry `gradientSampled: true` so the method is visible.
4. **`querySelector("nav")`** picked the first `<nav>` in the DOM — a static
   footer link list — and flagged 18 healthy rows.

## Not covered

- **Deployed measurements** — OG-204. Every number here is LOCAL.
- **Data-driven target states** — the local worker has no Supabase env vars, so
  product rows and order history do not render. Deployed pass required.

## Reproduce

```bash
node scripts/store-matrix.mjs --negative-control
node scripts/store-matrix.mjs --base http://127.0.0.1:4319
node scripts/ux-audit.mjs --self-test
node scripts/ux-audit.mjs --base http://127.0.0.1:4319
```
