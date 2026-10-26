# Spec 019 recon — HitPay SANDBOX -> LIVE cutover checklist (code-derived)

Repo: `D:/app/ilwirsports2/_codex_work/phase-c-0929` (read-only recon, 2026-10-09). No secret values read or printed. Line refs are `file:line` in that repo.
Existing owner runbook: `specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md` (this doc corrects/extends it).

## 1. Env vars and precedence (src/lib/hitpay-mode.ts)

| Purpose | Live mode reads (first non-empty wins) | Sandbox mode reads | Ref |
|---|---|---|---|
| Mode | `HITPAY_MODE` trimmed+lowercased; only `live` = live; anything else = sandbox | same | hitpay-mode.ts:20-22 |
| API host | `https://api.hit-pay.com` | `https://api.sandbox.hit-pay.com` | :24-30 |
| API key | `HITPAY_LIVE_API_KEY` -> `HITPAY_API_KEY` | `HITPAY_SANDBOX_API_KEY` -> `HITPAY_API_KEY` | :74-84 |
| API-key salt (checkout creds) | `HITPAY_LIVE_SALT` -> `HITPAY_SALT` | `HITPAY_SANDBOX_SALT` -> `HITPAY_SALT` | :74-84 |
| Webhook form-`hmac` salts (all tried) | `HITPAY_LIVE_SALT`, `HITPAY_SALT`, `HITPAY_SANDBOX_SALT` | `HITPAY_SANDBOX_SALT`, `HITPAY_SALT`, `HITPAY_LIVE_SALT` | :158-167 |
| Webhook header (`Hitpay-Signature`) salts | `HITPAY_LIVE_WEBHOOK_SALT`, `HITPAY_WEBHOOK_SALT`, `HITPAY_SANDBOX_WEBHOOK_SALT`, then the API-key salts above | mirror | :183-197 |
| Multi-salt | Any `*_WEBHOOK_SALT` may hold several salts separated by comma/space/semicolon (one per dashboard endpoint); duplicates collapsed | | :199-219 |
| Delivery-mode binding | salt NAME -> mode: `*_LIVE_*`=live, `*_SANDBOX_*`=sandbox, shared `HITPAY_SALT`/`HITPAY_WEBHOOK_SALT` = CURRENT mode | | :350-359 |
| Debug | `HITPAY_DEBUG=true` logs full recurring-billing request/response bodies | | membership-billing.functions.ts:515,532 |
| Simulator | `HITPAY_MODE=live` => simulator disabled ("production") | | simulator-gate.ts:114 |

Names confirmed exactly: `HITPAY_MODE`, `HITPAY_LIVE_API_KEY`, `HITPAY_LIVE_SALT`, `HITPAY_LIVE_WEBHOOK_SALT`.
Must STAY after flip (in-flight sandbox orders/refunds/webhooks): `HITPAY_SANDBOX_API_KEY`, `HITPAY_SANDBOX_SALT`, `HITPAY_SANDBOX_WEBHOOK_SALT`.
Shared `HITPAY_API_KEY` / `HITPAY_SALT` / `HITPAY_WEBHOOK_SALT`: see GAP-1 — should be REMOVED (after copying into the `_SANDBOX_` names) before the flip.

## 2. Order mode stamping and binding

- Store/guest checkout: `payment_mode: resolveHitpayMode()` in the INSERT (commerce-order.server.ts:93). Payment start re-checks via RPC `begin_store_payment_attempt(_mode)` which raises `ORDER_NOT_PAYABLE` if `orders.payment_mode <> _mode` and `ORDER_PAYMENT_MODE_CHANGED` if an attempt exists in the other mode (supabase/migrations/20260906111000_store_payment_attempts.sql:39,46). So a sandbox order cannot be re-paid live after the flip — customer must re-checkout.
- Entry checkout + Flex entry: order INSERT without payment_mode, then a separate swallowed `stampOrderPaymentMode` write (entry-checkout.server.ts:93-102,133; flex-leagues.functions.ts:631-640,673; payment-mode.ts:149-166). Column default is `'sandbox'` (20260828120000_orders_payment_mode.sql:41). See GAP-5.
- Webhook (store path): signature verified -> `verifiedWith` = salt NAME -> `deliveryModeFromSalt` (api.public.webhooks.hitpay.ts:96). Mismatch vs `orders.payment_mode` => `webhook_mode_mismatch` audit + held for reconciliation, never auto-paid (:1602-1621). Refund deliveries require same binding (:1675-1681). Paid-message replay too (:489-491).
- Refunds: `resolveOrderRefundMode` reads `orders.payment_mode`, throws `REFUND_MODE_UNKNOWN` for unknown (refund/refund-order.ts:20-38), resolved BEFORE the idempotency claim (:263-264), passed to `getRefundAdapter(rail,{mode})` which throws `REFUND_MODE_REQUIRED` without it (refund/adapters/index.ts:13-26). Adapter picks host AND key from that same mode (refund/adapters/hitpay-online.ts:33-37) and fails closed if no key for that mode (:51-55). Charge id resolved via GET `/v1/payment-requests/{id}` on the same host (:106-124).
- CONFIRMED: a sandbox order always hits api.sandbox host, a live order always hits api.hit-pay.com; host is never ambient. The only way key and host can disagree is the shared `HITPAY_API_KEY` fallback (GAP-1) — that produces a 401 from HitPay, never a cross-environment money movement.
- NOT bound to mode: memberships, membership intents, club fees (GAP-2, GAP-3).

## 3. Webhook endpoint

- URL to register in LIVE dashboard (Developers -> Webhooks): `https://ilwirsports.app/api/public/webhooks/hitpay` (route api.public.webhooks.hitpay.ts:496). Every create call also sends this as the deprecated per-request `webhook` param (commerce-payment.server.ts:68, entry-checkout.server.ts:141, flex-leagues.functions.ts:686, club-fees.functions.ts:233, membership-billing.functions.ts:502).
- Verification paths (:578-606):
  - Path A form/JSON body with `hmac` field: sorted key+value concat, HMAC-SHA256, API-key salts only (`HITPAY_*_SALT`).
  - Path B JSON + header `hitpay-signature` | `x-hitpay-signature` | `x-signature` (:533-537): HMAC-SHA256 of raw body, tries per-endpoint `HITPAY_*_WEBHOOK_SALT` first then API-key salts (:590).
  - No salt at all => 500 "Not configured" (:518-526). Bad sig => 401 with salt NAME + 6-hex fingerprints logged (:647-671). Secondary-salt success logged as `signature_verified_with_secondary_salt:<NAME>` (:635-645).
- Topic = body `status`|`event`|`topic`, else header `Hitpay-Event-Type` when `Hitpay-Event-Object` in payment_request/charge/payment (:619-626).
  - RECOGNIZED_STORE_TOPICS (:98-117): completed, succeeded, failed, pending, payment.created, payment.succeeded, payment.failed, charge.succeeded, charge.failed, refunded, partially_refunded, cancelled, canceled, expired.
  - RECOGNIZED_MEMBERSHIP_TOPICS (:119-129): completed, succeeded, charged, active, failed, past_due, cancelled, canceled, expired.
  - Unknown topic => 200 ignored, no mutation (:675-691).
- Dashboard events to subscribe (live): `payment_request.completed`, `payment_request.failed`, `charge.updated` (refunds), `recurring_billing.subscription_updated`, `recurring_billing.method_attached`. Optional `charge.created` (HitPay docs list it for recurring renewals) — validate in sandbox first; renewals today arrive via the per-request recurring `webhook` param.

## 4. HitPay call sites

| Surface | File:line | Mode source | Creds | Stamped? |
|---|---|---|---|---|
| Store/guest create PR | commerce-payment.server.ts:39-40,62 | ambient, re-bound to order by RPC | assertHitpayReady(mode) | yes (INSERT) |
| Entry checkout create PR | entry-checkout.server.ts:81-88,149 | ambient | assertHitpayReady(mode) | separate write :133 |
| Flex entry create PR | flex-leagues.functions.ts:609-616,694 | ambient | assertHitpayReady(mode) | separate write :673 |
| Club fee create PR | club-fees.functions.ts:213-220 | ambient | assertHitpayReady(mode) | NO mode column |
| Club fee verify GET PR | club-fees.functions.ts:344-349 | ambient (not row) | assertHitpayReady(mode) | — |
| Membership create recurring | membership-billing.functions.ts:491,522 | ambient | assertHitpayReady() | NO mode column |
| Membership GET / list-by-ref | membership-billing.functions.ts:85-86, 204-205 | ambient | assertHitpayReady() | — |
| Membership DELETE (cancel) | membership-billing.functions.ts:1019-1027 | ambient; 404 treated as success | assertHitpayReady() | — |
| Refund POST /v1/refund | refund/adapters/hitpay-online.ts:33-37,74 | ORDER mode | resolveHitpayCredentials(order mode) | — |
| Drop-in iframe | components/payments/HitPayEmbed.tsx:29-32 | server-returned mode | — | host `hit-pay.com` for live (UNVERIFIED) |
| Admin webhook replay | hitpay-replay.functions.ts:53 | ambient first salt | — | — |

No call site reads `process.env.HITPAY_API_KEY/SALT` directly (only comments). No hard-coded sandbox API host outside hitpay-mode.ts:25. `api.hit-pay.com` / sandbox host only in hitpay-mode.ts. Membership checkout URL allowlist accepts `*.hit-pay.com` in both modes (membership-billing.functions.ts:109-115).

## 5. Admin readiness surfaces

- /admin/payments-health -> `getHitpayRailHealth` -> `checkHitpayBootStatus()` (payment-debug.functions.ts:97-104; hitpay-mode.ts:320-333). It IS mode-aware (uses credentialNames(mode)) so after flip it reports LIVE key/salt presence. UI shows Mode, API Key, "Webhook Salt", posture (admin.payments-health.tsx:158-181).
  - "Webhook Salt" = API-key salt (`HITPAY_LIVE_SALT|HITPAY_SALT`), NOT the per-endpoint `HITPAY_LIVE_WEBHOOK_SALT`.
  - Only the CURRENT mode is reported: while still sandbox you cannot see whether live creds are present (runbook step 3 "live credentials present: yes" is not implemented).
  - With shared `HITPAY_API_KEY`/`HITPAY_SALT` set, it reports "Configured" in live even if no live key exists.
- Store readiness board (store-admin.functions.ts:959-970): mode != sandbox => hard `fail` "Payments are in sandbox ... Do not take payments". Will be red permanently after the flip.
- `checkHitpayReadiness` (payment-mode.ts:113-133) reads only shared vars — stale; unused in src (tests only).
- `hitpayLiveEnabled()` (capability-flags.ts:52-55) — correct logic but NOT referenced anywhere in src. There is no go-live guard; the gate is only `assertHitpayReady` failing closed per call.

## 6. Recurring billing on flip

- No live plans needed IF `membership_tiers.hitpay_plan_monthly_id/yearly_id` are all NULL (ad-hoc amount+cycle path, membership-billing.functions.ts:362-365,508-514). Any non-NULL value is a SANDBOX plan id and will fail in live -> NULL them or replace with live plan ids.
- No HitPay customer objects are stored; customer is `customer_email` per subscription. No re-creation needed.
- Stored sandbox provider ids that break in live: `memberships.recurring_billing_id`, `membership_billing_intents.recurring_billing_id/provider_ref/checkout_url`, `membership_provider_subscriptions.recurring_billing_id`, `club_memberships.payment_ref/payment_url`. None carry a mode.
- Live account must have Recurring Billing + card enabled (memberships force `payment_methods:["card"]`, :503).

## 7. Pre-flip GAPS (fix or mitigate BEFORE HITPAY_MODE=live)

- GAP-1 (HIGH, config): shared-var fallback. Live key/salt fall back to `HITPAY_API_KEY`/`HITPAY_SALT` (hitpay-mode.ts:77-78), and `HITPAY_SALT` is bound to the CURRENT mode (:357). If the shared vars hold sandbox values at flip: (a) missing live key is masked -> live checkout 401s while payments-health shows "Configured"; (b) in-flight sandbox webhooks verify as `HITPAY_SALT` => "live" => mode_mismatch => sandbox orders stuck in reconciliation (salts dedupe by value, first name wins :213). Mitigation: copy shared values into `HITPAY_SANDBOX_API_KEY`/`HITPAY_SANDBOX_SALT`/`HITPAY_SANDBOX_WEBHOOK_SALT`, then DELETE `HITPAY_API_KEY`, `HITPAY_SALT`, `HITPAY_WEBHOOK_SALT` and re-run sandbox purchase + webhook 200 before flipping.
- GAP-2 (HIGH, code): memberships not mode-bound. All recurring calls use ambient mode (membership-billing.functions.ts:85-86,204-205,491-522,1019-1027). After flip, cancelling a sandbox sub DELETEs on the live host -> 404 -> treated as success (:1027) — harmless for sandbox, but on ROLLBACK a LIVE sub cancel goes to the sandbox host -> 404 -> "cancelled" in app while the real customer keeps being charged. Also `claim_membership_checkout_slot` reuses a `ready` intent's stored sandbox `checkout_url` (20261005120000_prelaunch_hardening.sql:324-329) and treats active sandbox subs as `switch_required`/`already_subscribed` (:268-301). Webhook membership branch (api.public.webhooks.hitpay.ts:767-1142) never checks delivery mode. Fix: add `payment_mode` to membership_billing_intents/membership_provider_subscriptions, route GET/DELETE by it, never treat 404 as success across modes. Mitigation if not fixed: cancel every sandbox recurring sub in the sandbox dashboard, run `expire_stale_billing_intents()` / abandon pending intents, and do not roll back with live subs active without cancelling them in the LIVE dashboard by hand.
- GAP-3 (MED, code): club fees not mode-bound. `club_memberships` has no mode; verify uses ambient mode (club-fees.functions.ts:346-349) and the webhook club branch (:1170-1426) has no mode check. A pending sandbox club-fee link (no expiry_date sent) paid with a test card after the flip, while sandbox salts remain, activates a real club membership. Mitigation: before flip, cancel/expire pending `club_memberships` with payment_method='hitpay' and status='pending_payment'.
- GAP-4 (MED, code): sandbox entry/flex payment links never expire (no `expiry_date` in entry-checkout.server.ts:136-144 / flex-leagues.functions.ts:681-689). Store-path mode check holds a sandbox-paid entry order as sandbox (correct label) but fulfilment of the entitlement still proceeds for a sandbox-stamped order paid with a test card. Mitigation: before flip, mark pending sandbox entry/flex orders abandoned; after a short drain window (24-48h), remove `HITPAY_SANDBOX_SALT`/`HITPAY_SANDBOX_WEBHOOK_SALT` OR accept the risk.
- GAP-5 (LOW-MED, code): entry/flex stamp is a separate swallowed UPDATE (payment-mode.ts:149-166); on failure a LIVE entry keeps default 'sandbox' => live webhook = mode_mismatch => paid entry held for reconciliation, refund would target sandbox host. Migration is applied, so move `payment_mode: mode` into the INSERT (entry-checkout.server.ts:93-102, flex-leagues.functions.ts:631-640).
- GAP-6 (MED, ops/UI): /admin/payments-health cannot show live-cred presence while sandbox, does not report `HITPAY_*_WEBHOOK_SALT`, and is fooled by shared vars (hitpay-mode.ts:320-333). Store readiness board hard-fails in live (store-admin.functions.ts:962-970). `hitpayLiveEnabled` unused. Fix: report both modes' presence by explicit names (no fallback) incl. webhook salts; flip the store-readiness rule to "live + live creds" once authorized.
- GAP-7 (LOW, verify): HitPayEmbed live iframe host `hit-pay.com/hitpay-iframe.html` (HitPayEmbed.tsx:29-32,71) is UNVERIFIED for live drop-in; test in runbook step 4 (store + flex embed paths).
- GAP-8 (LOW, ops): `HITPAY_DEBUG` must be unset/false in live (logs full request/response bodies incl. customer email, membership-billing.functions.ts:515-535).
- GAP-9 (doc): per-request `webhook` param is deprecated (still functional) — the live dashboard endpoint + `HITPAY_LIVE_WEBHOOK_SALT` is mandatory, not optional.

## 8. Ordered owner checklist

1. Gates from runbook §0 (G1-G6), incl. one SANDBOX refund end to end.
2. Lovable Secrets: ensure `HITPAY_SANDBOX_API_KEY`, `HITPAY_SANDBOX_SALT`, `HITPAY_SANDBOX_WEBHOOK_SALT` exist; then delete shared `HITPAY_API_KEY`, `HITPAY_SALT`, `HITPAY_WEBHOOK_SALT` (GAP-1). Publish. Sandbox buy -> `webhook_events` 200 / signature_valid true, no `secondary_salt` line.
3. SQL (read-only): `select tier,hitpay_plan_monthly_id,hitpay_plan_yearly_id from membership_tiers` -> all NULL.
4. Drain sandbox in-flight state (GAP-2/3/4): cancel sandbox recurring subs in sandbox dashboard; abandon pending membership intents, pending hitpay club_memberships, pending entry/flex orders.
5. LIVE dashboard: business verified; Card + FPX + DuitNow enabled, MYR; Recurring Billing on.
6. LIVE dashboard -> API Keys: create live API key + API-key salt.
7. LIVE dashboard -> Developers -> Webhooks: new endpoint `https://ilwirsports.app/api/public/webhooks/hitpay`; events payment_request.completed, payment_request.failed, charge.updated, recurring_billing.subscription_updated, recurring_billing.method_attached; open endpoint, copy ITS salt. (More than one live endpoint -> comma-separate all salts.)
8. Lovable Secrets: `HITPAY_LIVE_API_KEY`, `HITPAY_LIVE_SALT`, `HITPAY_LIVE_WEBHOOK_SALT`; `HITPAY_DEBUG` unset/false; `HITPAY_MODE` still `sandbox`. Publish.
9. Set `HITPAY_MODE=live` (lowercase). Publish. /admin/payments-health: Mode LIVE, API key + salt Configured (now genuinely live because shared vars are gone).
10. Buy -> URL must be `securecheckout.hit-pay.com` (no `sandbox`); also test the embedded (drop-in) path (GAP-7).
11. RM1 live purchase -> `orders.payment_mode='live'`, status paid, `webhook_events` 200/true with `verifiedWith` live name. Refund it from Admin -> refunded.
12. Live Plus monthly membership -> active; cancel in app AND confirm cancelled in LIVE dashboard Recurring Billing (GAP-2).
13. Keep `HITPAY_SANDBOX_*` for the drain window; never delete `HITPAY_LIVE_SALT`/`HITPAY_LIVE_WEBHOOK_SALT` even on rollback.
14. Rollback: `HITPAY_MODE=sandbox` + Publish; cancel any live recurring subs by hand in LIVE dashboard (app cancel would hit sandbox host and falsely succeed — GAP-2).

## HitPay docs (fetched 2026-10-09)

- Hosts: sandbox `https://api.sandbox.hit-pay.com/v1/...`, production `https://api.hit-pay.com/v1/...`; "update API keys and Salt values from the production dashboard"; using a key in the wrong env => Invalid Business API Key; per-request `webhook` param deprecated. https://docs.hitpayapp.com/apis/guide/online-payments
- Per-endpoint webhook salt: each endpoint under Developers -> Webhooks has its own salt; `Hitpay-Signature` = HMAC-SHA256(raw body, endpoint salt); API-key salt signs `hmac`-field callbacks (payment request, recurring). https://docs.hitpayapp.com/apis/guide/events
- Refund: `POST https://api.hit-pay.com/v1/refund`, body `payment_id` (charge id of the successful payment) + `amount`. https://docs.hitpayapp.com/apis/refund/refund
- Recurring billing: `POST /v1/recurring-billing`, `plan_id=null` + name/cycle/amount allowed (no plan needed); plans via `/v1/subscription-plan` are per-environment; production checklist = swap base URL + keys/salts; events charge.created, recurring_billing.*. https://docs.hitpayapp.com/apis/guide/recurring-billing
