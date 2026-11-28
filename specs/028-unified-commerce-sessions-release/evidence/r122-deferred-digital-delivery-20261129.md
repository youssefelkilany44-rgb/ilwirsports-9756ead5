# R122 - Deferred digital-delivery quota (29 November 2026 MYT)

Base: merged R121 a564150d4c7e65c9cab400641811a7d65a35bdef. R120 25 owner annotations and R121 five-persona QA are retained without closure inflation.
Public version endpoint at this checkpoint still emitted digest 12e15e3e4e182b194b8914f04715e4086039f49a66cada29a0b7c259cce313a0; Lovable reported R121 imported/ready. Actual browser PDF delivery not yet verified.

## Architecture and implementation
- V2 issue validates signed-in owner, active entitlement, product limit, current bounded asset/version; records short-lived ticket only. No quota is consumed at issue or preparation. Bounds active pending tickets to eight per entitlement.
- V2 preparation checks the exact original user, current entitlement and asset. Private storage proxy buffers and verifies file size. Only a 200 response ready for delivery reaches finalization.
- V2 finalization rechecks owner, entitlement, current asset/version/metadata, and limit under row locks. Counter increment, used ticket, internal commit nonce and allowed audit event commit atomically. Two simultaneous finalizations cannot overspend. A lost RPC envelope can retry only the exact nonce, never a new issuance.
- Old ticket protocol remains compatible during deployment; legacy redeem refuses new uncharged tickets. No public storage exposure, RLS widening or customer RPC execution. No provider credentials or payment settings changed.
- Known boundary: a browser disconnect after a successful server commit cannot prove file save. Legacy guest/direct bearer download path and secure inline reader are separate open work. No claim of exact end-to-end browser delivery.

## Evidence
- 79/79 focused tests in four suites: 036-r201-one-use-digital-tickets.pglite, 036-r201-digital-ticket-route, 015-download-route, 038-digital-delivery-evidence. Real disposable PostgreSQL contract covers unredeemed/expired tickets, ownership transfer, revocation, rotation, size changes, same nonce recovery, two concurrent finalizations, legacy compatibility and restricted roles. Proxy tests cover missing/mismatched bytes, exception, final limit failure and uncertain commit retry.
- Exact additive migration rehearsed on target production schema inside BEGIN/ROLLBACK. Both V2 RPCs and legacy redeem service_role only; authenticated/anon denied. After rollback both V2 functions absent. No production rows changed in rehearsal.
- Release gate: full protected guard, PR/merge, transactional target install with migration tracking, exact Lovable import/publish, independent public source and browser verification.
