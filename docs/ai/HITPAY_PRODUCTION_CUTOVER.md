# HITPAY PRODUCTION CUTOVER — real remaining actions only

> **Not canonical.** The single source of truth for the live flip is
> `specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md`. This page is an entry point.

Status: SANDBOX. Do not flip until the sandbox gate (§9 of the commerce
directive) is proven with real sandbox keys and the owner authorizes live in
writing. No real-money test without explicit owner authorization for that
exact transaction.

## How the mode system works (source truth)

- `src/lib/hitpay-mode.ts` is the single place that decides real money.
  `resolveHitpayMode()` reads `HITPAY_MODE`; anything other than `live`
  (unset, empty, unrecognized) is sandbox. Default is sandbox.
- Credentials follow the mode: live prefers `HITPAY_LIVE_API_KEY` /
  `HITPAY_LIVE_SALT` (fallback: shared `HITPAY_API_KEY` / `HITPAY_SALT`);
  sandbox prefers `HITPAY_SANDBOX_API_KEY` / `HITPAY_SANDBOX_SALT` (same
  fallback). Missing credentials fail closed via `assertHitpayReady` —
  checkout cannot create a payment it cannot verify.
- Base URLs are mode-derived, never configured: live
  `https://api.hit-pay.com`, sandbox `https://api.sandbox.hit-pay.com`.
  Sandbox and production never share credentials by construction once the
  mode-specific pairs are set.
- Webhook salts resolve per mode (`resolveWebhookSalts`); the handler tries
  each candidate and records WHICH salt verified (name only, never value).

## Owner actions (minimum, in order)

1. **Business approval.** Complete HitPay production business verification in
   the production dashboard. Nothing below works without it.
2. **Payment methods.** Enable the intended rails (DuitNow / card / others) on
   the production HitPay account. Confirm `DUITNOW_ENABLED`-equivalent intent
   with the owner before advertising DuitNow at checkout.
3. **Production API key.** In the production dashboard (Settings → Payment
   Gateway → API Keys), generate the production key and insert it as
   `HITPAY_LIVE_API_KEY` in the secure secret store (Lovable Cloud secrets /
   production env). Never commit it. Never reuse the sandbox key.
4. **Production webhook salt.** Copy the production webhook salt and insert it
   as `HITPAY_LIVE_SALT` in the same secret store. Never commit it.
5. **Register the production webhook.** Dashboard → Settings → Developers →
   Webhook Endpoints: `https://ilwirsports.app/api/public/webhooks/hitpay`,
   subscribe to payment-request and charge events (completed/failed at
   minimum). Verify the endpoint appears in HitPay's registered webhook-event
   resources. (If the dashboard flow is unavailable to the agent, this is the
   one dashboard-only step.)
6. **Flip the mode.** Set `HITPAY_MODE=live` in production env only.
7. **Health check, no money.** With live creds in place, run the non-money
   validation: `assertHitpayReady("live")` must report ok with zero missing
   names; the admin health surface must show live mode with no secret values;
   confirm no `SANDBOX` variable is referenced by the live path and the base
   URL resolves to `api.hit-pay.com`. Then stop and report — do not transact.
8. **Explicit authorization.** Owner authorizes (a) the mode flip already done
   in step 6 and (b) any real-money test transaction separately, with amount
   and payer stated. Only then may a live payment be attempted.

## Guards already in source (do not weaken)

- Unset/empty/unknown `HITPAY_MODE` is sandbox. There is no value that
  accidentally means live.
- Missing credentials for the active mode fail closed with variable names
  only — values are never logged, never returned to the browser.
- Redirect/product pages can never mark an order paid; only a verified
  webhook or explicit reconciliation can.
- Cross-environment callbacks are held for reconciliation, never fulfilled.

## What the agent cannot do (owner-only)

- Steps 1–5 (dashboard + secret store). The agent prepares everything else.
- Any real-money charge (requires per-transaction authorization).
