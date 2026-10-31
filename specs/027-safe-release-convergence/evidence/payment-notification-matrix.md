# Payment and Notification Matrix (T022)

Spec 027, Phase 5. Source-read inventory; runtime claims are labelled
separately.

## HitPay

| Path | Guard | Proven by |
|---|---|---|
| `src/lib/hitpay-mode.ts:20` | Anything except `live` resolves to `sandbox` | `027-payment-integrity.test.ts` |
| `src/lib/hitpay-mode.ts:491` | A stored mode is mandatory; a null/unknown record throws `mode_unknown` | `027-payment-integrity.test.ts` |
| `src/lib/hitpay-mode.ts:463` | A delivery signed with the other mode's salt is identifiable | `027-payment-integrity.test.ts` |
| `src/lib/provider-amount-check.ts` | Exact amount + currency; short, over, zero, foreign currency and absent evidence are refused | `027-payment-integrity.test.ts`, `provider-amount-check.test.ts` |
| `src/routes/api.public.webhooks.hitpay.ts` | HMAC before dedupe; fail-closed on a missing salt; mode binding; payment-row binding before money moves; CAS order status | `hitpay-webhook-contract.test.ts`, `hitpay-webhook-cas-hardening.test.ts`, `hitpay-webhook-crash-recovery.test.ts` |
| `src/lib/hitpay-idempotency.server.ts` | First event recorded, duplicate short-circuits, other DB errors fail closed | `hitpay-idempotency.test.ts` |
| `src/lib/hitpay-settings.server.ts:122` | Admin-only view returns presence + last four, never a secret | `022-c2-hitpay-settings-core.test.ts`, `026-hitpay-panel-ui.test.tsx` |
| `src/lib/hitpay-settings.server.ts:167` | Secret write is admin-guarded, validates shape, returns slot + last4 only | `022-c2-hitpay-settings-core.test.ts` |
| `src/lib/hitpay-runtime.server.ts` | Settings mode wins over env; Vault pair wins; a pinned row mode ignores both; incomplete pairs never mix | `022-c2-hitpay-runtime.test.ts` |
| `src/components/admin/HitpaySettingsPanel.tsx` | Mode banner, `GO LIVE` phrase, webhook URL copy, last five deliveries | `026-hitpay-panel-ui.test.tsx` |

No defect was proven in T020/T022, so no payment code was changed.

## Campaigns

| Path | Guard | Proven by |
|---|---|---|
| `src/lib/campaign-delivery-policy.ts:27` | Opt-out, minimal mode, quiet hours, malformed window/timezone fail closed | `027-notification-integrity.test.ts`, `022-c5-campaign-quiet-hours.test.ts` |
| `src/lib/campaigns.functions.ts` | Audience scope, test-send is self-only, audit before queueing | `022-c5-campaign-audience.test.ts`, `022-c5-campaign-test-send.test.ts` |
| `src/routes/admin.notifications.campaigns.tsx` | Preview reach, explicit confirmations, draft/scheduled list | `022-c5-campaign-audience-form.test.ts`, `campaign-edit-preservation.test.ts` |
| `src/routes/api.public.hooks.dispatch-scheduled-campaigns.ts` | Scheduled dispatch uses the shared recipient policy | `022-c5-campaign-quiet-hours-dispatch.test.ts` |

## FCM

| Path | Guard | Proven by |
|---|---|---|
| `src/lib/fcm.ts` | Platform detection, permission, retry state | `fcm-registration.test.ts`, `fcm-registration-extended.test.ts` |
| `src/lib/fcm.server.ts` | Payload shape, plain pushes carry no action keys | `fcm-urgent-actions.test.ts`, `fcm-integration-full.test.ts` |
| `public/firebase-messaging-sw.js` | Background delivery, deep-link default, YES/RELEASE handlers, plain fallback | `fcm-foreground-background.test.ts`, `fcm-urgent-actions.test.ts` |
| `src/lib/notify.server.ts` | One-tap URLs gated on metadata flags | `fcm-urgent-actions.test.ts` |

## Evidence classes

- **Source-proven:** every row above.
- **Sandbox-payment-proven:** not in this session. No authorized HitPay
  sandbox checkout/webhook round-trip was run; `live-prerequisites.md` records
  the owner-gated prerequisites.
- **Provider/device-notification-proven:** not in this session. No APNs/FCM
  device delivery, lock-screen action or iOS web-push behaviour was exercised.
- **Live-mode-proven:** none. Sandbox remains the active mode.

## Truthfulness limits recorded in copy

- iOS web push cannot guarantee action buttons, lock-screen behaviour or exact
  delivery; the UI must not claim otherwise.
- A campaign “reach” number is the audience the dispatcher would evaluate, not
  proof of delivery.
- `UNVERIFIED —` the deployed webhook endpoint and its salt configuration.
