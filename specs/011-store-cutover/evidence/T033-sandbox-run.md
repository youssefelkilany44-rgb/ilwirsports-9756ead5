# T033 — runbook executed against sandbox: what ran, what was wrong

## 2026-09-10 preparation checkpoint

The guest checkout now retains the created order, guest token, immutable quote,
and submitted contact/cart inputs when payment startup fails or the HitPay embed
closes. A retry reuses that order; it does not create a second order or silently
reprice changed form state. Focused regression coverage is in
`src/test/guest-checkout-payment-resume.test.tsx`.

This is preparation evidence only. No HitPay request, sandbox credential check,
webhook delivery, or paid-order proof was performed in this environment.

Date: 2026-09-05. Lane A3. Runbook: `specs/011-store-cutover/runbook.md`.

## Executed (this round, evidence attached)

- S1 presence check: `checkHitpaySandboxCredentials` fail-closed behaviour
  proven by new `src/test/t033-sandbox-presence.test.ts` (3/3 pass): empty env
  → `ok:false`; live mode → `ok:false` for sandbox ops; `LIVE` ≠ sandbox.
  Existing `payment-mode.test.ts` 17/17 pass (mode resolution + stamp
  error-swallowing).
- S1 environment half: **no `HITPAY_*` in local env or `.env`** (names checked,
  values never touched). Consequence: S1's `ok:true` gate cannot pass on this
  machine — it must run where Lovable Cloud secrets exist. The runbook now says
  so; before this execution it did not (first "where it was wrong", fixed).
- P2 verified: T011 = 0/2 paid orders with null/zero totals.
- P3 verified: CI fully blocked on billing (S-Z19) — cutover on red gates is
  refused by the runbook preconditions.

## Where the runbook was wrong (fixed in runbook.md)

1. Implied S1 runs anywhere — false; needs the secrets host. Stated now.
2. Implied mode+credentials coupling was obvious — the `hitpay-mode.ts` header
   documents a real past incident (raw `=== "live"` compare charged real money
   while reporting sandbox). Promoted to P1 with the never-mode-alone rule.

## NOT executed (blocked, owners named)

- S2–S5 need A2 T001 (webhook shape), T004–T006 (reject/ignore/replay), A1 T017
  (guest bought), T007 (first paid row). None exist this round. The runbook
  lists them as dependencies, not as done.
- No live step attempted (T035 is owner-only).

Status: runbook is executed as far as its dependencies allow — no longer a
mere draft, not yet end-to-end. T033 stays open pending A2/A1 inputs.
