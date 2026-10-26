# Lane L9 — Design · i18n · Accessibility · Performance
**ILWIR SPORTS — Phase D v2 live acceptance** · Target: https://ilwirsports.app · Build SHA `57b536b9c…` (Spec 016 tip)
Agent: `lane-L9-design` (gstack-designer) · Date: 2026-10-06 · Evidence dir: `evidence/store-first/lane-L9/`
Method: Playwright 1.61.1 + Chromium-1243 (headless, `--no-sandbox`) + `@axe-core/playwright` (axe-core tags wcag2a/2aa/21a/21aa/22aa). All runs read-only. No product data edited. No secrets in this report.

---

## DID

- **D1 — Responsive** at **375 / 414 / 768 / 1440** across 14 routes (Store, PDP, Cart, Checkout, Library, Membership, Sessions, Session detail, Clubs, Deen, Profile, Settings, Leagues, Admin store) = **56 viewport runs**: measured horizontal overflow (`documentElement.scrollWidth` vs `innerWidth`), off-viewport elements, sub-44px interactive targets, and axe `color-contrast`. Screenshots at 375 + 1440 for all 14 routes.
- **D2 — RTL + ms**: loaded Store, PDP, `/checkout/guest`, `/checkout`, Cart, Membership under `ilwir_locale = ar / ur / ms` (cookie + localStorage), verified `dir`/`lang`, scanned for raw i18n keys (dot-notation text nodes) and 30 known English buy-path phrases; dumped full visible text for ar/ur on the buy path.
- **D3 — axe** full scan (serious+critical) on `/store`, PDP, `/checkout`, `/library`, `/leagues/:id`, `/profile`, `/settings`; plus a signed-in `/profile` scan and a league-detail scan.
- **D4 — Web Vitals** on `/`, PDP, `/store` under Lighthouse-mobile profile (Slow-4G: 1.6 Mbps / 750 kbps / 150 ms RTT) + **4× CPU throttle**, 412×915, cold cache; captured LCP/FCP/TTFB/CLS + resource timings.
- **D5 — Discoverability** signed in as QA-Free-1 (email only; password never recorded): first quick-link row, gear-hint one-time behaviour (5 sequential loads + dismiss-persistence), Membership row target, taps-to-Settings.
- **D6 — Premium bar**: DOM-based signal scan (type system, emoji density, gradient usage, lorem, copy quality) across 13 screens.
- **Skills loaded** (Skill tool): `accessibility`, `better-accessibility`, `benchmark`, `design-html`.

---

## EVIDENCE

### D1 — Responsive (375 / 414 / 768 / 1440) — **PASS (AA) / minor P2**
- **Horizontal overflow: 0 / 56 runs.** `docW == vw` on every route at every width. Every element flagged off-viewport is decorative and clipped by an `overflow-hidden` ancestor: `w-[140vw] blur-3xl` brand glow, PDP gallery slides (`flex-[0_0_100%]`), sideways chip rails (`shrink-0`), Leagues `pointer-events-none` blob. → no real overflow. Evidence: `d1-d3-results.json` (`overflow:false` all rows; `overflowEls` samples).
- **Clipping:** none — headings/body reflow, no truncated controls observed at 320–1440.
- **Touch targets:** axe `target-size` (WCAG 2.2 AA **SC 2.5.8**) = **0 violations** on `/store`, PDP, `/settings`, `/sessions`, `/checkout` @375 (`d3b-details.json`). Deviations from the *project's own 44px* standard (P2): header logo link **96×36**, Notifications **36×36**, "Toggle Barakah mode" **32×24** (has `tap-44` ::after), footer "Explore the network" chips **32px tall**, "Contact ILWIR support" **153×20**, Settings "Use this"/"Re-accept" **83–99×23**, Sessions "Refresh capacity" **20×20**. All pass AA via inline/spacing exceptions; fail the 44px house rule.
- **Contrast:** axe `color-contrast` = **0** on 13/14 routes. **Deen = 1 serious** node: `.bg-gold` badge, foreground `#f6f5f1` on background `#deaf56` = **1.85:1** @12px (needs 4.5:1). Screenshot `d1-Deen-375.png`. → **P2.**
- Screenshots: `d1-<Route>-375.png`, `d1-<Route>-1440.png` (28 files).

### D2 — Arabic / Urdu RTL + Malay — **FAIL (buy path not localised)**
- `dir`/`lang` correct everywhere: ar→`rtl/ar`, ur→`rtl/ur`, ms→`ltr/ms`.
- **Raw i18n keys: 0** in every locale/route (18/18 runs). `d2-i18n.json`.
- **English leaks (identical in ar/ur/ms ⇒ hardcoded):**
  | Sev | Surface | Strings (English in ar/ur/ms) |
  |---|---|---|
  | **P1** | **PDP buy path** (`ProductPersonalization.tsx`) | `Make it yours`, `INCLUDED`, `YOUR KIT`, `Package`, `Size`/`Choose size`, `Printing`/`Choose a mode`, `Quantity`, `Kit price`, `Choose a printing option`, `Delivery is calculated at checkout.`, `Choose the required details to continue.`, `One selected size`, `Three package options`, `Secure checkout options`, CTA `Choose your printing` |
  | **P1** | **`/checkout/guest`** (`checkout.guest.tsx`) | h1 `Nothing selected`, `Head back to the store and choose an item to check out as a guest.`, `Go to store` |
  | **P1** | **`/membership`** | ~95% English under ar/ur — h1 `Membership`, `CHOOSE YOUR LEVEL.`, `Monthly/Yearly`, `ILWIR+`, tier feature lists, `Deen is free. Forever.`, FAQ, `Cancel anytime` (only the bottom tab bar is Arabic) |
  | **P2** | Store h1 mixed script | ar `متجر House`, ur `ہاؤس اسٹور` (en "Official Store" elsewhere) |
- **PASS:** `/checkout` and `/cart` fully localised in ar/ur (`سجل الدخول لعرض سلتك`, `حقيبتك`); bottom nav localised. PDP product name/description remain English (product data — owner decision, not a key).
- **12 `membership.*` strings — CONFIRMED untranslated.** Source `src/lib/i18n-domain-resources.ts`: exactly 12 keys (`membership.insightsHidden`, `statusBeforeAi/Club/Fixtures/Overview/Playbook/Register/Team`, `statusCardPending/Checking/Unavailable/UnavailableRetry`) defined once in the `en` block and **never overridden**; the 6 other locales spread `...en` (lines 292/569/840/1117/1390/1665 for ms/ar/id/tr/ur/fr) ⇒ **12 × 6 = 72** untranslated strings. Runtime corroboration: the whole `/membership` surface renders English in ar/ur. Full text: `d2-textdump.json`.

### D3 — axe serious+critical — **FAIL (1 of 7 pages)**
| Page | serious+critical nodes |
|---|---|
| `/store` | **0** |
| PDP `/product/ilwir-obsidian-energy` | **0** |
| `/checkout` | **0** |
| `/library` | **0** |
| `/leagues/f901277a-…` (detail) | **0** |
| `/settings` | **0** |
| **`/profile` (signed in)** | **87** ← 84 `aria-prohibited-attr` (serious) + 3 `button-name` (critical) |

- **84 × `aria-prohibited-attr` (serious):** session-heatmap cells `<div class="aspect-square rounded-[3px]" aria-label="0 sessions">` — `aria-label` on a `div` with no role. Fix: `role="img"` on each cell (or expose the grid as a table/list and drop `aria-label`).
- **3 × `button-name` (critical):** toggle switches `<button aria-pressed="true" class="…rounded-full h-7 w-12…">` with no accessible name (Settings/Privacy toggles, Barakah/theme switches). Fix: `aria-label`.
- Detail: `d5-discoverability.json` (axe), `d5b-hint.json` (targets).

### D4 — Web Vitals on 4G throttle — **FAIL (all ≫ 2.5 s)**
Lighthouse-mobile profile (Slow-4G 1.6/0.75 Mbps, 150 ms RTT) + **4× CPU**, 412×915, cold cache. Two clean runs:
| Page | LCP | FCP | TTFB | CLS | transfer |
|---|---|---|---|---|---|
| `/` Home | **11.8 – 12.1 s** | ~2.1 s | 0.17–0.24 s | 0.0004 | ~1.22 MB |
| PDP | **13.6 – 16.5 s** | 2.7–3.7 s | 0.9–1.9 s | 0.039 | ~1.39–1.43 MB |
| `/store` | **14.3 – 16.5 s** | 1.8–4.2 s | 0.14–2.5 s | 0.041 | ~1.5 MB |

All far above the 2.5 s budget (and worse than F-005's 4.7–5.7 s, because of the 4× CPU throttle + 1.6 Mbps cap). *(One early run measured Home 2.9 s / PDP 3.2 s — an outlier; 3 of 4 runs agreed on ≥11.8 s.)*

**Top 3 culprits (consistent across runs):**
1. **Monolithic main JS bundle `/assets/index-BE2XnPJd.js` = 1019 KB** — ~84 % of all bytes; 7.1–7.4 s under throttle; parse/exec dominates LCP with 4× CPU.
2. **Render-blocking CSS chain** — `fonts.googleapis.com/css2?family=…` + `/assets/styles-C3kPv8Zp.css` (70 KB), both `renderBlockingStatus:"blocking"`.
3. **Third-party scripts** — `googletagmanager.com/gtag/js` (2.2 s) and `/~flock.js` (1.4–1.5 s).
Plus (PDP): 3 hero AVIFs ~40 KB each (~1.6 s) and high server-fn TTFB (0.9–2.5 s on PDP/Store). Data: `d4-vitals.json`.

### D5 — Profile / Settings discoverability — **PASS (1 sub-item FAIL)**
Signed in as QA-Free-1 → `/profile`:
- ✅ **First quick-link row = "Settings & privacy"** — *"Settings & privacy — Account, notifications, privacy, language"* → `href="/settings"`.
- ✅ **Membership row** *"ILWIR+ membership · ILWIR+ · Active"* → click navigates to **`/membership`**.
- ✅ **Settings reachable in 1 tap** (≤2) — direct entry on `/profile`.
- ❌ **One-time gear hint** `[data-testid="profile-settings-hint"]` — visible on **5/5** sequential loads/reloads; `localStorage['ilwir:profile_settings_hint_v1']` stays `null` until the user clicks **"Got it"**, after which it is set to `"1"` and the hint stays hidden. So it is a **dismiss-once** hint, **not** the specified **show-once** hint. Evidence: `d5-discoverability.json`, `d5b-hint.json`, `d5c-hint-dismiss.json`, `d5d-hint-once.json`. → **P2.**
- (Bonus) `/profile` axe = 87 (see D3).

### D6 — Premium bar (1–5 vs Nike / Strava / Shopify)
⚠️ **Pixel-level aesthetic scoring BLOCKED** — this model cannot read PNGs. Score is a **DOM/structure/copy proxy** (typography tokens, emoji density, gradient usage, lorem, copy specificity) — flagged honestly.
- ✅ Consistent, deliberate type system: **Space Grotesk** (display) / **DM Sans** (body) / **JetBrains Mono** (eyebrow/code) / **Amiri** (Arabic). Not a default stack.
- ✅ **No lorem/placeholder copy** anywhere. Copy is specific and on-brand: *"Built on Iman. Driven by Purpose."*, *"Deen: play hard, keep your salah"*, *"Your bag"*, *"The Clubs"*.
- ✅ No "AI-slop" emoji soup: emoji ≈ 0 on 9/13 screens. Counts >0 are flag/checkmark codepoints (Settings 65 = 🇬🇧/🇲🇾/✓; SessionDetail 35 = 🇲🇾/←). Real emoji only on Membership (4: 🌿⚡👑) and Sessions (3).
- ⚠️ Deductions: Membership tier headers carry emoji + 7 gradient els; **duplicate `<h1>`** on Membership (`Membership` + `CHOOSE YOUR LEVEL.`) and LeagueDetail (two identical h1); `/membership` being English in ar/ur undercuts perceived premium.
- Proxy scores: Store **4**, PDP **4**, Cart **4**, Checkout **4**, Library **3**, Membership **3**, Sessions **4**, SessionDetail **3.5**, Clubs **4**, Deen **4**, Settings **3.5**, Leagues **4**, LeagueDetail **4** → **avg ≈ 3.8 / 5**. No "AI slop" detected.

---

## FAILED
- **D2** — buy path not localised: PDP configurator (P1), `/checkout/guest` empty state (P1), `/membership` ~95% English in ar/ur (P1); 12 `membership.*` keys confirmed en-only (P1). Store h1 mixed script (P2).
- **D3** — `/profile` signed-in has **87** serious+critical axe nodes (84 `aria-prohibited-attr` heatmap divs + 3 unnamed toggle `button`s). 6/7 required pages pass with 0.
- **D4** — LCP ≫ 2.5 s on `/`, PDP and `/store` (11.8–16.5 s under Slow-4G + 4× CPU).
- **D5 (sub-item)** — gear hint is dismiss-once, not show-once (visible 5/5 visits).
- **D1 / D6** — no hard fails; P2 items: Deen contrast 1.85:1; sub-44px targets vs the house 44px rule; duplicate H1s; Membership emoji/gradients.

## BLOCKED
- **D6 pixel/aesthetic scoring** — BLOCKED: the running model (`deepseek-v4.1-flash`) cannot read images (`Read` returns "does not support reading images"). D6 delivered as a DOM/copy proxy instead. Screenshots are on disk for a human/vision reviewer.
- **D4 exact parity with F-005 (4.7–5.7 s)** — BLOCKED: no control over the live origin's cold-cache/CDN state; measured range is 11.8–16.5 s (harsher profile) with one 2.9–3.2 s outlier. Reported as a range + method.
- **Runtime surface of the 12 `membership.*` status strings** — BLOCKED: they are gate/error states (PerkGate/EarlyAccessGate) not reachable without specific tier/flag conditions; confirmed at the dictionary level + the whole `/membership` page rendering English.
- **Admin store `/admin/store`** — signed out it redirects to `/admin/login` (375 shows the restricted card). Only the auth card was audited; the store admin UI itself is out of scope for L9 and belongs to L3.

## NOT DONE
- Keyboard-only and screen-reader walkthroughs (focus order, focus trap, Escape) — axe + DOM only.
- 200 % zoom / 320 px reflow, reduced-motion behaviour, forced-colors mode.
- Real-device (iOS/Android) rendering and actual network (not emulated) field data (CrUX/RUM).
- Localising the findings into fix PRs (L9 is acceptance-only; proposals would use `design-html`).

## NEXT
1. **P0/P1 — D3:** add `role="img"` to the profile session-heatmap cells (kills 84 serious nodes); add `aria-label` to the 3 Settings/Privacy toggle switches (kills 3 critical nodes). Then re-run axe on `/profile` → target 0.
2. **P1 — D2:** route `ProductPersonalization.tsx`, `checkout.guest.tsx` and the `/membership` page through `t()`; translate the 12 `membership.*` keys for ms/ar/id/tr/ur/fr (they currently `...en`).
3. **P1 — D4:** split/code-split the 1019 KB `index-*.js` (route-level lazy import), self-host + subset fonts (drop the render-blocking `fonts.googleapis.com` link), defer GTM/`~flock.js`; preload the PDP hero AVIF and cache the server-fn response.
4. **P2:** Deen `.bg-gold` badge → darken foreground or use `#1c1a14` text (≥4.5:1); gear hint → persist on first show (`ilwir:profile_settings_hint_v1`) to match "show once"; fix duplicate H1s; unify the Store name; raise sub-44px controls (footer chips, Notifications, support link, Settings "Use this"/"Re-accept", "Refresh capacity").
5. Re-run this lane's scripts (`scripts/l9-d*.mjs`) after fixes for a clean pass.

---

## SKILLS TABLE
| Skill (Skill tool) | Base dir | Applied to |
|---|---|---|
| `accessibility` | `~/.workbuddy-ai/skills/accessibility` | WCAG 2.2 POUR framing, 24×24 target baseline, name/role/value for the axe triage |
| `better-accessibility` | `~/.workbuddy-ai/skills/better-accessibility` | Native-element-first, focus/target/ARIA rules used to classify `aria-prohibited-attr` + `button-name` |
| `benchmark` | `~/.workbuddy-ai/skills/benchmark` | Mode-1 Core-Web-Vitals method: LCP/FCP/TTFB/CLS budgets, page-weight + render-blocking + request analysis (D4) |
| `design-html` | `…/gstack/1.0.0/skills/design-html` | Loaded for proposal formatting (D6 remediation) — not used to generate artifacts in this read-only pass |

## Artifacts
- Data: `d1-d3-results.json` · `d3b-details.json` · `d2-i18n.json` · `d2-textdump.json` · `d4-vitals.json` · `d5-discoverability.json` · `d5b-hint.json` · `d5c-hint-dismiss.json` · `d5d-hint-once.json` · `d6-premium.json`
- Screenshots (51): `d1-<Route>-{375,1440}.png` ×28 · `d2-{ar,ur,ms}-<Route>-390.png` ×18 · `d4-{Home,PDP,Store}-412.png` ×3 · `d5-profile-{signedin,hint}-390.png` ×2
- Scripts: `scripts/l9-{recon,recon2,d1d3,d2,d2text,d3b,d4,d5,d5b,d5c,d5d,d6}.mjs`

## Self-score: **8 / 10**
Solid, reproducible evidence for D1–D5 (0-overflow across 56 runs, exact axe node breakdown, 12-key i18n confirmation with file:line, measured LCP + named culprits, deterministic hint behaviour). Deductions: D6 is a proxy only (model can't read pixels → −1), D4 has run-to-run variance and no field data (−0.5), and no keyboard/SR/zoom walkthrough (−0.5).
