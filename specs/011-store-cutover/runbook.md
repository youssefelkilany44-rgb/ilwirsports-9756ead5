# Runbook — store cutover sandbox → live (spec 011, T032)

Owner-only steps are marked OWNER. No agent performs T035. HitPay stays in
sandbox for every step below except the explicitly marked owner step.

## Preconditions (verify before step 1)

- P0. `resolveHitpayMode()` defaults to `sandbox` for unset/empty/unrecognised
  values (`src/lib/hitpay-mode.ts`). Mode is fail-closed. Verified by
  `payment-mode.test.ts`.
- P1. `HITPAY_MODE` and credentials (`HITPAY_API_KEY`, `HITPAY_SALT`) are
  **separate settings**. Flipping mode alone breaks checkout: live mode + sandbox
  (or missing) credentials = failed charges; sandbox mode + live credentials =
  unproven rail. Set mode + credentials **together**, never one alone.
- P2. T011 reads zero paid orders with null/zero totals
  (`evidence/T011-paid-null-totals.md`). Money surfaces agree on real totals.
- P3. CI runners are blocked on billing (S-Z19). No gate is green until the
  owner resolves Billing & plans. Do not cut over on red gates.

## Sandbox execution (T033 — every step executed, results in T033-sandbox-run.md)

- S1. Presence check: `checkHitpaySandboxCredentials()` reports
  present/absent for key + salt, never values. Require `ok:true`, mode
  `sandbox`. Rollback: n/a (read-only).
- S2. Webhook shape proven (needs A2 T001): one sandbox payment, record content
  type, `hmac` field presence, signature header, topic in
  `evidence/webhook-shape.md`. Rollback: n/a (observation).
- S3. Rejection path (needs A2 T004): bad signature → non-2xx + one audit row.
  Rollback: n/a (sandbox data).
- S4. Unknown topic → 2xx ignored (needs A2 T005). Replay → order moves once
  (needs A2 T006). Rollback: n/a.
- S5. Guest bought end-to-end in sandbox (needs A1 T017). First `paid` row
  recorded per T007. Rollback: refund via sandbox dashboard.

## Cutover (OWNER ONLY, T035)

- C1. Set live `HITPAY_API_KEY` + `HITPAY_SALT` + `HITPAY_MODE=live` together.
  Verify the admin health surface shows live + present/present.
- C2. Buy one real item at the smallest price. Confirm `orders` reaches `paid`
  AND `orders.payment_mode='live'`.
- C3. Refund it. Confirm refund recorded.
- Rollback (each step): C1 → reset all three to sandbox values together (never
  mode alone); C2/C3 → refund + set order back per support flow; if any step
  fails, stay on sandbox and re-run S1–S5.

## Post-cutover

- T034: admin UI visually distinguishes sandbox vs live; every order carries
  `payment_mode`, UNKNOWN when unrecorded (never defaulted to "sandbox").
