# ILWIR SPORTS — Design + i18n Audit (gstack-designer, 2026-10-05)

- Code: `D:/app/ilwirsports2/_codex_work/phase-c-0929` at **a4888e3c2**. Live site: https://ilwirsports.app (same SHA per collector).
- Inputs: the previous designer run's artifacts in this folder (`i18n-audit.json`, `design-shots-all.json`, 20 PNGs). Nothing was collected again. Everything here is a read-only analysis.
- Anything marked **UNVERIFIED** is inferred and has not been reproduced.

---

## 0. Read this first: how much of the evidence is usable

| Evidence | Valid? | Why |
|---|---|---|
| `prod-store-m`, `prod-pdp-physical-m`, `prod-pdp-physical-buyarea-m` | **Valid** | Live site rendered fully. No console errors and no leaked i18n keys. |
| `local-store-m/-d`, `local-store-ar-m`, `local-cart-*`, `local-checkout-*` | Valid, with caveats | The page renders. The local dev "Backend errors" overlay is visible (dev only, not shown on prod). |
| **All `local-pdp-physical-*`** (m, d, buyarea-m/d, ar-m, ar-buyarea-m, reduced-m, 414, 430) | **INVALID for buy-area judgement** | Every one of them shows the PDP error page ("This piece hit a snag"). The local env is missing `SUPABASE_SERVICE_ROLE_KEY`, and the crash is thrown from `<TrustRow>` (see V1). |
| `local-admin-store-d` | Auth-blocked | Shows the "Admin console / Restricted area · staff only" sign-in card. `local-admin-store-m` failed with `ERR_EMPTY_RESPONSE`. **The admin store page itself was not audited.** |
| `sticky.visible:false` in the JSON | **Measurement artifact** | The script tests `!!el.offsetParent`, and that is always null for `position:fixed` elements. The prod screenshot shows the bar visible. |
| `prod-*-buyarea-m` scroll position | Artifact | `scrollTo` targeted the first `pdp-primary-cta`, which is the hidden desktop CTA (`hidden lg:block`). The page never scrolled, so this PNG shows the top of the page, not the buy area. |

Because of this, desktop and RTL views of the PDP buy area have **no valid screenshot**. The verdicts in those cells below come from reading the code and are marked accordingly.

---

## 1. i18n: real defects vs false positives

### 1.1 Totals triage

| Audit bucket | Raw | Real defects | False positive / acceptable | Notes |
|---|---|---|---|---|
| missing / empty / dupes / extraKeys | 0 / 0 / 0 / 0 | 0 | — | Key coverage is complete. |
| **placeholderMismatch** | 7 | **0 runtime bugs** | 7 | All 7 are intentional CLDR grammar (see 1.2). |
| **shadowedByEnSpread** | 72 | **72 (12 keys × 6 locales)** | 0 | Membership status copy is English in every non-en locale. **P1.** |
| wrongScript (ar/ur) | 53 | 24 duplicate the shadowed keys. Another ~14 need an owner decision (pillars/feature names). | 15 (DuitNow, HitPay, DuitNow QR, `you@example.com`) | — |
| identicalLikelyUntranslated | 225 | 72 membership (same as above) + ~8 genuine (ms "Fallback", "Trending"; id "Reward {code}…", "Host", "Hosting"; fr "Active"?) | ~145: brand/payment, Islamic loanwords valid in ms/id/tr/fr (Iman, Ikhlas, Salah, Deen, Qibla, Barakah), valid French cognates (Photo, Messages, Mentions, Distance, Collection(s), Notifications, Public, Patience, Progression, Tags, Extras, "{count} sessions") | — |
| mojibake | 11 lines | **0 user-facing** | 11 | 5 are damaged `�` in code comments (`admin-leagues.functions.ts:455,460`, `leagues.functions.ts:1191`, `tournament-registrations.functions.ts:439`, `015-product-authority.test.ts:319,333`). 4 are test descriptions with `â€”`. `admin-product-editor-prelaunch.test.tsx:198` is an intentional guard regex. The two i18n dictionaries were scanned for U+FFFD/`â€`/`Ã`: **0 hits**. The garbled text you see in console dumps is just the terminal code page. |
| hardcoded strings | 1705 / 85 files | **~544 in public UI**, of which **~90 are on the purchase path** (see 1.4) | 1161 in admin routes (staff-only, English acceptable, P3); ~7 dev tools/debug | jsx-text 1206 · attr 361 · call 138 |

### 1.2 Placeholder mismatch: all 7 entries (none is a runtime bug)

| # | Locale | Key | file:line | Value | Verdict |
|---|---|---|---|---|---|
| 1 | ms | `clubs.count.members.one` | `src/lib/i18n.tsx:2099` | `{count} ahli` (en `1 member` has no `{count}`) | OK. The locale interpolates a count that is always passed (`ClubCard.tsx:143`). |
| 2 | ar | `clubs.count.members.two` | `src/lib/i18n.tsx:3104` | `عضوان` | OK. Arabic dual leaves out the numeral. `i18n-plurals.test.ts:25` covers it. |
| 3 | ar | `store.pdp.bundleAdded.one` | `src/lib/i18n.tsx:6518` | "added one item" (no `{count}`) | OK grammar. **Side issue (P3):** `ProductDetail.tsx:2139-2141` picks `.one`/`.many` with `added === 1`, which bypasses CLDR (`pluralKey`, `i18n.tsx:6902`). Arabic 2 items therefore gets the plural form instead of the dual. |
| 4 | ar | `profile.stats.activity` | `src/lib/i18n.tsx:6682` | `نشاط واحد` | OK grammar. No consumer found in `src/` (UNVERIFIED that it is a dead key). |
| 5 | ar | `commerce.lineIssue.summary.one` | `src/lib/i18n-domain-resources.ts:624` | "one product needs…" | OK. |
| 6 | id | `clubs.count.members.one` | `src/lib/i18n.tsx:3868` | `{count} anggota` | OK (same as #1). |
| 7 | ur | `profile.stats.activity` | `src/lib/i18n.tsx:6682` | `ایک سرگرمی` | OK. |

**Recommendation:** teach `i18n-audit.mjs` that `.one/.two/.zero` variants may drop `{count}` in ar/ur, and that a locale may add `{count}`. That turns this bucket into 0 noise.

### 1.3 Real defect table: translated content

| Sev | Defect | file:line | Locales | Evidence |
|---|---|---|---|---|
| **P1** | 12 `membership.*` status strings exist only in `en`. Each locale does `...en` and never overrides them, so users see English. | en `src/lib/i18n-domain-resources.ts:29-40`; spreads at `:309` ms, `:604` ar, `:892` id, `:1187` tr, `:1478` ur, `:1770` fr | ms ar id tr ur fr (72) | Consumers: `PerkGate.tsx`, `EarlyAccessGate.tsx`, `PlayerCard.tsx`, `PlayerCardExportSheet.tsx`, `AiConfirmCallsPanel.tsx`, `FixturesBody.tsx`, `clubs.new.tsx`, `clubs_.$clubId.teams.new.tsx`. These are error/gate states, exactly when clarity matters most. |
| **P2** | `store.title` diverges by locale: en says "Official Store", the others say "House Store" (`متجر House`, `Kedai House`, `Toko House`, `House Mağazası`, `ہاؤس اسٹور`, `Boutique House`). Arabic mixes Latin "House" inside an RTL h1. | `i18n-domain-resources.ts:51` vs `:349,644,932,1227,1518,1810`. A second `store.title` also exists at `i18n.tsx:6231` ("ILWIR Store"). | 6 | `local-store-ar-m.png` h1 = "متجر House". Pick one name and remove the duplicate key. |
| P3 (owner decision) | PDP pillar labels are in Latin script in ar/ur: Iman, Leadership, Workrate, Ikhlas, Respect | `i18n.tsx:6446-6454` | ar ur (+ English words in ms/id/tr/fr) | If they deliberately mirror the crest printed on the jersey, keep them as brand marks. If not, translate (e.g. ar إيمان / إخلاص / قيادة / احترام). |
| P3 (owner decision) | Feature names left in English: "King Stay", "Golden Week", "Golden", "Barakah" | ar `i18n.tsx:2737,2751,2756,2781,3087`; ur `:5155-5158,5380` | ar ur | "Barakah" in Latin inside an Arabic UI reads oddly (بركة). |
| P3 | Genuine leftovers | identical list | ms "Fallback", "Trending"; id "Reward {code} (-{percent}%)", "Host/Hosting" | — |

### 1.4 Real defect table: hardcoded English on the purchase path (P1/P2)

Top files overall are admin (`admin.store.products/-product-dialog.tsx` 133, `admin.store.settings.tsx` 83, `admin.store.brain.tsx` 62, `admin.store.boosts.tsx` 51, `admin.store.homepage.tsx` 51, …). They are staff-only, so P3. Public UI is where this matters:

| Sev | file:line | Hardcoded text (sample) | Why it matters |
|---|---|---|---|
| **P1** | `src/routes/checkout.guest.tsx:399-746` (~30 strings) | labels `Email`, `Full name`, `Phone`, `Address`, `City`, `Postcode`, `Country` (`:586-652`), "Encrypted payment" `:517`, "Promo code (optional)" `:668`, "Review kit" `:736`, consent line `:746` | The whole guest checkout form is English in all 7 locales. It is the highest-intent conversion screen. |
| **P1** | `src/components/store/ProductPersonalization.tsx:66-207` (~25 strings) | "Make it yours" `:86`, "Printed name" `:103`, "Player number" `:122`, "Kit price" `:198`, "Delivery is calculated at checkout." `:206` | This is the kit configurator on the PDP buy path (imported at `ProductDetail.tsx:43`). |
| P1 | `src/components/store/ProductDetail.tsx:1681`, `:1846`, `:1219` | "Kit printing is temporarily unavailable.", "Finish your kit details to continue.", aria "Back" | Blocking-reason copy next to the CTA. |
| P2 | `src/routes/_tabs.product.$slug.tsx:350-351` | "This piece hit a snag" / "Try again, or head back to the store." | Visible in English in `local-pdp-physical-ar-*.png` with RTL punctuation flipped (".Try again…"). |
| P2 | `src/components/store/Checkout.tsx:420`, `:443` | "Sign in to complete checkout with your account.", "Couldn't load checkout" | Visible in `local-checkout-m.png`. |
| P2 | `src/routes/checkout.success.tsx:204-543` (~20) | "Continue shopping", "View my orders", "Your downloads", "Limit reached", toast `:423` | Post-purchase receipt. |
| P2 | `src/components/PersonalMotivation.tsx:110,182,194,197,214` | "For you · {tier} · Lv {level}", "Stay ready — your next milestone is closer than you think.", "Rewards" | Visible in English on AR /store (`local-store-ar-m.png`). The trailing period renders at the start (".is closer than you think") because there is no `dir="auto"`/`<bdi>`. |
| P2 | `src/components/store/ActiveOrderNudge.tsx:64-77`, `Storefront.tsx:273,277`, `Cart.tsx:574`, `PowerUpRail.tsx:68-83` | "Order #", "Track order", "My orders", "POWER-UPS", "Boost Your XP" | Storefront chrome. |
| P3 | `src/components/layout/TopBar.tsx:179`; `components/seo/InternalLinkGraph.tsx:24` | aria "Toggle Barakah mode"; "Explore the network" | A11y labels and SEO footer. |
| FP | `DevPdpTools.tsx:*`, `Storefront.tsx:1062-1064` (debug), `ProductVideo.tsx:71` (console) | — | Dev/debug only (UNVERIFIED that `Storefront.tsx:1062` is dev-gated). |

**Real i18n defect count: 72 untranslated membership strings (P1), ~90 hardcoded purchase-path strings (P1/P2), 1 store-title naming drift (P2), ~22 owner-decision Latin brand/feature terms (P3), ~8 genuine leftovers (P3). Placeholder runtime bugs: 0. User-facing mojibake: 0.**

---

## 2. Visual findings

### 2.1 Measurements (`design-shots-all.json`, 21 runs)

- **No horizontal page overflow:** `docW == vw` on every page and width (375/414/430/1280). The "overflowers" are decorative (`w-[140vw] blur-3xl` glow, amber blobs), sideways-scrolling chip rails, and gallery slides. All are false positives.
- **Leaked i18n keys: 0** on every page. **Mojibake in DOM: 0.**
- **Prod console errors: 0** on store and PDP.
- **Sticky bar (prod PDP, 375): h = 81px.** The budget is ≤80 (T083). The comment at `ProductDetail.tsx:2400-2402` adds up 4+16+4+44+12 = 80 but leaves out the 1px `border-t` on the bar container (`ProductDetail.tsx:2390-2396`). **P3, 1px over budget.** Fix: `border-t-0` with an inset shadow, or `pt-[3px]`.
- **Primary CTA (mobile): 44px tall**, label "Choose your printing" (kit product). Meets the 44px standard.
- **Trust strip (prod, 375):** 3 instances. Only the in-flow mobile one (`pdp-buy-trust-strip-mobile`) is visible: 352×54px at page y≈2120, text "Secure checkout · Tracked delivery · 14-day help". The desktop-inline one and the in-bar one are hidden below lg / below 420px, as designed.
- **Small targets (<44px):** 15–21 per page. Real: footer "Explore the network" chips at 32px (`InternalLinkGraph.tsx`), "Contact ILWIR support" at 153×20 (source not located, UNVERIFIED), header logo link at 36px, Notifications at 36×36. The "Toggle Barakah mode" 32×24 entry is a false positive: it has a `tap-44` ::after hit area (`styles.css:688-697`). WCAG 2.2 AA (24px) passes everywhere. The project's 44px standard fails on the footer chips and the support link.
- **Reduced motion:** `local-pdp-physical-reduced-m` reports 0 animating elements (it is the error page, so this does not cover the real PDP). `/store` without reduced motion runs 7–13 animations. Reduced-motion /store was **not measured**.
- **Hydration:** `local-store-ar-m` logged "Hydration failed because the server rendered text didn't match the client". `local-pdp-physical-ar-*` logged an attribute mismatch. Likely cause: SSR renders `en`/`ltr`, then the client switches to `ar`. **UNVERIFIED on prod** (prod was only captured in en).

### 2.2 Per-screenshot findings

| Screenshot | Finding | Sev |
|---|---|---|
| `prod-pdp-physical-m` / `prod-pdp-physical-buyarea-m` (375) | Clean premium render: gallery 1/4 with zoom, thumbnails, "ILWIR EDITION" eyebrow, title, Share. The docked bar shows title + **MYR 79.00** + gold CTA "Choose your printing". **No trust icons in the docked bar below 420px** (by design). The 3-icon strip lives in the page flow at y≈2120, about 2.6 screens down, not "directly above Buy" at first view. The buyarea crop never scrolled (artifact), so the in-flow strip is **not visually confirmed** (DOM confirms 352×54 visible). | P2 (owner intent only partly met on 375/414) |
| `prod-store-m` | Clean. Price "MYR 79" on the hero vs "MYR 79.00" in the PDP sticky bar: inconsistent price format. | P3 |
| `local-pdp-physical-*` (all 9) | **Whole PDP replaced by the error page.** The console says the error occurred in `<TrustRow>`. Cause: `TrustRow.tsx:26-31` `useQuery` inherits the global `throwOnError: (e) => !isAuthError(e)` (`lib/query-client.ts:322`). So a failed `getStoreTrustSettings` call (`lib/store-trust.functions.ts:15-33`, which uses `supabaseAdmin`) propagates to the route boundary, even though TrustRow already has i18n fallback copy. Locally the trigger is the missing env. **On prod, any `store_settings` failure (RLS, timeout, migration drift) would blank every PDP.** Fix: `throwOnError: false` on that query (it is decorative and already has a fallback). | **P1 (resilience/revenue)** |
| `local-pdp-physical-ar-m` / `-ar-buyarea-m` | Error page in RTL: header mirrors correctly (logo right, icons left) and the overlay is right-aligned. The copy is English (`_tabs.product.$slug.tsx:350`) with a leading period ".Try again, or head back to the store" (bidi). The RTL buy area **could not be judged**. | P2 |
| `local-store-ar-m` | RTL is broadly correct: `dir=rtl lang=ar`, bottom nav mirrored (Home on the right), chips start from the right, search icon on the right, Arabic tagline. Defects: h1 "متجر House" mixes scripts; the PersonalMotivation card is English with a misplaced period (".is closer than you think"); the "FOR YOU · ROOKIE · LV 1" eyebrow is English; the "طلب مسبق" pre-order badge and "الإصدار المميز" featured badge crowd the jersey title art on the hero. | P2 |
| `local-checkout-m` (signed out) | The /checkout restricted state says "**Sign in to view your cart**" on the checkout page (it reuses `cart.signIn`, `Checkout.tsx:419`). The subtitle is hardcoded English (`:420`). **No guest-checkout link**, even though `routes/checkout.guest.tsx` exists. Large empty area, then the footer "Explore the network" chips (32px targets). | P1 (conversion) / P2 (copy) |
| `local-admin-store-d` | Auth-blocked: "Admin console · Restricted area · staff only" with email/password/Google sign-in. The card is visually clean. **The admin store page was not audited.** `-m` failed with `ERR_EMPTY_RESPONSE`. | n/a |
| `local-pdp-physical-buyarea-d` | Error page plus the dev overlay. The desktop trust strip is **not visually verified**. From code it renders inside the inline CTA block directly above `pdp-primary-cta` (`ProductDetail.tsx:1790` → `:1793`, container `hidden lg:block` `:1756`). | UNVERIFIED |

### 2.3 Trust strip above Buy: verdict

| Viewport | Where the 3 icons are | Directly above Buy? | Evidence |
|---|---|---|---|
| 375 / 414 (below 420px) | In page flow (`ProductDetail.tsx:1748-1751`, `lg:hidden`). The docked bar has none (`:2430` is `hidden min-[420px]:block`). | **No.** Buy is docked at the bottom from first paint. The strip only sits above it after scrolling to ~y 2120. | prod DOM measurement |
| 420–1023 | Inside the docked bar, compact 10px (`:2428-2432`) | Yes. But the bar then also adds stepper + benefit + psych lines, so it is well over 80px (UNVERIFIED height; local 430 shot is the error page). | code |
| ≥1024 (lg) | Inline above the CTA (`:1790`) | Yes | code only (UNVERIFIED visually) |

---

## 3. Conversion review: PDP buy area vs Shopify / Nike / Decathlon practice

Brand rules respected so far: there are **no countdowns, stock counters, star ratings or review counts** in the PDP code or the prod render. The psych lines (`store.pdp.psych.*`, `i18n.tsx:6456-6458`: "Wear the code. Carry the crest.", "The balanced pick…") are identity copy, not urgency. Good. Keep it this way.

How it compares:
- Nike and Decathlon put **delivery/returns reassurance and an honest delivery estimate right next to Add to Bag**, plus a **size guide link next to the size picker**.
- Shopify Dawn shows **accepted payment marks** and a trust line under the button.
- All three keep a **single, explicit CTA label with the price** on a sticky mobile bar.

Recommendations, ordered by expected impact (honest-only):

1. **P1: Don't let decoration kill the PDP.** Set `throwOnError: false` in `TrustRow.tsx:26`. Today, a trust-settings failure takes down the buy page.
2. **P1: Add a guest-checkout path on the signed-out /checkout** (`Checkout.tsx:416-428`). Offer "Continue as guest" alongside Sign in, and fix the "view your cart" title. Every major reference store offers guest checkout.
3. **P1: Localise the purchase path** (`checkout.guest.tsx`, `ProductPersonalization.tsx`, `ProductDetail.tsx:1681/1846`). A Malay or Arabic shopper currently hits an English form at the moment of payment.
4. **P2: One honest source for the returns claim.** `BuyTrustStrip.tsx:38` plus `i18n.tsx:6364` hardcode "14-day help", while `TrustRow` (`ProductDetail.tsx:1874`) renders `store_settings.returns_policy_text`. If the owner changes the policy in admin, the strip will contradict it. Drive the strip label from `store_settings` (or assert they match in a test), and drop whichever row duplicates the other.
5. **P2: Below 420px, make reassurance reachable without 2.6 screens of scrolling.** Within the 80px budget, swap the sticky title (already on screen as the h1) for a 16px single-line micro-strip ("🔒 Secure · Tracked · 14-day"). Or place the in-flow strip directly under the price/variant block instead of at the end of the buy area.
6. **P2: CTA clarity for kits.** "Choose your printing" is a step, not a purchase. Consider "Choose printing · MYR 79" and a "Step 1 of 2" hint, so the price is attached to the action the way Nike/Decathlon do it.
7. **P3: Show accepted payment marks** (DuitNow / HitPay, which really exist in checkout) under the desktop CTA. This is honest Shopify-style reassurance.
8. **P3: Use one price format** (MYR 79 vs MYR 79.00) across the store card, PDP and sticky bar.
9. **P3: Pre-order honesty.** The store hero shows "PRE-ORDER". The PDP should state the real ship window from data next to the CTA (UNVERIFIED whether it does; no valid PDP buy-area shot).
10. **Do not add** ratings, review counts, "X left", "selling fast" or timers until real data exists. If social proof is wanted, use real facts only (e.g. clubs actually wearing the kit, with permission).

---

## 4. Method / skills

- Analysis was done with node/python one-liners over the existing JSON and visual reading of 9 PNGs (prod-pdp-buyarea-m, local-pdp-buyarea-m/-d, local-pdp-ar-buyarea-m, prod-store-m, local-store-ar-m, local-admin-store-d, local-checkout-m), plus source greps at a4888e3c2.
- No skill files were loaded via the Skill tool. I worked from the gstack-designer role brief only.
