# Spec036 R199 — Atomic Host-Composed Email Quota (2026-11-18 MYT)

## Defect and owner policy
The existing sendSessionEmail host composer checks a rolling 24-hour cap (2 manual batches per session) by counting old session_email_dispatches rows, then calls the external provider, **then** writes the dispatch rows. Two simultaneous requests can both pass the cap and send. The old template/minute-bucket idempotency key can also collide for two legitimate attempts.

R197 already prevents host selection of event-critical templates. Validated automatic session changes use a separate server-only path. Preserve recipient opt-outs, quiet hours, suppression, QA-only mail, ownership, and retry checks. No live email sends are permitted for this source-only work.

## Migration (MUST precede TypeScript release)
supabase/migrations/20261118073000_spec036_r199_atomic_host_email_quota.sql is strictly additive: a private session_host_email_quota_slots table, per-session rolling-window index, unique server-owned batch key, and service-role-only reserve_session_host_email_slot / read_session_host_email_quota RPCs. The helper uses UNION of old host/window host batch-key prefixes and new slots to count legacy manual batches without double-counting. Automatic cron, auto-edit and other event paths are excluded. Transaction advisory lock serializes concurrent claims per session. SQL independently verifies host ownership and rejects invalid/duplicate batch IDs. No existing email, participant or payment record is changed.

The new sender fails closed if the RPC is not installed. Apply and inspect the reviewed migration **before** deploying the new code; do not re-run destructive migrations.

## Source changes
The host sender requires at least one active joined/attended recipient before claiming a slot, then generates a fresh server-only UUID batch key. It must receive an atomic reservation before any email-provider call. A denied or unavailable RPC returns an error without sending. Failed/suppressed attempted batches still consume a conservative 24h slot, preventing unlimited retries; existing host retry reuses the provider idempotency key, not a new slot. The read quota combines old dispatches and the new claims. EmailParticipantsSheet now defaults remaining to zero while unknown or unavailable and shows a clear unavailable message.

## Tests and acceptance
- PGlite SQL test: exactly 2 per 24h and third denial; same key idempotency, forged host, wrong session, auto-edit exclusion, legacy batch deduplication, expiry and RPC ACL.
- Sender integration: no recipients, RPC missing, cap exhausted, reservation happens before mock provider call, distinct key per attempt, three overlapping mock attempts and fail-closed quota read. Existing R197 critical-template/retry test unchanged in function.
- All tests use disposable/mocked data; no real messages sent.
- Remaining source release sequence: full 8GB TS/diff/security guard; read-only live schema preflight; apply exact SQL once via owner-authorized provider DB; inspect object identities and permissions (no live send); PR review and fast-forward merge; Lovable import and deploy; compare exact public deployment ID on both domains.
- Later actual acceptance: authorized isolated QA host and recipients, two concurrent sends maximum, cross-host negative, consent and quiet hours, event notices unchanged; not inferred from source tests.

## Residual safeguards
Reservations that expire after 24h are ignored by counts, but stored rows are retained for audit. Failed dispatches consume quota, intentionally fail-safe. Real provider and browser acceptance, R197 download revoke and AdSense/indexing and prior Spec036 annotations remain independent.

## Last-mile retry compatibility
The existing resendSessionEmail key validator originally accepted only numeric minute buckets. R199 accepts both those legacy keys and the new UUID-key suffix while retaining a fully anchored session UUID/template/nonce regex and exact recipient lookup. A dedicated R197 regression confirms new UUID keys are recognized but delivered messages are still never retried. Final focused group: **19/19 passed**, no provider contact.
