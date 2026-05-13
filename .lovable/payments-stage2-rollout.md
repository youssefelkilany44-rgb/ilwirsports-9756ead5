# Payments Stage 2 — Controlled Rollout Plan

Stage 2 = AI receipt OCR + tamper / AI-generated heuristics + verification monitoring + manual review queue.

## Feature flag

`sessions.payment_verification_enabled` (default `false`). When `false`:
- New uploads via `submitReceipt` skip OCR and stay at `receipt_ocr_status='idle'`.
- The host can still approve / reject manually exactly as before.

Toggle per-session via the new server fn:
`setSessionPaymentVerification({ session_id, enabled })`.

## Rollout phases

1. **Phase 0 — internal (1–2 days).** Enable on 1–2 hosted internal test sessions. Watch `verification_events` (kinds: `ocr_started`, `ocr_done`, `ocr_failed`, `amount_mismatch`, `tamper_flag`, `ai_flag`, `duplicate_hash`).
2. **Phase 1 — pilot (1 week).** Enable for ~10 trusted hosts. Daily check via `getVerificationStats({ hours: 24 })` for: failure rate < 5%, false-positive ai/tamper flags reviewed, OCR latency acceptable.
3. **Phase 2 — broad (2 weeks).** Default `payment_verification_enabled` to `true` via migration once Phase 1 metrics hold.
4. **Phase 3 — required.** Remove the flag column.

## Monitoring

- Server fn `getVerificationStats(hours)` — admin-only, aggregates `verification_events` by kind/severity plus 50 most recent events.
- Hosts can read events for their own sessions (RLS).
- Suggested alert thresholds:
  - `ocr_failed` > 10% of `ocr_started` over 1h → investigate.
  - `tamper_flag` + `ai_flag` spike vs baseline → notify trust team.
  - `duplicate_hash` any occurrence → manual review.

## Manual review queue

Auto-set `participant_payments.manual_review_status = 'needs_review'` whenever
`flags.suspicious` is true. Surfaced in the Payments Console as the new
"Needs review" tab. Host clears the flag via `markPaymentReviewed`.

## Rollback

Set `payment_verification_enabled = false` for any session (or globally via
`UPDATE sessions SET payment_verification_enabled = false`). No data loss —
the OCR/flag columns persist for audit.
