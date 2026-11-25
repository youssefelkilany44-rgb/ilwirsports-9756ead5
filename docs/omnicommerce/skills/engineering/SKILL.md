---
name: ilwir-omnicommerce-mcp-engineering
description: Internal source-level MCP registry, OAuth and security guidance for ILWIR SPORTS engineers.
version: 1.0.0
---
# Internal OmniCommerce engineering skill
Use `src/lib/mcp/domains/contracts.ts`; do not edit generated `src/routes/mcp.ts`. Preserve `@lovable.dev/mcp-js` canonical handler, pinned issuer JWKS and client claim, and the existing `wrapTools` rate-limit, error-sanitizer and audit boundary. No new payment, pricing, inventory or article engines.

## Adding a tool
1. Create a strict `defineTool` with meaningful input and output Zod schemas; no `any` for untrusted payloads.
2. Export a versioned `OmniDomainModule` in the owning agent's lane with explicit audience, risk, confirmation and idempotency.
3. Use existing role guards and RLS/owner-scope checks inside the handler, not just metadata discovery. No role from user-supplied fields.
4. For mutations use canonical server functions, idempotency and a one-use actor/target/state-bound confirmation; no direct privilege escalation or service key leakage.
5. Register through Agent 1's central tool index, preserving tool names and aliases. The startup registry rejects duplicate/malformed names.
6. Test unauthorized/expired/revoked/wrong-audience OAuth, wrong role/owner, request/response validation, pagination, concurrency and confirmed side-effects.
7. Run typed, focused security and guard checks. Agent 5 verifies source SHA, migration order, OAuth metadata and actual remote `tools/list` plus representative calls.

## Source & runtime truth
`tools/list`, a generated manifest, connected plugin snapshots and deployment build identity are different evidence levels. Until the SDK is verified against MCP 2026-07-28, do not advertise new protocol compatibility. UCP `/.well-known/ucp` is buyer discovery, not an admin transport. WebMCP requires browser `document.modelContext` feature detection and page-local consent, never server credentials.
