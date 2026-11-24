# Agent 01 Round 2 — source and release evidence (2026-11-24)

Base: PR #187, d2d92e0eef7d7eccb185895c8ef13412bb3ff11f.
Scope: Spec 037 A08 / FR-13 / workstream 037-16; existing Spec Kit feature.
The standalone full OmniCommerce master is not present in the available project/Library/bus sources; do not mark unspecified requirements closed.

## Implementation
- 173 registered tool names have exact explicit legacy audience entries. This is eligibility, not proof of each delegated operation's authorization.
- All 173 source/manifest/handler identities and input-schema fingerprints checked; 3 declared output schemas, 170 missing. The generated evidence matrix explicitly preserves the remaining risk, confirmation, idempotency and live acceptance gaps.
- Actual SDK v0.20.0 role-filtered JSON-RPC and companion transports; per-request verified principal, multi-role and host lookup, deny hidden names, no cross-request role cache.
- SDK-generated extraction-only templates are isolated using the SDK routesDir option; owned merchant routes invoke the scoped transport directly. TanStack middleware denies recognized noncanonical spellings. Buyer UCP and public metadata semantics unchanged.
- Resource binding is mandatory by default with no broad-audience compatibility bypass. Agent 05 must confirm issuer-signed resource claims or independently verified exclusive OAuth client IDs (ILWIR_MCP_EXCLUSIVE_CLIENT_IDS) and real-client acceptance before deployment. A broad audience alone is denied.
- 66 focused tests across nine files and seven inventory negative controls passed. Full registry SDK initialize/list/Echo tests use isolated local definitions. Signed test tokens are locally generated and verified by the installed SDK. No live token used or created.

## Live read-only diagnosis
Both connected aliases returned generic internal errors even for Echo. Prior live protected resource metadata returned 200; canonical /mcp currently returned 401 with zero redirects for an unauthenticated GET. The Supabase authorization-server metadata advertises code and refresh grants, dynamic client registration, S256 PKCE, and the expected issuer/JWKS. None proves actual alias session authorization, refresh/revocation, client token audience or cache state.
Actual source registration passes locally; the observed connector root cause is still unknown. Need authorized reauthentication and raw list/call receipts through both clients, not fabricated tokens or disabled auth.

## Official comparison (retrieved 2026-11-24)
- Shopify merchant MCP: https://shopify.dev/docs/api/shopify-mcp — official docs label it coming soon/not publicly available. Admin GraphQL and theme/product jobs are the published direction, not a verified live benchmark.
- AI Toolkit / local Dev MCP: https://shopify.dev/docs/api/ai-toolkit — developer documentation, schemas and code validation, distinct from merchant execution. Do not install the latest npm package blindly or give a docs agent admin authority.
- Shop MCP: https://shopify.dev/docs/agents/shop-mcp — hosted shopping endpoint, separate from merchant execution, current documentation requires 2026-07-28 MCP. ILWIR buyer currently experimental/2025-06-18; no equivalent certification.
- Customer Accounts MCP: https://shopify.dev/docs/apps/build/customer-accounts-mcp — discovered per shop, customer OAuth+PKCE, protected customer data. ILWIR must preserve own-account scoping.
- WebMCP: https://shopify.dev/docs/api/web-mcp — supported-browser registered tools with structured inputs. ILWIR must not equate an HTTP MCP endpoint with browser WebMCP support.
- Storefront MCP migration: https://shopify.dev/docs/apps/build/storefront-mcp — historical storefront interface; prefer current shopping/UCP references.
- MCP resource binding: https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization — intended-resource token verification at the protected server; broad Supabase audience is not sufficient.

## Agent 05 release holds
1. Protected guard and independent review; exact source SHA, then staged deploy under Agent 05 only.
2. Real role resolution under production RLS, both authenticated aliases, actual list parity, direct hidden calls, resource/client binding, old clients, refresh/revocation and cache isolation.
3. Review remaining 170 output schemas and per-handler modes/ownership/confirmation/idempotency; don't substitute permissive schemas.
4. Coordinate durable distributed quota/job/cancellation migrations through Agent 05. Existing per-process limiter is not a distributed limit.
5. New domain modules, buyer UCP acceptance, WebMCP, complete documentation/schema validation tools, full master traceability remain open. No production database mutation, payment configuration change, or Lovable AI agent messaging in this round.

### Final review corrections
Mandatory resource/client binding has no permissive fallback. The SDK extraction directory is outside the application route tree; canonical merchant and companion routes invoke the owned scoped transport. Follow-up independent review confirmed these corrections, then identified the exception-cache boundary and missing signed full-registry metadata parity. Both were implemented: shared no-store/Vary Authorization finalization (including escaped exceptions and normalized protocol responses), and signed full-registry REST/JSON-RPC metadata comparisons across customer, host, store manager, dual-role and admin identities. Affected three-suite rerun: 33/33 passed (12 scoped transport, 4 normalizer, 17 route tests), including the three new acceptance cases. Prior nine-suite run: 67/67; seven AST inventory controls passed. Full final protected gate remains required. Production connectors are not accepted: both existing authenticated Echo probes returned internal error; secure exclusive-client registration/resource claims and real live acceptance are required before deployment. No production mutation or automatic deployment by Agent01.

Final middleware correction: installed TanStack Start RequestServerNextFnResult/RequestServerResult declares next() returns a result object with response, request, pathname and context. Corrected src/start.ts to normalize/finalize result.response while retaining the result context. The real registered Start middleware callback was exercised using that installed result shape; normalizer suite 5/5 passed, including the new integration regression. Independent supplied-diff reviewer confirmed signed full-registry metadata parity and identified this exact middleware gap. The earlier full protected gate completed exit 0 (403.42s); re-run the full protected gate against the final commit before pushing.
