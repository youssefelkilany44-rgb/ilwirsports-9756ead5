# Agent01: complete session reads and trustworthy role evidence

## Scope

The existing get_session_article and get_session_review_link adapters now declare concrete typed outputs and consume complete, actor-bound read evidence. Missing data is distinct from unavailable or malformed evidence. Session IDs, caller identity/token, row identity, enum values, title/slug, count shape and exact result envelopes are checked before a successful result is projected.

Authority remains the existing host OR active participant OR independently verified session staff rule. A failed participant lookup does not erase independently established staff authority. The review-link adapter preserves forbidden-as-not-found behavior. Private drafts do not acquire public links. Canonical article visibility, review threshold of three, end-time/review-window boundaries, cancelled-session behavior and null-end fallback remain unchanged.

The canonical article helper accepts an optional MCP integrity mode. Only MCP callers enable strict completeness; the existing storefront/UI default retains its tested soft fallback. Counts require explicit successful exact-count evidence and a nonnegative safe integer; unknown counts never become zero. URLs use the canonical route and encoded values.

## Shared MCP authority

The actual admin, staff and full principal checks now require explicit error:null role-query success in addition to the existing literal boolean result. False, missing or otherwise malformed error evidence cannot silently become a successful role grant or role absence. Existing role order, first positive result, five concurrent principal role queries and lightweight mode are retained.

The caller-scoped host existence query now selects id and host_id with limit1. Empty explicit-success evidence means not a host. One row must have valid fixed-length UUIDs and a host_id matching the verified actor case-insensitively. Oversized, sparse, malformed and another actor's rows fail unavailable. No exact count is needed for this bounded existence query. Canonical per-tool host/ownership checks still independently authorize operations; discovery is not an authorization substitute.

No role, policy, RLS, SQL, dependency or OAuth configuration is added. The separate application staff-guard.server.ts truthy-envelope issue remains an Agent02/05 canonical-owner dependency and is not certified by this MCP change.

## Verification

The strict session suite passed 91/91 with actual adapters/readers/guards and signed wrapped SDK requests. The unchanged legacy session baseline was 111/129 with 18 failures, retained in its log. Reviewed fixtures now use valid distinct UUIDs, the required token/status fields and faithful head/count/null-error query receipts. Existing article 26 and review-link 5 cases passed; the RV suite passed 8/8 after explicitly declaring the eligible guest state and adding an ineligible-state negative. All prior assertions remain except the intentionally obsolete MCP query-failure-as-none expectation, which now requires a safe unavailable result and no fabricated article fields. The default helper's soft fallback assertion remains.

Seven actual role/principal/scoped/session suites passed 237/238 initially; the sole failure was stale generated session metadata. After official SDK extraction and inventory/D9 generation, the affected scoped 16 and generated 5 checks passed as part of a 60/60 follow-up batch. The broader role results were not replaced by mocked handlers.

Full ESLint passed all new files and the small adapters. Changed legacy lines have no findings, with baseline debt unchanged or reduced. Seven redundant result-variable any annotations on changed legacy test lines were removed; runtime calls and assertions are unchanged. Exact lint/source receipts are agent01-session-role-revoke-lint-02.json and agent01-session-lint-serialized-receipt-02.json. All runs used frozen dependencies, one Vitest worker and the exclusive shared lease. No local build ran.

Independent final review cleared all exact source pins. The eventual exact continuation full guard remains a separate required gate. Native test batches overlap and do not represent whole-app or deployed acceptance.

## Integration

The isolated session QA base is b40c63eb06ecd5aca7862ecc8025a40fe63cc031. Its official generated evidence includes the two session output schemas and existing operations registration; it does not yet include the separately checkpointed join-lock source. Regenerate on the final combined continuation instead of copying stale metadata over another owner's registrations.

Agent05 owns integration, protected main and publication. Deployed signed role/ownership denials, actual backend envelope behavior and ordinary UI journeys still require release acceptance. Existing financial, media, connection-lifecycle and canonical 783-row obligations remain open.
