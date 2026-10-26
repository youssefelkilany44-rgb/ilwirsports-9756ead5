# Lane MEMBERSHIPS (MB1–MB6) — Phase D v4 Report

**Target:** https://ilwirsports.app · **Live build:** `a809e5c745ee7916d994d8192f22c66374d08f0d` (main `959e6a5a0`, deployment 2026-10-08 MYT)
**Lane:** MEMBERSHIPS (§9 MB1–MB6) · **Owner:** lane-MEMBERSHIPS-v4 · **Date:** 2026-10-08 MYT
**Accounts (QA only):** `qa-member@ilwirsports.app` (user `0f6d0391…`), `qa+wb-plus2@` (active Plus), `qa+wb-pro2@` (active Pro), `qa+wb-elite@` (active Elite), `qa+wb-free1@` (clean free) — all QA-namespace, passwords never printed.
**DB:** Lovable MCP project `30f83fcd-12f5-4c50-9ee3-df47d5332543` — **SELECT only, all with LIMIT.**
**Evidence:** `evidence/store-first/phase-d-v4/memberships/` (+ `_scripts/` harness).
**Findings filed:** **D-175 (P2), D-176 (P2), D-177 (P3), D-178 (P2), D-179 (P3)** — all within my D-175…D-194 range.
**Environment note:** P0 outage D-096/D-115/D-116 (no HitPay salts) active — MB3 blocked; no payment was attempted; no keys/salts read or printed.

---

## DID

1. Recon of the **live commit** `a809e5c` (not workspace HEAD — divergent lineages): `membership.tsx`, `membership.billing.tsx`, `membership-billing.functions.ts` (1028 lines, provider-creation lease + F-008 fix), `membership-admin.functions.ts`, `hitpay-mode.ts`, boost migration `20260823140100`, F-008 migration `20261005120000_prelaunch_hardening.sql`.
2. SQL (SELECT+LIMIT) baselines: `membership_tiers`, `memberships`, `membership_provider_subscriptions`, `membership_billing_intents` (+ column inventory), `xp_boosts`, `cron.job`, `cron.job_run_details`, `pg_proc` (`grant_monthly_membership_boosts`, `claim_membership_checkout_slot` F-008 branch), `membership_billing_events`.
3. Playwright (chromium-1243) live runs: **MB1** /memberships prices ×(monthly/yearly)×(en 375, en 1440, ms 375, ar 375 RTL) vs DB; **MB2** same-tier double-click on `qa+wb-free1` + intent reuse read-back; **MB4** read-only upgrade-copy audit on `qa+wb-plus2`; **MB6** /membership/billing on `qa+wb-plus2` (375/1440/ms/ar) and `qa-member` (cancelling state).
4. No checkout CTA was clicked except MB2 (double-click, required); **no payment submitted, no card entry, no HitPay page reached** (D-096 fail-closed).
5. Negative controls before every absence claim (card brand, PAN, proration copy, intent sprawl, sibling cancel).

## EVIDENCE

### MB1 — Plus/Pro/Elite × monthly/yearly vs `membership_tiers` — **PASS** (all 4 runs)
DB (`select tier, price_monthly_cents, price_yearly_cents, currency, active … from membership_tiers limit 10`):
`plus 1200/12000 · pro 2900/29000 · elite 5900/59000 · currency MYR · all active` (plan ids null → ad-hoc recurring).

| Run | Monthly (Plus/Pro/Elite) | Yearly | Match | Layout |
|---|---|---|---|---|
| en 375 (`mb1-en-375-*`) | 12 / 29 / 59 | 120 / 290 / 590 | ✅ / ✅ | no overflow |
| en 1440 (`mb1-en-1440-*`) | 12 / 29 / 59 | 120 / 290 / 590 | ✅ / ✅ | no overflow |
| ms 375 (`mb1-ms-375-*`) | 12 / 29 / 59 | 120 / 290 / 590 | ✅ / ✅ | lang=ms, ltr, no overflow |
| ar 375 (`mb1-ar-375-*`) | 12 / 29 / 59 | 120 / 290 / 590 | ✅ / ✅ | **htmlDir=rtl, bodyDir=rtl**, lang=ar, no overflow |

- Currency renders as `RM` prefix, `/mo` & `/yr`; yearly reframe math correct (Plus ~RM10/mo · Save RM24/yr; Pro ~RM24.2/mo · Save RM58/yr).
- **`/memberships` (plural) → HTTP 200 redirect to canonical `/membership`** (`mb1-memberships-plural-375.png`, title "Choose your level — ILWIR Membership") — no dead route.
- CTAs on qa-member (current=Elite): Plus/Pro = **"Manage" (enabled)**, Elite = "Current plan" (disabled) — see D-176.
- `mb1-prices-result.json` holds per-card raw text, CTAs, dir metrics, page text.

### MB2 — Same tier clicked twice (F-008) — **PASS at intent level** (HitPay page unloadable under D-096; intent-level verification per lead's allowance)
Account `qa+wb-free1` (clean: 0 memberships / 0 intents / 0 provider subs at baseline).
- Click 1 (10:41:08.79Z): fail-closed toast — *"HitPay is in sandbox mode but has no HITPAY_SANDBOX_SALT or HITPAY_SALT configured. Checkout stopped before creating a payment request…"* (`mb2-click1.png`, `mb2-doubleclick.log.txt`).
- Click 2 (10:41:14.82Z): serverFn returned **`{intent_id:"7fc56724-1bf3-4207-9594-58ba62e24dd6", state:"in_progress", url:null}`** → toast "Checkout couldn't start — please try again" (`mb2-click2.png`). **Same intent id as the row created by click 1.**
- DB read-back: **exactly ONE** intent for (free1, pro, monthly): `7fc56724…`, `amount_cents=2900` (matches tier price), `status=pending`, `provider_creation_state=in_progress`, `created_at = updated_at = 2026-10-08 10:41:09.976348+00` → click 2 created **no new row** and **did not touch** the lease. Provider subs for free1 = **0** (no sibling cancel possible; click 2 never entered the switch path).
- Mechanism verified live: `claim_membership_checkout_slot` in the live DB contains the **F-008 same-tier skip** (`position('F-008' in prosrc)=2152`, `'not a sibling to retire'=2230`); migration `20261005120000_prelaunch_hardening.sql:216-296`. Live code `membership-billing.functions.ts:454-463`: a ready intent's stored `checkout_url` is returned to followers ("reuse them (scenario 6). Never POST again").
- **Verdict:** same-tier re-click reuses the same intent; no sibling cancel; the same HitPay URL would be returned on `ready` (verified by code, not reachable live due to D-096).

### MB3 — Pay Plus (sandbox) → webhook → active → receipt email — **BLOCKED (owner)**
Not attempted per lead instruction. Root cause on record: **D-096/D-115/D-116** — `HITPAY_SANDBOX_SALT`/`HITPAY_SALT` absent in the live runtime; checkout stops before any provider request (reproduced again by MB2 click 1). Webhooks answer 500 ("no salt configured", PAY lane); no order/membership can activate; receipt email path untriggerable.

### MB4 — Upgrade Plus → Pro: proration / next-charge copy (read-only) — **PARTIAL**
- `qa+wb-plus2` /membership: Plus = "Current plan" (disabled), **Pro = "Go Pro"**, Elite = "Step up to Elite" (`mb4-plus2-membership-375.png`).
- **Copy audit (negative control):** full page-text keyword scan for `prorat / unused / credit / switch / until / takes effect / once paid / after payment / next charge / billed` → **0 hits**; live-source `git grep -i prorat a809e5c -- src/**` → **0 hits**. The upgrade surface shows **no proration or next-charge copy**; the only next-charge copy lives on /membership/billing ("Renews on…"). → **D-177**.
- **Tier changes only once paid (verified read-only):** new-tier activation happens only via `apply_membership_event` (webhook `mem_<intentId>` / return-verified) — live `membership-billing.functions.ts`; the switch path pre-payment only (a) retires the old provider subscription (`hitpayCancelRecurring`, live L392-432) and (b) flips the **old** row `cancel_at_period_end=true` (L414). DB after all runs: plus2 row unchanged — `tier=plus, status=active, cancel_at_period_end=false, recurring_billing_id=a2e766cd…, updated_at=2026-10-04 20:58:03.783544+00`.
- Note: the switch path cancels the old plan at the provider **before** the new payment completes; old perks run to `period_end`. Undisclosed in UI → D-177.

### MB5 — Monthly boosts / perks granted (read-only, cron result) — **PASS (mechanism) + gap note**
- `pg_proc.grant_monthly_membership_boosts` exists (SECURITY DEFINER). `cron.job` jobid **279** `grant-monthly-membership-boosts`, schedule **`0 1 1 * *`**, active.
- `cron.job_run_details` (jobid 279): **2026-10-01 01:00:00.52Z succeeded**; 2026-09-01 01:00:00.34Z succeeded.
- `xp_boosts` grants at exactly those runs: **2026-10-01** → 3 rows (uid 428c162c=**qa-admin, elite → 168h**; uid 627beb42 → 24h; uid c4e67932 → 24h; both non-QA per `email like 'qa%'` = false); 2026-09-01 → 2 rows; 2026-08-22 20:15 (manual verification run) → 2 rows. Durations match the tier gates (Pro=24h, Elite=168h) — `membership-perks.ts` + migration `20260823140100`.
- **QA corroboration:** `qa-admin@` holds active Elite (created 2026-09-02, `period_end 2026-12-02`) and received the 168h membership boost on Oct 1. ✅
- **For qa-member / qa+wb-pro2 / qa+wb-elite: 0 membership boosts** — their memberships were created **after** the Oct-1 run (Oct 4/6); next grant is **Nov 1** (calendar-month idempotency, migration L44-51). Mechanism works; mid-cycle joiners wait up to a month → **D-179** (P3, design gap).
- Boost rows are expired now (24h/168h from Oct 1) — no live residue.

### MB6 — /membership/billing: next charge date, card brand (no PAN), Cancel action — **PARTIAL (2 of 3 PASS)**
| Check | qa+wb-plus2 (active, renewing) | qa-member (cancelling) |
|---|---|---|
| Next charge date | ✅ "Renews on **5 Nov 2026, 4:58 am**" (= DB `period_end 2026-11-04 20:58:03.78Z` @ Asia/KL) | ✅ "Ends on **6 Nov 2026, 7:26 pm**" (= `2026-11-06 11:26:27.9Z`) |
| Cancel action | ✅ "Cancel auto-renew" visible (375, 1440, ms, ar) | ✅ correctly hidden (already cancelling) + "Auto-renew is off. Subscribe again on the plans page to keep going." |
| Card brand | ❌ **not displayed anywhere** — no card/payment-method section; the word "card" appears nowhere on the page; DB stores no card field (intents 17 cols, memberships, billing events payload has only `amount/status/currency/reference/payment_id/recurring_billing_id` + hmac(redacted)); live source has no card-brand UI | ❌ same |

- **No PAN:** negative control passed — no 13–19-digit run, no card-brand token, no `card` word in page text or DOM (`mb46-billing-result.json`; "Discover" hit was the footer link "Discover sessions", not a card).
- History list renders receipts correctly ("5 Oct 2026, 4:57 am · PLUS · monthly · RM 12.00 · hitpay · COMPLETED").
- ms/ar: RTL correctly applied (ar `dir=rtl`, no overflow) but **page body is English-only** (only bottom-nav/footer chrome translated: 46 Arabic chars on the page) — see D-178. Screenshots: `mb6-plus2-billing-{375,1440,ms-375,ar-375}.png`, `mb6-qamember-billing-375.png`.

### SQL evidence (excerpts)
- MB1 tiers; MB2 intent read-back; MB4 plus2 row unchanged; MB5 `cron.job`/`job_run_details`/`xp_boosts`/`pg_proc`; F-008 `prosrc` positions; `information_schema.columns` for intents (no card cols); provider subs for qa-member (stale Elite ledger row active — pre-existing, see v3 addendum; not duplicated here).

---

## FAILED

1. **D-175 · P2 · memberships · `/membership/billing` does not show the card brand / payment method (MB6 requirement)**
   - **Steps:** Sign in as `qa+wb-plus2` (active, renewing) → `/membership/billing` at 375/1440/ms/ar; scan full page text + DOM for a card/payment-method element; query DB for any card field.
   - **Expected:** Next charge date + card brand (no PAN) + Cancel action.
   - **Actual:** Next charge date ✅ and Cancel ✅; **card brand absent everywhere** — no card/payment-method section in the UI, no card column in `memberships`/`membership_billing_intents`, and the HitPay activation payload carries no brand (only amount/status/currency/reference/payment_id/recurring_billing_id). No PAN is displayed (negative control passed).
   - **Evidence:** `evidence/store-first/phase-d-v4/memberships/mb6-plus2-billing-375.png`, `mb6-plus2-billing-1440.png`, `mb46-billing-result.json`, `mb46-plus2-en375.log.txt`.
   - **Suspected file:line:** `src/routes/membership.billing.tsx:117-163` (status card has no payment-method block); `src/lib/membership-admin.functions.ts:391-398` (`getMyMembershipDetail` selects no card fields). Fix needs provider card metadata (HitPay recurring-billing exposes charge method, not brand) or a spec adjustment.

2. **D-176 · P2 · memberships · "Manage" CTA on lower-tier cards starts a paid downgrade and cancels the current plan at the provider (no confirmation)**
   - **Steps:** As `qa-member` (current tier = Elite, perks to 6 Nov) open `/membership`; observe Plus/Pro cards render an **enabled "Manage"** button while the Elite card ("Current plan") is disabled; inspect live handler.
   - **Expected:** "Manage" manages the current plan (or is a clearly-labelled switch with confirmation + disclosure).
   - **Actual:** `isLower → ctaLabel="Manage"` and `onClick={() => subscribe(tier)}` — clicking "Manage" on Plus/Pro runs `startMembershipCheckout(lower tier)` → claim returns `switch_required` → `hitpayCancelRecurring(current sibling)` **deletes the current higher-tier subscription at HitPay** and flips the old row `cancel_at_period_end=true` **before any new payment**; then a lower-tier checkout opens. No confirm dialog, no copy explaining the downgrade. (In the live D-096 window this fails closed at the credential gate — no state change.)
   - **Evidence:** `mb1-en-375-monthly.png` / `mb1-prices-result.json` (CTAs: plus=Manage enabled, pro=Manage enabled, elite=Current plan disabled); live code cited below.
   - **Suspected file:line:** `src/routes/membership.tsx:497-499` (`isLower` → "Manage"), `:651` (`onClick={() => subscribe(tier)}`); switch path `src/lib/membership-billing.functions.ts:392-432` (cancel at L397, old-row flip L414).

3. **D-177 · P3 · memberships · Upgrade surface has no proration / switch / next-charge copy (MB4)**
   - **Steps:** As `qa+wb-plus2` (active Plus) open `/membership`; keyword-scan full page text; grep live source.
   - **Expected:** Copy explaining what happens on upgrade (proration or its absence; old plan retired; new full charge starts now; next charge date).
   - **Actual:** **No copy** — 0 keyword hits on the page (prorat/unused/credit/switch/until/once paid/after payment/next charge/billed); 0 `prorat` hits in live `src/**`. The upgrade charges the full new price immediately, retires the old subscription at the provider, and grants no credit for unused time — all undisclosed on the purchase surface (only /membership/billing shows "Renews on…").
   - **Evidence:** `mb4-plus2-membership-375.png`, `mb46-billing-result.json` (mb4.upgradeCopyHits=[]).
   - **Suspected file:line:** `src/routes/membership.tsx:584-660` (tier card + CTA block — no switch/proration copy); `src/components/membership/SecureCheckoutHandoff.tsx:42-48` (handoff copy is generic).

4. **D-178 · P2 · memberships · Membership plans & billing pages render English-only in ms/ar (RTL applied)**
   - **Steps:** Set `ilwir_locale=ms` / `ar` (+ locale cookie) and load `/membership` and `/membership/billing` at 375px; diff body text vs en; count locale glyphs.
   - **Expected:** Locale copy for ms/ar on customer-facing paid surfaces (as already done for store PDP/cart/checkout in B11).
   - **Actual:** Page bodies identical English across en/ms/ar (tier names, perks, CTAs, status card, history); only bottom-nav/footer chrome translates (ar page: 46 Arabic chars of 601 on billing; 46/2054 on plans). RTL direction, lang attributes and zero horizontal overflow are correct.
   - **Evidence:** `mb1-ms-375-*.png`, `mb1-ar-375-*.png`, `mb6-plus2-billing-ms-375.png`, `mb6-plus2-billing-ar-375.png`, `mb1-prices-result.json`, `mb46-billing-result.json`.
   - **Suspected file:line:** `src/lib/i18n.tsx` (only 12 `membership.*` keys exist — status strings only); `src/routes/membership.tsx:77-115,120-200` (hardcoded English PERK_CATALOG/TIER_DETAILS).

5. **D-179 · P3 · memberships · Mid-cycle joiners receive no monthly XP boost until the 1st of the next month**
   - **Steps:** Subscribe (QA memberships created Oct 4/6) → read `xp_boosts` for those users; read cron schedule/history.
   - **Expected:** "Free 24h/7-day XP Boost monthly" benefit begins with the first paid month.
   - **Actual:** `grant_monthly_membership_boosts` is calendar-month idempotent and runs only `0 1 1 * *`; QA members who joined after Oct 1 have **0** boost rows and receive nothing until **Nov 1** (up to 26 days with no boost). qa-admin (joined Sep 2) received its Oct-1 elite 168h boost, proving the mechanism works.
   - **Evidence:** `xp_boosts` query (0 rows for 0f6d0391/3cb87674/b0338f93), `cron.job` jobid 279, `cron.job_run_details` Oct-1 succeeded; migration `20260823140100_monthly_membership_xp_boost.sql:44-51,69-81`.
   - **Suspected file:line:** `supabase/migrations/20260823140100_monthly_membership_xp_boost.sql:44-51` (calendar-month guard) — recommend granting on activation or a first-run catch-up.

## BLOCKED

- **MB3 (owner):** sandbox Plus payment → webhook → activation → membership-receipt email — blocked by **D-096/D-115/D-116** (missing `HITPAY_SANDBOX_SALT`/`HITPAY_SALT`); checkout fails closed before any provider request. Do not retry until salts are restored and `/admin/payments-health` = Rail Ready.
- **MB2 second half (env):** the literal "same HitPay page both times" cannot be re-observed while checkout cannot create a provider subscription; intent reuse + F-008 skip verified read-only instead (as the lead allowed).

## NOT DONE

- No end-to-end membership payment / webhook / receipt email (MB3, env-blocked).
- No click-through of the switch/downgrade path (MB4/MB2 read-only by instruction; D-096 would fail it closed anyway).
- No image-content review of screenshots (model cannot read images in this session) — all layout/RTL claims are DOM/computed-style based; PNGs retained for human review.

## NEXT

1. **Owner (P0):** restore `HITPAY_SANDBOX_SALT` + `HITPAY_SANDBOX_WEBHOOK_SALT`; then re-run MB2 (both clicks → same HitPay URL), MB3 (pay → webhook → active → receipt), and one live upgrade to confirm switch behavior end-to-end.
2. **Dev (P2, D-175):** surface the payment method (card brand/last4 if available from HitPay) on `/membership/billing`, or update the spec; keep PAN-free (current state already PAN-free).
3. **Dev (P2, D-176):** relabel lower-tier "Manage" (e.g., "Switch to ILWIR+") and add a confirm/disclosure before the switch path cancels the current subscription at the provider.
4. **Dev (P3, D-177):** add one line on the upgrade surface: old plan stays active until <date>, new plan charged in full today, no proration.
5. **Dev (P2, D-178):** extend i18n keys to the membership plans/billing surfaces (ms/ar) — RTL layout is already correct.
6. **Product (P3, D-179):** decide whether new members get a first boost at activation (recommended) or keep the 1st-of-month-only cadence; adjust perk copy accordingly.
7. Housekeeping: QA residue — one `membership_billing_intents` row for `qa+wb-free1` (`7fc56724…`, pending/in_progress, no provider object; auto-abandons after 30 min per `expire_stale_billing_intents`).

## SKILLS TABLE

| Skill | Loaded | Used for |
|---|---|---|
| `hitpay` | ✅ | sandbox host/key pairing, recurring-billing vs payment-request semantics, webhook salt model, why checkout fails closed without salts |
| `browser-qa` | ✅ | 375-first + 1440 runs, RTL/overflow checks, console/network capture, redaction, multi-locale passes |
| `qa` | ✅ | test→classify→verify structure, severity taxonomy, negative controls before absence claims |
| `engineering-payments-billing-engineer` | ✅ | subscription state machine (lease/claim/ready/recover), idempotent re-click reasoning, proration & disclosure analysis, PCI/PAN hygiene |

## Self-score: **8.5 / 10**
- Complete MB1–MB6 coverage within a hostile environment (P0 payment outage): MB1 fully verified across 4 viewports/locales against DB; MB2 F-008 reuse proven at intent level against the live RPC + one-row DB read-back; MB5 cron verified end-to-end (job, runs, grants, tier durations); MB6 split-verified; 5 evidence-backed findings incl. two P2. Deductions: MB3 blocked by owner outage, MB2's HitPay-page half and MB4's live click-through unobservable, and screenshots could not be visually inspected by the model (DOM-based verification only).
