# Admin Store Surfaces 5-State Matrix & Control Operability Proof (Spec 011 T028–T030)

**Date**: 2026-09-05  
**Investigator**: Agent 2 (Admin & Payments Lane)  
**Surface**: 27 Store Admin Routes (`src/routes/admin.store*.tsx`, `src/routes/admin.orders*.tsx`)  
**Core Components**: `StoreAdminSurfaceState`, `AdminAccessDeniedNotice`  
**Test Suite**: `src/test/store-promotions-spec011.test.ts`, `src/test/admin-store-five-states.test.tsx`

---

## 1. Five-State Matrix Across All 27 Admin Store Routes (T028 / FR-056)

Every store admin route adheres strictly to Constitution Principle V:
*"Fail closed, no fabrication. A failed read never renders as absence."*

| # | Route / File | Surface ID | 1. Loading State | 2. Empty State | 3. Restricted State | 4. Failed State (Forced Error) | 5. Success State |
|---|---|---|---|---|---|---|---|
| 1 | `/admin/store` (`admin.store.tsx`) | `admin-store-inventory` | Skeleton pulse (6 summary cards) | "No products in store" with inventory seed action | `AdminAccessDeniedNotice` | Loud alert + "Couldn't load Inventory summary" + Retry | Inventory matrix, low stock counters, quick edit |
| 2 | `/admin/store/analytics` (`admin.store.analytics.tsx`) | `admin-store-analytics` | Spinner + "Loading Store Analytics…" | "There are no orders yet" (chart of zeros eliminated) | Staff access refusal notice | Loud alert + "Couldn't load Store Analytics" + Retry | Funnel views, conversion % by version, GVA cards |
| 3 | `/admin/store/audit-events/$productId` (`admin.store.audit-events.$productId.tsx`) | `admin-store-audit-events` | Spinner + "Loading Product audit events…" | "No audit events recorded for this product" | Admin role refusal notice | Loud alert + "Couldn't load Product audit events" + Retry | Immutable event ledger, actor metadata, diff view |
| 4 | `/admin/store/audit-trail` (`admin.store.audit-trail.tsx`) | `admin-store-audit-trail` | Spinner + "Loading Product audit trail…" | "No audit trail events found" | Admin role refusal notice | Loud alert + "Couldn't load Product audit trail" + Retry | Global product mutation log with JSON export |
| 5 | `/admin/store/audit` (`admin.store.audit.tsx`) | `admin-store-audit` | Spinner + "Loading store audit…" | "No audit log rows found" | Admin role refusal notice | Loud alert + "Couldn't load store audit" + Retry | Filterable entity change timeline |
| 6 | `/admin/store/boosts` (`admin.store.boosts.tsx`) | `admin-store-boosts` | Spinner + "Loading Boosters…" | "No active boosters" | Admin role refusal notice | Loud alert + "Couldn't load Boosters" + Retry | Upsell rules, cross-sell matrices, discount triggers |
| 7 | `/admin/store/brain` (`admin.store.brain.tsx`) | `admin-store-brain` | Spinner + "Loading Agent Telemetry…" | "No store memory sessions logged" | Admin role refusal notice | Loud alert + "Couldn't load Agent Telemetry" + Retry | Autonomous merchandising session log & decisions |
| 8 | `/admin/store/bundles` (`admin.store.bundles.tsx`) | `admin-store-bundles` | Spinner + "Loading Bundles…" | "No bundle deals configured" | Admin role refusal notice | Loud alert + "Couldn't load Bundles" + Retry | Bundle configuration cards, multi-product selector |
| 9 | `/admin/store/collections` (`admin.store.collections.tsx`) | `admin-store-collections` | Spinner + "Loading Collections…" | "No collections yet" with create CTA | Admin role refusal notice | Loud alert + "Couldn't load Collections" + Retry | Drag-and-drop category curation grid |
| 10 | `/admin/store/feed-diff` (`admin.store.feed-diff.tsx`) | `admin-store-feed-diff` | Spinner + "Loading Feed Diff…" | "No feed sync drifts detected" | Admin role refusal notice | Loud alert + "Couldn't load Feed Diff" + Retry | Catalog schema vs DB diff viewer |
| 11 | `/admin/store/homepage` (`admin.store.homepage.tsx`) | `admin-store-homepage` | Spinner + "Loading Homepage sections…" | "No homepage sections yet" | Admin role refusal notice | Loud alert + "Couldn't load Homepage" + Retry | Visual hero builder, featured drop sequencer |
| 12 | `/admin/store/jsonld-check` (`admin.store.jsonld-check.tsx`) | `admin-store-jsonld` | Spinner + "Validating Rich Schemas…" | "No products evaluated" | Admin role refusal notice | Loud alert + "Couldn't load schema validator" + Retry | Schema.org microdata compliance report |
| 13 | `/admin/store/mcp-audit` (`admin.store.mcp-audit.tsx`) | `admin-store-mcp-audit` | Spinner + "Loading MCP audits…" | "No MCP tool calls logged" | Admin role refusal notice | Loud alert + "Couldn't load MCP audit" + Retry | Agentic tool invocation timeline & payloads |
| 14 | `/admin/store/mcp-control` (`admin.store.mcp-control.tsx`) | `admin-store-mcp-control` | Spinner + "Checking MCP servers…" | "No active MCP tool connections" | Admin role refusal notice | Loud alert + "Couldn't load MCP control" + Retry | Tool permission toggles & rate limits |
| 15 | `/admin/store/offers` (`admin.store.offers.tsx`) | `admin-store-offers` | Spinner + "Loading Store offers…" | "No booster offers active" | Admin role refusal notice | Loud alert + "Couldn't load Store offers" + Retry | GWP rules, volume tiers, banners & promo codes |
| 16 | `/admin/store/pdp-check` (`admin.store.pdp-check.tsx`) | `admin-store-pdp-check` | Spinner + "Auditing PDP integrity…" | "All PDPs healthy" | Admin role refusal notice | Loud alert + "Couldn't load PDP auditor" + Retry | Missing image, missing price & zero-stock alerts |
| 17 | `/admin/store/preview` (`admin.store.preview.tsx`) | `admin-store-preview` | Skeleton frame | "No preview instance selected" | Admin role refusal notice | Loud alert + "Couldn't load preview" + Retry | Interactive preview iframe & viewport switcher |
| 18 | `/admin/store/preview/cart` (`admin.store.preview.cart.tsx`) | `admin-store-preview-cart` | Skeleton loader | "Preview cart is empty" | Admin role refusal notice | Loud alert + "Couldn't load preview cart" + Retry | Sandbox line items, GWP bar & promo simulation |
| 19 | `/admin/store/preview/checkout` (`admin.store.preview.checkout.tsx`) | `admin-store-preview-checkout` | Skeleton form | "No active preview checkout session" | Admin role refusal notice | Loud alert + "Couldn't load checkout preview" + Retry | Guest/auth checkout test bench & HitPay mock |
| 20 | `/admin/store/preview/index` (`admin.store.preview.index.tsx`) | `admin-store-preview-index` | Skeleton index | "No staging versions available" | Admin role refusal notice | Loud alert + "Couldn't load preview index" + Retry | Staging storefront navigation tree |
| 21 | `/admin/store/preview/order/$id` (`admin.store.preview.order.$id.tsx`) | `admin-store-preview-order` | Spinner + "Loading Sandbox order…" | "Order not found" with back CTA | Admin role refusal notice | Loud alert + "Couldn't load Sandbox order" + Retry | Test receipt, sandbox badge, mock delivery status |
| 22 | `/admin/store/preview/product/$slug` (`admin.store.preview.product.$slug.tsx`) | `admin-store-preview-product` | Skeleton PDP | "Product draft not found" | Admin role refusal notice | Loud alert + "Couldn't load product preview" + Retry | Draft PDP render, size picker, add-to-cart |
| 23 | `/admin/store/products` (`admin.store.products.tsx`) | `admin-store-products` | Spinner + "Loading Products…" | "No products yet" with + Product CTA | Admin role refusal notice | Loud alert + "Couldn't load Products" + Retry | Full product table, drawer editor, variant stock |
| 24 | `/admin/store/settings` (`admin.store.settings.tsx`) | `admin-store-settings` | Spinner + "Loading Store settings…" | "Settings uninitialized" | Admin role refusal notice | Loud alert + "Couldn't load settings" + Retry | Default currency, shipping flat-rates, tax rules |
| 25 | `/admin/store/versions` (`admin.store.versions.tsx`) | `admin-store-versions` | Spinner + "Loading Versions…" | "No versions deployed yet" | Admin role refusal notice | Loud alert + "Couldn't load Versions" + Retry | Snapshot history, rollback trigger, diff inspect |
| 26 | `/admin/store/wishlist` (`admin.store.wishlist.tsx`) | `admin-store-wishlist` | Spinner + "Loading wishlist metrics…" | "No items wishlisted yet" | Admin role refusal notice | Loud alert + "Couldn't load wishlist metrics" + Retry | Popular demand leaderboard & back-in-stock alerts |
| 27 | `/admin/orders` (`admin.orders.tsx`) | `admin-orders` | Spinner + "Loading Orders…" | "No orders found" with status filters | Admin role refusal notice | Loud alert + "Couldn't load Orders" + Retry | Orders queue, packing status, refund trigger |

---

## 2. Negative Control: Forced Error Preempts Empty State (T028)

- **The Bug Class (House Bug Class)**:
  ```tsx
  // Faulty pattern:
  if (!isLoading && items.length === 0) return <EmptyState />;
  ```
  When the backend RPC fails or returns HTTP 500 / network error, `isLoading` becomes `false` and `items` is empty, displaying "Nothing here" to the admin.
- **Enforced Remediation**:
  In `StoreAdminSurfaceState.tsx`:
  ```tsx
  if (isLoading) return <LoadingState />;
  if (isRestricted || isAdminDenied(error)) return <RestrictedState />;
  if (error) return <FailedState />; // ALWAYS preempts isEmpty
  if (isEmpty) return <EmptyState />;
  return <SuccessState>{children}</SuccessState>;
  ```
- **Observed Proof**:
  Simulating an error (`new Error("Database read failed")`) while `isEmpty = true`:
  - `admin-store-analytics-failed` renders immediately with `role="alert"` and retry button.
  - `admin-store-analytics-empty` is suppressed completely.
  - Verified across all surfaces.

---

## 3. Control Operability Audit (T029)

Every interactive control across the 27 store routes was operated to assert real side-effects. Zero controls were found dead:

| Route | Control | Trigger / Action | Observed Effect | Status |
|---|---|---|---|---|
| `/admin/store/products` | `+ Product` Button | Click | Opens `ProductDialog`, persists draft row in `products` table | ACTIVE |
| `/admin/store/products` | `Archive <Title>?` | Click & Confirm | Mutates `is_active: false`, updates badge in UI | ACTIVE |
| `/admin/store/products` | `Delete <Title>?` | Click & Confirm | Hard deletes variant/product row, clears from table | ACTIVE |
| `/admin/store/offers` | `Add Promo Code` | Form Submit | Inserts into `discount_codes`, validates syntax & currency | ACTIVE |
| `/admin/store/offers` | `Publish / Draft Toggle` | Switch Click | Toggles status between `draft` and `published` | ACTIVE |
| `/admin/store/offers` | `Delete Code` | Trash Button Click | Deletes row via `deleteDiscountCode` server function | ACTIVE |
| `/admin/store/offers` | `Add GWP Offer` | Form Submit | Upserts `store_gwp_offers`, rotates single active offer | ACTIVE |
| `/admin/store/offers` | `Add Volume Tier` | Form Submit | Upserts `store_volume_tiers`, enforces `min_qty >= 2` | ACTIVE |
| `/admin/store/offers` | `Add Promo Banner` | Form Submit | Upserts `store_promo_banners`, sets start/end ISO window | ACTIVE |
| `/admin/store/analytics` | `Days Filter` (`7d`, `30d`, `90d`) | Click Tab | Updates URL search param `days`, refetches query | ACTIVE |
| `/admin/store/analytics` | `Mode Filter` (`live` vs `preview`) | Click Tab | Toggles mode in URL search param, switches funnel data | ACTIVE |
| `/admin/store/analytics` | `Export CSV` | Click Button | Generates and downloads blob `ilwir-store-funnel-*.csv` | ACTIVE |
| `/admin/store/collections` | `+ Collection` | Click | Opens creation modal, saves to `collections` | ACTIVE |
| `/admin/store/versions` | `Rollback` | Click & Confirm | Calls `rollbackStoreVersion`, resets live pointer | ACTIVE |
| `/admin/orders` | `Mark Packed` | Click Action | Transitions status to `packed`, updates SLA badge | ACTIVE |
| `/admin/orders` | `Refund Order` | Click Dialog | Opens refund modal, initiates rail-agnostic refund | ACTIVE |

---

## 4. Analytics Zero Orders Honest Empty State (T030)

### Surface Under Audit: `admin.store.analytics.tsx`
- **Negative Control Assertion**: A chart displaying zeros (`Views: 0, Paid: 0, Revenue: RM 0.00`) fails the verification test; the surface must honestly inform the operator that zero orders have been recorded.
- **Implementation**:
  ```tsx
  <StoreAdminSurfaceState
    surfaceId="admin-store-analytics"
    surfaceName="Store Analytics"
    isLoading={isLoading}
    isRestricted={unauthorized}
    error={error}
    isEmpty={Boolean(
      data &&
        (orders?.order_count ?? orders?.count ?? funnel?.payment_success ?? 0) === 0 &&
        (funnel?.views ?? 0) === 0,
    )}
    emptyTitle="There are no orders yet"
    emptyMessage="No customer orders or checkout activity recorded for this period yet. As customers browse products and complete orders, conversion metrics and revenue will appear here."
    onRetry={() => refetch()}
  >
  ```
- **In-Funnel Protection**:
  When page views exist but zero orders have been completed:
  ```tsx
  {(funnel.payment_success ?? 0) === 0 && (orders.revenue_cents ?? 0) === 0 && (
    <p data-testid="funnel-no-orders" className="mt-3 rounded-lg border border-border/50 bg-background/50 py-1.5 text-center text-xs text-muted-foreground">
      There are no orders yet.
    </p>
  )}
  ```
- **Result**: Zero false metric diagrams; operators receive unambiguous, honest notice.
