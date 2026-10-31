# Contract: Payment and Notification Integrity

## Scope

This is a verification-and-targeted-repair contract for existing HitPay, entitlement, campaign, email/FCM, analytics, and role/tier paths. It does not create a new payment rail or notification service. HitPay remains in sandbox.

## Payment environment contract

For every payment request and webhook/callback:

- Resolve the active environment on the server.
- Use only that environment’s endpoint, credential, and salt.
- Never display secret values in UI, logs, returned errors, or evidence.
- Never infer sandbox success from the presence of a live credential or vice versa.
- Live mode/key changes require separate explicit owner approval and are outside this feature.

## Payment transition matrix

| Case | Required result |
|---|---|
| Valid sandbox event matching order, amount, and currency | Existing verified transition may proceed exactly once |
| Missing/invalid/wrong-environment signature | Refuse; no protected state activation |
| Wrong order, amount, or currency | Refuse; no protected state activation |
| Replayed provider event/payment reference | No duplicate entitlement, receipt effect, or reward |
| Crash/retry around fulfillment | Existing idempotent recovery preserves one authoritative outcome |
| Unauthorized refund/confirmation/admin action | Refuse before write |
| Valid paid boost after confirmed payment | Additive only; existing XP truth remains authoritative |

Protected state includes orders, purchases, entitlements, memberships, attendance, rewards, XP boosts, and refunds. A source test must assert the negative state, not only an error return.

## Campaign and preference contract

Preview and dispatch must use the same audience and preference rules:

- staff authorization and requested audience scope;
- opt-outs/suppression and minimal mode;
- quiet hours and any existing scheduling rule;
- preview/confirmation where required;
- auditable dispatch/result with no secret or private recipient exposure.

No real-user mass dispatch is part of local verification. Use fixtures or explicitly authorized sandbox/test recipients only.

## Notification capability contract

- Android/desktop support is reported only for capabilities actually exercised.
- Enhanced notification actions are feature-detected.
- Where actions or persistent behaviour are unsupported, retain the plain notification/deep-link fallback.
- iOS web push, exact delivery, lock-screen persistence, and background execution are never guaranteed beyond platform capability.
- Payment success is not notification-delivery proof; a queued send is not a delivered notification.

## Verification record

Each case records source path, fixture, exact command/action, protected-state before/after, returned reason, and evidence class. Existing HitPay/FCM tests run as regression controls before any new fix. Missing merchant webhook configuration, supported device, provider credentials, or live/deployed access yields `BLOCKED` or `UNVERIFIED`, not a pass.
