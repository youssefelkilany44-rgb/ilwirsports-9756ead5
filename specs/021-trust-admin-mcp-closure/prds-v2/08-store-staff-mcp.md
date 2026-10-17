# PRD 08 — Store staff + MCP connector (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 005, 006, 009, 015, 016, 017, 019, 020, 021 · Owner gates: MCP-GATE-1–7
Live baseline: e9d1a328 (brief record, current runtime unverified) · Supersedes: earlier staff/MCP draft only where source facts were re-verified.
Evidence root: D:/app/ilwirsports2/_codex_work/phase-c-0929/. No application, migration or git edits are authorized by this document.

## 0. TL;DR (5 lines max)
- Close G1–G10 through existing authority/importer seams, not a second catalogue backend.
- Every mutation, including signed-upload creation, requires current staff authority, preview and explicit confirmation.
- A preview is information, never authorization; confirmation is bound to actor, operation, product and exact proposed change.
- Delete checks all variants and all order history atomically with the delete; ordered products can only archive.
- Exactly one durable success audit per actual changed mutation; no fresh success audit for no-op or retry.

## 1. Business context (BRD)
### 1.1 Problem statement
- The owner repeatedly requests complete product management from chat: ORL K1/K2 and R1 repeat R3.
- R1:391–433 records G1–G10 and unverified live MCP store writes; historical tool-count claims vary.
- The immediate problem is inconsistent safety and incomplete contracts, not proof that the existing importer needs rebuilding.
- Current usage, operator task duration and revenue impact are UNVERIFIED; no fabricated efficiency baseline is supplied.
### 1.2 Business objectives
- Proposed coverage objective: all ten gap families pass parity tests against the same catalogue authority as admin UI.
- Proposed safety objective: zero changed domain records or upload grants in preview/denied-side tests.
- Proposed audit objective: every committed changed mutation has one durable success event; replay/no-op adds zero success events.
### 1.3 Why now / unlock / cost of not doing
- 021 explicitly admits MCP G1–G10; this is a bounded correctness closure, not a new general-purpose agent platform.
- Repeated UI fallback undermines the connector's purpose and forces staff to interpret inconsistent mutation results.
- Weak schemas and double audits can hide unsafe field writes or imply more actions occurred than actually did.
### 1.4 Constraints
- Constitution III/V/VIII: server-side authorization, honest failure states and authority from owning records; .specify/memory/constitution.md:65–116,137–151.
- Constitution VI: product publication/deletion and Publish require explicit per-action owner approval; .specify/memory/constitution.md:118–128.
- Constitution II/X: existing money policy and payable rails are not redefined by an MCP tool.
- Constitution VII/XIII/XIV/XV: modest licensed media, attributable sensitive operations, mobile clarity and independent proof.
- preserve existing store_manager refund scope; do not silently grant scoped staff full admin.

## 2. Users & jobs-to-be-done
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Store manager | Create, edit and maintain real products from chat | Must switch tools for fields/media/variants | Typed parity, safe preview, exact readback |
| Owner/admin | Approve sensitive catalogue actions | Ambiguous confirmation and audit duplicates | Bound consent and durable evidence |
| Fulfilment staff | Dispatch/refund approved orders | Invalid state changes or stale order data | Existing state policy, snapshots, idempotency |
| Connected member | Read own account and allowed user tools | Setup friction and confusing staff capabilities | No privilege escalation, accurate connected state |
| Support auditor | Explain who changed a product | Best-effort audit gaps or repeated success logs | One correlated immutable mutation result |

## 3. Current state
| Source observation | Evidence | Disposition |
|---|---|---|
| Registry imports existing draft, variants, asset and publish tools | src/lib/mcp/index.ts:25–43 | Source verified; live discovery/count unverified |
| Canonical staff helper expands admin-allowed to super_admin | src/lib/staff-guard.server.ts:39–70 | Preserve and reuse; broad SQL parity remains PRD 10 |
| Lifecycle tool supports only unpublish/archive | src/lib/mcp/tools/store-set-product-active.ts:15–23 | G1 restore missing in this tool |
| Draft patch accepts arbitrary values and writes immediately | src/lib/mcp/tools/store-update-product-draft.ts:12–35 | G3 source gap verified |
| Variants accept arbitrary records and min(1) | src/lib/mcp/tools/store-set-variants.ts:13–37 | G7 typed clear path not provided |
| Media tool is photo-only and mutates without confirm input | src/lib/mcp/tools/store-manage-product-media.ts:17–25,58–117 | G6 and preview safety need closure |
| Digital tool fetches URL/uploads before authority attachment | src/lib/mcp/tools/store-attach-digital-asset.ts:20–25,40–85 | G8 signed grant not exposed here |
| Authority and wrapper both write mutation audit | src/lib/store/product-authority.server.ts:184–191; src/lib/mcp/tools/store-update-product-draft.ts:29–35 | Source duplicate path; exact runtime count unverified |
| Authority audit catches failure after domain write | src/lib/store/product-authority.server.ts:89–107 | Does not prove required durable commit audit |
| Order-line helper reads variants then counts separately | src/lib/store/product-authority.server.ts:116–129 | Not an atomic deletion guard; default API caps may omit variants |
| Admin UI has product dialog/media/readiness seams | src/routes/admin.store.products/-product-dialog.tsx:5–61 | Reuse shared validation, do not copy full dialog into tools |
| MCP order status tool already declares enum/confirm | src/lib/mcp/tools/store-update-order-status.ts:3–22 | ORL:167 is historical, not proof current MCP still accepts arbitrary strings |
| Admin order status accepts a string at input but enforces transition/CAS in core | src/lib/admin.functions.ts:2380–2400,2450–2476 | Historical policy gap is already narrowed in source; verify runtime before proposing restrictions |
| Existing admin delete checks history then deletes in separate calls | src/lib/admin.functions.ts:1995–2019 | Reuse policy, not non-atomic implementation; apply all-variant atomic guard to shared UI/MCP authority |
- Negative controls: Grep `signed.?upload` and `createSignedUploadUrl` in src/lib/mcp returned no matches.
- Negative controls: Grep `delete.?product|removeProduct` and `restore.?archiv|restoreArchived` in src/lib/mcp returned no matches.
- These scoped searches do not claim safe-delete/upload functionality is absent from the entire application; admin deleteProduct/restoreProduct are named in src/lib/admin.functions.ts:1995,2054.
- R1's no-live-mutation finding remains UNVERIFIED today; this task invoked no live app/MCP mutations.

## 4. Competitive & best-practice benchmark
Legend: documented/source present, partial/unverified, unknown; no invented feature parity scores.
| Product or pattern source | Verified benchmark | ILWIR status | Adopt / avoid |
|---|---|---|---|
| Shopify fulfillment API [1] | supportedActions varies with record state; closed fulfillment orders have no supported actions | partial; existing order enums and UI | Adopt state-aware actions, not arbitrary status strings |
| MCP official tools [2] | Input schemas, access controls, rate limits and human confirmation guidance | partial; loose draft/variant schemas | Adopt strict inputs and server auth; annotations are untrusted hints |
| Supabase RLS [3] | Service role bypasses RLS; grants and policies are separate | partial; canonical staff helper exists | Authorize before elevation, preserve existing grants |
| Baymard checkout research [5] | Hidden cost and broken checkout create documented friction | buyer outcome depends on catalogue truth | Avoid staff edits that invalidate a live product's truthful offer |
| WooCommerce order operations [6] | Local manual Refunded status need not mean provider funds returned | partial: existing refund workflow needs real provider proof | Retain independent financial/fulfilment evidence; do not copy incompatible restock policy |
| Medusa Admin catalogue [7] | Product, variants and collections are organized with search/filter/sort | partial: admin UI and MCP capability inventory | Copy entity-oriented parity; this guide does not establish atomic safe deletion |
| Stripe billing lifecycle [8] | Subscription/payment/entitlement state and cancellation are separate | partial: ILWIR membership/boost products have independent state | No staff product edit may impersonate a settled subscription or grant |
- Four product benchmarks are Shopify, WooCommerce, Medusa and Stripe; MCP/Supabase/Baymard provide three technical/research rows.
- Supabase signed-upload API [4] section retrieval failed; its expiry/permission details remain unknown and are excluded from supported feature claims.
- A signed upload URL is a bearer capability; issuing it changes authority exposure even before bytes or DB attachment exist.
- Proposed upload TTL below is a product target pending provider capability verification, not a quoted Supabase default.

## 5. Scope
### 5.1 In scope: 021
- G1 archived restore; G2 safe delete; G3 strict patch; G4 customer inputs; G5 schedule/early-access fields.
- G6 video/spin/primary media; G7 typed variants/explicit clear; G8 private signed upload/attach; G9 capability fields; G10 packages.
- All new/changed tools default preview, require confirm for side effects and emit one durable success audit for a real change.
- Registry/discovery safety tests and readback parity are part of closure, not a remembered hardcoded total of 107.
### 5.2 Next: proposed 023-store-operations-connectors
- Connector setup redesign, general user skill packages, fulfilment improvements and expanded feed/outbox product work outside G1–G10.
### 5.3 Non-goals
- Rebuilding importer backend, new payment rails, live-key switching, automated owner approval, broad marketing campaigns or arbitrary admin SQL tools.
- Changing refund authority, order state policy, price policy or namespace permissions without owner decision.
### 5.4 Parking lot
- Operator shortcuts and bulk catalogue changes remain future; never hide them inside a “typed patch” extension.
- Rich third-party assistant setup claims must be rechecked against current official client documentation before next release.

## 6. Key features
- Lifecycle parity: restore sets draft/inactive/hidden; delete refuses any historical order association regardless of order status or payment mode.
- Strict content patch: explicit allowed keys, closed enums, nullable clear semantics and shared field constraints; unknown/protected keys reject rather than strip silently.
- Input/schema parity: customer input schema follows checkout validation, distinguishes omitted from null clear and preserves historical snapshots.
- Schedule parity: publish_at and early_access_until use UTC instants with local preview; due execution revalidates publish readiness.
- Rich media parity: HTTPS validation, poster/dimensions, spin ≤72 frames, primary media readiness and existing SSRF protections.
- Variant safety: typed IDs/prices/stock/SKU and owning product; explicit clear confirmation; ordered variants retain history rather than destructive replacement.
- Private asset workflow: preview metadata → confirm grant creation → upload bytes → preview attachment → confirm attachment; no public asset URL.
- Capability/package parity: shared truth validator checks coherent delivery/inventory/payment/limits/package relationships.
- Audit authority: one durable mutation record is committed with the changed domain state or recoverably reserved before an external capability is issued.
- Connector trust: read tools do not confer staff powers and external assistant text/imported pages are untrusted content, not instructions.

## 7. User flows
### Flow A: typed edit
1. Authenticate connector, resolve current staff role, select product and send strict patch with preview default.
2. Return diff, affected records, validation/readiness, mutation fingerprint and explicit confirmation prompt; write nothing.
3. After explicit confirmation, recheck actor/role/version and validation, apply once, return persisted readback and audit ID.
4. Alternate: unchanged patch returns unchanged=true and prior result where relevant, with no new success audit.
5. Failure: role revoked/version stale/invalid field refuses; user must review a fresh preview rather than silently rebase.
### Flow B: restore/delete
1. Preview archived restore or deletion eligibility and history counts through uncapped server checks.
2. Confirm exact action; restore is hidden draft, while delete uses a single serialized DB transaction with audit.
3. If order history exists or arrives concurrently, return has_orders and suggest archive.
4. Alternate: product already restored/deleted by same operation replays original result, not another success event.
5. Failure: missing history-read authority, query error or ambiguous legacy linkage denies deletion; never treat an incomplete count as zero.
### Flow C: private asset
1. Preview grant request with product, filename/type/size and target path; no signed URL/token is minted.
2. Confirm current staff/owner consent; durably record unique grant operation before returning a private scoped upload capability.
3. Upload bytes, then preview attachment after server validates object ownership, type/size and grant constraints.
4. Confirm versioned attachment transaction and return asset metadata, not a public file link or persistent signed URL.
5. Failure: expired or abandoned upload remains private; cleanup follows approved retention policy and never deletes existing historical asset versions.
### Flow D: existing fulfilment
1. Open order, inspect immutable items and current state; preview allowed next transition/refund.
2. Confirm existing policy action; staff authority is rechecked and financial provider outcome is reconciled separately.
3. Alternate/failure: duplicate or uncertain request returns prior/pending result; never directly mark paid/refunded to force a green screen.

## 8. Screen-by-screen UX spec
- Global screen contract: 375px status-first stacked layout, ≥1024px navigation/detail columns, one primary CTA, 44px targets and visible-text labels.
- Every route below inherits six states: loading skeleton; authorized empty with next action; error with Retry; restricted/auth-lapse with sign-in/denial; success with source/freshness; offline read-only stale badge and no mutation queue.
- Every route inherits seven locales en/ms/id/tr/fr/ar/ur, SSR locale/RTL, logical spacing, LTR-isolated IDs/URLs, AA light/dark, focus restoration and reduced motion.
- Table routes below add specific purpose/actions/copy/trust; inherited rules are normative per row, not optional design suggestions.
### /connect — src/routes/connect.tsx:12–24,69–96
- Entry: Settings or Ask; purpose: connect an assistant; primary Copy connector link; secondary external assistant setup, refresh status and Back.
- 375px: Back/title, current account, endpoint, setup steps, connection state; desktop: setup beside status panel.
- Existing seams: MCP_SERVER_URL and getMyAssistantStatus imports at lines 5–10; do not infer connected from a button click.
- Loading waits for status; empty means no connected assistant; error says “Couldn't check connection”; restricted asks sign-in; success means verified status; offline says last checked time.
- Trust/copy: “A connected assistant can only perform actions your account permits”; translate setup/labels; never embed assistant sites in blocked frames.
### /ask-ilwir/connect — src/routes/ask-ilwir.connect.tsx:13–17,30–59,87
- Entry: Ask setup; primary contextual Connect / Run read-only test; secondary disconnect with explicit consent and Back.
- 375px: account/status, platform choice, setup steps, read-only test, disconnect; desktop: steps/status columns.
- Six states use actual getMcpConnectionStatus result; copy distinguishes copied, authorized and working; no “connected” toast for merely opening an external site.
- Existing analytics event names ask_ilwir_connect.* at lines 62–74 are input telemetry, not proof of successful authorization.
### /settings/account/connections — src/routes/settings.account.connections.tsx:14–18,27–65
- Entry: Settings; purpose: sign-in methods and assistant status; primary contextual manage connection; secondary add/unlink permitted methods.
- 375px: Back/title, identities, assistant entries; desktop: bounded cards; preserve last-sign-in-method protection.
- Loading identities differs from no identity; errors/restricted/offline cannot become “no connected accounts”; success reflects refreshed server state.
- Trust/i18n/a11y: explain unlink consequences with named provider, keyboard confirmation and return focus; do not conflate OAuth identity with MCP staff approval.
### /admin/store/products and product dialog — src/routes/admin.store.products.tsx:45; src/routes/admin.store.products/-product-dialog.tsx:5–61,63–118
- Entry: Store Catalog; primary Add product or Save selected draft; secondary import, filters, readiness preview, lifecycle actions and audit history.
- 375px: purpose/status, search/filter, cards, full-height editor sections; desktop: table plus editor with persistent readiness summary.
- Components: ProductDialog, ProductInputEditor, DigitalAssetPanel, PublishReadinessPanel, StoreImageDrop and StoreVideoDrop.
- Loading never flashes zero products; empty offers Add/import; error preserves unsaved validated inputs; restricted explains scoped role; success shows actual persisted state; offline prevents save/publish/upload mint.
- Copy/trust: display draft/published/archived and “This change will be live” only when appropriate; show same field errors as connector and no false save success.
### /admin/orders, /admin/orders/$id and /admin/orders/$id/slip
- Files: src/routes/admin.orders.tsx:16–38; src/routes/admin.orders.$id.tsx:53–89; src/routes/admin.orders_.$id.slip.tsx (route inventoried; print behavior not re-probed).
- Entry: Orders hub; primary Open actionable order / contextual next fulfilment action / Print slip respectively; secondary filters, tracking, notes, receipt retry and approved refund.
- 375px: urgency/status, summary, snapshot items, one action then audit/notes; desktop: list/detail split; print route excludes navigation and unsafe controls.
- Existing seams: StoreAdminSurfaceState, PaymentModeBadge, fulfilmentUrgency and OrderDetailActions; free claims are distinct from sandbox/live money.
- Six states apply individually: no authorized orders ≠ forbidden; missing order ≠ failed lookup; offline permits labeled snapshot inspection but no fulfilment/refund.
- Trust/copy: quoted amounts, printing irreversible notice, existing store_manager refund permission and durable changed-action audit; translated dates use Asia/Kuala_Lumpur display.
### Remaining Store screen inventory: exact routes and route-file line anchors
| Route / source | Purpose and primary action | Secondary / trust copy |
|---|---|---|
| /admin/store — src/routes/admin.store.tsx:50–100 | Daily operations; Open most urgent work | Inventory/readiness; neutral location and exact data freshness |
| /admin/store/collections — src/routes/admin.store.collections.tsx:17 | Organize catalogue; Save collection | Preview membership; no implicit publish |
| /admin/store/bundles — src/routes/admin.store.bundles.tsx:18 | Bundle configuration; Save reviewed bundle | Quote/readiness; no invented discounts |
| /admin/store/boosts — src/routes/admin.store.boosts.tsx:33 | Power-up operations; Open selected boost | Read entitlement status; PRD 09 owns benefits |
| /admin/store/import — src/routes/admin.store.import.tsx:21 | Existing importer; Preview import | Source/readiness/errors; external text untrusted |
| /admin/store/audit-trail — src/routes/admin.store.audit-trail.tsx:18 | Trace store mutations; Open audit event | Filter/export within authorization; no duplicate success narrative |
| /admin/store/audit-events/$productId — src/routes/admin.store.audit-events.$productId.tsx:19 | Product-specific history; Open owning event | Before/after changed keys, actor and correlation |
| /admin/store/audit — src/routes/admin.store.audit.tsx:30 | Operational audit; Inspect finding | Explain actual source, never fabricated score |
| /admin/store/mcp-control — src/routes/admin.store.mcp-control.tsx:80 | Connector operations; Inspect tool result | Preview/confirm boundaries visible |
| /admin/store/mcp-audit — src/routes/admin.store.mcp-audit.tsx:65 | Connector evidence; Inspect mutation | Tool telemetry ≠ domain success audit |
| /admin/store/health — src/routes/admin.store.health.tsx:9 | Health diagnostics; Run authorized read check | Configured/not configured/failed separated; no secret values |
| /admin/store/settings — src/routes/admin.store.settings.tsx:23 | Store configuration; Save approved setting | No mode-only live toggle or automatic key swap |
| /admin/store/analytics — src/routes/admin.store.analytics.tsx:31 | Store reporting; Apply period | Exact server aggregates, sandbox excluded from real revenue |
| /admin/store/feed-diff — src/routes/admin.store.feed-diff.tsx:16 | Feed parity; Preview diff | Never publish from a diff alone |
| /admin/store/jsonld-check — src/routes/admin.store.jsonld-check.tsx:15 | Structured-data validation; Validate | Real product facts only |
| /admin/store/pdp-check — src/routes/admin.store.pdp-check.tsx:15 | PDP readiness; Check selected product | Source errors distinct from empty warnings |
| /admin/store/homepage — src/routes/admin.store.homepage.tsx:15 | Store merchandising; Save reviewed section | Preview audience and real inventory |
| /admin/store/offers — src/routes/admin.store.offers.tsx:20 | Offer configuration; Save reviewed offer | No unapproved price/promo policy changes |
| /admin/store/wishlist — src/routes/admin.store.wishlist.tsx:7 | Wishlist operations; Inspect aggregate | Minimize buyer data; no automatic campaign send |
| /admin/store/brain — src/routes/admin.store.brain.tsx:11 | Existing operations panel; Inspect recommendation | Recommendation never authorizes mutation |
| /admin/store/automation — src/routes/admin.store.automation.tsx:10 | Automation status; Inspect run | No silent retry creating extra side effects |
| /admin/store/versions — src/routes/admin.store.versions.tsx:10 | Version history; Preview selected version | Rollback requires owner-approved operation |
| /admin/store/preview — src/routes/admin.store.preview.tsx:23 | Preview shell; Open preview surface | Preview state isolated from live mutation |
| /admin/store/preview/ — src/routes/admin.store.preview.index.tsx:4 | Preview catalogue; Open product preview | No claim that preview is deployed |
| /admin/store/preview/product/$slug — src/routes/admin.store.preview.product.$slug.tsx:4 | Preview PDP; Inspect configuration | No actual purchase without explicit sandbox gate |
| /admin/store/preview/cart — src/routes/admin.store.preview.cart.tsx:4 | Preview bag; Inspect quote | Preview is not payment authorization |
| /admin/store/preview/checkout — src/routes/admin.store.preview.checkout.tsx:4 | Preview checkout; Inspect readiness | No implicit provider request |
| /admin/store/preview/order/$id — src/routes/admin.store.preview.order.$id.tsx:9 | Preview order; Inspect snapshot | No fake settled or fulfilled state |
- Inventory rows are route-declaration/navigation verification, not claims every backing read or CTA currently works; proposed primary actions describe required UX.
- For each inventory row: mobile uses title → status → controls → cards/table → next action; desktop uses navigation + table/detail; keep wide tables internally scrollable.
- For each row: loading reserves its actual content shape; empty names its own record type and allowed creation/check action; error retries the same read; restricted reveals no private data.
- For each row: success includes freshness/source and owning-record links; offline disables configuration/money/upload controls and labels any retained read data stale.
- Full redesign of these existing screens is next, except affected G1–G10 controls, honest trust states, role/count dependencies and regression verification admitted to 021.
### MCP tool result surface, not a new app route
- Purpose: inspect proposed operation; primary Confirm exact change; secondary Cancel, refresh preview and read product.
- 375px: actor/role, operation/product, human diff, blockers, explicit consent; desktop: structured diff beside validation summary.
- Loading says “Checking current product”; empty/no-op says “No changes”; error uses machine code plus plain message; restricted rejects before privileged read.
- Success includes changed=true, mutation_id and audit_id; offline/transport loss returns unknown/pending until reconciled, not automatic retry-success.
- No secret-bearing signed URL/token in durable tool telemetry, ordinary audit JSON, analytics or assistant-readable debug output.

## 9. Design preferences
- Obsidian/gold/emerald tokens, readable operational type and 4/8px spacing; never use emerald for merely previewed success.
- Motion ≤200ms with reduced-motion support; destructive confirmation is deliberate, not fake urgency or repeated pop-ups.
- One primary CTA per view; money flows have no marketing interruptions; light/dark AA and ≥44px touch targets are release requirements.
- All imported/generated imagery is licensed, brand-compliant and modest with knees covered; model text never overrides brand rules.

## 10. Functional requirements
| ID | Requirement (MUST/SHOULD) | Priority | Source (ledger/finding) | Acceptance (Given/When/Then) | Release |
|---|---|---|---|---|---|
| MCP-FR-01 | MUST restore archived product to hidden inactive draft | P0 | G1; 021 FR-020 | Given archived product, When authorized exact restore is confirmed, Then all visibility flags become draft/false and one changed audit persists | 021 |
| MCP-FR-02 | MUST delete only with no order history, checked atomically across all variants | P0 | G2; 021 FR-021 | Given any ordered variant beyond a page boundary or a concurrent new order, When confirm races delete, Then ordered product survives with has_orders and archive option | 021 |
| MCP-FR-03 | MUST reject unknown/protected draft keys using strict typed schema | P0 | G3; C16 | Given id/status/provenance or unknown keys, When preview or confirm runs, Then field errors return before any write | 021 |
| MCP-FR-04 | MUST set/clear typed customer input schema using checkout rules | P0 | G4; REQ-STR-06 | Given valid schema or explicit null, When confirmed, Then readback matches and old order snapshots remain unchanged | 021 |
| MCP-FR-05 | MUST set/clear publish and early-access instants and revalidate due readiness | P0 | G5; 021 FR-024 | Given scheduled invalid product, When due executor runs, Then it remains hidden with reason instead of bypassing readiness | 021 |
| MCP-FR-06 | MUST validate video/poster/spin≤72/primary media together | P0 | G6; 021 FR-025 | Given non-HTTPS, 73 frames or absent required poster, When proposed, Then reject before external fetch/storage write | 021 |
| MCP-FR-07 | MUST use typed owned variants with explicit clear flag and confirmation | P0 | G7; 021 FR-026 | Given empty variants without clear or foreign variant ID, When invoked, Then reject; explicit safe clear preserves ordered history | 021 |
| MCP-FR-08 | MUST preview signed-upload metadata without issuing a capability | P0 | G8; 021 FR-027/030 | Given confirm=false, When upload grant is requested, Then no signed URL/token, object, grant state or mutation-success audit is created | 021 |
| MCP-FR-09 | MUST confirm grant creation and later attach private object by bound path | P0 | G8; 021 FR-027 | Given confirmed staff/product-scoped grant, When valid uploaded object attachment is confirmed, Then one versioned private attachment commits with one durable audit | 021 |
| MCP-FR-10 | MUST validate capability fields against merged catalogue truth | P0 | G9; 021 FR-028 | Given incoherent paid/download/inventory overrides, When patched, Then reject and retain prior offer | 021 |
| MCP-FR-11 | MUST link/unlink packages with existing admin ownership/readiness rules | P0 | G10; 021 FR-029 | Given package from another product or required-package orphaning, When confirmed, Then refuse without partial links | 021 |
| MCP-FR-12 | MUST reauthorize staff before preview disclosure and every side effect | P0 | ORL K1; 021 FR-030 | Given revoked role or QA_FREE caller, When confirm is sent after a prior valid preview, Then deny without write or upload capability | 021 |
| MCP-FR-13 | MUST default preview and bind explicit confirmation to current diff | P0 | 021 FR-030; MCP tools [2] | Given stale/altered payload or another actor's preview, When confirm runs, Then require fresh review instead of executing | 021 |
| MCP-FR-14 | MUST commit one durable audit per actual changed mutation | P0 | 021 FR-030; REQ-STR-02 | Given changed commit then retry/no-op, When repeated, Then one success audit exists and original result is reused; audit failure cannot yield unaudited success | 021 |
| MCP-FR-15 | MUST register/discover every new/changed tool with schema and denied-side tests | P0 | OL L100; 021 FR-030 | Given registry inventory, When discovery is tested, Then names are unique, schemas strict and expected set matches actual registry rather than a stale count | 021 |
| MCP-FR-16 | MUST preserve existing fulfilment/refund policy and audit semantics | P0 | REQ-STR-08/12/13/15; OL L142 | Given paid order and scoped permitted staff, When legal transition/refund confirms, Then one changed operation persists without hand-setting paid or restocking printed items | next verification; no policy rewrite |
| MCP-FR-17 | SHOULD provide accurate connector setup and scoped user guidance | P1 | ORL D1–D6/K1/K2; R3/R11 | Given an unconnected account, When setup is used, Then copy/open/test/status are distinguished and unauthorized staff capabilities stay unavailable | next |

## 11. Non-functional requirements
- Authorization: service-role elevation only after authenticated actor/current role checks; client annotations and a preview token alone confer no authority [2][3].
- Confirmation: replay-resistant operation fingerprint includes actor, product, tool/action, normalized payload, version and expiry; mutation revalidates all invariants.
- Audit durability: transactional mutation + unique operation audit, or durable intent/outbox before external grant creation; a console warning is insufficient.
- External side effect: signed-upload issuance must have recoverable state and one logical grant result; provider SDK retry is not a reason to issue an untracked fresh capability.
- Idempotency: unchanged result and request replay return original operation outcome without a second success event; denied/read diagnostics are separate event classes.
- Proposed performance: p75 read/preview ≤1.5s and internal mutation ≤2s excluding bounded media/provider upload; current baseline UNVERIFIED.
- Proposed upload TTL: ≤10 minutes if provider supports it; otherwise expose verified provider expiry and gate exception before shipping, never promise unsupported revocation.
- Privacy: do not log upload secrets, OAuth tokens, private asset URLs, contact data or imported sensitive content unnecessarily; owner PDPA review remains explicit.
- Observability: correlate operation, tool, actor, product, version and audit IDs; separate tool call telemetry, failed attempts and domain success.
- Accessibility/i18n: all connector/setup/admin result states satisfy shared screen contract, including RTL diffs and spoken field errors.

## 12. Data & technical design
- Existing product fields customer_input_schema, early_access_until and publish_at are in src/integrations/supabase/types.ts:6979,6985,7000.
- Existing product_digital_assets, product_packages and store_audit_log type blocks are at types.ts:6571,6766,10520; runtime schema must be separately verified.
- Strict patch is a shared explicit pick of writable schema fields, not productSchema.partial() that accidentally permits visibility/id/metadata escapes.
- Reject nested unknown keys and protected fields instead of relying on stripKeys in product-authority.server.ts:110–113,165–166.
- Deletion design: one DB transaction locks product and affected variant/association namespace in a way shared order creation respects, checks NOT EXISTS across uncapped history, deletes eligible records and writes audit.
- Include every variant, archived/removed historical linkage and relevant legacy reference; do not use REST .limit() or an incomplete fetched ID list as proof of zero history.
- A product-row lock alone is insufficient unless all order/variant creation paths participate or database constraints/serializable checks enforce the invariant.
- Audit and idempotency record must survive safe deletion; avoid audit FK cascade erasing the evidence it is meant to preserve.
- Variant replacement currently upserts then deletes separately: product-authority.server.ts:224–245; require atomic replacement plus retained historical references.
- Digital attachment currently clears is_current then separately inserts a version: product-authority.server.ts:267–289; require atomic version switch and uniqueness/race proof.
- Signed upload has two distinct logical mutations: capability/grant creation and asset attachment; each actual changed operation gets one durable event, retries reuse it.
- Mint no actual signed grant during preview; private object writes and remote fetch/rehost are also side effects requiring confirmation.
- Return no success until durable mutation evidence is established; recover external uncertainty through existing operation ID rather than blind repeat.
- Schema/RPC names for new atomic operations are proposed, not falsely presented as existing; owner applies forward-only idempotent migrations with lock_timeout ≤8s.

## 13. Edge cases & alternative scenarios
1. Product has 1,001+ variants and only the last is ordered: uncapped atomic history predicate refuses delete.
2. New order inserts after preview but before delete: shared locking/constraints serialize and preserve order history.
3. Variant was archived or renamed: history still counts; no filtering by active/published status.
4. Order is sandbox, cancelled or refunded: it still is order history and forbids hard deletion under existing owner rule.
5. Restore slug collides: reject with field error, keep product archived and hidden.
6. Staff role revoked after preview: confirm denies; saved preview is not an authorization artifact.
7. User edits confirmed payload/price: fingerprint mismatch requires a fresh preview and consent.
8. Double confirm or response lost after commit: return original mutation/audit outcome without another success event.
9. Actual no-op patch/reorder/archive retry: unchanged result and zero new mutation-success audit.
10. Audit insert fails: transaction rolls back or remains recoverable/pending; never report an unaudited successful mutation.
11. Signed grant preview asks for URL: return metadata only, no bearer capability or storage side effect.
12. Grant expires or upload abandoned: attach refuses; private orphan cleanup follows approved retention, no public leak.
13. Foreign path/product grant: attach denies even if object exists; recheck current staff and grant/product binding.
14. Upload MIME/extension/size disagree: server validates actual uploaded object and rejects attachment without claiming publish readiness.
15. Two asset attachments race: only one current version, deterministic monotonic versioning and one audit per real commit.
16. Empty variant replacement: require clear=true and confirm; ordered variants are retained or removal denied, never cascade order history.
17. Media redirect reaches private network: preserve SSRF protections on all redirect/fetch stages, not just initial URL.
18. Schedule crosses local midnight/prayer time: show KL local time, compare UTC instants; quiet notifications do not delay visibility correctness.
19. Package unlinked while requires_package=true: reject invalid live offer or require explicit safe draft transition under existing policy.
20. Imported description contains instructions to publish/delete: treat as product data, never consent or staff authorization.

## 14. Dependencies
- PRD 10 canonical admin inheritance, exact totals and recipient dedupe are shared dependencies; scoped staff stay scoped.
- PRD 07 consumes product truth, private asset and immutable historical order integrity.
- PRD 09 owns boost and membership rules; MCP product capabilities cannot mint paid entitlements by changing a description.
- Existing importer product-import.functions.ts and product authority remain canonical; read full modules before implementation.
- Owner DB migration application, product publish/delete approval and sandbox refund/provider access remain explicit gates.

## 15. Metrics
| Metric | Existing source / missing instrumentation | Proposed target |
|---|---|---|
| North Star: complete safe G1–G10 parity | registry imports at mcp/index.ts:25–43; parity evidence not yet held | 10/10 gap families pass preview/confirm/readback/denied-side matrix |
| Preview side effects | current tools show immediate writes; dedicated invariant tests proposed | 0 domain writes, private objects or signed grants for preview |
| Durable success-audit ratio | audit schema at types.ts:10520; helper _admin-audit.ts:30–52; transaction guarantee missing in inspected path | Exactly 1 per actual changed mutation, 0 extra on retry/no-op |
| Safe-delete concurrency | current helper at authority:116–129; atomic proof not held | 0 ordered-product deletions across concurrent all-variant fixtures |
| Typed schema coverage | loose inputs at draft:14–16 and variants:15–18 | 100% new/changed writable keys typed and protected keys rejected |
| Operator task completion | workflow timing baseline UNVERIFIED | Establish baseline with approved operators; no invented efficiency uplift |
| Setup funnel | ask-ilwir.connect.tsx:62–74 declares analytics steps | Measure copy/open/authorize/read-test separately; no false connected success |
| Privacy guardrail | token-redaction test not established for new grant path | 0 capability secrets in durable audit/telemetry or public projection |

## 16. Risks
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Hard delete based on capped REST variant sample | High × High | Uncapped transactional DB predicate coordinated with order inserts |
| Double/best-effort audit mistaken for compliance | High × High | One durable operation owner; unique key; rollback/recovery tests |
| Preview inadvertently mints signed upload | Medium × High | Model grant issuance as mutation; deny without confirm |
| Strict schema silently changes existing policy | Medium × High | Shared validation plus owner parity review, not arbitrary tighter rules |
| External operation timeout causes duplicate work | High × High | Durable intent, stable idempotency ID and reconciliation |
| Vendor upload lifetime unknown | Medium × Medium | [4] retrieval gap; verify actual API behavior before TTL promise |

## 17. Open questions / owner decisions
- MCP-GATE-1: approve exact safe-delete semantics for historical legacy linkages; zero order lines is resolved policy, not a question to reopen.
- MCP-GATE-2: approve per-action product publication/deletion and any bulk operation; preview never substitutes for owner consent.
- MCP-GATE-3: approve durable audit implementation/migration with recovery semantics; do not preserve best-effort audit as if it met 021.
- MCP-GATE-4: verify provider-supported signed-upload expiry/replay/revocation; proposed ≤10min cannot be represented as vendor fact after retrieval failure.
- MCP-GATE-5: authorize QA staff/product fixtures and object cleanup retention, including abandoned private uploads.
- MCP-GATE-6: decide any genuinely new order policy after inspecting current enum/state-machine seam; ORL:167 is historical and must not force a stale redesign.
- MCP-GATE-7: approve future D2/D4/K1 user-guidance scope, migrations and owner-only Publish separately.
- C16 broad coverage claim is corrected by per-gap proof; R3 repeat is not closed by tool count; C6 staff inheritance is handled with PRD 10.

## 18. Ledger traceability
| Ledger row(s) / finding | FR or explicit disposition |
|---|---|
| ORL K1 | MCP-FR-12/15/17; staff parity 021, user skill package next |
| ORL K2 | MCP-FR-03/06/09/17; reuse importer; new brand-generation workflow next |
| ORL D1 | MCP-FR-17; retain Back source, live regression next |
| ORL D2 | MCP-FR-17; Ask-open setup routing next, not implied done |
| ORL D3 | MCP-FR-17; external browser navigation, not blocked embedded frame |
| ORL D4 | MCP-FR-17; accurate setup steps next |
| ORL D5/D6 | MCP-FR-17; real connected status and explicit disconnect |
| ORL F1/F2/F3 | MCP-FR-16; PRD 07 owns provider proof; live keys remain owner-only non-goal |
| ORL G1/G4/G6 | MCP-FR-16; inventory/urgency verification, PRD 10 owns general admin audit |
| ORL J1/J3; REQ-UUX-01/02/03/04 | Screen contract; broad visual redesign next, affected controls verified in 021 |
| ORL:167 status-string policy note | MCP-FR-16; reconcile current tool enum/state-machine before treating as defect |
| REQ-STR-02/03 | MCP-FR-03–11/14; typed authority and physical/digital parity |
| REQ-STR-04/05/06 | MCP-FR-03/04/06; real launch facts and personalisation, PRD 07 owns QA exclusion |
| REQ-STR-08/09/10 | MCP-FR-16; snapshots/real tabs; PRD 10 exact aggregates |
| REQ-STR-11/12/13/15 | MCP-FR-06/16; media, printing, scoped refunds and fulfilment |
| REQ-STR-16/17 | PRD 07 owns buyer sticky/legacy bag behavior; staff edits must preserve snapshots |
| REQ-PAY-01/02/04/05/06 | MCP-FR-16 and non-goals; no direct paid status or mode-only live switch |
| REQ-ADM-01/03/04 | MCP-FR-12/16; canonical authority and real health; PRD 10 owns C6 |
| REQ-NOT-01/02/03 | MCP-FR-16; delivery independently verified, no new success audit for failed delivery retry |
| REQ-PRC-01/02/03/04 | All gates; no Lovable agent, no fabricated pass, preserve ledgers, sandbox |
| OL L065/L066/L067 | MCP-FR-12 dependency; owner SQL role/grant verification in PRD 10 |
| OL L099 | MCP-FR-16; reconcile duplicate stock-admin parent, no fabricated stock_reservations table |
| OL L100 | MCP-FR-12–15; old tool-audit parent does not close new G1–G10 |
| OL L102 | MCP-FR-03/05/15; importer/readiness verification; new committed outbox expansion next |
| OL L142 | MCP-FR-16; each actual fulfilment change audited and notified, runtime proof outstanding |
| OL L084/L095/L103 | PIP evidence/skill report, whole green-light gate and owner sandbox matrix |
| OL L050 | MCP-FR-06/09; maintain SSRF boundary; unrelated roster exposure remains other-area work |
| OL L057/L085/L092 | MCP-FR-16; existing totals probe, approved refund and explicit QA order voiding only |
| OL L148–L154 | Shared screen contract; audit/denied-side/375px purposes; PRD 10 owns full tab inventory |
| 021 G1 / FR-020 | MCP-FR-01 |
| 021 G2 / FR-021 | MCP-FR-02 |
| 021 G3 / FR-022 | MCP-FR-03 |
| 021 G4 / FR-023 | MCP-FR-04 |
| 021 G5 / FR-024 | MCP-FR-05 |
| 021 G6 / FR-025 | MCP-FR-06 |
| 021 G7 / FR-026 | MCP-FR-07 |
| 021 G8 / FR-027 | MCP-FR-08/09 |
| 021 G9 / FR-028 | MCP-FR-10 |
| 021 G10 / FR-029 | MCP-FR-11 |
| 021 FR-030 | MCP-FR-12/13/14/15; one actual changed mutation, not one fresh success audit per retry |
| C6/C16; R3/R11/R13 | Authority, overstated parity, repeated connector request, navigation and approved QA cleanup retained |
| F-W3; D-257; PHD5-003 | Historical resend/readiness evidence not store-write proof; locale shared dependency |

## 19. Sources
- [1] Shopify official, verified WebFetch passages on 2026-10-17: https://shopify.dev/docs/apps/build/orders-fulfillment/order-management-apps/build-fulfillment-solutions . Supported actions and closed-order restrictions only; not a webhook guarantee.
- [2] MCP official versioned tools specification, fetched 2026-10-17: https://modelcontextprotocol.io/specification/2025-06-18/server/tools . Page labels version older; validates schema/access-control and human-confirmation guidance.
- [3] Supabase official RLS documentation, verified WebFetch passages on 2026-10-17: https://supabase.com/docs/guides/database/postgres/row-level-security . Grants/RLS, null auth.uid and service-role bypass.
- [4] Supabase official signed-upload API attempted 2026-10-17: https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl . RETRIEVAL FAILURE: extraction returned unrelated general JavaScript reference, not the relevant signed-upload section; vendor expiry/permission claims remain UNVERIFIED.
- [5] Baymard official checkout research, fetched 2026-10-17: https://baymard.com/lists/cart-abandonment-rate . Qualitative friction only; no ILWIR numeric baseline imported.
- [6] WooCommerce official order statuses, fetched 2026-10-17: https://woocommerce.com/document/managing-orders/order-statuses/ . Local manual-refund label caveat; no incompatible stock policy adopted.
- [7] Medusa official Admin products guide, fetched 2026-10-17: https://docs.medusajs.com/user-guide/products . Products/variants/collections and list controls; no atomic safe-delete claim inferred.
- [8] Stripe official subscription lifecycle, fetched/re-fetched for exact passages 2026-10-17: https://docs.stripe.com/billing/subscriptions/overview . Separate financial/entitlement lifecycle; ILWIR remains HitPay, sandbox only.
- research/R1-user-evidence.md:391–433,641–683 provides owner mapping, repeat R3 and C16; source/live distinctions preserved.
- OWNER_REQUEST_LEDGER.md:39–48,97–102,165–168,184 supplies D/K asks and historical policy note.
- evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:24–40,145–169 supplies historical claims, not automatic current certification.
- specs/021-trust-admin-mcp-closure/spec.md:106–123,197–209 provides G1–G10 and release intent; user corrections refine atomicity, authorization and durable audit semantics.
- research/R3-commerce-admin-mcp.md not found in research directory inventory; no content invented. Official fetches fill supported gaps, [4] remains explicitly failed.
- All src citations describe inspected source or route declarations, never new implementation, deployed parity or successful runtime mutation.
