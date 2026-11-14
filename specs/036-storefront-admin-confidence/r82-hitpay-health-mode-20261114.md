# Spec036 R82 — HitPay diagnostic mode truth (14 November 2026 MYT)

## Reproduction
- Connected admin_payments_health reports mode=sandbox, ready=true, and no HITPAY_LIVE_* process-env vars, while nested runtime.mode=live, mode_source=settings, runtime.live.ready=true, credential_source=vault.
- Independent production PostgreSQL read-only SELECT public.hitpay_runtime_mode() returns live.
- Source audit: admin-payments-health.ts selects top-level mode from checkHitpayBootStatus() (environment default) while checkout selects hitpay_runtime_mode() settings first, Vault credential pair second. Environment-only top-level mode misrepresents actual checkout; risk of unintended live charges by QA based on a misleading report.

## Scope / implementation
- MCP health read-only response mode and ready now derive from the same trusted settings-first runtime resolver used by checkout. If settings cannot be inspected, null mode and false readiness (fail closed).
- Add explicit environment_mode, environment_ready, credential_presence_scope=environment_only; keep per-env named secret-present fields and fingerprints, with no key/salt ever returned. ready means credential configured, NOT that a live payment succeeded.
- No mode switches, payment creation, settlement, secrets, customer records, database changes or checkout attempts.

## Proof
- Existing MCP money/confirm-token tests + new live-settings-vs-sandbox-env and resolver-unavailable cases pass 13/13.
- Next: TypeScript, full protected security/release guard and GitHub PR; Lovable exact source import, fresh two-domain deployment, read-only MCP production result mode=live matching DB settings, zero credentials disclosed.
- Paid guest/member checkout QA requires separate sandbox-controlled fixtures; do NOT pretend production is sandbox when authoritative settings say live.
