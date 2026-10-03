# ILWIR SPORTS — UI/UX research + live audit (2026-10-03)

Scope: research plus live inspection only. Not signed in, no forms submitted, no repo edits.
Skill: `ui-ux-pro-max` was **not found**, and the fallback `frontend-design` was **not found** either. The audit ran without a design skill.
Tooling: Playwright 1.61.1 from `phase-c-0929/node_modules`, driving system Chrome through `executablePath`. Bundled Chromium was not installed, so `npx playwright install` was not needed.
Viewport: 375x812 @2x, iPhone UA, touch.
Scripts: `uiux-shots/inspect.cjs` (first pass) and `uiux-shots/inspect2.cjs` (splash pre-dismissed, PDP scroll states).
Artifacts in `uiux-shots/`:
- `*-fold.png` and `*-full.png`: first pass.
- `*-nosplash*.png`: second pass with the splash pre-dismissed.
- `pdp-scroll-{650,1400,2200,3000}.png`: PDP scroll states.
- `report.json`: console errors and failed requests per page.

`*-early.png` and `_audit.json` already existed in that folder from an earlier run, and I left them alone. Source paths below are relative to `phase-c-0929/src`.
Hard rule applied throughout: no fake reviews, counters, urgency or scarcity. Every recommendation uses real data or removes the claim.

---

## 1. Research findings (2025–2026)

| # | Finding | Implication for ILWIR | Source |
|---|---|---|---|
| R1 | Abandonment reasons, excluding "just browsing": extra costs 40%, slow delivery 20%, don't trust site with card 19%, forced account 18%, long checkout 17%, site errors 17%, unsatisfactory returns 13%, total cost not visible up front 12%. Average cart abandonment is 70.22%. | PDP and cart must state delivery cost and window, returns terms, and guest checkout before checkout. Console errors and crashes are themselves a conversion cost. | https://baymard.com/lists/cart-abandonment-rate |
| R2 | An ideal checkout is 12–14 form elements, against an average of 23.48. Better checkout UX can lift conversion by up to 35%. Only 2% of 343 benchmarked sites rate "good". | Keep checkout field count minimal and offer an express wallet or DuitNow early. | https://baymard.com/research/checkout-usability |
| R3 | Show a delivery **date**, not a shipping speed. Baymard found that 41% of sites show only a speed. | Replace "Delivery is calculated at checkout" with a real dispatch window, e.g. "Pre-order: dispatches from {date}". | https://baymard.com/research/product-page · https://www.linkedin.com/feed/update/urn:li:share:7079375210956615680/ |
| R4 | Mobile abandonment runs in the high 70s to mid 80s %. Keep the primary CTA in the bottom two-thirds of the screen. Use inline validation and wallets, and allow guest checkout. Keyboard and safe-area insets can hide the pay button. | Keep the sticky CTA, but make it slimmer. Test with real iOS safe areas. | https://www.mobileviewer.io/blog/mobile-checkout-ux-research |
| R5 | Luxury PDP "5 signals": Desire, Craft, Confidence, Status, Convenience. The Confidence checklist covers zoom, multiple angles, a size guide inside the variant picker, a confirmed delivery date, duties shown up front, a human returns policy and care instructions. The sticky ATC should carry title, variant, price and shipping estimate. Never let a banner cover the CTA. Luxury has the lowest add-to-cart rate of any category (3.23%). | ILWIR already has zoom, gallery, video, size guide and FAQ. It is missing a returns policy, a delivery date and a craft/fabric story above the fold. | https://www.convertcart.com/blog/luxury-product-page-ecommerce |
| R6 | Luxury PDPs should give *more* information, delivered elegantly: provenance, materials, packaging/unboxing, and per-product UGC rather than a review wall. | Replace the empty "Player reviews 0 total" block with real fabric/fit/print-method detail until genuine reviews exist. | https://vervaunt.com/product-page-best-practices-for-luxury-and-premium-brands |
| R7 | Sticky add-to-cart on mobile is reported at +8–15% (vendor claim, treat as directional). Hide it while the inline ATC is in view. | ILWIR has this already. The problem is its height (159px). | https://easyappsecom.com/guides/sticky-add-to-cart-best-practices |
| R8 | Pricing pages should elevate one plan with a short label, default the toggle to the plan you want to promote, state savings explicitly, put risk-reducing microcopy under the CTA, and include an FAQ. Use no more than 4 tiers and state limits in numbers. | ILWIR does most of this. The "MOST POPULAR" label is hard-coded, so it is an invented claim; use "Recommended". "Coming soon" items should not count as tier benefits. | https://www.saasui.design/blog/saas-pricing-page-ui-patterns · https://www.saaspricelab.com/blog/saas-pricing-page-best-practices |
| R9 | ClassPass booking tests (6 users): search felt overwhelming; users were frustrated by unclear pricing, scheduling and fees; navigation after booking was weak. Recommended fixes are a "View schedule" default, fees shown before confirming, and a "My bookings" entry. | Sessions needs a date/time-first browse view and an up-front fee/cancellation line on cards. | https://karloozaeta.com/work/classpass-booking-flow-redesign |
| R10 | Playtomic is positioned as a "digital meeting point": find courts, connect with others, level-matched games. Discovery is availability-first (date → time slots → open matches). | Sessions and Compete should lead with "Tonight / This weekend" time slots, not an 18-chip sport list. | https://www.designrush.com/best-designs/apps/playtomic-app-design · https://playtomic.com/ |
| R11 | Gumroad free products use "$0+" pay-what-you-want: the buyer enters 0 and an email, gets instant access in their Library, and receives a receipt. Free products carry no fee. | A free-claim flow should take one email field, label the CTA "Get it free", grant instant library access, send a receipt, and avoid account walls. | https://gumroad.com/help/article/133-pay-what-you-want-pricing |

---

## 2. Live inspection: global findings

| ID | Finding (evidence) | Fix + file |
|---|---|---|
| G1 | **The intro splash covers the page for 6.5s or more after navigation** on /membership, /sessions, /leagues, /tournaments and /clubs (`*-fold.png` are full-screen logo). It is a `fixed inset-0 z-[200]` overlay with MIN_MS = 4000 and MAX_MS = 5200, counted from mount, not from navigation start. A `/product/` paid-ad landing is **not** exempt. | Play it only on `/` and on PWA standalone launch. Cut MIN_MS to ≤1200 and hide the overlay as soon as `authBoot` resolves. Add `/product/`, `/store`, `/membership`, `/cart`, `/leagues`, `/tournaments`, `/compete` to the bypass list. Files: `components/intro/IntroSplash.tsx:47-49,71`; `lib/intro-splash-scope.ts:17-25`. |
| G2 | The splash renders a `motion.h1` "ILWIR SPORTS", which adds a second H1 to every page (see report.json h1 arrays). | Change it to a `<p>` or `<div>` with `aria-hidden`. File: `components/intro/IntroSplash.tsx:289`. |
| G3 | Anonymous visits fire **401 `_serverFn` console errors** on /cart, /leagues, /tournaments and /clubs (2 on clubs). | Gate auth-only server functions behind `authBoot` user presence, or return `null` for anonymous callers. Callers live in `routes/cart.tsx`, `routes/leagues.index.tsx`, `routes/tournaments.index.tsx`, `routes/_tabs.clubs.tsx`; find which hook by hashing the serverFn IDs from report.json. |
| G4 | /sessions throws **React #418 hydration text mismatch** (pageerror). | Find time-dependent text rendered during SSR. Candidates: `routes/_tabs.sessions.tsx:544` (`Date.now()`) and the Golden Week teaser at `components/sessions/GoldenWeekTeaser.tsx`. Render these after mount, using the same `mounted` guard pattern as line 1149. |
| G5 | The "Ask" FAB (bottom ≈725) overlaps empty-state copy and CTAs on Sessions and Clubs. On Clubs it stacks with the "+ FOUND" FAB over "BROWSE PUBLIC HUBS". | Hide FloatingAskPill when another FAB or an empty-state CTA is visible, or dock it into the header. File: `components/ask-ilwir/FloatingAskPill.tsx`. |
| G6 | Tap targets under 44px: Barakah toggle 32x24 (`components/layout/TopBar.tsx`); compete step dots 14x24 (`components/compete/LeagueSeasonExplainer.tsx`); "Apply to become an organizer" 185x27 (`components/compete/CompeteGuide.tsx`); footer chips 32px (`components/seo/InternalLinkGraph.tsx`). | Set `min-h-11` and pad the hit area with a pseudo-element. |
| G7 | The `home-kit-film.mp4` request is aborted on /store (the file itself returns 200). The video download starts on a mobile store view and is then discarded. | Use `preload="none"` plus a poster, and load the video on intersection. Find the `<video>` via `components/store/ProductVideo.tsx` / `Storefront.tsx`. |
| G8 | No horizontal overflow on any page (scrollWidth = 375 everywhere) and no broken images. | — (strength) |

---

## 3. Per-screen audit (375x812)

### / Home (`routes/_tabs.index.tsx`, `components/home/HomeIntro.tsx`)
Strengths: clear H1 value proposition; emerald primary CTA; privacy-honest location copy ("never tracked in the background").
1. **Three stacked prompts sit above the fold**: the region suggestion, the location unlock card and the "Live near you" card. The hero CTAs then compete with "Enable location". → Show one prompt at a time, in priority order location > region. Files: `components/location/SmartRegionSuggestion.tsx`, `components/LiveNearYou.tsx`.
2. **Copy overclaims next to zeros**: "Live athlete activity updates in real time… radar stays live 24/7" and "LIVE RADAR ACTIVE" sit beside 0 / 0 / 0, while the chip still reads "LOCATING". → When `allZero`, show "No sessions near you yet — host the first one" and drop the "live/24/7" claims. File: `components/LiveNearYou.tsx:349-350`.
3. **The proof tiles show "0 MVPs · players honoured"**. "114 active clubs" also contradicts /clubs, which shows "No open chapters here yet". → Hide any tile with a value of 0. Label clubs precisely, e.g. "clubs (incl. private)". Files: `components/home/GlobalProofTiles.tsx:70-95`; `lib/i18n.tsx:842-846`.
4. Two CTAs ("Open discovery map" and "Discover ILWIR") are near-equal and vague. → Primary: "Find a game near me". Secondary: "How ILWIR works". File: `components/home/HomeIntro.tsx`.

### /store (`routes/_tabs.store.tsx`, `components/store/Storefront.tsx`)
Strengths: premium obsidian/gold hero; search plus category chips; "Digital — nothing to ship" clarity on power-ups; honest empty-locker copy.
1. **"LIMITED RELEASE · NUMBERED"** (`store.dropHint`) and the "Numbered pieces — once the timer hits zero" string are claims with no visible data. → Show them only when the product has a real edition size or end date in its metadata; otherwise remove them. Files: `lib/i18n-domain-resources.ts:62`; `components/store/Storefront.tsx:385`; `lib/i18n.tsx:6436`.
2. **Power-up CTAs read "SIGN IN" three times**, which hides the purchase intent. → "Sign in to activate · MYR 9", plus a one-line explanation of what XP does. File: `components/store/PowerUpRail.tsx`.
3. The hero copy "Crafted for the ones who lead, lift and ship." reads oddly ("ship"). The "FOR YOU · ROOKIE · LV 1" card sits above the products for anonymous visitors. → Hide the motivation card when signed out. File: `components/PersonalMotivation.tsx`. Rewrite the hero line, e.g. "Cut for the ones who lead." (owner to approve the copy).

### /product/ilwir-obsidian-energy (`components/store/ProductDetail.tsx`, 2,676 lines)
Strengths: strong gallery with zoom, video and 4 angles; three clear packages with "Best value"; XS–6XL with an adjacent Size & Fit guide; progressive CTA ("Choose your printing"); real 30-spot founding counter; FAQ covering fit, fabric and care; squad discount explained.
1. **Sticky buy bar is 159px (20% of the viewport)**. At the fold it hides the H1 and the price (`product_…-fold.png`). → Collapse it to one row of about 72px: price, selected package/size, and the CTA. Move the trust rail and the psych line into the inline summary. File: `components/store/ProductDetail.tsx:2049-2160, 2573-2590`.
2. **No returns/exchange policy and no delivery date anywhere on the PDP.** `hasReturns = false` and `hasDeliveryDate = false`, and the page only says "Delivery is calculated at checkout". These map directly to Baymard's 13% and 20% abandonment reasons. → Add a "Delivery & returns" row under the size picker with a real pre-order dispatch window from product metadata, MY shipping fee or threshold, and exchange policy for custom-printed items (name/number printing is usually final sale, so say so honestly). Link it to a new `/shipping-returns` route; only `routes/terms.tsx` exists today. Files: `ProductDetail.tsx` (beside the size grid, ~line 1388); `components/store/ProductPersonalization.tsx`.
3. **Credibility contradictions**. The page shows "POPULAR THIS MONTH" alongside "0/30 filled" and "0 total" reviews. `computeBestSellerIds` takes `max(minProducts=3, top 10%)`, so a product with one paid unit qualifies. "Start here — the first step **most players** take" is an unbacked claim. → Require a real minimum, e.g. `units ≥ N` paid in 30 days, before awarding `best_seller`. Rewrite the psych line without "most players". Hide the empty reviews block; show "Reviews open after first deliveries" in small text. Hide the founding progress bar at 0 but keep "30 founding places". Files: `lib/store-badges.server.ts:192`; `lib/i18n.tsx:6360` (`store.pdp.psych.*`); reviews block in `ProductDetail.tsx` (`store.product.reviews`); founding card at `ProductDetail.tsx:1233-1245`.
4. The store says PRE-ORDER, but no pre-order chip or dispatch window is visible in the PDP fold. → Add a "Pre-order · dispatches {window}" chip next to the price when `product.preorder`. File: `ProductDetail.tsx:731`.

### /cart (`routes/cart.tsx`, `components/store/Cart.tsx`)
Strengths: an elegant empty state with a single gold CTA.
1. Throws a 401 console error when signed out (G3).
2. The empty bag is a dead end with a large void beneath it. → Show the featured kit card and "Guest checkout available" if guest checkout exists (verify in `components/store/Checkout.tsx`).
3. No reassurance ahead of checkout (payment methods, delivery, returns). → Add a slim trust row: real payment methods (DuitNow, card), "Delivery shown before you pay", and a returns link. File: `components/store/Cart.tsx`.

### /membership (`routes/membership.tsx`, 777 lines)
Strengths: three tiers; Monthly/Yearly toggle with "2 months free" (accurate: 120 = 12×10); honest per-day reframes (RM29/30 ≈ RM0.97 ✓); "Deen is free. Forever." is a powerful trust statement; "Cancel anytime" microcopy; FAQ.
1. **"MOST POPULAR" is hard-coded** (`popular: true`), not computed. → Rename it "Recommended", or compute it from real subscription counts. File: `routes/membership.tsx:174, 519-522`.
2. **"COMING SOON" items are listed as tier benefits.** Pro shows 5 of 9 lines as coming soon, ILWIR+ 3 of 5. Paying for roadmap items erodes trust. → Split each card into "Included today" and a muted "On the roadmap" group that is collapsed by default. File: `routes/membership.tsx:~640, ~725`.
3. An anonymous visitor sees a placeholder avatar ("Y · You · ILWIR+"), and the toggle defaults to Monthly. → Hide the identity preview when signed out. Consider defaulting to Yearly while still showing the monthly price (R8). There is no payment-method or billing trust line under the CTAs (DuitNow handoff exists at line 350) → add "Pay with DuitNow · cancel in Settings".

### /sessions (`routes/_tabs.sessions.tsx`)
Strengths: search plus filter plus map; Nearby/Trending/Mine tabs; a clear "Host a session" empty-state CTA.
1. **Two empty states render at once**: "No sessions match your filters" (line 928/1367) and "No sessions in your area yet" (1426). → Render exactly one, picked by whether filters are active.
2. **Golden Week "NONE LIVE" takes the premium slot** while it is empty. → Collapse it to a one-line chip when nothing is live. File: `components/sessions/GoldenWeekTeaser.tsx`. Also fix hydration error #418 (G4).
3. Not Playtomic/ClassPass parity: 18 sport chips before any time context, and no date strip. → Add a horizontal "Today / Tomorrow / This weekend" date strip above the sport chips, and put fee and cancellation info on cards (R9, R10). The subtitle promises "Book a pitch"; keep it only if venue booking actually ships.

### /leagues (`routes/leagues.index.tsx`)
Strengths: real governance explainer; counts on filter tabs; status chips.
1. **League titles are truncated at 375px** ("KL Tennis Singles…"). → Move the badges below the title and use `line-clamp-2` instead of `truncate`. File: `routes/leagues.index.tsx:166-169`.
2. Cards are missing decision data: season dates, entry fee (RM 30 appears on /compete), and player count. → Reuse the /compete card meta.
3. The "INDEPENDENT" badge appears on an "ILWIR Platform League", which contradicts the platform label. Also a 401 error (G3). → Fix the badge mapping and collapse the "Who runs these competitions" card into a one-line info link (`components/compete/CompeteGuide.tsx`, which is repeated on 3 pages).

### /tournaments (`routes/tournaments.index.tsx`)
Strengths: honest single-card list; format and capacity are shown.
1. **P0 trust issue: a public test record, "klklkk"** (Mon 11 May, status OPEN). → Remove or hide it via admin. Filter the list to `status in (open, live)` and `starts_at >= now()`, and order by `starts_at` instead of `created_at`. File: `routes/tournaments.index.tsx:46-47`.
2. No sport, city, fee or "Register" CTA on the card. → Add the meta row and a CTA.
3. Below the single card the page is a large void with no empty-state guidance. → Add "Follow for the next tournament" (notification opt-in) and a link to /compete.

### /compete (`routes/compete.tsx`)
Strengths: the clearest page in the app. Format explainer, a 3-step season, and "no QR, no points" integrity copy.
1. The section heading "ILWIR Premier · **Live now**" sits above "Nothing is live this moment". → Make the heading conditional on there being live content.
2. Step dots are 14x24 tap targets (G6).
3. "0 players · RM 30" is honest but cold. → When the count is 0, show "Season 1 · registration open · RM 30" and omit the zero.

### /clubs (`routes/_tabs.clubs.tsx`)
Strengths: a distinctive "members · by invitation" luxury voice; Mine/Explore/Hubs tabs.
1. **Two FABs ("Ask" and "+ FOUND") overlap the empty-state CTAs** at 375px (G5). The empty card also has its own "FOUND" button, so the same action appears twice.
2. "FOUND" is ambiguous as a verb label. → "Start a club".
3. Explore defaults to an empty "Open chapters" list while Home claims 114 clubs. → Default to a non-empty view (Hubs, or "All public") and explain private chapters. Fix the two 401s (G3).

---

## 4. Prioritized backlog

### P0: trust and conversion blockers
| # | Item | File target |
|---|---|---|
| P0-1 | Restrict the intro splash to `/` and PWA launch, MIN_MS ≤ 1200, and bypass /product, /store, /membership, /cart and the competition routes. | `components/intro/IntroSplash.tsx:47-49`, `lib/intro-splash-scope.ts:17-25` |
| P0-2 | Remove the "klklkk" test tournament; filter by status and future `starts_at`; order by `starts_at`. | `routes/tournaments.index.tsx:46-47` (+ admin data cleanup) |
| P0-3 | Replace the hard-coded "MOST POPULAR" with "Recommended" (or compute it from real data). | `routes/membership.tsx:174,521` |
| P0-4 | Raise the `best_seller` threshold to a real minimum paid-unit count so one order cannot earn "Popular this month". | `lib/store-badges.server.ts:192`, `lib/store-badges.ts:111` |
| P0-5 | Add a PDP "Delivery & returns" row (real dispatch window, MY fee, exchange/final-sale rule for printed kits) plus a `/shipping-returns` page. | `components/store/ProductDetail.tsx` (~1388), new `routes/shipping-returns.tsx` |
| P0-6 | Shrink the PDP sticky bar from 159px to about 72px; un-hide the H1 and price at the fold. | `components/store/ProductDetail.tsx:2049-2160,2573` |
| P0-7 | Fix React #418 hydration on /sessions. | `routes/_tabs.sessions.tsx:544`, `components/sessions/GoldenWeekTeaser.tsx` |

### P1: honest-copy and hierarchy fixes
| # | Item | File target |
|---|---|---|
| P1-1 | Remove the unbacked "most players" psych line; gate "Limited · Numbered" and the timer copy on real metadata. | `lib/i18n.tsx:6360,6436`, `lib/i18n-domain-resources.ts:62`, `Storefront.tsx:385` |
| P1-2 | Home: hide zero-value proof tiles; drop "live 24/7" when all counts are zero; show one prompt at a time. | `components/home/GlobalProofTiles.tsx`, `components/LiveNearYou.tsx:349`, `components/location/SmartRegionSuggestion.tsx` |
| P1-3 | Membership: split "Included today" from "On the roadmap"; hide the identity preview when signed out; add a payment-trust line. | `routes/membership.tsx:~600-730` |
| P1-4 | Stop anonymous 401 server-function calls on cart, leagues, tournaments and clubs. | `routes/cart.tsx`, `routes/leagues.index.tsx`, `routes/tournaments.index.tsx`, `routes/_tabs.clubs.tsx` |
| P1-5 | Sessions: render a single empty state; collapse Golden Week when nothing is live; add a date strip. | `routes/_tabs.sessions.tsx:928,1367,1426`, `GoldenWeekTeaser.tsx` |
| P1-6 | FAB collisions: Ask pill vs. the FOUND FAB and empty-state CTAs; rename FOUND to "Start a club". | `components/ask-ilwir/FloatingAskPill.tsx`, `routes/_tabs.clubs.tsx` |
| P1-7 | Leagues: wrap titles to two lines; add dates, fee and player count; fix the INDEPENDENT badge on platform leagues. | `routes/leagues.index.tsx:160-175` |
| P1-8 | Remove the splash `motion.h1` (duplicate H1 site-wide). | `components/intro/IntroSplash.tsx:289` |
| P1-9 | PDP: hide the empty reviews block and the 0/30 progress bar; add a pre-order dispatch chip. | `components/store/ProductDetail.tsx:731,1233-1245` |

### P2: polish and parity
| # | Item | File target |
|---|---|---|
| P2-1 | Bring tap targets up to 44px (Barakah toggle, step dots, organizer link, footer chips). | `layout/TopBar.tsx`, `compete/LeagueSeasonExplainer.tsx`, `compete/CompeteGuide.tsx`, `seo/InternalLinkGraph.tsx` |
| P2-2 | Collapse the repeated governance card into a one-line link on leagues, tournaments and compete. | `components/compete/CompeteGuide.tsx` |
| P2-3 | Change power-up CTAs to "Sign in to activate · MYR x"; hide the Rookie card when signed out. | `components/store/PowerUpRail.tsx`, `components/PersonalMotivation.tsx` |
| P2-4 | Load store and PDP video lazily (`preload="none"`, poster, intersection). | `components/store/ProductVideo.tsx`, `Storefront.tsx` |
| P2-5 | Cart: add a featured-kit card and a trust row (payment methods, delivery, returns link). | `components/store/Cart.tsx` |
| P2-6 | Compete: make the "Live now" heading conditional; replace "0 players" with "registration open". | `routes/compete.tsx` |
| P2-7 | Tournaments: add sport, city, fee and a CTA on cards, plus a follow-for-next empty state. | `routes/tournaments.index.tsx` |
| P2-8 | Free or digital claim flows (if added) should follow Gumroad: one email field, a "Get it free" CTA, instant library access and a receipt. | `components/store/Checkout.tsx`, `useAddToCartFlow.ts` |

Not done or not verified: signed-in states, the checkout flow and form submission (out of scope). Whether guest checkout exists was not confirmed. Desktop was not inspected.
