# Agent 01 → Agent 05 integration and forward recovery
**Status: source draft, not deployed; specific SHA updated on PR push.**

## Source and transport changes
- Central registration: `src/lib/mcp/index.ts` (new SDK minor server version 0.1.5; 3 additive read-only developer tools) and `src/lib/mcp/_telemetry.ts` (maps registered source tools into conservative runtime discovery, rejects duplicates before serving; rate limit/deadline/audit unchanged).
- New domain contracts and composition: `src/lib/mcp/domains/contracts.ts`, `registry.ts`; Agent 2/3/4 should export their `OmniDomainModule` with permission, risk, confirmation and idempotency and allow Agent 1/Agent 5 to integrate centrally; no parallel edits to generated route.
- New tools: `omni_discover_capabilities`, `omni_get_workflow_guide`, `omni_get_error_playbook`; all read-only and Zod output-validated.
- Generated `.lovable/mcp/manifest.json` via the official CLI with **known current Supabase project ref** and 173 tools. `docs/agentic/bus/MCP_D9_SMOKE.md` refreshed via source script 173/173 zero orphans.
- Public static `/agents/buyer/skill.md`; merchant+engineering guidance under `docs/omnicommerce/skills/` (protected repository content, no secrets); no new SQL migration or payment configuration changes.

## Agent5 preflight
1. Confirm upstream main and all Agent2–4 PRs. Resolve overlapping central `src/lib/mcp/index.ts` with one reviewer, preserving existing 170 tools and adding 3. No re-adding duplicate tool names; generated manifest must match the exact merged SDK entry.
2. After merge use the **official** SDK manifest extraction (not hand JSON editing): set `VITE_SUPABASE_PROJECT_ID` to the verified project ref in the authorized build environment; run `node node_modules/@lovable.dev/mcp-js/dist/cli/extract-manifest.cjs .`, verify auth issuer/resource and generated schema count; run `node scripts/mcp-d9-smoke-list.mjs --check`. Never inject a secret into the committed manifest.
3. Check role/owner guard in each actual handler. The discovery companion hides merchant/admin names for guests/customers; **raw SDK tools/list is still static and may expose registered metadata**. This is a known open issue, not a role bypass because tools/call has per-handler auth.
4. Verify protocol initialize, tools/list and tools/call under the exact Lovable deployed source; 401 for missing/expired/wrong-audience and verified OAuth client claim. Test a valid customer (own read only), manager (merchant permitted, admin SQL denied), admin (authorized write preview→signed confirm), revoked token/provider reauthorization and refresh/reconnect. No real credentials recorded in source.
5. Preserve working `ilwir` connection while investigating duplicated `ilwirsports` alias and 165 connected vs 173 source tools. A source manifest is not an authenticated raw client tools/list.
6. Confirm buyer `/.well-known/ucp` and `/api/ucp/mcp` availability/deployed version separately. Public `/agents/buyer/skill.md` is guidance, not permission. WebMCP optional feature detection only; never require it for buyers.
7. Source push != Lovable import != deploy != live acceptance. Check version.json/deployment build identity and authorized client calls before marking accepted. GitHub Actions billing restrictions must be resolved or reviewed under protected release rules; never fabricate green CI.

## Forward-only recovery
- No database migration in Agent1 lane. On SDK manifest/tool registry compatibility failure, keep existing canonical `/mcp` auth and 170 legacy handlers; ship a reviewed forward-only code patch or rollback unmerged source through PR. Never disable OAuth/client-claim requirements to get green.
- On SDK/manifest extraction failure, do NOT publish stale committed manifest as if new 173 tools exist. Remove new tools from release scope through a reviewed forward-only patch and reextract.
- If one plugin alias fails after deployment, preserve functioning `ilwir`, diagnose the failing client registration/token and reauthorize only that alias; no generic OAuth bypass.
- When a tool call times out, transaction may complete. Check durable receipt before any retry; no automatic retry of money, inventory, publish, notification or confirmation actions.
- If an integration adds unsafe direct CRUD/SQL, restrict through dedicated guards and one-time confirmation without breaking authorized drafts; Agent 5 coordinates consumer migration.

## Test receipts
- Registry/manifest/UCP/OAuth combined 35/35.
- Existing MCP staff guards/confirmed actions/protocol error/generic write policy 50/50.
- Real Lovable SDK local synthetic isolated JSON-RPC `initialize`, `tools/list`, `tools/call` and JWT (valid, invalid, expired, wrong audience) 6/6.
- Actual independent provider token revocation, production remote raw tools/list and signed real merchant writes are still NOT TESTED.

## Independent review continuation
- Recovered fresh-context review result: no established P0/P1; four P2 findings: prefix-based discovery privileges, lost explicit financial metadata, stale/out-of-range pagination and reconnect/host guidance. Corrected explicit role policies against actual staff handler guards; unclassified legacy tools omitted from companion (still registered). Legacy writes with unverified risk now "unknown". Explicit domain composition preserves original audience/risk/confirmation/idempotency by tool identity. Cursor fingerprint binds visible catalog, role and normalized filters, rejects changed query/role or out-of-range offset. OAuth reconnect resolves staff eligibility. Owner-scoped host operations are NOT advertised without a verified resource/ownership policy; authenticated host search/options only. Host-resource discovery remains open. OAuth SDK signed missing-client-claim negative test returns 401.
- Focused exact new source 26/26, exit 0. Official SDK extraction exit0, 173 tool files / 173 registered / 0 orphans. Full raw SDK tools/list policy and provider revocation remain distinct OPEN gates.

Final combined 14-suite regression after independent-review corrections: 95/95 PASS, exit 0. Exact source/manifest parity extraction + D9 smoke check pass, 173 tool files, 173 registered, zero orphans. Full protected guard/push still pending at this record.
