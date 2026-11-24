# Spec 037 — Storefront & Commerce Reliability

Status: ACTIVE / AUDIT & IMPLEMENTATION. Created 2026-11-23 MYT.
Authoritative task ledger: [tasks.md](tasks.md). Relates to Spec 035 merchant MCP audit and Spec 036 storefront/admin confidence; **do not replace or claim closure of prior evidence**.

## Intent and boundaries
Owner wants a Shopify-quality, distinctly ILWIR SPORTS, mobile-first and evidence-based commerce experience: product discovery, variant/cart, quote, promotions, shipping, appropriate payment rail, verified webhook, appropriate post-payment fulfillment/entitlement, refunds and merchant feeds. Eliminate noisy controls and falsely labeled statistics; add reliable import and management tools. Preserve five pillars: Iman, Team Leadership, Workrate, Ikhlas, Respect. Do not copy proprietary Shopify source, scrape authenticated admin systems without authorization, or blindly install REA or agents.

## R0 verified production observations (read-only)
- GitHub main and Lovable project source: 7c029872a3f834b4b6ab0e400e443dcccce22b47 (R266). Production / HTTP 200 x-deployment-id contains 10dfd15e-ca36-4974-a407-6c990b347d46. **This proves R266 identity, not acceptance of store journey.**
- Existing spec roots: 035-merchant-mcp-audit and 036-storefront-admin-confidence. No 037 was present before this change. Local original D:/app/ilwirsports2 is different/stale master; edit only isolated worktree.
- Production variant ledger: 54 variant rows, stock SUM = 5,000,190; five digital-download/XP items have virtual stock 1,000,000 each. Existing `summarizeInventory` includes every variant, mislabeling the sum as 'Physical Stock'.
- ILWIR Obsidian Energy: 30 physical size/package variants at 0 stock, 0 reserved. Owner requests 30 units *per variant*; it has NOT been posted; inventory adjustment needs approved MCP, physical reconciliation and audit.
- Admin order #62128B1B is paid RM60 but `payment_mode=sandbox`, no `order_items`, one fulfilled `order_entitlements.kind=flex_entry` tied to league/season, and associated `payments.provider=hitpay` succeeded. **Not physical merchandise; should not expose manufacturing/shipping workflow.**
- Discounts: 5 codes inspected: ILWIR10, TSTBOT10, VIP-BQASEE and VIP-RUEL05 published, WBV4MCP10 draft; none show recorded uses. Publishing != verified checkout acceptance.
- Admin store screenshot shows 6 live catalog products and 2 draft products; `Deploy live` currently invokes `deploy_store_live` RPC, snapshotting/promoting ALL staged drafts. Removing the only release action without a safe alternative would strand drafts or cause unintended publication.
- Connected ILWIR MCP read-only store overview, orders, operations health and feed calls returned internal errors in this session; Lovable SQL SELECTs succeeded. New MCP tools/changes require scoped authorization and QA.

## Business taxonomy and fulfillment contract
- `physical`: shippable stocked merchandise, line items and package/variant dimensions, fulfillment workflow and inventory hold.
- `digital_download`: licensed, server-authorized entitlement/download after verified payment or permitted free claim; no shipping or physical stock.
- `power_up`/XP: virtual credit/boost entitlement with expiry and consumption policy; no physical inventory/shipping.
- `external_link`: partner link; not an ILWIR-paid merchandise order unless explicitly handled with authority.
- `flex_entry`, league/team entry, tournaments, memberships and session access: financial transactions/entitlements belonging to competition/membership/booking operations, **not** pack-and-ship store orders. Mixed baskets require line-level routing and accounting.
- `unclassified`: fail closed; show to staff for reconciliation, not automatically ship, fulfill or suppress.
- Payment mode (sandbox/live/free) is distinct from business category and verified payment status. A successful sandbox receipt is **not** production revenue.

## Functional requirements and acceptance
| ID | Requirement | Acceptance evidence |
|---|---|---|
| FR-037-01 | Accurate physical stock, reservations and sellable stock with explicit product-kind filters | SQL comparison + pure tests + live KPI; no synthetic millions |
| FR-037-02 | Entitlement vs merchandise order classification, staff routing, no shipment for flex_entry | Order #62128B1B badge and stepper, historical data unchanged; server-side guard |
| FR-037-03 | Sandbox/live payment routing and verified webhook idempotency across channels | Disposable sandbox API + signed webhook tests; never change production secrets or payment mode |
| FR-037-04 | Promo lifecycle: draft/published/usage/caps/date, quote/cart/order parity and no double redemption | 10% code positive/negative tests; locked immutable price receipt |
| FR-037-05 | Shipping: MY free per Spec 035, scoped region rates, mixed digital/physical, dimensions and quote parity | Sandbox matrix MY/SG/ID/TH/unknown; no shipping charged for digital |
| FR-037-06 | Editioned catalog release without redundant persistent Deploy live button or silent auto-publish | Contextual Publish from Versions after preview; drafts not public; rollback available |
| FR-037-07 | Accessible compact Store IA, Today/Products/Collections/Bundles/Power-Ups/Import/Orders, keyboard/mobile | 320/375/493/1280; visible labels, touch targets, focus, no overflow |
| FR-037-08 | Complete checkout paths and proper paid/free/digital/physical/league success pages | sandbox role/device state matrix, verified receipt, retry/double-click/rollback |
| FR-037-09 | Bundles and gift-with-purchase auto-add/selection with stock, caps and quote parity | gift cannot be billed/oversold; customer receives selected gift after receipt |
| FR-037-10 | Source-backed product import: URL/APIFY/Firecrawl and media rights, drafts only, idempotency | SSRF and limits tests; preview, licensed image, no auto-publish |
| FR-037-11 | Live funnel and analytics with real event definitions, freshness, dedupe, segment and map only where real | raw ledger ↔ displayed metrics; separate server order-created vs checkout view |
| FR-037-12 | Google Merchant API/feed and TikTok/Shopee exports reconcile catalog and current prices/availability | feed URL fetch, item-level diff and provider response receipt |
| FR-037-13 | MCP tools map every permitted store operation and report failures transparently | read/write schemas, permission + preview/confirm, stable auth; no raw SQL workaround for writes |
| FR-037-14 | Mobile product page, brand-specific five-pillars copy and restrained Shopify-inspired UI | tested customer flows; no purchased Shopify IP or synthetic reviews |
| FR-037-15 | Marketing Store Brain may draft experiments but needs explicit approval and measured outcomes | plan/publish/attribution ledger and opt-out controls |
| FR-037-16 | Restore and investigate separate membership/league/tournament reporting and quick actions | filter/classification counts, finance recon, rights-safe shortcuts |
| FR-037-17 | Inventory stock-change request for Obsidian 30 variants (owner target 30 each) | preview/confirm with provider audit; no write without reconciliation and auth |
| FR-037-18 | Marketplace, order fulfillment and post-purchase email/reporting correctness | receipt and entitlement projection parity, no customer data leakage |

## Explicit no-go
No unapproved stock overwrite (including 30 x 30 units), migration, real order/payment creation or refund, live HitPay mode toggles, real promo campaign sending, forced merchant-feed push, scraping/copying private Shopify code, or publishing all drafts automatically.

## External research anchors
- Shopify docs: product vs digital shipping `https://shopify.dev/docs/api/admin-graphql/latest/input-objects/ProductVariantSetInput`; checkout discount functions `https://shopify.dev/docs/api/functions/latest/discount`; orders `https://shopify.dev/docs/api/admin-graphql/latest/objects/Order`.
- Google Merchant API (current replacement for Content API): `https://developers.google.com/merchant/api/overview`.
- HitPay sandbox: `https://hitpayapp.com/sg/blog/hitpay-sandbox`; provider webhook/HMAC docs required at implementation.
- Owner-requested REA `https://github.com/morluto/rea`: review source, license, installed runtime and permissions before use. Read-only behavioral study preferred.
- User-uploaded Agentic Engineering Workflow v4 and Shopify Dark Commerce design reference are input references, not evidence of task completion.

## Owner mission 2026-11-23 — permanent 19-item annotation contract

The two new owner instructions refine this existing Spec 037, not a replacement. **Every owner annotation 037-A01 through A19** is indexed with its source heading, customer/admin route, source/MCP/tables, priority/dependency, risk, implementation, test, GitHub and Lovable acceptance, status, and blocker in [owner-annotations-19.md](owner-annotations-19.md). Read [mcp-capability-matrix.md](mcp-capability-matrix.md) for the requested 16 families of remote merchant operations, but do not infer operational readiness from source tool names.

Owner alignment: **store-only** scope; keep session-booking and unrelated payment flows untouched. Specific sports-linked `flex_entry` money must not be mislabeled physical store revenue, packaging, or fulfillment. Real captured/live, sandbox, free, digital, entitlement and legacy unclassified amounts are distinct. PRs #175 and #176 are draft, not accepted; #176 has a known concurrent-snapshot financial-report blocker.

Complete acceptance requires exact screenshots/roles/viewport, immutable source/DB/provider receipts, protected GitHub gate, Lovable release identity and deployed-browser proof, with no fabricated checkboxes. Existing FR-037-01 to FR-037-18 stay in force independently of the new A01–A19 annotation IDs.
