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
- [x] C08 Commit scoped implementation and manifest through protected fast-forward push to main at e3b8ba288; Lovable source matched and reported published. The custom-domain runtime fingerprint is an independent D07 gate.
- [x] C09 Installed guarded merchant kit/shipping transaction RPC definitions; validated their presence before invoking the connected MCP. Schema-only installation did not write store prices/rates.
- [x] C10 ILWIR SPORTS2 `store_manage_kit_prices` confirmed product+3 packages+30 variants at RM35/RM75/RM110 (audit c326645a-4696-445e-8ef5-f43f914c905c), and `store_manage_shipping_policy` confirmed MY=RM0, no threshold (audit 4c918fc5-3640-458d-aa33-2fd5bb6dae62); fresh operations-health/shipping/product reads agree. Browser checkout/paid-order totals remain D02/D03.

## D — Browser and connector acceptance
- [x] D01 New ILWIR SPORTS2 connected client exposes all 160 remote tools, including the three newly added; authenticated echo and health/read tools worked. Older 157-tool client had stale catalog and is not evidence of current connection failure.
- [ ] D02 Verify on custom domain package cards, size variant prices, MemberPrice 5% logic, cart/quote/checkout pricing and MY free shipping.
- [ ] D03 Verify MY physical quote has free delivery and configured SG/ID/TH/BN/INTL charges still work, and digital-only orders stay shipping-free.
- [ ] D04 Hosted quote, stock/preorder and five-pillar SEO/JSON-LD/featured URL read-only QA.
- [ ] D05 Real product image attachment only on owner-rights material; draft URL import preview and status.
- [ ] D06 Last-week Phase D separate: host WhatsApp saved phone, lineup status ring, session join onboarding, mobile Arena and paid/free flows; never write real money or contact without authorization.
- [ ] D07 Verify production SHA/build and run non-destructive MCP health probes from connected client.
- [ ] D08 Converge all tools: mark tested only with evidence; record remaining gaps and deploy blockers.
