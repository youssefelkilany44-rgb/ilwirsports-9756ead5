# HitPay Go-Live Checklist (sandbox → live)

> **Not canonical.** The single source of truth for the live flip is
> `specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md`. This page is an entry point.

Status: **currently SANDBOX**. This is the exact, code-verified sequence to switch ILWIR
store + membership + flex-league payments to real money. Nothing here is applied automatically —
every step marked **[OWNER]** is a human action (secrets / prod DB / publish).

Last verified against code: commit on `main` at time of writing. GIT ≠ LIVE — a pushed commit
reaches customers only on the next **Publish**.

---

## 1. What actually switches modes (verified)

All four HitPay payment-request creators AND the webhook read the same two env vars and switch
base URL identically — so going live is a **single env change**, no code edit:

| File | Uses | Base URL when `HITPAY_MODE=live` |
|------|------|----------------------------------|
| `src/lib/guest-checkout.functions.ts` | `HITPAY_API_KEY`, `HITPAY_MODE` | `api.hit-pay.com` |
| `src/lib/orders.functions.ts` (`startHitpayCheckout`) | same | `api.hit-pay.com` |
| `src/lib/flex-leagues.functions.ts` | same | `api.hit-pay.com` |
| `src/lib/membership-billing.functions.ts` | same | `api.hit-pay.com` |
| `src/routes/api.public.webhooks.hitpay.ts` | `HITPAY_SALT` | verifies HMAC (mode-agnostic) |

Default when unset is `sandbox` (`(process.env.HITPAY_MODE ?? "sandbox")`), so mis-deploy fails
**safe** (sandbox), never accidentally live.

## 2. [OWNER] Env vars to set in the production host (NOT in the repo)

These are NOT in `.env` (correct — secrets stay out of git). Set them in the hosting/Lovable
environment:

- `HITPAY_MODE=live`
- `HITPAY_API_KEY=<LIVE business API key from HitPay dashboard>`
- `HITPAY_SALT=<LIVE webhook salt from HitPay dashboard>`  ← must be the **live** salt, or every
  webhook 401s (`verifyHmac` fails) and no order is ever marked paid.

Keep the sandbox values somewhere recoverable so you can roll back by flipping `HITPAY_MODE`.

## 3. [OWNER] HitPay dashboard config (live account)

- Webhook URL: `https://ilwirsports.app/api/public/webhooks/hitpay`
- Confirm the live account's currency supports **MYR** (store) and any membership currency.
- Copy the **live** salt into `HITPAY_SALT` (step 2).

## 4. Webhook security — verified production-grade

`api.public.webhooks.hitpay.ts` already has:
- HMAC SHA-256 over sorted `key+value` (excluding `hmac`), compared with `timingSafeEqual`
  (constant-time) → forged/tampered payloads 401. Salt never leaves the server.
- Idempotency gate (`recordHitpayWebhookEvent`, UNIQUE on `payment_request_id+event_type`) →
  HitPay retries can't double-activate / double-notify.
- Full audit trail (`webhook_events`, `payment_audit_logs`).
- `reference_number = order.id` ties each payment to its order; rewriting it breaks the HMAC.

## 5. Recommended hardening BEFORE live (defense-in-depth, test payload shape first)

The webhook marks an order `paid` on a `completed`/`succeeded` event without an explicit
**amount + currency equality check** against `order.total_cents` / `order.currency`. It is safe
today (HMAC covers the `amount` and `reference` fields and the salt is secret, so neither can be
forged), but for real money a standard guard is to compare the paid amount to the owed amount and
refuse/flag on mismatch.

**Do NOT add a hard reject blindly** — if HitPay's LIVE payload names the field differently than
expected, a wrong comparison would block real payments. Validate against a real sandbox `completed`
payload first (capture one from `webhook_events.payload`), confirm the amount field name/format
(e.g. `amount` as `"119.00"` vs `order.total_cents=11900`), then add a NON-blocking mismatch
detector that logs + admin-alerts before you make it blocking. Exact location:
`api.public.webhooks.hitpay.ts`, the `newPaymentStatus === "succeeded"` branch (order is already
selected with `total_cents, currency`).

## 6. [OWNER] Prod DB migration status (money-path)

Probed account-proof via anon REST (2026-08-23):
- `product_variants.reserved` → **LIVE** (stock reservation active).
- `products.thumb_url` → **LIVE**.
- `orders.reward_amount_cents`, `orders.reward_free_shipping`, `orders.member_discount_pct` →
  **inconclusive** via anon (orders is RLS-locked, 42501). Confirm with a service-role probe or
  the Lovable SQL editor before relying on amount/free-shipping promo codes + member discount live:
  ```sql
  select column_name from information_schema.columns
   where table_schema='public' and table_name='orders'
     and column_name in ('reward_amount_cents','reward_free_shipping','member_discount_pct');
  -- expect 3 rows
  ```
  Migrations: `20260815090002_member_store_discount.sql`, `20260818160000_amount_freeship_promo.sql`.

## 7. Sandbox → live test plan (run in sandbox first, then one real live smoke)

Automated (local, already green — 82 money-path unit tests):
```bash
npx vitest run --project unit \
  src/test/store-order-totals.test.ts src/test/cart-member-savings.test.ts \
  src/test/member-checkout-discount.test.ts src/test/promo-code-redemption.test.ts \
  src/test/tier-checkout-matrix.test.ts src/test/hitpay-idempotency.test.ts \
  src/test/reserve-order-stock-guest-fix.test.ts src/test/payment-suspicious.test.ts
```

Manual sandbox E2E (before flipping live):
1. Guest checkout → HitPay sandbox pay → success page → order `paid`, stock decremented, admin
   "New sale" email fired.
2. Member (Pro) checkout → 5% member discount shows in cart == charged total == receipt.
3. Elite checkout → 10% + free shipping.
4. Percent promo code → applies; abandon (don't pay) → reservation sweeper releases stock after 30m.
5. Fixed-amount promo code → suppresses member percent (mutual exclusion), never below zero.
6. Free-shipping promo code → shipping zeroed.
7. Webhook retry (replay the same sandbox event) → idempotency gate returns "duplicate ignored",
   no double-activation.
8. Membership subscribe (sandbox) → `active`; renewal event → stays active.

Live smoke (after flipping, one small real order):
9. Buy the cheapest real SKU with a real card → confirm `paid`, receipt email, admin sale alert,
   then refund it from the HitPay dashboard.

## 8. Known money-path items flagged separately (owner-gated)

- **Cancelled PAID order does not restock inventory** (undersell drift). Fix = DB restock trigger
  + policy call. (Agent task chip filed.)
- **Promo `used_count` is a non-atomic read-modify-write** → a capped code can be over-redeemed
  under concurrent checkout, and it increments on pending (abandoned carts burn uses). Fix =
  atomic `redeem_discount_code` RPC + redeem-on-paid/reserve-at-apply. (Agent task chip filed.)

Neither blocks going live for uncapped codes / normal volume, but both should be scheduled before
running scarce capped promos on real money.

## 9. TestSprite status

TestSprite CLI/MCP is **not usable** — the configured API key is the placeholder
`REPLACE_WITH_...H_KEY` (account check returns "Invalid TestSprite API Key"). To enable it:
create a key at https://www.testsprite.com/dashboard/settings/apikey, put it in the MCP config,
and restart MCP tools. Until then, do not treat any "TestSprite passed" claim as real — use the
vitest money-path suites (section 7) as the regression gate.
