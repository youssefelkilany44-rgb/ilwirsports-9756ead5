# HitPay Deploy-Time Checklist

Hardening summary for the flex-entry money path (Batch 4).

## 1. Secrets (Lovable Cloud → Secrets)

| Name | Required | Notes |
| --- | --- | --- |
| `HITPAY_API_KEY` | yes | Business API key (sandbox or live, matches `HITPAY_MODE`) |
| `HITPAY_SALT` | yes | Webhook signing salt — used to verify SHA256 HMAC on inbound callbacks |
| `HITPAY_MODE` | yes | `sandbox` or `live` |
| `PUBLIC_APP_ORIGIN` | yes | Public origin used in `redirect_url` / `webhook` (e.g. `https://ilwirsports.app`) |

## 2. HitPay Dashboard webhook URL

Configure ONE webhook URL on the HitPay dashboard pointing at the deployed
public origin (NOT localhost — HitPay cannot reach a dev box):

```
https://ilwirsports.app/api/public/webhooks/hitpay
```

(Or the preview URL `https://project--<id>.lovable.app/api/public/webhooks/hitpay`
when validating against the preview environment.)

Webhook events to subscribe to:
- `payment.completed` / `payment.succeeded`
- `payment.failed`
- `recurring_billing.charged` (membership)
- `recurring_billing.failed`
- `recurring_billing.cancelled`

## 3. Sandbox verification card

Test card for end-to-end verification on the deployed origin:

```
Number: 4111 1111 1111 1111
Expiry: any future date
CVV:    any 3 digits
```

Walk through: open the FlexJoinSheet → Division → Code of Conduct → embed
opens → swipe the card → land on success. Confirm:

- `orders.status = 'paid'`
- `payments.status = 'succeeded'`
- `flex_players` row inserted (`rating=1500`, `rating_deviation=350`)
- `payment_audit_logs` row with `action = 'flex_entry_confirmed'` and
  non-null `payment_id`

Re-fire the same webhook from the HitPay dashboard "Resend" action and
confirm `hitpay_webhook_events` shows ONE row (UNIQUE constraint) and that
no additional `flex_players` / `payment_audit_logs` rows were inserted.

## 4. pg_cron — pending-order sweeper

Schedules the abandoned-order sweeper every 10 minutes. Run once per
environment:

```sql
select cron.schedule(
  'sweep-pending-orders',
  '*/10 * * * *',
  $$select net.http_post(
    url := 'https://project--<project-id>.lovable.app/api/public/hooks/sweep-pending-orders',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  );$$
);
```

## 5. Local / preview validation (HMAC-simulated)

Useful for local proof when the public webhook URL isn't yet reachable.
Sign with the same sorted-key SHA256 scheme HitPay uses:

```ts
const keys = Object.keys(payload).filter(k => k !== "hmac").sort();
const src = keys.map(k => `${k}${payload[k]}`).join("");
const hmac = createHmac("sha256", process.env.HITPAY_SALT!).update(src).digest("hex");
```

Then `POST` the payload (plus `hmac`) as `application/json` or
`application/x-www-form-urlencoded` to
`http://localhost:8080/api/public/webhooks/hitpay`. The route is gated by
HMAC, not by Lovable auth, so it works locally.

**Note:** Local HMAC simulation is enough to prove the handler chain, but
it does NOT prove the HitPay dashboard webhook config. Always re-verify on
the deployed origin with the test card before declaring rollout done.
