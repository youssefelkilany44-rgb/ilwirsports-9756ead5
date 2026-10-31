# US3 — Payment and Notification Integrity

Spec 027, Phase 5 (T020–T026). Worktree `w-ms-1028`.

Evidence class: **VERIFIED IN SOURCE / LOCALLY TESTED**. No sandbox
round-trip, no device delivery, no live mode.

## What was added

- `src/test/027-payment-integrity.test.ts` — 10 tests:
  sandbox default, mandatory stored mode, delivery-mode identification,
  exact amount/currency, absent evidence, non-money parsing.
- `src/test/027-notification-integrity.test.ts` — 6 tests:
  allow-by-default only without a preference row, opt-out, minimal mode,
  quiet hours, malformed quiet window and malformed timezone both fail closed.

Both suites pass:

```text
Test Files  2 passed (2)
Tests       16 passed (16)
```

## What was verified, not rebuilt

`evidence/payment-notification-matrix.md` maps every payment, campaign and
FCM path to its guard and the existing suite that proves it. Highlights:

- HMAC is checked before dedupe; a missing salt fails closed
  (`hitpay-webhook-contract.test.ts`).
- A mismatched amount, currency or provider reference is held without touching
  the ledger (`hitpay-webhook-cas-hardening.test.ts`).
- Crash recovery releases the idempotency claim on every post-claim money
  failure (`hitpay-webhook-crash-recovery.test.ts`).
- The settings view and secret write never return a secret value
  (`hitpay-settings.server.ts:122,167`; panel test).
- Campaign preview, test-send, audience scope and quiet hours share one policy.
- FCM plain pushes carry no action keys, and unsupported engines fall back to
  the plain notification.

No defect was proven by T020/T021/T022, so T023–T025 made **no application
change**. That is the correct outcome of “repair only where a test proves a
defect”.

## Blocked runtime checks (T026)

| Check | Status |
|---|---|
| Authorized HitPay sandbox checkout → webhook round-trip | **BLOCKED** — owner-gated credentials/webhook |
| Webhook endpoint reachability from HitPay | **BLOCKED** — no matching deployed build |
| FCM delivery on Android/desktop/iOS | **BLOCKED** — no devices/service account |
| Live-mode charging | **NOT DONE** — sandbox remains the active mode by rule |

## Not proven

- **UNVERIFIED —** sandbox money movement and webhook signature acceptance by
  the real provider.
- **UNVERIFIED —** real campaign delivery, quiet-hours behaviour at the
  provider, and audit rows in the live database.
- **UNVERIFIED —** lock-screen actions and exact delivery timing on any device.
- **NOT DONE —** enabling live mode. It stays off until the owner explicitly
  authorizes it.
