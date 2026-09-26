# Store-first execution architecture

Phase A, 2026-09-26. See store-first-spec.md for owner decisions and requirements;
store-first-tasks.md for executable contracts; store-first-analysis.md for review.

## Verified checkpoint and preserved work

Checkout `D:\app\ilwirsports2\_codex_work\repair-runtime-0924`, branch
`repair/runtime-0924`, PR15. Clean before planning; HEAD and freshly read remote
repair both `1914d87eac7b8c8abc86a1f01a6f45cb6638d334`; remote main
`08547e3b24967bace12dcb124a8b630eb50c263d`. Product source
`7090feb6c3f24575502d8031718e4f323f465347` is preserved. Earlier 72/72 cache tests,
116 preference tests and 85 inbox tests are historical, overlapping evidence,
not this phase's new gates. No implementation worker was started in Phase A.

## Source map and consequential decisions

### D1: typed published config, private draft, no metadata leakage

Existing `src/lib/store-product-schema.ts` permits generic metadata;
`src/lib/admin.functions.ts` has upsertProduct, upsertProductDraftContent,
getProductDraftContent and publishProductContent. Existing draft content lives
in private `product_seo_drafts`, not public metadata. ProductDialog is
`src/routes/admin.store.products/-product-dialog.tsx`.

Extend the product with a typed published `customer_input_schema` JSONB field,
not broad public metadata. Implementation review found that sharing
`product_seo_drafts` would let an existing SEO clear/publish race erase a newer
personalization draft. Use the separate private `store_product_input_drafts`
table instead. A service-only atomic RPC checks the expected draft revision
and observed product slug under row locks, updates the published config, then
consumes only the matching input draft. The existing FAQ/pillars workflow is
unchanged. Generic product upsert cannot bypass this authority. No schema
activation occurs by DDL default.

Add only that safe published field to the existing `store_public_products` view
and `PUBLIC_PRODUCT_COLUMNS` in `src/lib/store-public-catalogue.server.ts`.
Leave raw products, importer/provenance and private draft tables inaccessible to
anon/ordinary authenticated clients. Reuse explicit child reads, safe projections
and early-access/product visibility rules. Preview is authorized and uses the
same typed renderer, not a public draft-query escape hatch. SEO/feed consumers
must remain explicit and need not emit customer-input config.

Proposed pure module `src/lib/product-personalization.ts`: strict schema version1,
stable ASCII field IDs, bounded field count/string lengths, translated plain-text
labels/help, enum type, constraints and condition referring only to a configured
choice field/value. No arbitrary regex, expression evaluation or HTML. Initial
Obsidian mode values `standard`, `number_only`, `name_number`; `printed_name` and
`player_number` as specified in SF02. Publish revision changes on any commercial
input-contract change. Initial price capability is included/zero only; reject
browser price/surcharge fields. Do not build a priced-add-on engine.

### D2: purchase line identity is not inventory identity

Verified variant-only assumptions: cart.functions.ts add lookup; guest-checkout
LineSchema; commerce-quote.server.ts quantityByVariant; commerce-order.server.ts
variants.length comparison and order_items insert; DB UNIQUE(cart_id,variant_id)
in 20260510100008; v1 finalize_commerce_quote rejects duplicate variants and binds
variant/quantity/unit_price. Fix all, not only the frontend map.

Proposed submitted line: `{ variantId, quantity, customization?: { schemaVersion,
configRevision, values } }`; product ID and price derived on server. Stored
canonical snapshot includes version/revision, stable field/value pairs, mode,
display labels and exact print values, plus restock policy version. Null snapshot
means legacy/plain, never an inferred custom item. Canonical identity is a stable
serialization of variant + revision + canonical values + existing gift/commercial
attributes; server computes digest, DB validates identity/content consistency.
No trusting a caller-provided digest. Same name/number/version merges atomically;
different print stays separate. Test two simultaneous same-line additions.

Use additive cart/item columns, preserve row IDs and legacy null/default line key,
replace cart uniqueness with `(cart_id, variant_id, customization_key)` under an
explicit rollout window. All actor-owned cart read/update/remove endpoints and
direct DB policy/trigger paths must validate ownership and canonical fields.
Migration must refuse unexpected duplicates, not delete or silently merge them.

Version2 quote adds line identity and full immutable customization snapshot to
hashed content. Keep v1 verification and original amount/hash interpretation for
already-frozen orders. Upgrade finalization via forward migration; for v2 compare
exact canonical snapshots, line IDs, quantities, cents, inventory policy and
configuration snapshot against inserted order_items. Reject extra/missing/replaced
same-SKU lines and post-freeze customization edits. Capture current configuration
atomically for new orders, with stale revision returning review/requote; payment
resume of an already frozen order uses its snapshot, not mutable catalogue.
Update variant existence check to compare unique expected IDs, not line count.

Keep `reserve_commerce_quote_stock`'s existing SUM per variant and ordered locks
from 20260906112000. Two prints consume one shared size SKU. Preserve integer-cent
allocation, welcome claim, guest ownership/token, reservation expiration, preorder
and digital rules. A mixed physical/digital cart must not acquire invented print
or shipping requirements. Gift/upsell variants cannot bypass required config.

### D3: minimal private transport and premium product composition

Use one canonical form state/validator for inline/sticky CTAs and preview. Extend
useAddToCartFlow, cart.functions, guest-checkout, commerce quote/order and checkout
routes together. For guest redirect, store the draft in actor-scoped session
storage under a random local draft ID; URL carries only that opaque ID, never
printing or token. Refresh reads the same tab draft; sign-out/account switch
clears drafts; a deliberate same-tab login return consumes only its pending draft
once. Session loss explains recovery rather than fabricating a print. All server
submissions revalidate. No cross-tab/account sharing of private unsent input.

New `src/components/store/ProductPersonalization.tsx` and small
`PersonalizationSummary.tsx` are proposed, not existing files. Use real product
assets and stable aspect-ratio preview. If there is no verified back-view asset,
show an illustrative print-area panel adjacent to existing gallery, not a fake
jersey shot. Live uppercase exact text/07, character counter and accessible errors
are immediate. Reduced-motion preference disables decorative transition. Keep
focus and document position stable; no per-keystroke network quote requests when
the included-price invariant makes them unnecessary. Server quote still owns
final purchase total. YOUR KIT is a review region, not a new mandatory modal.

Trace ProductDetail.tsx, layout/AppShell.tsx, BottomNav.tsx,
StickyBottomLayout.tsx, SafeBottomContainer.tsx, StickyActionBar.tsx,
FloatingActionButton.tsx, use-keyboard-inset.ts and styles.css before changes.
Reuse their tokens/listener; measure actual purchase-region height if static
9rem end-spacing fails expanded controls. A source string test of `9rem` is not
layout truth. Replace brittle pins only with stronger geometry/interaction proof.
No arbitrary z-index escalation, global padding or screenshot-only acceptance.

### D4: immutable manufacturing and conservative restock

Carry customization to orders.functions.ts readers, checkout.success.tsx,
admin.orders.$id.tsx, admin.orders_.$id.slip.tsx, packing-slip.ts and
email-templates/order-receipt.tsx, plus existing admin-export.ts paths. Snapshot
and stored order amount, not current product details, drive history/printing.
Provider requests keep existing authoritative order reference/amount; do not send
printed names as payment metadata unnecessarily. 'Through HitPay' means the
payment references the frozen configured order and returns to it unchanged.

Add immutable item-level printing_started_at/by marker and versioned restock
policy. Starting manufacturing is an authorized audited action on a paid physical
custom line, marks the entire line quantity batch, and cannot be undone. This
milestone has no split manufacturing batches; if a batch is partially printed,
block the whole line from normal restock rather than falsely certify the rest.
Refunds can still proceed with restock=false. Only before printing, an entitled
staff member can attest unused/unprinted/inspected for the item batch. Store that
attestation durably; order-level restock=true alone is never sufficient.

Lock the same item rows in deterministic order for print-start and eligible
restock; recheck under the lock in BOTH directions: a returned/restocked/refunded
batch cannot start printing, and a printing-started batch cannot restock. Preserve existing exactly-once latch and finite
stock purchase snapshot. Stock delta is a sum of eligible item quantities by SKU,
not all quantities sharing that SKU. No normal restock for preorder/digital,
printed/unknown custom state, missing inspection, or duplicate refund. Preserve
current policy that partial monetary refunds do not auto-restock; do not invent
a partial inventory-return feature. Denied restock must not undo a valid provider
refund; surface skipped-line reasons and reconciliation state to staff.

### D5: payment/notifications remain existing authorities

Inspect/reuse commerce-payment.server.ts, order-paid-transition.ts, refund modules,
notify.server.ts, support-delivery.server.ts and existing signed webhook handler;
do not replace already accepted money/outbox repairs. Repair only demonstrated
in-scope gaps. Map each paid/placed notification and staff recipient through
actual current calls. Required internal email is independent of FCM availability.
No credentials, private personalization, token-bearing URLs or customer messages
in public evidence. Existing private order/support links require authorization.

S07/S11/S21 expand actor coverage: guest, Free, Plus, Pro, Elite; source membership
prices currently 0/0,12/120,29/290,59/590 monthly/yearly MYR. These are membership
catalog facts, not a price change or proof of active entitlement. Derive discounts
from authoritative quote resolver, not stale presentation comments. Use actual
active/expired/missing lookup/first-repeat boundaries, not a full cosmetic product.

## Migration and activation train

Verified branch-vs-main adds these nine files. Target application state is NOT
verified by that diff; inspect complete target history, including older cohorts.

1. 20260925120000_flex_write_authority_hardening.sql
2. 20260926100000_session_join_lifecycle.sql
3. 20260926101000_team_registration_authority.sql
4. 20260926102000_refund_local_settlement.sql
5. 20260926103000_support_delivery_outbox.sql
6. 20260926120000_session_occupancy_aggregate.sql
7. 20260926130000_chat_unread_snapshot.sql
8. 20260926140000_chat_read_cursors_monotonic.sql
9. 20260926150000_chat_inbox_pages.sql

Proposed new forward files, bodies intentionally NOT written in Phase A:
`20260926160000_store_personalization_configuration.sql` (D1),
`20260926161000_store_personalized_commerce_lines.sql` (D2),
`20260926162000_store_personalization_manufacturing.sql` (D4).
Verify timestamp collisions before implementation. Reuse prior catalogue/quote/
inventory/refund definitions, preserving ACLs/search_path and dependency order.
No down migration that drops printed snapshots or restores variant-only uniqueness.
Forward recovery keeps frozen orders; disable new config admission to stop intake.

Before approving rollout, establish target17 full-policy replay and independent
sessions for last-unit, identical-cart, config-publish/finalization and print/
restock races. PGlite18 isolated tests cannot stand in for target17 concurrency.
Assess lock/statement limits and real cardinalities; transactional migration
runners cannot run CREATE INDEX CONCURRENTLY in that transaction. Do not assume
the older Flex file's missing outer wrapper has the same execution behavior.

Sequence: verified backup/definitions and relevant cron/provider handling ->
approved compatibility/maintenance window -> exact pending schema -> reviewed
integrated code/main and approved Publish -> verify identity/schema/SANDBOX ->
explicitly approved Obsidian configuration activation -> owned QA acceptance.
Old code remains safe while new fields are null/disabled. Do not activate required
printing while old clients can bypass it. Old clients attempting missing required
config must receive a recoverable upgrade/reconfigure rejection, not plain orders.
Main automation, costs and live-money actions remain separately gated.

## Research and actual workflow invocation

Loaded installed skill guidance, manual existing-feature equivalent (no scaffold):
spec-kit, spec-specify, spec-clarify, spec-plan, spec-checklist, spec-tasks,
spec-analyze under `C:\Users\joo\.claude\skills\<name>\SKILL.md`.
Installed specify CLI0.16.4 exposes setup/workflow commands, not shell `/spec-*`;
alias bodies identify upstream spec-kit1.0.4. This worktree has no standard
check-prerequisites.ps1 wrapper; no command execution is claimed for slash names.
Workflow outputs are spec/owner answers -> this plan -> requirements checklist ->
tasks -> analysis. Analyze does not mark implementation done.

| Skill actually loaded in Phase A | Invocation / consequence |
| --- | --- |
| agents-orchestrator | Read installed SKILL.md; one integration writer, no Phase-A implementation workers |
| rtk-token-killer | Read SKILL.md; rtk command resolves but execution fails at WinGet link; bounded raw reads used, no install |
| ecc-guide | Read SKILL.md; selected relevant families, no library dump |
| codex-orchestration 0.9.3 | Read installed plugin skill; effective-routing status succeeded previously; Phase B must use scoped routing, not automatically summon saved expensive planner |
| Spec Kit aliases above | Read skill execution guidance; amend existing014 artifacts, preserve IDs, map every requirement and separate checklist quality from runtime proof |
| database-migrations (ECC) | Read SKILL.md; additive/versioned schema, explicit rollout/recovery and target-engine gates |
| engineering-payments-billing-engineer | Read SKILL.md; retain idempotent authority, immutable quote and provider reconciliation, no redirected-paid claim |
| accessibility (ECC) | Read SKILL.md; semantic fields, focus/reflow/target geometry and reduced motion; official WCAG text takes precedence over imprecise skill comments |

Official documents read 2026-09-26, specific consequences only:
- https://github.github.com/spec-kit/reference/agentic-sdd.html : agentic stages
  and requirement-quality checklist, distinct from setup CLI.
- https://shopify.dev/docs/storefronts/themes/architecture/templates/product/overview :
  customer line-item properties are distinct from stock variants; reference only.
- https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html :
  obscured focus matters; ILWIR explicitly requires the stronger fully visible target.
- https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport : distinguish
  layout/visual viewport under keyboard/zoom; emulation is not device proof.

Phase-B skill assignments are selections, not claims of invocation. Load 1-3
per task family. No new server, dependency installation, browser or worktree.
