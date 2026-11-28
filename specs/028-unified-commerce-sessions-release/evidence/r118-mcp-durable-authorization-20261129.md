# R118 - durable MCP authorization and consent integrity (2026-11-29)

## Owner direction
Authorize each connector once, retain the connection until explicit revocation or unavoidable issuer/security policy, no bespoke background renewal scheduler. Preserve canonical https://ilwirsports.app/mcp, user identity, resource binding, roles, and payment authority. Owner authorizes protected merge and publish. Existing seven annotations remain tracked in R115 evidence; R116 and R117 remain authoritative for payment authority and merchant count parity.

## Findings
- Both previously tested aliases rejected resource_binding_required. Cloud read-only metadata showed two active ChatGPT OAuth session rows for dynamically registered public clients, and neither has a retained approved canonical authorization row sufficient to attest exclusive resource binding. Historical pending requests are not proof of an authenticated session.
- Supabase Auth issue https://github.com/supabase/auth/issues/2610 documents the unresolved upstream RFC 8707 audience-binding gap. Current resource guard must not be weakened to accept arbitrary broad-audience OAuth grants. A client name, consent, refresh timestamp, or historical authorization row does not establish exact token/session resource.
- Supabase's default indefinite sessions and standard client/issuer lifecycle are documented at https://supabase.com/docs/guides/auth/sessions. No new renewal job and no global JWT expiration changes.
- SDK automatically follows the approve/deny callback unless skipBrowserRedirect=true; previous UI also followed the callback. Loader dependency now follows validated search authorization_id, rejects mismatches, classifies approval and denial and never claims connected merely on code issuance.
- Replace direct PostgREST auth-schema read/update with authenticated Auth user grant API (GET and DELETE /auth/v1/user/oauth/grants). Failed reads are not empty authorization lists. Revocation is delegated to Auth, not raw consent mutation; no real grants revoked during QA. Owner UI says Authorized, not proven connected; disconnect confirmation explicitly describes all account OAuth grants. No tokens, secrets or personal IDs in evidence.

## Verified source regression evidence
- 32/32 tests passed: OAuth callback 6, R53 resource-binding 5, R229 readiness 5, payment configuration 16.
- 17/17 tests passed: OAuth callback 6 (overlap), grant-management 4, connection UI 7. Total distinct: 43.
- No production payment write, mode switch, customer contact or payment settlement. No successful signed-in connector call asserted.
- Complete typecheck and exact merged/published proof recorded separately when observed.

## Remaining gates
- Resource-specific issuance or independently attested exclusively provisioned OAuth clients; both aliases, positive/foreign-resource/revocation checks. Existing broad-audience tokens remain denied until this is proven. Do not configure client IDs solely on dynamic registration or names.
- Actual provider Sandbox/Live isolated test with admin read, preview, confirmation, revision, rollback, and in-flight payment invariants. Do not toggle live customer checkout for QA.
- Full R115 seven-annotation acceptance: all buyer personas, physical/digital/XP/free/mixed products, membership and competition, two-client synchronization, latency and actual paid conversion evidence. Source tests do not certify production.