# OmniCommerce Agent 01 — status checklist (2026-11-24 MYT)
- [x] R0 isolated worktree `feat/omnicommerce-01-mcp-core` based on verified origin/main, AGENTS, HANDOFF, Specs 005/035/037 and actual SDK/tool/auth sources.
- [x] Published shared Domain1–5 contract to GitHub issue #186 and `src/lib/mcp/domains/contracts.ts`.
- [x] Actual SDK manifest audited: originally 170 registered, 165 connected aliases, outputSchema null for 170. New SDK-generated manifest 173, 3 new output schemas, 0 duplicate.
- [x] Implemented source-truth domain metadata registry, fail-closed duplicate validation, future Agent2–4 domain composer, conservative role-filtered discovery; each handler retains real authorization.
- [x] Added Domain5 `omni_discover_capabilities`, `omni_get_workflow_guide`, `omni_get_error_playbook` all read-only with Zod output validation.
- [x] Published public buyer `public/agents/buyer/skill.md`, protected merchant and internal engineering skills, workflow examples and recovery contract.
- [x] Preserved generated canonical merchant `/mcp`, JWKS/OAuth issuer/resource/client-claim and separate buyer `/api/ucp/mcp`.
- [x] Focused registry/manifest/OAuth/UCP tests 35/35; legacy MCP security/confirm/write guards 50/50; genuine Lovable SDK isolated JSON-RPC/OAuth test 6/6.
- [x] Generated manifest using official `lovable-mcp-extract-manifest` CLI, source smoke inventory generated and checked, 173 registered, 0 orphan.
- [ ] Independent read-only security review of the final diff; full TypeScript/protected guard; exact SHA commit and nonforce push, draft PR and Agent5 handoff.
- [ ] User-supplied full standalone five-domain OmniCommerce master specification: **not found** in available uploaded/project/Library sources. Requirements traced to current owner message and existing repo/specs. Additional complete spec may add tasks.
- [ ] Role-specific **raw SDK tools/list** filtering (current SDK static list); new role-filtered companion is guidance only, NOT this requirement.
- [ ] Distributed rate limiting, true async tool cancellation after deadline, global durable job cancel across all legacy tools (existing per-worker/inferred capabilities only).
- [ ] External OAuth revocation/refresh/reconnect with authorized client and actual deployed host, and raw tools/list vs connected 165 tools equality; blocked on integration/deployment and test credentials.
- [ ] Agent5 merge/Lovable import/deploy exact SHA and live MCP authorized merchant/customer/buyer call acceptance; no live claim.
- [ ] Universal latest MCP 2026-07-28/UCP/WebMCP compliance; existing Lovable SDK 0.20.0 and buyer transport 2025-06-18 require future compatibility suite.

## Independent review continuation
- Recovered fresh-context review result: no established P0/P1; four P2 findings: prefix-based discovery privileges, lost explicit financial metadata, stale/out-of-range pagination and reconnect/host guidance. Corrected explicit role policies against actual staff handler guards; unclassified legacy tools omitted from companion (still registered). Legacy writes with unverified risk now "unknown". Explicit domain composition preserves original audience/risk/confirmation/idempotency by tool identity. Cursor fingerprint binds visible catalog, role and normalized filters, rejects changed query/role or out-of-range offset. OAuth reconnect resolves staff eligibility. Owner-scoped host operations are NOT advertised without a verified resource/ownership policy; authenticated host search/options only. Host-resource discovery remains open. OAuth SDK signed missing-client-claim negative test returns 401.
- Focused exact new source 26/26, exit 0. Official SDK extraction exit0, 173 tool files / 173 registered / 0 orphans. Full raw SDK tools/list policy and provider revocation remain distinct OPEN gates.
