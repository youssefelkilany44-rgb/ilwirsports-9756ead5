# Agent 01 Round 3 developer preflight — 2026-11-24

Spec 038 master section 5 (get_tool_help, validate_tool_payload, get_my_permissions), sections 7–8, T010/T014. Base e2bf61f3bac5ad64f00cc40a5f8bdbcc80c2a3e5. Isolated sub-lane feat/omnicommerce-01-developer-r3 avoids the concurrent original lane writer. Agent 05 owns integration and production release.

## Implemented
- Three real registered read-only tools with typed Zod inputs and outputs; role resolution via existing verified principal helper, caller-scoped registry lookup, no target handler invocation or new database authority. Missing and invisible names deliberately return the same error.
- Payload JSON bounded to 16000 characters, 1000 nodes, depth 12; forbidden prototype keys, invalid JSON, nonobject payload, unknown top-level fields rejected. Uses actual registered Zod shape, including refinements. Does not return payload values or raw custom error messages. This is schema-only validation, not authorization, business-rule preflight or guaranteed write success; existing handler gates remain mandatory.
- Permission tool returns verified staff roles, host eligibility, eligible tool count and check time, not private identity/token data. Help returns input field names, output declaration availability and known policy metadata; exact JSON Schema is provided by SDK tools/list, not duplicated.
- Official SDK regenerated manifest: 176 registered, 176 explicit policies, 6 declared outputs, 170 missing outputs, 0 orphan registrations. All 173 existing definitions and auth metadata byte-equivalent after JSON normalization. Regenerated AST evidence and D9 smoke table.

## Evidence and release holds
- Focused developer suite 9/9, expanded seven-suite regression 42/42; actual SDK full registry and TanStack middleware shape tests included. Source inventory checks and D9 parity passed. Tests use isolated role fixtures, not real production authentication.
- Shopify AI Toolkit developer schema/code validation comparison: https://shopify.dev/docs/api/ai-toolkit ; MCP typed structured output and validation reference: https://modelcontextprotocol.io/ . Not a claim of full Shopify or protocol-version parity.
- No full TypeScript, independent reviewer, live client acceptance, main merge, migration, or deploy by this sub-lane. Heavy validation remains coordinated by Agent05. Remaining 170 output contracts, per-operation authorization/confirmation/idempotency, documentation search/schema examples, UCP/WebMCP, and both live OAuth connectors remain open.
- Merge only after checking current Agent01 branch and reviewing this isolated change; regenerate manifests across all domain lanes. Never merge main or deploy this slice directly.

Additional actual signed SDK scoped transport regression: 12/12 exit 0 (full 176-tool role listings), total non-overlapping 54/54 across eight Vitest files. Staged 14-file diff review: zero findings.
