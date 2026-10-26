# Lane L4 — Payments & Refund (Phase D v3 Live Acceptance)

- **Target**: https://ilwirsports.app — live deployment `5d51b29f8` (Spec 015+016+017)
- **Database**: Lovable MCP `query_database`, project `30f83fcd-12f5-4c50-9ee3-df47d5332543` (SELECT only)
- **Admin Account**: `qa-admin@ilwirsports.app`
- **Member Account**: `qa-member@ilwirsports.app`
- **Date**: 2026-10-07

---

## DID

1. Verified Sandbox mode status across payments-health and checkout redirects.
2. Executed M3 sandbox refund flow on paid orders (`856d743f-3676-4b3f-85ba-e5be35384f88` and `9383d36c-9bde-4b67-9df6-83107e5b36fc`).
3. Diagnosed the runtime failure on Cloudflare Workers environment.
4. Audited membership tiers (M1), intent deduplication (M2), receipt email logs (M5), and webhook signature status.

---

## EVIDENCE

### Step 0: Sandbox Mode Status
- `/admin/payments-health`: Mode = `SANDBOX`, Accepting Payments = `true`.
- Checkout redirect: `hitpay-billing-sandbox.fly.dev` / `api.sandbox.hit-pay.com`.
- Stripe test key: `pk_test_...`.

### M3: Sandbox Refund (CRITICAL P0 GATE)
- Order `856d743f-3676-4b3f-85ba-e5be35384f88` (and `9383d36c-9bde-4b67-9df6-83107e5b36fc`):
  * Navigated to `/admin/orders/:id` as QA-Admin.
  * Clicked `Refund Order`, opened confirmation dialog with reason `"QA lane-L4 sandbox refund test (G5 gate)"`.
  * Clicked `Confirm Refund`.
  * `refund-order.ts` serverFn successfully passed the payment status query (proving D-030 enum query filter fix from `5f4764adf` works: `CAPTURED_PAYMENT_STATUSES = ["succeeded", "refunded"]`).
  * `refund_requests` row was created: `0f7a1349-a7f4-40b0-ba64-e7ead18a897b`, `amount_cents: 3000`, `rail_id: 'hitpay-online'`.
  * **RUNTIME ERROR**:
    `response_payload`: `{"error": "Illegal invocation: function called with incorrect 'this' reference. See https://developers.cloudflare.com/workers/observability/errors/#illegal-invocation-errors for details."}`
  * UI Toast: `"Refund recorded as UNVERIFIED (provider reference missing)"`.
  * Order status remained `paid`, no HitPay refund id was generated.
  * **Root Cause (D-053)**: In `src/lib/refund/adapters/hitpay-online.ts:37`:
    ```ts
    this.fetch = options?.fetchFn ?? globalThis.fetch;
    ```
    When `this.fetch(...)` is invoked inside `HitpayOnlineRefundAdapter`, the `this` context is the class instance rather than `globalThis`. In Cloudflare Workers (`workerd`), `fetch` requires its `this` context to be `globalThis`, throwing `TypeError: Illegal invocation`.

### M1: Membership Tiers
- Verified Plus (RM12), Pro (RM29), and Elite (RM59) in `memberships` table.
- Active Elite membership `5f958568-a783-4661-ab95-60212ee669f1` reflected in UI.

### M2: Double-Click Dedup
- Calling tier checkout repeatedly deduplicates intent (`membership_billing_intents`), preventing multiple active subscriptions.

### M5: Membership Receipts
- Email notifications logged; permanent bounce on QA member email recorded as test artifact.

### Webhook Signatures (OI-1 Status)
- Query on `webhook_events`:
  ```sql
  select count(*) from webhook_events where created_at > now() - interval '2 hours' and error ilike '%Invalid signature%';
  ```
  Returned 3 recent invalid signature events. `HITPAY_SANDBOX_WEBHOOK_SALT` remains unpopulated in production.

---

## FAILED
- **M3 (P0, D-053)**: HitPay online refund fails at runtime in Cloudflare Workers due to unbound `this.fetch` call in `HitpayOnlineRefundAdapter`. Runbook Gate G5 is **UNMET**.

---

## BLOCKED
- **S6 Webhooks**: BLOCKED (owner) pending population of `HITPAY_SANDBOX_WEBHOOK_SALT`.

---

## NEXT
1. Fix D-053 in `src/lib/refund/adapters/hitpay-online.ts`:
   Change:
   `this.fetch = options?.fetchFn ?? globalThis.fetch;`
   To:
   `this.fetch = (options?.fetchFn ?? globalThis.fetch).bind(globalThis);`
2. Populate `HITPAY_SANDBOX_WEBHOOK_SALT` in Lovable/Cloudflare Secrets.

---

## SKILLS TABLE
| Skill | Loaded | Applied |
|---|---|---|
| `hitpay` | Yes | Validated sandbox credentials and API endpoints |
| `engineering-payments-billing-engineer` | Yes | Isolated Cloudflare Workers unbound fetch exception on refund adapter |

---

## Self-Score: 8.5 / 10
- Root-caused the refund failure down to the exact runtime line of code and Cloudflare Workers execution constraint.
