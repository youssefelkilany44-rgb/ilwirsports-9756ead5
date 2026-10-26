# Lane DESIGN / A11Y / PERF / I18N — Phase D v4 Live Acceptance (ILWIR SPORTS)

**Lane:** lane-DESIGN-v4
**Date:** 2026-10-08 (MYT) · run window 2026-10-08
**Target:** https://ilwirsports.app (live, HTTP 200)
**Live build under test:** `a809e5c745ee7916d994d8192f22c66374d08f0d` (lead-verified ≥ `ce157030b`)
**Local source snapshot:** `8bc6043f6` (branch `integration/root-glm-canonical-0909`, 2026-09-09) — **~1 month older than the live build**, so every `file:line` below is best-effort and marked *(stale snapshot)*; live-only components (e.g. the check-in countdown copy) are absent locally.
**Accounts:** QA only — `qa-member@ilwirsports.app`, `qa-admin@ilwirsports.app`, `qa+wb-v4-sessions-1..4@ilwirsports.app` (passwords never logged).
**Evidence dir:** `evidence/store-first/phase-d-v4/design/` (178 PNG, 23 JSON) · **Scripts:** `.../design/_scripts/`
**New finding IDs owned:** D-315 … D-321 (within D-315…D-334).

---

## DID

1. **Recon** of 12 live routes (`recon-routes.json`) — all 200 OK; discovered PDP path `/product/<slug>`, league ids, and that `/profile` redirects anon → `/login`.
2. **375×812 first-class pass** on every screen touched this run (`/`, `/login`, `/onboarding`, `/store`, PDP `/product/ilwir-obsidian-energy`, `/cart`, `/checkout`, `/membership`, `/leagues`, `/leagues/<id>`, `/leagues/<id>/console`, `/sessions/<id>`, member `/profile`, `/settings`, `/membership/overview`), then the same set at **1440×900**. Measured horizontal scroll, tap targets, clipped text, `dir`/`lang` (`responsive-measure.json`).
3. **Tap-target audit v2 (scroll-aware)** — 15 screens, page scrolled in 560 px steps, only in-viewport elements hit-tested at centre±22 px so the `.tap-44` `::after` expansion is credited (`tap-targets-v2.json`, `probe-tap44.json`).
4. **RTL acceptance (ar + ur)** on `/login`, `/onboarding`, `/sessions/<id>`, PDP, `/checkout`, `/membership`, `/store`, `/` — verified `<html dir="rtl">`, `lang`, no document overflow, no left-edge bleed, no clipped text (`rtl-measure.json`); chevron mirroring quantified via the Tailwind v4 `rotate` property (`rtl-chevron2.json`).
5. **i18n**: static key coverage for all 7 locales from the app's own `translationCoverage()` (esbuild bundle, `i18n-coverage.json`); **live** raw-key scan across 7 locales × 11 pages with an **in-page negative control** (`i18n-live-scan.json`); plus a **dictionary-independent** generic key-shaped-token detector (`rawkey-generic.json`).
6. **Core Web Vitals** on `/`, `/sessions/<id>`, PDP, `/login` — 2 runs each, unthrottled **and** mobile profile (`perf-vitals.json`), plus **real trusted-interaction INP** (`inp.json`).
7. **Check-in countdown at 375 px** — anon + joined session pages (`countdown.json`, `checks2.json`).
8. **Sticky CTA vs virtual keyboard** at 375 px on `/login` and a **populated** `/checkout` (`keyboard-sticky.json`, `checkout-flow.json`).
9. **Hydration check** (confirm/quantify D-158/D-238/D-262) + **negative control for the "no horizontal scroll" claim** (`console-and-negctl.json`).

### Profile note (important, evidence-backed)
CDP `Network.emulateNetworkConditions` / `…ByRule` / `overrideNetworkState` are **silent no-ops in this Chromium build** — a same-origin fetch still returns in 1–2 ms after they report `ok` (`_scripts/probe-throttle.mjs`, `probe-throttle2.mjs`). The mobile profile was therefore emulated deterministically at the network layer with request interception: **150 ms RTT + 1.6 Mbps down (Lighthouse "Slow 4G" mobile)**, plus **4× CPU** via `Emulation.setCPUThrottlingRate` (verified effective). The 375×812 viewport, DPR 2, mobile UA and `Asia/Kuala_Lumpur` tz were used throughout.

---

## EVIDENCE

### 1. 375 px responsive pass — PASS (no horizontal scroll on any screen)
`responsive-measure.json`. Detector negative control (`console-and-negctl.json`): injecting a 2000 px element on `/` produced `overflowX=500` and the offender list; clean page `0`; restored `0` → **the "no overflow" result is non-vacuous**.

| screen | 375 overflowX | 375 effective tap<44 | clipped | 1440 overflowX |
|---|---|---|---|---|
| `/` home | 0 | 4 | 0 | 0 |
| `/login` | 0 | 0 | 0 | 0 |
| `/onboarding` | 0 | 1 | 0 | 0 |
| `/store` | 0 | 1 | 0 | 0 |
| PDP | 0 | 1 | 0 | 0 |
| `/cart` | 0 | 0 | 0 | 0 |
| `/checkout` (populated) | 0 | 0 | 0 | 0 |
| `/membership` | 0 | 0 | 0 | 0 |
| `/leagues` | 0 | 4 | 0 | 0 |
| `/leagues/<id>` | 0 | 3 | 0 | 0 |
| `/leagues/<id>/console` | 0 | 10 | 0 | 0 |
| `/sessions/<id>` | 0 | 13 | 0 | 0 |
| `/profile` (member) | 0 | 26 | 0 | 0 |
| `/settings` (member) | 0 | 4 | 0 | 0 |
| `/membership/overview` | 0 | 1 | 0 | 0 |

*(227 further "sub-44" hits were `.tap-44` controls whose `::after` expands the hit area to `min 44×44` — verified by `probe-tap44.json` (`min-width:44px;min-height:44px` on `.tap-44:after`) — and are counted as PASS, not failures.)*

### 2. RTL (ar + ur) — PASS
`rtl-measure.json`: on all 8 pages for both locales `<html dir="rtl">` and `lang="ar"|"ur"`; `overflowX=0`; `clipped=0`. The left-negative-offset elements found (marquee track, PDP image carousel, decorative glow, Leaflet tiles) are all **inside horizontal scroll/overflow containers** — the document itself never overflows.
Chevron mirroring (`rtl-chevron2.json`): on `/settings`, 9 elements carry `rtl:rotate-180`; computed `rotate` = **0deg in en**, **180deg in ar and ur** → chevrons/back-arrows are correctly mirrored. Visually confirmed on `/store` (`rtl-ar-store-375.png`: header icons, tab order, CTA arrow and bottom nav all mirrored).

### 3. i18n — no missing keys (ms/id/tr/fr, and ar/ur)
* **Static** (`i18n-coverage.json`, from the app's own `translationCoverage`): **1696 required keys, 0 missing in every locale** (en, ms, ar, id, tr, ur, fr). Identical-to-English counts: ms 48, ar 31, id 62, tr 37, ur 33, fr 84 (brand/loan terms; not defects).
* **Live** (`i18n-live-scan.json`): **0 user-visible raw keys** across 7 locales × 11 pages. **Negative control PASSED** — an injected `store.title` key was detected by the same scanner (`detected:true`), so the zero result is non-vacuous.
* **Dictionary-independent detector** (`rawkey-generic.json`, 6 locales × 11 pages): only 2 distinct standalone key-shaped tokens — `store.kind.digitalDownload` (10×) and the version string `v2026.05.19` (18×, false positive). The first is **not user-visible** (see D-318).

### 4. Core Web Vitals — mobile profile (Slow-4G + 4× CPU), median of 2 cold runs
`perf-vitals.json` (LCP/FCP/TTFB in ms; TBT proxy = Σ(longtask−50 ms); transfer from Resource Timing).

| page | LCP | CLS | INP (real clicks) | FCP | TTFB | TBT proxy | load | transfer | resources |
|---|---|---|---|---|---|---|---|---|---|
| `/` | **5380** | 0 | 168 | 5380 | 1530 | 1950 | 20.4 s | 4.60 MB | 56 |
| `/sessions/<id>` | **19690** | 0 | 120 | 3924 | 293 | 1811 | 19.0 s | 4.31 MB | 17 |
| PDP | **4544** | 0 | **560** | 4544 | 942 | 1149 | 19.7 s | 4.55 MB | 60 |
| `/login` | **20486** | 0 | 72 | 4692 | 1068 | 1177 | 19.8 s | 7.04 MB | 22 |

Unthrottled for reference: LCP 1616 / 1284 / 3986 / 1704 ms. **CLS is 0 everywhere** (max 0.047 on an unthrottled PDP run) — layout stability is excellent. INP (trusted clicks, `inp.json`): home 168/88, session 120/72, **PDP 560/56**, login 72/24 ms (throttled/unthrottled). LCP elements: home `H1`, session `P.mt-2`, PDP `P.truncate`, login `IMG.h-40.w-40`.

### 5. Check-in countdown at 375 px — PASS
`countdown.json`, `checks2.json`, `countdown2-session-anon-375.png`: the kickoff countdown pill **"Starts in 1d 23h 2m"** renders on one line, `scrollWidth == clientWidth`, no document overflow (`overflowX=0`). All kickoff/prayer caption nodes measured `sw == cw` → no clipping.

### 6. Sticky CTA vs virtual keyboard at 375 px — PASS where a form exists
Headless Chromium has no real virtual keyboard, so it was emulated by shrinking the viewport to 375×512 (≈300 px Android keyboard) after focusing the first field (`keyboard-sticky.json`, `checkout-flow.json`).
* `/login`: focus `INPUT:Email` → field stays fully visible, no sticky CTA overlaps it.
* `/checkout` (populated via PDP "Choose your printing" → M/Standard → **Buy now**): focus `INPUT` (Full name) → field visible, `overlap=false`, no bottom sticky CTA over the field (`co-checkout-kbd-375.png`).
* PDP sticky CTA ("Buy now · MYR 79.00") stays pinned to the bottom with no text field to obscure.

### 7. Hydration (confirm/quantify D-158 / D-238 / D-262)
`console-and-negctl.json`: **0 React hydration errors (#418/#423/#425) on `/`, `/sessions/<id>`, PDP, `/login`, `/store`, `/membership`** across 6 pages. D-158/D-238/D-262 were **not reproducible** on this build. Only non-hydration console noise: 6× `401` resource errors on the anon session page (expected RLS-guarded calls).

---

## FAILED

> `file:line` marked *(stale snapshot)* refers to local commit `8bc6043f6`; the live build is `a809e5c`.

### D-315 · P2 · lane-DESIGN-v4 · Mobile LCP exceeds 4 s on all four measured pages
- **Steps:** cold load `/`, `/sessions/<id>`, `/product/ilwir-obsidian-energy`, `/login` at 375×812, DPR 2, emulated Slow-4G (150 ms RTT + 1.6 Mbps) + 4× CPU; 2 runs each.
- **Expected:** LCP ≤ 4 s (mobile) per §15.
- **Actual:** LCP 5380 ms (`/`), **19690 ms** (`/sessions/<id>`), 4544 ms (PDP), **20486 ms** (`/login`). Session/login FCP ≈ 3.9–4.7 s but LCP 20 s → the largest element paints only after the ~4–7 MB JS bundle has downloaded and hydration/data-fetch has run. Earlier run's 11.8–16.5 s reproduced and exceeded.
- **Evidence:** `perf-vitals.json`, `_scripts/perf2.log`.
- **Suspected:** bundle/payload size and late client-render of primary content — `src/routes/__root.tsx` route chunk loading *(stale snapshot)*; session detail content rendered post-fetch.

### D-316 · P2 · lane-DESIGN-v4 · Excessive mobile payload (4.3–7.0 MB) per page
- **Steps:** same cold mobile loads; sum `transferSize` over Resource Timing.
- **Expected:** a lean mobile first load (well under ~2 MB).
- **Actual:** `/login` **7.04 MB** / 22 resources, `/` 4.60 MB / 56, PDP 4.55 MB / 60, `/sessions/<id>` 4.31 MB / 17. `load` event 19–21 s on all four.
- **Evidence:** `perf-vitals.json` (`transferKB`, `resourceCount`, `loadMs`).
- **Suspected:** oversized images/bundles on the login hero (`IMG.h-40.w-40`) and route JS.

### D-317 · P2 · lane-DESIGN-v4 · PDP interaction latency (INP 560 ms — "poor") under Slow-4G
- **Steps:** load PDP on the mobile profile, drive 3 real (trusted) clicks via Playwright, read the Event Timing buffer.
- **Expected:** INP ≤ 200 ms ("good"); ≥ 500 ms is "poor".
- **Actual:** **INP 560 ms** throttled (vs 56 ms unthrottled); 61 event entries. Other pages 72–168 ms.
- **Evidence:** `inp.json`, `_scripts/inp.log`.
- **Suspected:** PDP option-sheet/variant JS work on the main thread — PDP client bundle.

### D-318 · P3 · lane-DESIGN-v4 · Unresolved dynamic i18n key `store.kind.digitalDownload` rendered into a hidden store-grid node (all locales)
- **Steps:** load `/store` in all 7 locales; scan DOM for key-shaped standalone text (dictionary-independent).
- **Expected:** no raw i18n keys in the DOM; product "kind" labels localised.
- **Actual:** 2 nodes per `/store` render the literal key `store.kind.digitalDownload` in **every** locale (en included). The key is **not defined** in any dictionary and the containing subtree is hidden (`bodyInnerTextHasKey=false`, hidden ancestor DIV) — so it is **not visible on load**, but it is a latent raw-key bug that will surface if the container is revealed. `en` and `ms` are equally affected → not a locale-specific gap.
- **Evidence:** `rawkey-generic.json`, `probe-rawkey.json`, `probe-rawkey-deep.json`, `rtl-measure.json` (store `clipped` entries), `probe-rawkey-ar-store-375.png`.
- **Suspected:** store product-card kind label using a dynamic key `t(\`store.kind.${kind}\`)` with no `store.kind.*` entries — component not present in local snapshot *(stale snapshot)*; live store grid card.

### D-319 · P2 · lane-DESIGN-v4 · Tap targets below 44×44 on high-traffic mobile screens
- **Steps:** scroll-aware audit at 375×812 (`tap-targets-v2.json`); 68 of 1387 in-viewport controls measure < 44 px in at least one axis after crediting `.tap-44` pseudo-expansion.
- **Expected:** ≥ 44×44 px (per §15).
- **Actual (worst offenders):** session unit toggles **°C/°F 35×23, EU/US 36×23**; session profile-avatar button **32×32**; Qibla compass/location buttons **118×32 / 110×28**; Leaflet mosque markers **28×28**; league tab chips **~99×33**; `/leagues` filter chips **109×36**; organizer console chips **70–103×30** and season input **64×30**; profile filter chips **50–112×29**; "Daily/Weekly" **69×34**; profile icon buttons **40×40**.
- **Evidence:** `tap-targets-v2.json`, `taptarget2-*.png`.
- **Suspected (stale snapshot):** `src/components/sessions/WeatherCompanion.tsx:376,411,415` (`rounded-full px-2.5 py-1` → 23 px tall); `src/components/identity/PlayerAvatar.tsx:184` (32×32); `src/components/sessions/PremiumSessionMap.tsx` (`min-h-7`/`min-h-8`); `src/routes/leagues.index.tsx` (`min-h-9`); `src/routes/leagues.$leagueId.console.tsx`.

### D-320 · P3 · lane-DESIGN-v4 · Controls below the WCAG 2.5.8 (24×24) minimum
- **Steps:** same audit; filter controls with an effective height < 24 px.
- **Expected:** ≥ 24×24 CSS px (WCAG 2.5.8 AA).
- **Actual:** 15 nodes < 24 px: session unit toggles **°C 35×23, °F 33×23, EU 36×23, US 36×23**; `© OpenStreetMap contributors` 130×12; session "Scroll to the session map…" 194×16 and "Surau Jamal Al-Surur…" 279×16; PDP "Contact ILWIR support" 153×20; profile "0 Honours" 59×17, "View all →" 95×15 & 52×17, "How it works" 125×17; settings "Use this" 83×23 and "Read" 34×15; console "Unpublish" 55×16 (the inline-link exception may apply to some).
- **Evidence:** `tap-targets-v2.json` (fails with `h<24`).
- **Suspected (stale snapshot):** Leaflet attribution in `src/components/sessions/PremiumSessionMap.tsx`; profile card links in `src/components/profile/*`; `src/routes/leagues.$leagueId.console.tsx`.

### D-321 · P3 · lane-DESIGN-v4 · Floating "PLAYBOOK 1/4" chip overlaps checkout form fields at 375 px
- **Steps:** populate cart → open `/checkout` at 375×812 and at 375×512 (keyboard emulation).
- **Expected:** floating promo chip must not cover form controls.
- **Actual:** the fixed chip (`position:fixed … z-[44]`) sits over the Country select at 375×812 and over the Phone/Address fields in the keyboard view (`co-checkout-375.png`, `co-checkout-kbd-375.png`), obscuring labels/inputs.
- **Evidence:** `checkout-flow.json`, `co-checkout-375.png`, `co-checkout-kbd-375.png`.
- **Suspected (stale snapshot):** `src/components/membership/PlaybookPill.tsx:64-66` (`fixed bottom-[var(--floating-safe-bottom)] left-3 z-[44]`).

---

## BLOCKED

None. (HitPay sandbox was not needed for this lane.)

## NOT DONE

1. **True virtual-keyboard behaviour** — headless Chromium exposes no real IME; the keyboard was emulated by a −300 px viewport (`visualViewport` resize could not be driven). Results for `/login` and populated `/checkout` are proxies, not device captures.
2. **Lighthouse itself** — `lighthouse` / `chrome-launcher` are not installed in this workspace, so CWV were captured with native `PerformanceObserver` + CDP; numbers are not directly comparable to a Lighthouse report (no simulated-throttling model), only to a real device profile.
3. **Joined-state QR pass countdown** — P1 is not joined to any surviving session (S6 left, others cancelled), so the post-join "QR unlocks 30 min before kickoff" timer could not be captured live; the anon kickoff countdown was verified instead.
4. **Real Android device pass** — all 375 px work is emulated (Pixel 7 UA, DPR 2).

## NEXT

1. Ship a size budget for the mobile entry: the login bundle (7.0 MB) and home/session/PDP (4.3–4.6 MB) are the direct cause of D-315/D-316 — code-split route chunks and serve responsive/AVIF images.
2. Give PDP option interactions a main-thread budget (D-317, INP 560 ms) — defer non-critical variant work.
3. Define a single token for the 44 px tap minimum and apply it to WeatherCompanion unit toggles, league/console/profile chips, and the Qibla controls (D-319/D-320).
4. Raise the raw-key gate to also fail on **dynamic** `t(\`prefix.${x}\`)` keys, which is how `store.kind.digitalDownload` (D-318) slipped past `src/test/i18n-no-missing-keys.test.ts`.
5. Fix the floating Playbook chip z-index/offset on `/checkout` (D-321).
6. Re-run D-315/D-316 after the bundle diet to confirm LCP < 4 s.

## SKILLS TABLE

| Skill | Status | Notes |
|---|---|---|
| `qa` | Applied | Structured pass/negative-control methodology; every absence claim backed by an injected control. |
| `browser-qa` | Applied | Playwright (chromium-1243) harness for responsive, RTL, keyboard and CWV capture. |
| `webapp-testing` | Applied | Live route recon, DOM measurement functions, screenshot artifacts. |
| `design-html` / design review | Applied | Visual inspection of 375/1440 and RTL screenshots; spacing/tap/hierarchy audit. |
| `hitpay` | Not used | No payment surface required by this lane. |

## SELF-SCORE: 8.5 / 10

**One-line reason:** All §15 cases executed live with non-vacuous negative controls (overflow detector, i18n detector) and full measurement JSON + 178 screenshots; docked 1.5 because CDP network throttling is broken in this build (mobile profile had to be re-implemented via request interception, so CWV are not Lighthouse-comparable) and the joined-state QR countdown plus a true virtual keyboard could not be captured.
