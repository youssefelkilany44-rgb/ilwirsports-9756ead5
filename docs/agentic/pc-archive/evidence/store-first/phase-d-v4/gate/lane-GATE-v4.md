# Lane GATE / PAYWALL — Phase D v4 Report (lane-GATE-v4)

- **Target:** https://ilwirsports.app · **Live build:** `a809e5c745ee7916d994d8192f22c66374d08f0d` (deployed lineage; workspace HEAD `8bc6043f6` is divergent — all source read via `git show a809e5c:`)
- **Lane:** GATE / PAYWALL (§4 cases G1–G8) · **Owner:** lane-GATE-v4 · **Date:** 2026-10-08 MYT run window
- **QA accounts (never printed):** `qa+wb-v4-gate-1@ilwirsports.app` (user `5a289995…`, "A1"), `qa+wb-v4-gate-2@` (user `6f7ef301…`, "A2"), `qa-member@` (elite, `0f6d0391…`), `qa-admin@` (elite, `428c162c…`)
- **DB:** Lovable MCP project `30f83fcd-12f5-4c50-9ee3-df47d5332543` — **SELECT only, all with LIMIT.**
- **Raw evidence:** `evidence/store-first/phase-d-v4/gate/` (`_scripts/` harness, `_src/` live-source extracts, PNGs, `s*-result.json`)
- **Findings filed:** **D-155 (P2), D-156 (P3), D-157 (P2), D-158 (P3)** — within my **D-155…D-174** block.
- **Environment note:** P0 outage **D-096 / D-115 / D-116** (no HitPay salts) active all run — G3/G4 blocked; **no payment submitted, no card entry, no keys/salts read or printed.**

---

## DID

1. **Preflight / schema:** confirmed table **`memberships`** exists (+ companions `membership_tiers`, `membership_billing_intents`, `membership_billing_events`, `membership_provider_subscriptions`). **Negative control:** `user_memberships` → **ERROR 42P01 (table does not exist)** ✅.
2. **Live-source recon at `a809e5c`** extracted to `_src/`: `membership.tsx` (780 L), `membership-billing.functions.ts`, `membership-perks.ts`, `membership-success.tsx`, `membership-admin.functions.ts`, `PerkGate.tsx`, `EarlyAccessGate.tsx`, `WeatherCompanion.tsx`, `clubs-new.tsx`, `tabs-sessions.tsx`, `lifecycle-runtime.functions.ts`, `ProductDetail.tsx`, `ArenaLauncher.tsx`, `club-wizard-steps.tsx`.
3. **Playwright (chromium-1243), 375px-first**, authed via `sb-<ref>-auth-token` localStorage injection: created & onboarded A1/A2; ran **G1** (free/plus/elite gate reads + 36-row compare matrix), **G2** (upsell surfaces), **G5** (double-click intent reuse), **G6** (redirect spoof), **G7** (trial → Plus → cancel), **G8** (expiry, read-only).
4. **No** payment submitted; **no** Lovable agent messaged; **no** pushes; every screenshot/HAR token redacted.
5. 1440px, ar-RTL gate-screen capture and the Pro live tier-walk were **not** completed (see NOT DONE).

## EVIDENCE

### G1 — Feature × tier gate matrix (headline deliverable) — **PASS**

**Negative control first:** `user_memberships` = 42P01 absent → `memberships` is the real table. Advertised matrix (36 rows) read from the `/membership` "Compare all features" table on a Free account (`s4-free-checks-result.json`, `g1-free-compare-table-full.png`). Columns = **Free · ILWIR+ · Pro · Elite**; `—` = locked/upsell, `✓` = allowed. Every cell matches the live gate table `PERK_MIN_TIER` (`_src/deployed-membership-perks.ts:112-158`) — **0 mismatches**.

| # | Feature (as advertised) | Free | ILWIR+ | Pro | Elite | Gate key (`PERK_MIN_TIER`) | Built? |
|---|---|:--:|:--:|:--:|:--:|---|---|
| 1 | Unlimited hosting | — | ✓ | ✓ | ✓ | `host.unlimited` (plus) | ✅ |
| 2 | Featured session badge | — | ✓ | ✓ | ✓ | `host.featured` (plus) | 🚧 roadmap |
| 3 | Pro host tools (roster, attendance, templates) | — | ✓ | ✓ | ✓ | `host.proTools` (plus) | 🚧 roadmap |
| 4 | 7-day Discover spotlight on new sessions | — | ✓ | ✓ | ✓ | `host.spotlight7d` (plus) | 🚧 roadmap |
| 5 | Full session history (no 30-day cutoff) | — | ✓ | ✓ | ✓ | `history.full` (plus) | ✅ |
| 6 | Advanced weather & travel ETA | — | ✓ | ✓ | ✓ | `weather.advanced` (plus) | ✅ |
| 7 | Members-only missions | — | ✓ | ✓ | ✓ | `missions.membersOnly` (plus) | 🚧 roadmap |
| 8 | Streak freezes ×2 per cycle | — | ✓ | ✓ | ✓ | `streak.freezes2` (plus) | ✅ |
| 9 | All coach voices | — | ✓ | ✓ | ✓ | `voices.all` (plus) | 🚧 roadmap |
| 10 | Gold Player Card | — | ✓ | ✓ | ✓ | `badge.gold` (plus) | ✅ |
| 11 | Locker drops 48h early | — | ✓ | ✓ | ✓ | `store.earlyAccess48h` (plus) | ✅ |
| 12 | Top of Sessions placement | — | — | ✓ | ✓ | `host.topOfSessions` (pro) | 🚧 roadmap |
| 13 | Run up to 3 clubs | — | — | ✓ | ✓ | `clubs.three` (pro) | ✅ |
| 14 | Featured clubs in Discover | — | — | ✓ | ✓ | `clubs.featured` (pro) | 🚧 roadmap |
| 15 | Advanced AI insights | — | — | ✓ | ✓ | `ai.advancedInsights` (pro) | ✅ |
| 16 | 5% off the Locker | — | — | ✓ | ✓ | `store.discount5` (pro) | ✅ |
| 17 | 10% off platform fees | — | — | ✓ | ✓ | `fees.discount10` (pro) | ✅ |
| 18 | Priority support | — | — | ✓ | ✓ | `support.priority` (pro) | 🚧 roadmap |
| 19 | Custom themes | — | — | ✓ | ✓ | `themes.custom` (pro) | 🚧 roadmap |
| 20 | Free 24h XP Boost monthly (2× XP / 24h) | — | — | ✓ | ✓ | `boost.24hMonthly` (pro) | ✅ |
| 21 | 10% off league entry | — | — | ✓ | ✓ | `fees.leagueDiscount10` (pro) | ✅ |
| 22 | Coach tools (roster, attendance, plans) | — | — | ✓ | ✓ | `leagues.coachTools` (pro) | 🚧 roadmap |
| 23 | Advanced standings & analytics | — | — | ✓ | ✓ | `leagues.advancedStandings` (pro) | ✅ |
| 24 | Top of Home placement | — | — | — | ✓ | `host.topOfHome` (elite) | 🚧 roadmap |
| 25 | Unlimited clubs | — | — | — | ✓ | `clubs.unlimited` (elite) | ✅ |
| 26 | Animated Elite ring | — | — | — | ✓ | `badge.eliteRing` (elite) | ✅ |
| 27 | Locker drops 72h early | — | — | — | ✓ | `store.earlyAccess72h` (elite) | ✅ |
| 28 | 10% off the Locker | — | — | — | ✓ | `store.discount10` (elite) | ✅ |
| 29 | Free shipping on every order | — | — | — | ✓ | `store.freeShipping` (elite) | ✅ |
| 30 | 25% off platform fees | — | — | — | ✓ | `fees.discount25` (elite) | ✅ |
| 31 | Priority match slot | — | — | — | ✓ | `fees.prioritySlot` (elite) | ✅ |
| 32 | Free 7-day XP Boost monthly (2× XP / week) | — | — | — | ✓ | `boost.7dMonthly` (elite) | ✅ |
| 33 | Concierge VIP support | — | — | — | ✓ | `vip` (elite) | 🚧 roadmap |
| 34 | 25% off league entry | — | — | — | ✓ | `fees.leagueDiscount25` (elite) | ✅ |
| 35 | Featured Team badge in league listings | — | — | — | ✓ | `team.featuredBadge` (elite) | ✅ |
| 36 | Priority league slot · auto-confirmed registration | — | — | — | ✓ | `entry.prioritySlot` (elite) | ✅ |

- **Roadmap honesty (negative control, no false positive):** every unbuilt perk carries a visible **"ON THE ROADMAP"** badge in both the compare table and the tier cards (`_src/deployed-membership.tsx:639-644`, `isPerkUnbuilt()` `_src/deployed-membership-perks.ts:176-210`). Advertising is labelled, not silent → **not filed as a finding**.
- **Free tier = upsell everywhere:** `/membership/overview` → *"No active membership / Pick a plan to unlock your overview. / SEE PLANS"* (`s4` free-overview); session weather gate renders locked with an `UPGRADE` link (`s4` free-weather-links); PDP shows **no** member price (`s4` free-pdp `hasMemberPrice:false`) — all correct.
- **Plus = open:** after the free trial, `/membership/overview` = *"YOUR FULL ILWIR+"* full perk list; session **weather hour-by-hour VISIBLE**, `gateLocked:false` (`s3` plus-overview/plus-weather).
- **Elite = full:** `/membership/overview` = *"YOUR FULL ELITE"*; `/membership` CTAs = `["Manage","Manage","Current plan"]` (`s5` elite-overview/elite-membership-ctas).
- Evidence: `s4-free-checks-result.json`, `s3-plus-trial-cancel-result.json`, `s5-elite-checks-result.json`, `g1-free-*.png`, `g1-plus-*.png`, `g1-elite-*.png`, `_src/deployed-membership-perks.ts`.

### G2 — Upsell UI (tier name + MYR price + CTA preselection) — **PARTIAL → FAIL (price + preselection)**

- `<PerkGate perk="weather.advanced">` (`_src/deployed-WeatherCompanion.tsx:253`) fallback renders the **tier name** (`ILWIR+ perk` badge + *"Unlock with ILWIR …"*) and an **`Upgrade`** link → **`/membership` with no hash** (`_src/deployed-PerkGate.tsx:44-66`). **No MYR price is shown** and the target tier is **not preselected**.
- `EarlyAccessGate` → **`/membership` no hash** (`_src/deployed-EarlyAccessGate.tsx:93`).
- **Contrast (mechanism works where used):** `/clubs/new` limit upsell passes **`hash="pro"` / `hash="elite"`** (`_src/deployed-clubs-new.tsx:240-241,249-250`); `/sessions` history banner passes **`hash="pro"`** (`_src/deployed-tabs-sessions.tsx:1546-1547`); `membership.tsx:288-293` scrolls to `#tier-<hash>` on mount. So clubs/sessions DO preselect; the PerkGate/EarlyAccessGate surfaces do **not**.
- Observed live: free session weather gate link = `{text:"UPGRADE", href:"/membership"}` (`s4-free-checks-result.json` → `free-weather-links`).
- **ar-RTL + 375px capture of the gate/upsell surfaces = NOT DONE** (only `/membership` ar-RTL exists, from the MEMBERSHIPS lane).
- → Findings **D-155**, **D-156**.

### G5 — No entitlement on pending/abandoned; re-click reuses the same intent (F-008) — **PASS** (+ UX finding)

A1 (free) clicked **"Become ILWIR+"** twice (`s2-g5-result.json`, `s2b-g5-click3-result.json`, `s2c-g5-timeline-result.json`):
- **Click 1** → fail-closed toast (verbatim): *"HitPay is in sandbox mode but has no HITPAY_SANDBOX_SALT or HITPAY_SALT configured. Checkout stopped before creating a payment request so no customer is sent to a page that cannot take their money."*
- **Click 2** → "SECURE HANDOFF / Opening secure checkout…" overlay; serverFn returned **`{intent_id:"ad3c5911-ad6a-4f4e-80a5-feceb25752d6", state:"in_progress", url:null}`** — **same intent id as click 1**.
- **DB read-back:** exactly **ONE** `membership_billing_intents` row for A1 (plus/monthly, `amount_cents=1200`, `status=pending`, `provider_creation_state=in_progress`) — **no new row, no entitlement**; `memberships` for A1 = **0 rows**. F-008 same-intent reuse ✅.
- **Click-3 timeline:** no toast until **t=22 s** → *"Checkout couldn't start — please try again"* (client waits 3 s + one retry then throws, `_src/deployed-membership.tsx:324-334`).
- → Finding **D-157** (failure UX on the paywall).

### G6 — Redirect spoof `/membership/success?intent=<random-id>` — **PASS**

`s1-g6-result.json`:
- **G6a** `/membership/success` (no params) → neutral **"Confirming your payment / Your bank is still confirming. Check Billing in a minute…"**.
- **G6b** `/membership/success?intent=59113d8d-2d70-4037-8292-66cf154712d0&status=active` → **same neutral PendingState** after the full retry loop — **no entitlement granted**, no "activated"/celebration state. (UI renders PendingState unless the server confirms; `_src/deployed-membership-success.tsx:205-283`.)
- **DB:** A2 `memberships` = **0 rows**, `membership_billing_intents` = **0 rows** — spoof created nothing.
- Free `/membership` captured for comparison (36-row table, `opened:true`).

### G7 — Cancel/downgrade UI + gate stays open until period end — **PASS**

`s3-plus-trial-cancel-result.json` (A1):
- **START FREE TRIAL** → toast *"Welcome to ILWIR+ 🎉 / Your features are unlocked across the app."*; `/membership` shows Plus **"Current plan"**; overview = Plus list; **weather hour-by-hour VISIBLE** (`gateLocked:false`).
- `/membership/billing` before → **"CURRENT PLAN · ILWIR+ · ACTIVE · Renews on 15 Oct 2026, 6:46 pm · Cancel auto-renew"**.
- **Cancel auto-renew** → toast *"Auto-renew turned off — perks remain until period end."* → status **"CANCELLED · Ends on 15 Oct 2026, 6:46 pm · Auto-renew is off."**
- **Gate STILL open after cancel** — `weather-after-cancel`: `hourByHourVisible:true, gateLocked:false` ✅ (perks honoured to period end).
- **DB row `9ff98c8c-c93b-4afd-a3d6-1002fb9351ac`** — `tier=plus, status=cancelled, provider=manual, provider_ref='trial', period_start 2026-10-08, period_end 2026-10-15, cancel_at_period_end=true`.

### G8 — Expiry: gate locked after `period_end` (read-only) — **PASS (mechanism)**

- Gate predicate `get_active_membership_tier(uuid)` = `status IN ('active','cancelled') AND (period_end IS NULL OR period_end > now())`, ranked elite>pro>plus>free.
- **`e2e_tester_0924` (user `2810a713…`)** holds `tier=plus, status='active'` but **`period_end 2026-10-01 < now()`** → excluded by the predicate → **gate locked** (expired). Second: `ilwir_e2e_b_06e6` (`40cf3be6…`) `status=cancelled`, expired.
- Read-only ✅ (no writes). Caveat: the raw query output for this case was **not persisted as a separate artifact** (held in the run record only) — see NOT DONE.

### G3 / G4 — Entitlement after paid / no entitlement on failed payment — **BLOCKED (owner)**

Not attempted. Root cause: **D-096 / D-115 / D-116** — `HITPAY_SANDBOX_SALT`/`HITPAY_SALT` absent in the live runtime; `assertHitpayReady()` throws before any provider request (`_src/deployed-membership-billing.functions.ts:491`), reproduced live by G5 click 1. No payment can be created → no activation webhook → entitlement-after-payment and failed-payment paths are unreachable.

---

## FAILED

1. **D-155 · P2 · gate · PerkGate / EarlyAccessGate upsell CTA shows no MYR price and does not preselect the target tier**
   - **Steps:** As a Free user open a gated surface (session weather card, `/clubs/new` early-access) at 375px; read the locked-state copy; inspect the CTA `href`; compare with `/clubs/new` limit upsell and `/sessions` history banner.
   - **Expected:** (G2) locked feature shows the **correct tier name + MYR price**, and its CTA lands on `/membership` with that **tier preselected**.
   - **Actual:** `PerkGate` fallback shows only the tier name (`ILWIR+ perk` badge + *"Unlock with ILWIR …"*) — **no price anywhere** — and the `Upgrade` link goes to **`/membership` with no hash** (no anchor/scroll). `EarlyAccessGate` likewise → `/membership` no hash. Only `clubs-new` (`hash="pro"|"elite"`) and `tabs-sessions` (`hash="pro"`) preselect. Live free-session gate link = `{text:"UPGRADE", href:"/membership"}`.
   - **Evidence:** `evidence/store-first/phase-d-v4/gate/s4-free-checks-result.json` (`free-weather-links`, `free-weather`), `g2-free-weather-locked-375.png`, `g2-free-clubs-new-375.png`, `_src/deployed-PerkGate.tsx`, `_src/deployed-EarlyAccessGate.tsx`, `_src/deployed-membership.tsx`.
   - **Suspected file:line:** `src/components/feature/PerkGate.tsx:44-66` (no price; `to="/membership"` no `hash`); `src/components/store/EarlyAccessGate.tsx:93` (`to="/membership"` no `hash`). Fix: mirror `clubs-new.tsx:240-250` (`hash={requiredTierFor(perk)}`) and surface the MYR price from `membership-perks.ts` pricing table.

2. **D-156 · P3 · gate · Duplicated brand copy in the PerkGate upsell — "Unlock with ILWIR ILWIR+"**
   - **Steps:** As a Free user open any `PerkGate`-gated surface whose required tier is Plus; read the locked-state headline.
   - **Expected:** Readable brand line, e.g. *"Unlock with ILWIR+"*.
   - **Actual:** Template is `Unlock with ILWIR {TIER_LABEL[need]}` and `TIER_LABEL.plus = "ILWIR+"` → renders **"Unlock with ILWIR ILWIR+"** (brand word twice) for every Plus-gated perk (the most common gate).
   - **Evidence:** `_src/deployed-PerkGate.tsx` (L58 template), `_src/deployed-membership-perks.ts` (L20-25 `TIER_LABEL.plus="ILWIR+"`); rendered on the free session weather gate (`g2-free-weather-locked-375.png`, `s4-free-checks-result.json`).
   - **Suspected file:line:** `src/components/feature/PerkGate.tsx:58`. Fix: use `{TIER_LABEL[need]}` alone, or a tier label that reads "ILWIR+"/"Pro"/"Elite" without the literal "ILWIR " prefix.

3. **D-157 · P2 · gate · Paywall checkout failure UX: raw internal config message, then a misleading ~20 s "Opening secure checkout…" overlay**
   - **Steps:** As a Free user on `/membership` click **"Become ILWIR+"**; observe toast. Click again; observe overlay + timing until the terminal toast.
   - **Expected:** A single, user-safe failure message; if the handoff cannot proceed, fail fast (no indefinite "opening secure checkout").
   - **Actual:** Click 1 surfaces the **raw internal configuration error verbatim** to the customer (*"HitPay is in sandbox mode but has no HITPAY_SANDBOX_SALT or HITPAY_SALT configured. Checkout stopped before creating a payment request…"*). Click 2 shows a confident **"SECURE HANDOFF / Opening secure checkout…"** overlay that hangs for **~20 seconds** (no toast until **t=22 s**) before the generic *"Checkout couldn't start — please try again"*. Two consecutive clicks on the same button give contradictory messages; the "opening" claim is false while no checkout URL exists (`url:null`).
   - **Evidence:** `evidence/store-first/phase-d-v4/gate/s2-g5-result.json` (toasts), `s2b-g5-click3-result.json` (serverFn `{state:"in_progress", url:null}`), `s2c-g5-timeline-result.json` (t=22 s toast), `g5-a1-after-click1-375.png`, `g5-a1-click3-final-375.png`, `g5-a1-click4-timeline-375.png`.
   - **Suspected file:line:** `src/routes/membership.tsx:318` (`setHandoff` before any URL exists) and `:324-334` (3 s + single retry then throw; no client timeout on the overlay); raw message originates `src/lib/hitpay-mode.ts` via `src/lib/membership-billing.functions.ts:491` (should be caught and re-worded client-side).

4. **D-158 · P3 · gate · Recurring React #418 (hydration text mismatch) on membership / session / onboarding surfaces**
   - **Steps:** Load `/membership`, `/membership/success`, `/membership/billing`, `/sessions/:id`, `/onboarding` at 375px; capture `pageerror`.
   - **Expected:** No hydration errors.
   - **Actual:** **`Error: Minified React error #418`** (server/client text mismatch) fired on every run touching those routes — reproduced 5× across `s1`, `s2`, `s3`, `s4`, `s5` (e.g. `s3` fired it 4× incl. immediately after the trial activation). Self-heals visually but signals a server/client text divergence on money surfaces (prices/status lines).
   - **Evidence:** `pageerror` entries in `s1-g6-result.json`, `s2-g5-result.json`, `s3-plus-trial-cancel-result.json`, `s4-free-checks-result.json`, `s5-elite-checks-result.json`.
   - **Suspected file:line:** SSR/client divergence on the membership routes — start from `src/routes/membership.tsx` (CountUp/price render `:584-599`) and `src/routes/membership.success.tsx` (status text `:261-283`); reproduce with the non-minified dev build to get the offending node.

## BLOCKED

- **G3 — entitlement after a paid Plus purchase — BLOCKED (owner).** Requires a real sandbox payment → webhook → activation. Impossible while `HITPAY_SANDBOX_SALT`/`HITPAY_SALT` are unset (**D-096/D-115/D-116**); checkout fails closed at `membership-billing.functions.ts:491` before any provider request. Do **not** retry until salts restored and `/admin/payments-health` = Rail Ready.
- **G4 — no entitlement on a failed payment — BLOCKED (owner).** Same root cause: no payment attempt can reach the provider, so a "failed payment" state cannot be produced. Also gated on D-096.

## NOT DONE

- **G1 live tier-walk for Pro** (and an independent Elite re-walk) — only Plus (free-trial grant) and Elite (`qa-member`) were observed live; Pro was not walked (no known-password Pro account; admin-grant walk not run). Gate keys verified from source, not by live Pro session.
- **G2 ar-RTL + 375px capture of the gate/upsell surfaces** — not captured for the PerkGate/EarlyAccessGate surfaces (only `/membership` ar-RTL exists, owned by MEMBERSHIPS). D-155/D-156 are therefore filed from source + en-375 rendering.
- **G2 member-price / weather-open re-checks for Elite & Plus on the PDP** — the earlier readings (`s5-elite-checks`, `s5b-pdp-price`) were **invalidated** because A1/A2 were still being redirected to `/onboarding` at capture time; after onboarding the PDP price was not re-captured. Retest needed.
- **G5 literal "same HitPay URL on both clicks"** — unobservable while checkout cannot create a provider subscription (D-096); intent-level reuse verified instead (as allowed).
- **G8 live UI screenshot for the specific expired account** — mechanism verified from the RPC predicate + DB rows; a dedicated screenshot/artifact for `e2e_tester_0924` was not persisted.
- **1440px pass** for the GATE cases (375px-first only).

## NEXT

1. **Owner (P0):** restore `HITPAY_SANDBOX_SALT` (+ `HITPAY_SANDBOX_WEBHOOK_SALT`), redeploy → then run **G3** (pay Plus → entitlement opens) and **G4** (force a failed payment → entitlement stays closed).
2. **Dev (P2, D-155):** add the MYR price and a tier anchor to `PerkGate`/`EarlyAccessGate` CTAs (`hash={requiredTierFor(perk)}`), matching the clubs/sessions pattern.
3. **Dev (P2, D-157):** replace the raw HitPay-config message with a generic user-safe error and add a client timeout to the "Opening secure checkout…" overlay so it cannot hang ~20 s.
4. **Dev (P3, D-156):** fix the duplicated "ILWIR ILWIR+" string in the PerkGate headline.
5. **Dev (P3, D-158):** reproduce React #418 on the non-minified build and fix the server/client text divergence on membership routes.
6. **QA:** complete the Pro live tier-walk, the G2 ar-RTL + 375px gate captures, the post-onboarding PDP/weather re-check, and a 1440px pass.

## SKILLS TABLE

| Skill | Loaded | Applied to |
|---|---|---|
| `qa` | ✅ | test→classify→verify loop, severity taxonomy, negative controls before every absence claim |
| `browser-qa` | ✅ | 375px-first Playwright runs, RTL/overflow intent, console/network capture, token redaction |
| `engineering-payments-billing-engineer` | ✅ | entitlement state machine (`claim_membership_checkout_slot` states), fail-closed reasoning, F-008 intent-reuse semantics, paywall upsell UX |
| `hitpay` | ✅ | sandbox host/key pairing, why checkout fails closed without salts, subscription vs payment-request model |

## Self-score: **7.5 / 10**
- Delivered the **G1 36-row feature × tier gate matrix** (headline) verified cell-for-cell against `PERK_MIN_TIER`, plus G5 (F-008 reuse proven live + DB), G6 (spoof neutral, no entitlement), G7 (trial→Plus→cancel, gate open to period end, DB-verified), and G8 (expiry locked, read-only). 4 evidence-backed findings (2 × P2). Deductions: G3/G4 blocked by the owner P0 outage; G2 only partial (no price/preselect + no ar/375 gate capture); Pro tier not live-walked; one G8 artifact not persisted; screenshots not visually inspected by the model (DOM/text-based verification).
