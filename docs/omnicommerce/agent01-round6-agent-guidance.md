# Agent01 Round 6 — buyer and merchant guidance

Spec038 L110–L114: source implementation. Canonical public /skill.md and backwards-compatible /ucp-skill.txt share one document. UCP discovery retains the legacy URL and adds the canonical URL. All advertised shopper tools now require profile metadata; create/update advertise idempotency/revision and UUID constraints. No change to payment or cart mutation services.

The installed Lovable SDK exposes no native MCP resource/prompt registration API. The merchant guidance is therefore a separate HTTP document using the same signed SDK OAuth probe, exclusive resource binding and full verified role resolution; only admin/super_admin receive its body. Developer onboarding advertises that link only to eligible principals and the role-filtered manifest URL to authenticated callers. This is not claimed as native MCP resources/list or prompts/list.

Focused suites: 46/46 tests, exit 0 (Vitest emitted a close-timeout warning). Signed transport tests cover unauthenticated, expired, cross-resource, customer, manager, host, dual-role, outage, admin, HEAD, POST and OPTIONS paths. Independent static review PASS; not a substitute for full TypeScript gate or live verification. Route tree regenerated for both routes; manifest and inventory checks pass (214 registered, 49 output schemas, 167 direct guard observations, zero discrepancies/orphans).

No production mutation, live endpoint acceptance, external UCP conformance, refresh or revocation proof. Agent05 owns integration/release/guard; reconcile generated route tree and manifest. Next: remaining output contracts and native resource/prompt compatibility when supported; connector alias _18 remains unresolved.
