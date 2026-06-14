# HitPay Membership Billing — Setup Guide

## Current mechanism (post-fix)

`startMembershipCheckout` calls **HitPay Recurring Billing API**:

```
POST {sandbox|live}/v1/recurring-billing
```

This creates a TRUE recurring subscription that **auto-renews** every cycle.
Previously it called `/v1/payment-requests` (one-off, did NOT renew) — that
was a bug for a subscription product and is now fixed.

The webhook at `/api/public/webhooks/hitpay` handles:

| HitPay event              | Effect                                                          |
| ------------------------- | --------------------------------------------------------------- |
| Initial activation        | matched via `reference=mem_<intentId>` → membership → `active`  |
| Renewal `charge`          | matched via `recurring_billing_id` → extends `period_end`       |
| `failed`                  | membership → `past_due`                                          |
| `cancelled` / `canceled`  | membership → `cancelled`                                         |

User-initiated cancel (`cancelMyAutoRenew`) now also calls
`DELETE /v1/recurring-billing/{id}` on HitPay so no future charges occur;
perks remain until `period_end`.

## Are pre-made plans required?

**No — plans are OPTIONAL.** If `membership_tiers.hitpay_plan_*_id` is
populated, the code passes `plan_id` and HitPay uses the plan's
amount/cycle. If it's `NULL`, the code creates an **ad-hoc recurring
subscription** by passing `amount + cycle + currency` directly. Either
works; plans just centralise the price inside HitPay's dashboard.

## Required secrets

Set these in Lovable Cloud → Secrets:

| Secret              | Value                                                   |
| ------------------- | ------------------------------------------------------- |
| `HITPAY_API_KEY`    | From HitPay Dashboard → Settings → Payment Gateway → API Keys |
| `HITPAY_SALT`       | From the same screen — used to verify webhook HMAC      |
| `HITPAY_MODE`       | `sandbox` (default) or `live`                           |
| `PUBLIC_APP_ORIGIN` | e.g. `https://ilwirsports.app` (used for redirect/webhook URLs) |

## (Optional) Create the 6 plans in HitPay

Skip this if you're happy with ad-hoc recurring. To create plans:

1. Log in to **https://dashboard.hit-pay.com** (use the Sandbox account
   first, then repeat in Live when you go live).
2. Sidebar → **Recurring Billing** → **Plans** → **Add Plan**.
3. Create six plans, one per tier × cycle:

   | Plan name        | Amount (MYR) | Cycle    |
   | ---------------- | ------------ | -------- |
   | ILWIR Plus Monthly  | 12.00     | Monthly  |
   | ILWIR Plus Yearly   | 120.00    | Yearly   |
   | ILWIR Pro Monthly   | 29.00     | Monthly  |
   | ILWIR Pro Yearly    | 290.00    | Yearly   |
   | ILWIR Elite Monthly | 59.00     | Monthly  |
   | ILWIR Elite Yearly  | 590.00    | Yearly   |

   (Amounts mirror `membership_tiers.price_*_cents`.)

4. After saving each plan, HitPay shows a **Plan ID** (looks like a UUID
   or short string). Copy each one.

5. Paste the IDs into the DB — exactly which column per row:

   ```sql
   UPDATE public.membership_tiers SET hitpay_plan_monthly_id = '<plus-monthly-id>',  hitpay_plan_yearly_id = '<plus-yearly-id>'  WHERE tier = 'plus';
   UPDATE public.membership_tiers SET hitpay_plan_monthly_id = '<pro-monthly-id>',   hitpay_plan_yearly_id = '<pro-yearly-id>'   WHERE tier = 'pro';
   UPDATE public.membership_tiers SET hitpay_plan_monthly_id = '<elite-monthly-id>', hitpay_plan_yearly_id = '<elite-yearly-id>' WHERE tier = 'elite';
   ```

6. Done — `startMembershipCheckout` will now pass `plan_id` automatically.
   Leave the columns `NULL` to fall back to ad-hoc recurring.

## Webhook configuration

The code passes `webhook` per request, so there's nothing to configure in
the HitPay dashboard. If you ever set a global webhook URL there, point
it at:

```
{PUBLIC_APP_ORIGIN}/api/public/webhooks/hitpay
```

## Verification checklist

- [ ] Subscribe to Plus monthly in sandbox → membership flips to `active`.
- [ ] Check `memberships.recurring_billing_id` is populated.
- [ ] Trigger a renewal in HitPay sandbox → `period_end` extends.
- [ ] Click "Cancel auto-renew" → HitPay subscription is deleted +
      `cancel_at_period_end = true`.
- [ ] After `period_end`, `process_membership_grace` flips status to
      `cancelled` and tier resolves back to `free`.
