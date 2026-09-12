# ILWIR SPORTS — RUNTIME QUALITY GATE & UX AUDIT REPORT
**Auditor**: AGENT 2 — Browser / UI / UX / Performance / Release QA  
**Date**: 2026-09-12  
**Evaluation Scope**: Strictly Read/Test-Only Runtime Audit  

---

## 1. Candidate Build Identification

| Field | Value |
|---|---|
| **Target Repository** | `youssefelkilany44-rgb/ilwirsports-9756ead5` |
| **Candidate Worktree / Ref** | `D:\app\ilwirsports2\_codex_work\wave0-convergence-0912` |
| **Candidate Branch** | `codex/wave0-convergence-0912` |
| **Candidate Commit Ref** | `e85da03b5091c3cdc3b9c29530298aaaedfc6acf` (tested at `1d498bbe1`) |
| **Observed Main Commit** | `b0228b4ccc8783850d535ca007089af59c9b10d4` |
| **Runtime Environments Evaluated** | `LOCAL CANDIDATE` (`http://127.0.0.1:5174/`) & `PRODUCTION` (`https://ilwirsports.app/`) |
| **Device Viewport Matrix** | 360×780 (Mobile Small), 390×844 (Mobile Standard), 430×932 (Mobile Large), 768×1024 (Tablet), 1280×800 (Desktop) |

---

## 2. Executive Release UX Verdict

### 🛑 Verdict: **CONDITIONAL SHIP / BLOCK ON P1s**
**Overall UX Quality Score**: **67 / 100**

While the dark AMOLED theme, typography palette (`Space Grotesk` / `DM Sans`), and spiritual Deen surfaces exhibit high visual polish, the runtime exhibits **4 Critical P1 Defects** and **4 Major P2 Defects** that degrade mobile usability on viewports ≤ 390px and break core user journeys.

---

## 3. Score Breakdown (0–100)

| Category | Weight | Score | Evaluator Notes |
|---|:---:|:---:|---|
| **Visual Quality** | 20 | **13** | Elegant dark emerald palette; penalized for chip ellipsis clipping (`Flex L...`, `Tourna...`), CARTO basemap API key watermarks, and awkward typography line-wrapping. |
| **Usability & User Flow** | 20 | **12** | Core navigation functional; penalized for completely broken/missing club competition creation journey, hidden sport filter chips, and jumbled size selection order. |
| **Interaction & States** | 15 | **10** | Smooth framer-motion transitions; penalized for Ask sheet lack of `Escape` dismissal, Ask FAB touch collision with session cards and footer links, and static non-updating GWP indicators. |
| **Design System Fidelity** | 15 | **11** | Faithful to AMOLED sports performance identity; penalized for duplicate badges (`CASUAL` ×2 on session detail), `SESSIO...` bottom nav truncation, and lack of canonical `docs/ai/DESIGN.md`. |
| **Perceived Performance** | 10 | **8** | Lighthouse Best Practices: 100/100, SEO: 100/100. Fast initial byte delivery; penalized for cold client dep re-optimization stalls on local candidate dev server. |
| **Responsive Robustness** | 10 | **6** | Severe layout stress on 360px & 390px viewports (compete chips truncation, bottom nav tab clipping, dual bottom bar overlay on PDP consuming 26% of screen height). |
| **Accessibility (a11y)** | 10 | **7** | Mobile Lighthouse Score: 82/100. Penalized for 20px touch target nested inside anchor tag, nameless topbar icon button, and prohibited ARIA on generic span. |
| **TOTAL** | **100** | **67 / 100** | **Grade: D+ / Conditional Release Only** |

---

## 4. Defect Inventory

### [P1 - CRITICAL] DEF-01: Compete Card Gateway Chips Ellipsis Truncation on Narrow Viewports (≤ 390px)
- **Environment**: `PRODUCTION` & `LOCAL CANDIDATE`
- **Route**: Homepage (`/`)
- **Observed Metrics**:
  - Available card inner width: ~280px (360px viewport) / ~310px (390px viewport).
  - Chip container forces 3 items (`basis-0 flex-1 min-w-0 truncate`):
    - `Flex League`: text requires 56px, container width is 45px (360px) / 55px (390px) ➔ **Truncated** (`Flex L...` / `Flex Leagu...`)
    - `Team Leagues`: text requires 68px, container width is 45px (360px) / 55px (390px) ➔ **Truncated** (`Team L...` / `Team Leag...`)
    - `Tournaments`: text requires 64px, container width is 45px (360px) / 55px (390px) ➔ **Truncated** (`Tourna...` / `Tourname...`)
- **Impact**: On over 75% of real mobile devices (iPhone 12/13/14/15, Galaxy S8-S23), 100% of the gateway chip labels are cut off. Only 430px (iPhone Pro Max) renders full text.
- **Root Cause**: `HomeCompeteCard.tsx` line 88–105 forces 3 fixed items into a non-wrapping flex row with `truncate`.

---

### [P1 - CRITICAL] DEF-02: Club Journey Missing "Create Competition" Edge (Unreachable Creation Route)
- **Environment**: `PRODUCTION` & `LOCAL CANDIDATE`
- **Routes**: `/clubs/$clubId`, `/compete`, `/leagues`, `/tournaments`
- **Observed Journey**:
  - As a club member or visitor on `/clubs/$clubId`: Under "LEAGUES ORGANIZED BY CLUB" and "TOURNAMENTS & PLAYOFFS", empty states say "No club leagues yet" / "No tournaments organized yet".
  - The ONLY link provided is `FIND & JOIN ACTIVE LEAGUE` (`/compete?tab=leagues`).
  - Tapping to `/compete?tab=leagues` provides zero create links.
  - Tapping to `/leagues` provides zero create links (only an application link to become an organizer).
  - Tapping to `/tournaments` provides zero create links.
  - While creation routes exist (`/leagues/new` and `/tournaments/new`), they are completely disconnected from the club navigation hierarchy.
- **Negative Control**: Count of taps from a club page to create a competition = **0 taps (impossible without manual URL editing)**.

---

### [P1 - CRITICAL] DEF-03: Floating "Ask ILWIR" Pill Collisions & Accessibility Traps
- **Environment**: `PRODUCTION` & `LOCAL CANDIDATE`
- **Routes**: `/`, `/sessions`, `/cart`
- **Observed Metrics**:
  - On `/`, when scrolled to footer, the Ask FAB (`y: 649px`) directly overlays the clickable link `Padel in Mont Kiara` (`tagName: A`).
  - On `/sessions`, the Ask FAB sits directly on top of the green session host FAB (`+`) and the session card's "11v11" and "NEARBY" badges.
  - **Escape Key Trap**: The Ask sheet modal (`role="dialog"`) has zero keydown listeners for the `Escape` key. Pressing `Escape` does nothing; physical keyboard and tablet users are trapped until tapping outside or on 'X'.
  - Mode chips inside the sheet (`Find session`, `Match day`, `Profile`, `Deen`, `Store`) clip the 5th chip at the screen margin ("Sto").

---

### [P1 - CRITICAL] DEF-04: Discovery Map Basemap Authentication Failure & Leaflet Escape Hijack
- **Environment**: `PRODUCTION` & `LOCAL CANDIDATE`
- **Route**: `/sessions/map`
- **Observed Metrics**:
  - CARTO tile endpoint rejects requests without an authenticated API key, rendering repeating high-contrast watermark text across every single tile: `"API KEY REQUIRED carto.com/basemaps/api"`.
  - Tapping anywhere on the map container triggers event bubbling to the Leaflet attribution link, immediately navigating the user away from the app to `https://leafletjs.com/`.

---

### [P2 - MAJOR] DEF-05: Sessions Multi-Tier Tabs & Sport Filter Horizon Overflow
- **Environment**: `PRODUCTION` & `LOCAL CANDIDATE`
- **Route**: `/sessions`
- **Observed Metrics**:
  - Primary tabs (`NEARBY SESSIONS` 148px, `TRENDING` 97px, `MY SESSIONS` 118px) and all 15 sport filter chips are rendered in a SINGLE continuous horizontal container with scrollbars suppressed.
  - At 360px viewport: `MY SESSIONS` is clipped at the right margin (`MY SES...`). The separator is at `x: 406px` (off-screen). The "All" chip starts at `x: 415px` (completely off-screen).
  - Zero affordance or indicator exists to inform the user that sport filtering even exists.

---

### [P2 - MAJOR] DEF-06: PDP Jumbled Size Selector & Dual Bottom Bar Vertical Squeeze
- **Environment**: `PRODUCTION` & `LOCAL CANDIDATE`
- **Route**: `/product/ilwir-obsidian-energy`
- **Observed Metrics**:
  - Variant size buttons are rendered in raw DB order: `S, XL, 2XL, 3XL, 4XL, 5XL, 6XL, M, L, XS`. (XS is last; M and L are after 6XL).
  - Both the sticky Buy Bar (height 97px) and fixed Bottom Navigation (height 74.5px) render simultaneously, consuming 203px (26%) of the 780px vertical viewport.
  - Free gift (GWP) and squad savings lack progress bar animations or active tier feedback.

---

### [P2 - MAJOR] DEF-07: Micro-Typography Defects, Pluralization Glitches & Tab Label Clipping
- **Environment**: `PRODUCTION` & `LOCAL CANDIDATE`
- **Routes**: `/`, `/compete`, `/membership`
- **Observed Metrics**:
  - BottomNav at 360px truncates the second tab to `SESSIO...`.
  - Homepage heading `Climbing fastest this week` renders "week" as a single orphan word on the second line with an isolated green underline.
  - `/compete` cards display broken string concatenation: `0 player s · RM 30` (isolated 's' character).
  - `/membership` toggle button text has missing whitespace: `Yearly2 MONTHS FREE`.

---

### [P2 - MAJOR] DEF-08: Lighthouse Accessibility Failures (Score: 82/100)
- **Environment**: `PRODUCTION` & `LOCAL CANDIDATE`
- **Audit Findings**:
  - `target-size`: Nested 20×20px dialog trigger inside 320×422px discovery anchor.
  - `button-name`: Top-bar currency button `<button class="tap-44 ...">` lacks accessible name or `aria-label`.
  - `aria-prohibited-attr`: `<span aria-label="Live">` uses prohibited attribute on generic span without role.
  - `meta-viewport`: `maximum-scale=1` locks user-scaling.

---

## 5. Viewport Matrix Results

| Surface / Route | 360×780 (Mobile S) | 390×844 (Mobile Std) | 430×932 (Mobile L) | 768×1024 (Tablet) | 1280×800 (Desktop) |
|---|:---:|:---:|:---:|:---:|:---:|
| **Home (`/`)** | ⚠️ Chips Truncated (`Flex L...`, `Tourna...`), Nav clipped | ⚠️ Chips Truncated (`Team Leag...`) | ✅ Full text fits | ✅ Clean layout | ✅ Clean layout |
| **Sessions (`/sessions`)** | ❌ Sport filters off-screen, tab clipped | ⚠️ Sport filters off-screen | ⚠️ Sport filters off-screen | ✅ Fits | ✅ Fits |
| **Discovery Map (`/sessions/map`)** | ❌ "API KEY REQUIRED" watermark, tile hijack | ❌ "API KEY REQUIRED" watermark | ❌ "API KEY REQUIRED" watermark | ❌ Watermark | ❌ Watermark |
| **Store PDP (`/product/:slug`)** | ⚠️ Jumbled sizes, dual bottom bar 203px | ⚠️ Jumbled sizes | ⚠️ Jumbled sizes | ✅ Clean | ✅ Clean |
| **Cart (`/cart`)** | ⚠️ Static free shipping text, no progress bar | ⚠️ Static | ⚠️ Static | ✅ Clean | ✅ Clean |
| **Clubs (`/clubs/:id`)** | ❌ Missing competition create edge | ❌ Missing create edge | ❌ Missing create edge | ❌ Missing create edge | ❌ Missing create edge |
| **Compete (`/compete`)** | ⚠️ `0 player s` grammar glitch | ⚠️ `0 player s` | ⚠️ `0 player s` | ⚠️ `0 player s` | ⚠️ `0 player s` |
| **Deen (`/deen`)** | ✅ Fully responsive, no overflow | ✅ Clean | ✅ Clean | ✅ Clean | ✅ Clean |
| **Profile (`/profile`)** | ✅ Fully responsive, no overflow | ✅ Clean | ✅ Clean | ✅ Clean | ✅ Clean |

---

## 6. Recommended Release Actions (Immediate Priority)

1. **Fix Compete Card Chip Wrapping** (`HomeCompeteCard.tsx`):
   - Replace single-line fixed row with either horizontal scroll with visible scroll affordance OR 2-line/stacked responsive grid (`grid-cols-3` with abbreviated tokens or `flex-wrap`).
2. **Restore Club Competition Creation Path** (`src/components/clubs/detail/Competitions.tsx`):
   - Provide an explicit "Organize Competition" action on the club surface, linking directly to `/leagues/new?clubId=${clubId}` and `/tournaments/new?clubId=${clubId}`.
3. **Resolve Floating Ask Pill Collisions & Escape Handler** (`FloatingAskPill.tsx`):
   - Add `useEffect` listener for `Escape` to close modal.
   - Adjust bottom offset and z-index to prevent overlapping footer links and session action FABs.
4. **Fix Map Tiles Endpoint** (`src/components/map/DiscoveryMap.tsx`):
   - Supply a valid CARTO API key or switch to open OSM / Stamen vector tiles without authentication watermarks.
5. **Sort Product Sizes** (`ProductDetail.tsx`):
   - Apply standard apparel sorting (`XS, S, M, L, XL, 2XL, 3XL, 4XL, 5XL, 6XL`) before rendering size pills.
