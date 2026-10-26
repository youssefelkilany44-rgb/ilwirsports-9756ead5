# Lane L4 — Memberships + HitPay sandbox + refund

**Lane:** L4 (GO/NO-GO determinant) · **Target:** https://ilwirsports.app · **Deployed build:** `57b536b9c` (Spec 016 tip)
**QA accounts:** QA-Free-1 `qa-member@ilwirsports.app` (user `0f6d0391-5789-4d28-9bfc-c103480721ef`), QA-Admin `qa-admin@ilwirsports.app` (user `428c162c-…`)
**Date:** 2026-10-06 · **Screenshots:** `evidence/store-first/lane-L4/`

---

## STEP 0 — Sandbox gate (mandatory before any charge): ✅ PASS

Triple-confirmed **HITPAY_MODE = sandbox**:

| Signal | Observed |
|---|---|
| `/admin/payments-health` (QA-Admin) | **MODE = SANDBOX**, API Key *Configured*, Webhook Salt *Configured*, Checkout Posture *Accepting Payments*, Rail Ready |
| Checkout redirect host | `https://hitpay-billing-sandbox.fly.dev/…` (sandbox-only allow-listed host) |
| Provider API host called | `https://api.sandbox.hit-pay.com/billing-checkout/recurring-billing/…` |
| Card element | Stripe **`pk_test_…`** key |

Evidence: `step0-payments-health.png`, `step0-result.json`, `m1-recon.json`.
No live signal at any point → safe to charge.

---

## DID

- Loaded skills `hitpay` + `engineering-payments-billing-engineer`.
- Read the deployed refund rail (`src/lib/refund/*`), membership billing (`membership-billing.functions.ts`), store pricing (`store-pricing.ts`), receipts (`membership-emails.server.ts`), and `hitpay-mode.ts` from the deployed commit `57b536b9c`.
- Drove the live site with Playwright (chromium-1243): QA-Admin + QA-Free-1.
- Executed **M1 (Plus, Pro, Elite)**, **M2**, **M3**, **M4**, **M5**; verified every claim against Postgres (SELECT only).

## EVIDENCE

### M1 — Plus / Pro / Elite subscribe → sandbox → success → tier ring → Store member price — ✅ PASS (all three)

Each purchase: `/membership` → CTA → sandbox HitPay hosted page → card `4242 4242 4242 4242` → return to `/membership/success` → membership row `active`.

| Tier | HitPay hosted URL | Intent id | **Membership row id** | **HitPay reference** (`recurring_billing_id`) | Amount | Result |
|---|---|---|---|---|---|---|
| Plus | `hitpay-billing-sandbox.fly.dev/…/a2ea96d3-…` | `e3e8ca0c-17cc-4c63-80d9-b56e2d423064` | `a8c90f8d-5777-403e-93f2-a1a7db4d960e` | `a2ea96d3-d310-4e2b-a51f-5c4c2e503788` | MYR 12.00 | `active` |
| Pro | `…/a2ea9e1e-…` | `c65fb6fd-c954-42d5-88ad-bdfc6a44d8aa` | `c7293e18-9014-4164-934d-78c35bbc8472` | `a2ea9e1e-4d1e-4c69-8133-6f7a9a2c1dca` | MYR 29.00 | `active` |
| Elite | `…/a2eaa067-…` | `a651619b-f3bd-414e-ad7d-b33499b6b1b6` | `72e71337-918a-4773-8942-01c02edb75b1` | `a2eaa067-49cb-4762-af4b-113f95477253` | MYR 59.00 | `active` |

- **Tier ring / identity:** profile shows `MEMBERSHIP ILWIR+ · Active` (Plus) and `MEMBERSHIP Elite · Active` (Elite); `/membership` shows `Current plan` on the active tier. → `m1-plus-profile.png`, `m1-elite-profile.png`, `m1-elite-ring-crop.png`, `m1-*-membership-current.png`.
- **Store member price:**
  - **Plus → 0%** (recorded; no discount tier) — `m1-plus-store.png`.
  - **Pro → 5%** — applied server-side: 9 orders carry `member_tier_snapshot='pro'`, `member_discount_pct=5`.
  - **Elite → 10%** — PDP `ILWIR Obsidian Energy` shows **`ELITE MEMBER PRICE` MYR 71.10** struck-through **MYR 79.00** (exactly −10%). → `m1-elite-pdp.png`.

### M2 — Click same tier twice → same payable page, never cancels (F-008) — ✅ PASS
- Clicked **Pro** twice. Both redirects landed on the **identical** HitPay page `…/recurring-plan/a2ea9e1e-4d1e-4c69-8133-6f7a9a2c1dca`, both fully payable (`Pay MYR 29.00`, live card form).
- DB shows **one** pro intent (dedup) → no duplicate subscription, first checkout **not cancelled**.
- Evidence: `m2-pro-click1.png`, `m2-pro-click2.png`, `m2-pro-result.json`.
- *Note:* the literal word "cancel" appears only in HitPay's standard disclaimer ("To cancel, please contact…"), not a cancellation state.

### M3 — Sandbox refund of a paid store order via Admin → Orders → Refund — ❌ FAIL (P0)
- Target: paid store order `7a897884-34ef-4a75-836b-665ebfbdbed2` (payment `5a50d697-0cac-498a-ab93-ac7fe05f8549`, provider `hitpay`, `provider_ref a2ea97ba-0ffb-4134-98ec-75a49ae52f6c`, status `succeeded`).
- Refund → **error toast: `ORDER_PAYMENT_NOT_FOUND: No payment row found for order "7a897884-34ef-4a75-836b-665ebfbdbed2".`**
- Reproduced on a **second** paid order (`26ba7c6d-0047-45cd-afe1-184b019fdc67`) → **systemic**.
- Result: **no `refund_requests` row**, order stays `paid`, payment stays `succeeded`, **no HitPay refund id**, no entitlement change. **G5 gate NOT met.**
- **Root cause** (deployed `src/lib/refund/refund-order.ts`, step 4): the payment lookup filters `.in("status", ["paid","succeeded","partially_refunded","refunded"])`. `public.payment_status` enum = `(pending, succeeded, failed, refunded, pending_review)` — `'paid'` and `'partially_refunded'` are **not valid enum labels**, so the PostgREST query errors on the enum cast and the code throws `ORDER_PAYMENT_NOT_FOUND` even though the row exists.
- Deployed `57b536b9c` is **not an ancestor of workspace HEAD `8bc6043f6`** (divergent lineages). Workspace removed the broken `.in()` filter but its adapter reads `hitpay_payment_id || payment_ref` (columns absent from `payments`; only `provider_ref` exists) → would fail later at the provider call. **Both lineages are broken at different steps.**
- Evidence: `m3-order-before.png`, `m3-refund-after.png`, `m3b-refund-result.json` (toast + server-fn payload).

### M4 — Cancel and resubscribe one tier — ⚠️ PARTIAL
- **Cancel: PASS** — `/membership/billing` → *Cancel auto-renew* → confirm → toast `Auto-renew turned off — perks remain until period end.`; DB Elite `status='cancelled'`, `cancel_at_period_end=true`, UI "Ends on 6 Nov 2026". (`m4-billing-after-cancel.png`)
- **Resubscribe: BLOCKED** — no UI path. `/membership` renders the active tier's CTA as a **disabled "Current plan"** and there is **no resume/reactivate control anywhere**, even though `/membership/billing` instructs "Subscribe again on the plans page to keep going." (`m4-error.png`). (P2)

### M5 — Membership receipt email arrives — ❌ FAIL (delivery)
- Billing events written with `receipt_sent_at` for all three tiers (`hitpay:membership-initial:{plus,pro,elite}`).
- `email_send_log` for `qa-member@ilwirsports.app` / template `membership-receipt`: **all three = `suppressed`** (never delivered). Pro & Elite also logged a **`failed`** row: `409 This email send already failed. Send again with a new idempotency key.`
- So the receipt is **generated and latched but does not arrive**. Suppression is likely provider-side deliverability for the `@ilwirsports.app` QA mailbox (a hard bounce preceded it at 11:02:39), but "arrives" cannot be confirmed. Secondary defect: duplicate send attempt on the same idempotency key → 409. (P1/P2)

## FAILED
- **M3 refund — P0 (money path).** Every admin store refund aborts with `ORDER_PAYMENT_NOT_FOUND`; no provider refund, no ledger row, no order/entitlement change. **Gate G5 not satisfied → do not flip to live.**
- **M5 receipt delivery — P1.** Membership receipt emails are suppressed (not delivered); a duplicate send 409s.
- **M4 resubscribe — P2.** No way to re-subscribe / re-enable auto-renew for the active tier.

## BLOCKED
- **M4 resubscribe** — blocked by product (no CTA), not by environment.

## NOT DONE
- Pro-tier **live PDP** member-price capture — not taken because the account was upgraded Plus→Pro→Elite inside one run (Pro 5% instead verified server-side via 9 orders with `member_discount_pct=5`; Elite 10% verified live on the PDP).
- No real end-to-end email *inbox* check (only `email_send_log`), because the QA mailbox is not readable from here.

## NEXT
1. **P0 fix before live flip:** change the refund payment lookup filter to valid `payment_status` values (drop `'paid'` and `'partially_refunded'`, e.g. `["succeeded","refunded","pending_review"]`), then re-run M3 and confirm a HitPay **refund id** + `refund_requests.status='refunded'` + order `refunded`.
2. **P1:** confirm why `membership-receipt` is `suppressed` for this domain; make the send idempotency-safe (dedupe concurrent webhook+return calls) so the second attempt does not 409.
3. **P2:** add a resume/re-subscribe affordance for the active tier (or correct the billing copy).
4. Re-run M3 against the **deployed** build after the refund filter fix is published (workspace HEAD ≠ deployed SHA).

## SKILLS TABLE
| Skill | Loaded | Applied to |
|---|---|---|
| `hitpay` | ✅ | sandbox host/key checks, recurring-billing checkout, refund endpoint semantics |
| `engineering-payments-billing-engineer` | ✅ | idempotency keys, webhook-vs-return fulfilment, refund state machine, enum/PSP failure analysis |

## Self-score: **7 / 10**
- −2: M3 (the lane's headline GO/NO-GO case) is a **P0 failure** and the refund rail is unverified end-to-end.
- −1: M4 resubscribe and M5 delivery are incomplete/failed; Pro live-PDP price not captured.
- +full credit on Step 0 (sandbox triple-confirmed), M1 (all three tiers live-paid + DB-verified), M2, and root-causing M3 to the exact enum-cast defect across two divergent lineages.

---

## CLEANUP ADDENDUM — sandbox auto-renew teardown (post-test)
Run 2026-10-06 ~12:47Z. Sandbox re-verified **immediately before** touching anything: `/admin/payments-health` → `MODE SANDBOX`, `API KEY Configured`, `WEBHOOK SALT Configured`, `CHECKOUT POSTURE Accepting Payments`. Account: `qa-member@ilwirsports.app` (user `0f6d0391-5789-4d28-9bfc-c103480721ef`).

### Requested: cancel the 3 sandbox auto-renewals → **nothing left to cancel — all three already OFF** (app-side AND provider-side).

**Final membership state** (authoritative: `public.memberships`):

| Tier | id | status | cancel_at_period_end | ends at (period_end) | recurring_billing_id |
|---|---|---|---|---|---|
| Plus  | `a8c90f8d-5777-403e-93f2-a1a7db4d960e` | `active`    | `true` | 2026-11-06 11:16:24Z | `null` |
| Pro   | `c7293e18-9014-4164-934d-78c35bbc8472` | `active`    | `true` | 2026-11-06 11:24:47Z | `null` |
| Elite | `72e71337-918a-4773-8942-01c02edb75b1` | `cancelled` | `true` | 2026-11-06 11:26:27Z | `a2eaa067-49cb-4762-af4b-113f95477253` |

**Auto-renewal remains active? NO** — all three carry `cancel_at_period_end=true`; none will renew.

**Provider-side ledger** (`public.membership_provider_subscriptions`):

| Tier | recurring_billing_id | status | notes |
|---|---|---|---|
| Plus  | `a2ea96d3-…` | `cancelled` | retired by tier switch to pro |
| Pro   | `a2ea9e1e-…` | `cancelled` | retired by tier switch to elite |
| Elite | `a2eaa067-…` | **`active`** ← stale | (no retire note) |

- **Plus & Pro** were retired **at HitPay automatically by the deployed tier-switch flow** (`claimSlot` → `switch_required` → `hitpayCancelRecurring(sibling)` → `retire_membership_provider_subscription`), which also **NULLs** the membership's `recurring_billing_id`. Their `null` is therefore **by design, not a defect** (verified against deployed SHA `57b536b9c`; the RPC body explicitly runs `UPDATE memberships SET recurring_billing_id = NULL`). This corrected an initial false-positive "P1 gap" hypothesis — negative control applied.
- **Elite** was cancelled by M4 via `cancelMyMembershipAtPeriodEnd`, which is **fail-closed**: it issues the HitPay `DELETE` FIRST and refuses before the DB flip on provider failure. The membership flipped to `cancelled` ⇒ the provider DELETE succeeded.

### Cancel path in the UI — **EXISTS** (per request to say so explicitly)
`/membership/billing` renders a **"Cancel auto-renew"** button → `cancelMyMembershipAtPeriodEnd` (`membership-lifecycle-runtime.functions.ts:122`), which cancels at the provider FIRST (fail-closed). It is rendered only while `!m.cancel_at_period_end && m.status === "active"` (`membership.billing.tsx:146`), so it is now **hidden for all three** (already cancelling). A cancel path is **not** missing; the missing affordance is **resume/re-enable** (M4 P2).

### NEW finding — P2: stale provider-subscription ledger after a *user* cancel
`cancelMyMembershipAtPeriodEnd` does **not** call `retire_membership_provider_subscription`, so after M4 the Elite `membership_provider_subscriptions` row is still `status='active'` even though (a) the provider cancel succeeded and (b) the membership row is `cancelled`. Only the **tier-switch** path retires the ledger; the **user-cancel** path does not. Effect: the ledger over-counts live subscriptions; a future checkout would read `switch_required` and re-issue an idempotent cancel (self-heals), but any ledger-driven view/analytics is wrong until then. **Recommend** invoking the retire RPC from `cancelMyMembershipAtPeriodEnd` too.

### Verdict
No sandbox auto-renewal remains active. The only residue is the stale **ledger metadata** row above — not a live charge. Cleanup complete; no writes were made outside the QA account.
