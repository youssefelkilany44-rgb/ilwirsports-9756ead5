# Spec 037 — Agent 5 analytics/marketing integration contract (2026-11-23 MYT)

**Lane:** `feat/037-agent5-analytics-20261123`, isolated from other writers. **Owner:** Agent 5. Source baseline `main ceac735c9b2e71570bc150f8ac19d5258a59cde2`. This is branch-local evidence, NOT a substitute for the canonical owner ledger in PR #177.

## Ownership and arbitration

- Agent 1 is the **producer** and sole business-logic owner for verified live merchandise money, orders, refunds, pricing and atomic financial snapshots (A13/A14/A17/backend A15). Agent 5 consumes an agreed **read-only** projection and must not independently calculate captured GMV from browser views or success-URL visits.
- Agent 2 owns merchant admin navigation, catalog UX and order screens (A01/A02/A03/A07/A16/A18/A19/frontend A15); Agent 5 provides metric semantics, not duplicated navigation or classification logic.
- Agent 3 owns catalog/imports/exports (A04/A05/A06/A08/A09/A10), including published-catalog identifiers and channel-safe exports. Agent 5 consumes locally generated statuses and provider receipts separately.
- Agent 4 owns MCP adapters/hosted automation across the 16 families, especially remote controls in A08. Agent 5 supplies typed read/draft contracts, not an alternative generic SQL write tool.
- Agent 5 owns A11/A12, marketing attribution, feed diagnostics and only the **integration reconciliation** of the canonical register. All 19 IDs and existing 18 workstream tasks must survive.

## Research-grounded semantics

- Shopify Live View uses a **five-minute active session window**, with separate 10-minute cart/checkout behavior. ILWIR's existing `activeTabSessions5m` counts distinct tab/session IDs, **not unique people**. Never rename it “visitors.” Official: https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/live-view
- Google Analytics purchase deduplication uses `transaction_id`; a protocol HTTP response alone is not evidence of accepted/reported GA4 events. Verify in GA4 Realtime/DebugView and reporting: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference/events and https://developers.google.com/analytics/devguides/collection/protocol/ga4/verify-implementation
- Meta browser/server dedup requires matching event identifiers/names, and configured event/product IDs; TikTok Events API requires matching `event_id` between Pixel and server for dedup: https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/v25.0/ and https://business-api.tiktok.com/portal/docs/verify-events-setup/v1.3
- A local XML/JSON/XLSX feed is not a provider acceptance receipt. Google Merchant API distinguishes `ProductInput` from processed `Product`, and reports final issues after processing delays: https://developers.google.com/merchant/api/guides/products/list-products-data-issues

## Typed read and draft contracts — v1 (proposed, not yet MCP-deployed)

```ts
type StoreBrainDraftV1 = {
  title: string;
  reason: string; // observed facts, not guessed causation
  evidence: {
    source: "wishlists" | "store_events" | "store_feed.loadFeedItems";
    windowStart: string; windowEnd: string; observation: string;
  };
  proposedAction: string; expectedImpact: string; // hypothesis, NO invented uplift
  risk: "low" | "medium" | "high";
  measurement: string; rollbackPlan: string;
  approvalState: "draft"; featureFlagKey: string;
};
type AttributionEventV1 = {
  eventId: string; eventType: "page_view" | "view_item" | "add_to_cart" |
    "begin_checkout" | "purchase" | "refund" | "cancel";
  occurredAt: string; receivedAt: string;
  origin: "browser" | "server_webhook"; consent: "granted" | "denied" | "unknown";
  currency?: string; amountMinor?: number;
  productIds?: string[]; transactionId?: string; paymentMode?: "live" | "sandbox" | "free";
  // Browser events never become authoritative paid orders.
};
type MerchantChannelStatusV1 = {
  channel: "google" | "tiktok" | "shopee" | "meta";
  catalogSnapshotId: string; checkedAt: string;
  stage: "local_generated" | "submitted" | "accepted" | "rejected" | "unverified";
  source: "local_export" | "provider_api" | "provider_upload_receipt";
  includedCount?: number; rejectedCount?: number; providerReceiptId?: string;
};
```

**Producer→consumer→delivery:** Agent 1 atomic payment source → Agent 5 merchant KPIs → Agent 4 analytics MCP, typed financial snapshot version and tests must be reviewed in **combined** PRs #176+#178, then independently reconciled against admin metrics. Agent 3 feed/catalog source → Agent 5 diagnostics → Agent 4 read APIs, contract staged in Agent 3 delivery PR with local, submitted and accepted separated. Agent 5 `StoreBrainDraftV1` → Agent 4 owner-scoped read-and-create-draft MCP; no campaign send, product publish, stock update or provider call from a read operation. Every producer/consumer contract must specify exact delivery PR before acceptance.

## A12 scoped implementation in this lane

- New pure `src/lib/store-brain-drafts.ts` generates only observations-backed suggestions; no fabricated lift percentages or generic three-suggestion fallback.
- `src/lib/store-brain.functions.ts` returns only a sampled local feed eligibility count, with explicit `available` and `basis=local_generated_not_provider_accepted`.
- `src/routes/admin.store.brain.tsx` surfaces evidence/date/action/risk/measurement/rollback and prevents labeling local exports as provider-accepted.
- `src/test/spec037-store-brain-drafts.test.ts`: sparse/positive/negative/draft-only proof. This is **not** complete A12 live acceptance.

## Required A11/A12 remaining acceptance

1. Reconcile actual server/client event timestamps and define event freshness/processing delays; count stable tab sessions, distinct verified customers only when separately proven.
2. Agent 1 approves canonical live captured revenue and refund/entitlement classifications; no event-stream sales total masquerading as provider captured GMV.
3. Audit Meta/TikTok/GA4 configured IDs and consent, dedup same event across browser/CAPI; verify event-level diagnostics and provider outage/retry.
4. Reconcile published product IDs, availability/price/stock to Google/TikTok/Shopee processed-provider receipts, not merely local exports.
5. Authenticated staff A11/A12 at 375px/desktop, all error/empty/partial states, source vs UI parity, exact Lovable deployed identity.
6. Agent 4 proves hosted MCP read/draft contracts under owner role independently of the Windows PC.

## Safe integration queue, as checked 2026-11-23

1. **#177** (register/guard): independent review and negative-control ledger proof required before merge; preserve 19 IDs, 16 MCP families and 18 pre-existing tasks.
2. **#179** (overview financial label): scoped read-only compatibility review; never treat all-status gross as revenue.
3. **#175** (cart preview): independent money reviewer + authenticated cart quote parity.
4. **#176 + #178**: **one reviewed money integration**, not #178 alone; target PostgreSQL concurrency, function ACL, signed provider capture/refunds, legacy NULL classification, admin/MCP parity and remote OAuth required.
5. Separate Agents 2/3/4 PRs after actual changed-file overlap review and safety gates.
6. Agent 5 this lane after focused tests, TypeScript, source review and approved integration; Lovable source sync ≠ deployment.

**Release verdict:** STORE NOT READY while any P0/P1, payment-provider, remote-MCP or authenticated browser acceptance is missing. No owner data, money, stock, or live campaign action authorized by this document.

## A11 follow-up — Purchase event failure must not bypass server claim

Audit found two fail-open paths at `src/routes/checkout.success.tsx` and `src/lib/commerce-events.ts`: network/claim exceptions could dispatch a browser `Purchase` without successful server claim, allowing cross-device overcount. The Agent5 branch now requires an injected `PurchaseClaimer`, returns without dispatch on denied/missing/thrown claim, and lets a later page visit retry a transient claim failure. Receipt/customer transaction state is unchanged; this may conservatively under-report browser GA4 events during provider outages, so authoritative server settlement remains the accounting source. Focused targeted tests: `commerce-events`, `t072-ga4-money-authority`, `commerce-events-dedupe-consent`, `026-meta-pixel-feed-ids`, `purchase-emission-auth`, `037-store-live-map`, `spec037-store-brain-drafts` **49/49 PASS**. The first protected A11 guard caught six test call sites using the old unauthenticated Purchase API; the test harnesses now provide an explicit positive server claim when expecting a Purchase event. No Meta CAPI or TikTok Events API provider acceptance is implied. Full merchant attribution acceptance requires event-ID browser/server contract, consent and actual provider diagnostics.

## 23 Nov 2026 — A11 catalog-ID contract source correction
The merchant feed's literal published identifier is `product_id:variant_id`. `src/lib/store-catalog-event-id.ts` is now the shared deterministic formatter for feed, live ViewContent, AddToCart, checkout begin/shipping, and quote-derived paid Purchase. Purchase uses immutable server commerce quote lines rather than `order_items.id` (a different order-line UUID). Explicit sandbox receipt Purchase and preview/sandbox storefront Meta/GA4 events are excluded. A missing product+variant or missing quote cannot be asserted as a provider-matched catalog conversion; no automatic lookup or fabricated mapping. New negative-control tests in `026-meta-pixel-feed-ids.test.ts` catch mismatched order-line IDs. Focused five suites 39/39 passed, but hosted provider/browser acceptance and full guard remain pending. See `agent5-integration-conflicts-20261123.md`.

## 24 Nov MYT — A12 Store Brain source truth follow-up
- Added `requireCompleteStoreBrainRows` with exact count check for PostgREST maximum-rows silent truncation (e.g., response 1000 rows when 1738 exist), absence, errors and requested-limit equality. Seven bounded source reads request `count: "exact"` and fail closed rather than treating missing rows as "zero traffic" or "no sales". Optional feed error flag means local feed unavailable, **not accepted by provider**.
- UI never shows stale React Query data after a failed refetch, relabels event-count ratios (not unique-shopper conversion) and gross paid-order item-line value (not provider settlement net), preserves draft-only experiment authority. Regression: 23/23 across 4 focused files; complete repo pre-push guard TypeScript + tests **PASS** exit0 226.61s. No local production build; no live acceptance.
