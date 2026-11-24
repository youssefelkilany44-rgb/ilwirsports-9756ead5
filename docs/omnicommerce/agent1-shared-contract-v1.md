# ILWIR SPORTS OmniCommerce — shared MCP domain contract v1
**2026-11-24 MYT | Agent 01 | source contract, NOT deployed**

## Source boundary
This contract is based on the current Agent 01 owner mission, verified source and Specs 005/015/021/035/037. An additional standalone OmniCommerce Domains 1–5 master file could **not be found** in the provided files or repo; do not claim that entire external document was read. Use `src/lib/mcp/domains/contracts.ts` as the v1 interface for Agents 1–5; add fields compatibly, not breaking changes.

## Canonical transport and separation
- Merchant `https://ilwirsports.app/mcp` stays on existing Lovable `@lovable.dev/mcp-js` SDK, TanStack handler, Supabase OAuth issuer/JWKS, resource pinned to `https://ilwirsports.app/mcp`, OAuth client claim required.
- Existing buyer `/api/ucp/mcp` remains separate; do not register merchant admin tools there.
- All five domains export `OmniDomainModule` with a version and `OmniToolRegistration` entries: tool definition, owner lane, audience, enforcement, risk, confirmation, idempotency and workflow reference. Domain tags and discovery are **NOT permission enforcement**; each actual handler validates JWT, roles and ownership.
- Agent 01 owns registry, transport, docs and protocol. Agents 2–4 export domain modules and call authoritative commerce services. Agent 5 owns integration, migration and release.

## Domain / role matrix
| Domain | Audience | Execution protection | Prohibited shortcuts |
|---|---|---|---|
| buyer | public/guest for catalog, customer for checkout state | public data or opaque cart bearer; hosted HitPay handoff | no raw PSP charge/card, no private order enumeration |
| customer | authenticated user | actual JWT+RLS/owner match | never trust an input `user_id` |
| merchant | store_manager, admin/super_admin with per-tool roles | staff role RPC and signed preview-confirm for writes | no universal generic SQL/CRUD |
| developer | public safe docs; authenticated staff for internal schema | read-only, redacted guidance and permission checks | no secrets, DB schema dump or private user data |
| ai_operations | delegated authorized staff; admin for costly/publish actions | explicit confirmation, audit, idempotency | no silent publish, stock, refund or payment |

## Stable IO and mutation contracts
- Error `{code,message,retryable,request_id,hint?,operation_status?}` with fixed safe codes `unauthenticated`, `not_permitted`, `forbidden`, `invalid_input`, `not_found`, `conflict`, `backend_unavailable`, `timeout`, `rate_limited`, `confirmation_required`, `confirmation_stale`, `idempotency_conflict`, `incomplete_result`, `unavailable`. No SQLSTATE, auth tokens, phone, email or private stack in results.
- Cursor page `{items,next_cursor,complete}`: a truncated financial read must fail, not report a partial revenue total.
- Background job `{operation_id,status,request_id,receipt_id?,updated_at}` with status queued/running/completed/failed/cancelled/unknown. Timeout means final effect unknown; inspect job/receipt before retry.
- Payment, stock, refunds, publishing and destructive catalog actions need actor+target+state-bound signed single-use confirmation, operation idempotency and immutable audit; do not accept a caller-supplied boolean as authorization.
- Server generates per-invocation request ID. No user-supplied scope or role assertion. Redacted keyed-HMAC argument fingerprints only.
- New output schemas are required before declaring full validation; 170 existing SDK tools currently expose `outputSchema:null` in the generated manifest. Legacy migration must be incremental.

## Compatibility and nonclaims
The source SDK `0.20.0` uses a generated static `tools/list` surface; role-specific raw `tools/list` filtering is NOT proven. An authenticated discovery tool can return role-filtered guidance but is not a replacement for per-tool handler enforcement. MCP 2026-07-28 transport semantics should not be claimed until that exact protocol version passes tests on the deployed SDK. WebMCP is browser early-preview and must be feature-detected, not assumed available.
No production money writes, database DDL, OAuth change, or live tool acceptance is authorized by this contract.

## Agent 2–4 implementation example
```ts
export const merchantModule: OmniDomainModule = {
  domain: "merchant", version: "1.0.0",
  tools: [{
    tool: existingStaffTool, domain: "merchant", version: "1.0.0",
    audience: ["store_manager","admin","super_admin"], enforcement: "handler",
    risk: "draft", confirmation: "preview_confirm",
    idempotency: "operation_key", ownerLane: "agent2",
    description: "Create a private product draft via canonical catalog service",
  }],
};
```

## Source-backed research
Official MCP: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/server/tools.mdx
Shopify Dev MCP and AI Toolkit: https://shopify.dev/docs/api/shopify-mcp and https://shopify.dev/docs/api/ai-toolkit
UCP profile discovery: https://github.com/Universal-Commerce-Protocol/ucp/blob/main/docs/specification/overview/index.md
Chrome WebMCP: https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/agentic-javascript-tools
