# Spec 037 — Agent 4 isolated shopper UCP/MCP source evidence (2026-11-24 MYT)

**Owner register:** unchanged, Agent 5 controls canonical rows. **Branch:** `feat/037-agent4-hosted-mcp-20261123`, draft PR #182 stacked on PR #177. **Do not merge or deploy until protected checks and security review pass.**

## Official references inspected
- https://github.com/Universal-Commerce-Protocol/ucp (official specification/SDK/conformance pointers).
- https://ucp.dev/specification/overview/ and https://ucp.dev/specification/shopping/cart/mcp/ (profile version 2026-08-25, transports, tool arguments and UCP agent profile).
- https://shopify.dev/docs/agents/ucp ; https://shopify.dev/docs/api/shopify-mcp ; https://shop.dev/docs/tools (official shopper/merchant boundary; some direct fetches were inaccessible, not claimed as fully inspected).
- `.claude/skills/speckit-implement/SKILL.md`, `.claude/skills/mcp-server-patterns/SKILL.md`, `.claude/skills/security-review/SKILL.md` read and applied.
- Source audited: `AGENTS.md`, `HANDOFF.md`, `specs/035-merchant-mcp-audit/157-tool-audit.md`, `specs/037-store-commerce-reliability/mcp-capability-matrix.md`, existing `src/lib/mcp/index.ts`, `store-public-catalogue.server.ts`, `cart.functions.ts`, `commerce-quote.server.ts`, `guest-checkout.functions.ts`, `commerce-payment.server.ts`, `checkout.guest.tsx`.

## Agent 4 merchant PDP/A31 continuation on the same PR (source only)

- Source-level merchant capability audit of all 16 families with actual tools/descriptions: `agent4-merchant-16-family-source-audit-20261124.md`. Canonical register remains Agent5-owned.
- `save_product_draft` accepts private versioned bounded `page_sections` with dry-run, idempotent UUID, product snapshot and audit. `publish_product_page` now requires admin, typed saved draft or prior audited rollback, actor/source/reason/diff signed 15-min one-use token, existing product-authority CAS/atomic audit transaction, audited readback and replay receipt; never changes product publication status.
- `PdpCustomSections` renders optional sections only from authorized, released product.metadata; no iframe/html/remote media URL payloads and core shopping/reviews/quote remain unchanged.
- Remote `ilwir.echo` succeeded and authenticated `admin_feature_flags(action=list)` returned an existing A31 `store_early_access_promo` **enabled=false**. Existing `admin_feature_flags` gained source metadata about the policy but no duplicate tool or actual toggle write. Duplicate `ilwirsports.echo` still internally fails.
- New focused tests cover redaction, section schema/media, private draft + idempotency, signed preview/confirm, optimistic stale, read-back receipt, replay/rollback and A31 negative. Still NOT deployed; CI/hosted acceptance and migration/secret gating remain with Agent5.

## Source implementation (UNDEPLOYED)
- Existing staff/merchant `/mcp` and its OAuth/handlers were **not changed**. All 16 merchant capability families remain **not fully LIVE_ACCEPTED**; previous authenticated `ilwir` drafts/variants/metadata/promo receipts are preserved, not re-created.
- New public discovery route `/.well-known/ucp`, distinct shopper JSON-RPC route `/api/ucp/mcp`, agent guidance `/ucp-skill.txt`.
- Shopper `tools/list` includes catalog search/lookup/detail (only already-public `store_public_*` views), guest cart create/get/update/cancel, checkout create/get (buyer-hosted handoff), guest own-receipt order read, signed-in own orders and own benefits, and Ask link-only policy answers. **No** merchant mutation, customer directory, raw payment method, Stripe or Shop spend-request/card tools.
- The customer cart has a new forward-only migration `20261124012000_spec037_customer_ucp_carts.sql`, a separate `ucp_agent_carts` table with RLS, service-role-only backend access, 24h TTL, opaque token hash, idempotency UUID+payload hash, CAS version, explicit `status`, bounded 20-line JSON. It is **NOT APPLIED** and requires an Agent5 migration lock-window plan.
- New hosted environment secret requirement: `UCP_CART_TOKEN_SECRET` at least 32 characters, configured only in hosted secrets, **never commit value**. Cart token is deterministically HMAC-derived per client-request UUID, and token hash checked before read/write; replayed create returns the same cart, changed-content replay refuses. Raw opaque cart ID acts as bearer in standard UCP cart calls, is never customer PII.
- PUT `update_cart` requires exact current revision; DB update `WHERE revision=...` (CAS). Guest cart quote is **always** `resolveCommerceQuote(...,null)` (Agent1 money truth), not another calculator. Sellability/stocks only the official public-catalog service and quote. No live item changes or reservations made by Agent4.
- Browser handoff `/checkout/guest?ucp_cart=...&ucp_token=...` loads scoped persisted basket through serverFn, then continues ILWIR's existing buyer form → persisted authoritative order → HitPay payment-start flow. The MCP **never** collects card data, starts charges, confirms payment, or labels order completed. Browser route adds `referrer=no-referrer`; avoid logging bearer cart URLs.
- `get_order` requires an exact guest receipt token with unexpired `guest_expires_at` or a bearer-verified signed-in owner ID. Signed-in orders and benefit rows filter `user_id` to that verified identity; tool payload cannot assert user identity.
- UCP profile declares shopping service and common/Ask service separately; explicit `implementation_status=experimental_unverified_ucp_schema_conformance`. UCP style input adapter supports `meta['ucp-agent'].profile`, standard `cart.line_items[].item.id`, mandatory idempotency key for standard create, PUT full replacement + revision, basic checkout escalation projection. HTTP route requires profile on `tools/call`, 32KB request limit, local per-isolate rate limit (NOT a substitute for edge WAF), no CORS wildcard, no-store. **Formal upstream UCP schema/conformance verification is OPEN**; not all UCP checkout operations are implemented, and profile negotiation is not cryptographically verified.
- No unauthenticated user directory, unrestricted SQL API, raw `supabaseAdmin` credentials in outputs, admin MCP registration, claim of live setup, or ad-tech calls.

## Evidence / test status
- `src/test/037-ucp-customer-mcp.test.ts`: 17/17 focused tests pass (catalog redaction, only shopper tools, missing config, idempotency replay/changed input, CAS stale update, cancel replay, hosted HitPay handoff, guest token denied/expired, cross-user denial, signed-in own order).
- `src/test/037-ucp-standard-mcp-contract.test.ts`: 6/6 focused tests pass (official-style UCP arg mapping, no card handling, shopper-only schema, PUT/revision and idempotency key).
- Existing Agent4 merchant-focused tests and protected guard still require re-run on this new source. First all-project TS run during concurrent Vitest test hit **Windows Zone Allocation OOM exit 134** (not compiler errors); rerun isolated TypeScript is an OPEN check.
- No output from deployed `tools/list` at shopper endpoint, no independent laptop-off HTTP client test, no cloud cart table/secret or public release. Customer UCP **SOURCE_TESTED**, **NOT DEPLOYED** and **NOT END-TO-END ACCEPTED**.
- The duplicate `ilwirsports` connector remains unverified/failing based on preceding authenticated Echo; preserve working `ilwir`.

## Rollout blockers / Agent5 actions
1. Review code/data-model/security/official 2026-08-25 UCP schema; do not advertise conformance until official conformance suite passes.
2. Review `ucp_agent_carts` forward migration using <=8s lock timeout/no traffic holds; confirm RLS, schema grants, job cleanup/expiry and hosted secret in Lovable/Supabase environment. Must first prove the production build/route exists.
3. Merge PR #177 dependency, then PR #182 under protected laws and fresh reviews; **do not bypass CI failures**.
4. Deploy exact SHA, verify `/.well-known/ucp` response and distinct `POST /api/ucp/mcp` authenticated and guest `initialize`→`tools/list`, negative `admin_insert`/financial writes, catalog QA exclusion, anonymous UCP cart replay/CAS, buyer HitPay handoff, private receipt ownership and JWT expiry.
5. Prove hosted execution on independent remote client while local Windows development PC is not part of runtime; **do not turn PC off automatically**.
6. Test real buyer checkout only with permitted sandbox QA/account and no real charge; no customer campaign or monetary settings change.
7. Agent1 coordinates quote/provider correctness; Agent3 remains catalog/import authority. Agent5 updates the canonical 19 owner annotations and 16 merchant families only after each actual receipt.

**Status: Merchant 0/16 fully production accepted; shopper UCP source implemented/tested only; production state UNVERIFIED.**
