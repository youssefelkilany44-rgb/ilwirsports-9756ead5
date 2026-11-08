# Spec 035 — dependency tasks and evidence gates

## A — Clarify
- [x] A01 Restore and confirm connected MCP echo/store overview/profile.
- [x] A02 Read owner exact prices/free Malaysia delivery, future independently editable international rates and MCP-only constraint.
- [x] A03 Enumerate and describe all 157 connected tools; flag unknown live-test status.
- [x] A04 Review Spec Kit, MCP security and description best practices.
- [x] A05 Verify photo add/remove/reorder tools exist and list action works.

## B — Plan
- [x] B01 Inspect live product packages, 30 variants, missing verified apparel attributes and six shipping rows.
- [x] B02 Confirm current customer quote takes variant price and member discount separately.
- [x] B03 Distinguish reversible browser WebMCP from authenticated remote /mcp.
- [x] B04 Design role+preview+stale+atomic+audited operations, no data-change SQL in migration itself.
- [ ] B05 Review every high-risk tool's internal handler, role query, audit and confirm behavior against its public description (full 157 deep review).

## C — Implement
- [x] C01 MCP preview+confirm store_set_variants updated 30 prices (10 each 3500/7500/11000); audit 4ba7e113-67ff-4c80-8429-77e76707d420.
- [x] C02 Reproduce legacy live/base and bulk product editor refusal (gender and age-group absent; do not fabricate).
- [x] C03 Add MCP kit-price atomic transaction RPC and tool, including role and exact stale snapshot.
- [x] C04 Add MCP per-region atomic shipping-rate editor supporting free MY today and editable foreign rates later.
- [x] C05 Preserve country-aware server quotes and show only regions with configured rates on live checkout.
- [x] C06 Disposable PGlite tests: pricing/shipping transaction, stale rollback, idempotent retry, service-role only.
- [x] C07 Tool-handler preview/confirm and negative auth tests, isolated PostgreSQL transaction tests, 105 payment/checkout regression passes (5 skipped due Docker unavailable), and full TypeScript pass.
- [ ] C08 Commit only scoped changes, full protected pre-push guard, fast-forward push and Lovable publish.
- [ ] C09 Apply DDL migration through normal deployment process; no raw price/shipping DML.
- [ ] C10 Execute new price/shipping tools through installed connected ILWIR MCP and verify actual database/customer/readback.

## D — Browser and connector acceptance
- [ ] D01 Confirm new remote tools appear in refreshed connector schema; existing echo remains healthy.
- [ ] D02 Verify on custom domain package cards, size variant prices, MemberPrice 5% logic, cart/quote/checkout pricing and MY free shipping.
- [ ] D03 Verify MY physical quote has free delivery and configured SG/ID/TH/BN/INTL charges still work, and digital-only orders stay shipping-free.
- [ ] D04 Hosted quote, stock/preorder and five-pillar SEO/JSON-LD/featured URL read-only QA.
- [ ] D05 Real product image attachment only on owner-rights material; draft URL import preview and status.
- [ ] D06 Last-week Phase D separate: host WhatsApp saved phone, lineup status ring, session join onboarding, mobile Arena and paid/free flows; never write real money or contact without authorization.
- [ ] D07 Verify production SHA/build and run non-destructive MCP health probes from connected client.
- [ ] D08 Converge all tools: mark tested only with evidence; record remaining gaps and deploy blockers.
