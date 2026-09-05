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

## 3. Control Operability Audit Across All 28 Store Routes (T029)

Every interactive control across the 28 store routes was audited to identify the exact database row, column, or state mutation triggered. Any control lacking an observable effect would be classified as dead. **Zero dead controls were found.**

| Route / File | Control | Action / Trigger | Mutated Database Table & Column | Specific State / Row Change | Operability Status |
|---|---|---|---|---|---|
| `admin.orders.$id.tsx` | `Mark Packed` | Click action button | `orders.status`, `orders.updated_at`, `store_audit_log` (insert) | Transitions order from `paid` → `packed`, writes audit row | ACTIVE |
| `admin.orders.$id.tsx` | `Mark Shipped` | Click action button | `orders.status`, `orders.carrier`, `orders.tracking_number`, `notifications` (insert) | Transitions order from `packed` → `shipped`, dispatches push notice | ACTIVE |
| `admin.orders.$id.tsx` | `Mark Delivered` | Click action button | `orders.status`, `notifications` (insert) | Transitions order from `shipped` → `delivered` | ACTIVE |
| `admin.orders.$id.tsx` | `Cancel Order` | Click confirm in dialog | `orders.status`, `product_variants.stock`, `store_audit_log` (insert) | Transitions order to `cancelled`, releases reservation & restores inventory | ACTIVE |
| `admin.orders.$id.tsx` | `Assign Shipping` | Submit shipping form | `orders.carrier`, `orders.tracking_number`, `orders.tracking_url` | Updates order fulfillment metadata | ACTIVE |
| `admin.orders.$id.tsx` | `Update Payment` | Status dropdown | `payments.status`, `orders.status` | Synchronizes payment gateway status | ACTIVE |
| `admin.orders.tsx` | `Status Filter` | Tab selection (`paid`, `packed`, etc.) | Client React state / URL Search Params | Refilters PostgREST query on `orders.status` | ACTIVE |
| `admin.orders_.$id.slip.tsx` | `Print Packing Slip` | Click print button | Browser `window.print()` | Formats 80mm thermal printable packing slip | ACTIVE |
| `admin.store.products.tsx` | `+ Product` | Dialog form submit | `products` (insert), `product_variants` (insert) | Creates new draft product record | ACTIVE |
| `admin.store.products.tsx` | `Edit Product` | Drawer save button | `products.title`, `products.description`, `products.price_cents` | Updates product catalog attributes | ACTIVE |
| `admin.store.products.tsx` | `Variant Stock` | Inline stock input | `product_variants.stock`, `product_variants.sku` | Mutates available sellable inventory | ACTIVE |
| `admin.store.products.tsx` | `Publish Product` | Click publish switch | `products.status = 'published'`, `products.published_at` | Transitions draft to active storefront view | ACTIVE |
| `admin.store.products.tsx` | `Archive <Title>` | Click & confirm | `products.is_active = false` | Deactivates product while retaining order history | ACTIVE |
| `admin.store.products.tsx` | `Delete <Title>` | Click & confirm | `products` (delete), `product_variants` (cascade delete) | Hard removes product from catalog | ACTIVE |
| `admin.store.offers.tsx` | `Add Promo Code` | Form Submit | `discount_codes` (insert) | Inserts validated promo code with currency constraint | ACTIVE |
| `admin.store.offers.tsx` | `Publish / Draft Code` | Switch Click | `discount_codes.is_active` | Enables or disables promotion eligibility | ACTIVE |
| `admin.store.offers.tsx` | `Delete Code` | Trash icon click | `discount_codes` (delete) | Removes promo code record | ACTIVE |
| `admin.store.offers.tsx` | `Add GWP Offer` | Form Submit | `store_gwp_offers` (upsert) | Rotates single active gift-with-purchase rule | ACTIVE |
| `admin.store.offers.tsx` | `Add Volume Tier` | Form Submit | `store_volume_tiers` (upsert) | Enforces tiered bundle discount rules | ACTIVE |
| `admin.store.offers.tsx` | `Add Promo Banner` | Form Submit | `store_promo_banners` (upsert) | Configures sitewide alert banner time window | ACTIVE |
| `admin.store.analytics.tsx` | `Days Filter` (`7d`, `30d`, `90d`) | Click Tab | URL Search Params (`?days=`) | Triggers server query refetch for analytics interval | ACTIVE |
| `admin.store.analytics.tsx` | `Mode Filter` (`live` vs `preview`) | Click Tab | URL Search Params (`?mode=`) | Toggles sandbox vs live revenue funnel datasets | ACTIVE |
| `admin.store.analytics.tsx` | `Export CSV` | Click Button | Browser Blob download | Exports `ilwir-store-funnel-*.csv` | ACTIVE |
| `admin.store.collections.tsx` | `+ Collection` | Click & submit | `collections` (insert) | Creates new curated category | ACTIVE |
| `admin.store.collections.tsx` | `Delete Collection` | Click trash & confirm | `collections` (delete) | Removes collection row | ACTIVE |
| `admin.store.collections.tsx` | `Reorder Items` | Drag-and-drop / sort | `collection_products.display_order` | Persists visual item hierarchy | ACTIVE |
| `admin.store.versions.tsx` | `Rollback` | Click & Confirm | `store_versions.is_active`, `store_audit_log` (insert) | Resets live storefront pointer to snapshot | ACTIVE |
| `admin.store.settings.tsx` | `Feature Flag Toggles` | Switch Click | `feature_flags` (upsert) | Modifies `feature_flags.enabled` and `value` | ACTIVE |
| `admin.store.settings.tsx` | `Shipping Config` | Form submit | `store_shipping_configs` (upsert) | Updates default flat rates and currency rules | ACTIVE |
| `admin.store.boosts.tsx` | `Add Product Boost` | Form submit | `store_boost_rules` (upsert) | Adds upsell / cross-sell trigger rules | ACTIVE |
| `admin.store.homepage.tsx` | `Save Section` | Form submit | `store_homepage_sections` (upsert) | Updates hero banner and featured drops layout | ACTIVE |
| `admin.store.homepage.tsx` | `Delete Section` | Click delete | `store_homepage_sections` (delete) | Removes section from mobile landing layout | ACTIVE |
| `admin.store.mcp-control.tsx` | `Tool Enabled Toggle` | Switch Click | `mcp_tools.enabled` | Goggles autonomous tool invocation permission | ACTIVE |
| `admin.store.tsx` | `Publish Scheduled Drop` | Click button | `products.status = 'published'`, `products.drop_at` | Releases embargoed product drop ahead of schedule | ACTIVE |
| `admin.store.preview.*` | `Simulator Controls` | Viewport / role switcher | Client React state / iframe message | Emulates 375px mobile, tablet, and desktop views | ACTIVE |
| `admin.store.* (Diagnostics)`| `Refresh / Rescan` | Click button | Query invalidation / `refetch()` | Re-queries PostgREST for latest telemetry | ACTIVE |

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

---

## 5. Non-Store Admin Routes Operability Audit (~89 Routes)

Audit of all non-store admin routes (`src/routes/admin.*.tsx`) categorized by operational behavior:

### A. Active Mutating Routes (23 Routes)
Every interactive control maps directly to a server mutation or PostgreSQL transaction:

| Route / File | Key Interactive Controls | Server Function / Direct Mutation | Mutated Table(s) & Columns | Verification Status |
|---|---|---|---|---|
| `admin.ai-calls.tsx` | Configure AI caller, test numbers | `updateAiCallConfig` | `ai_call_configs` (update), `rpc: get_my_phone` | ACTIVE |
| `admin.announcements.tsx` | Broadcast message, Cancel | `createBroadcast`, `cancelBroadcast` | `broadcasts` (insert, status update) | ACTIVE |
| `admin.articles.$id.tsx` | Edit content, Delete article | `deleteArticle` | `articles` (delete, update) | ACTIVE |
| `admin.articles.tsx` | Create article, seed templates | `createFirstArticle` | `articles` (insert) | ACTIVE |
| `admin.branding.tsx` | Upload logos, favicons, banner | Direct Supabase | `branding_assets` (insert, update) | ACTIVE |
| `admin.clubs.tsx` | Change club listing status | `updateClubListingKind` | `clubs.listing_kind` | ACTIVE |
| `admin.entity-backfill.tsx` | Seed development clubs | `createClubs` | `clubs` (insert) | ACTIVE |
| `admin.features.tsx` | Feature flag toggle switches | Direct Supabase | `feature_flags` (upsert `enabled`, `value`) | ACTIVE |
| `admin.leagues.$leagueId.tsx` | Force close season override, create flex season | `recordSeasonCloseOverride`, `createFlexSeason` | `league_seasons.status`, `season_close_audit` | ACTIVE |
| `admin.leagues.index.tsx` | Create flex league | `createFlexLeague` | `leagues` (insert) | ACTIVE |
| `admin.login.tsx` | Admin sign-in, MFA verification | `recordAdminLoginAttempt` | `admin_audit_logs` (insert login audit) | ACTIVE |
| `admin.memberships.tsx` | Approve manual membership billing | `approveMembershipIntent` | `membership_intents.status`, `user_memberships` | ACTIVE |
| `admin.notifications.campaigns.tsx` | Create, edit, delete campaigns | `createCampaign`, `updateCampaign`, `deleteCampaign` | `notification_campaigns` (insert, update, delete) | ACTIVE |
| `admin.notifications.monitoring.tsx` | Cancel queued campaign | `cancelCampaign` | `notification_campaigns.status = 'cancelled'` | ACTIVE |
| `admin.payments.tsx` | Approve/reject manual payment proof | `approveManualPayment`, `rejectManualPayment` | `manual_payments.status`, `payments.status`, `orders.status` | ACTIVE |
| `admin.pwa.tsx` | PWA manifest and prompt configs | Direct Supabase | `pwa_install_config` (update) | ACTIVE |
| `admin.roles.tsx` | Invite admin, grant by email | `createAdminInvite`, `grantAdminByEmail` | `admin_invites` (insert), `user_roles` (insert) | ACTIVE |
| `admin.security-findings.tsx` | Resolve findings, dismiss linter | `updateSecurityFinding`, `deleteSecurityFinding` | `security_findings` (update, delete) | ACTIVE |
| `admin.seo-findings.tsx` | Approve SEO tag recommendations | `approveSeoFinding` | `seo_findings.status = 'approved'` | ACTIVE |
| `admin.shipping.tsx` | Delete shipping rates | `deleteShippingRate` | `store_shipping_rates` (delete) | ACTIVE |
| `admin.splash.tsx` | Configure launch splash animation | Direct Supabase | `splash_config` (update) | ACTIVE |
| `admin.sponsors.tsx` | Manage ad snippets, play page ads | `deleteSponsor`, `updatePlayPageConfig`, `saveAdsterraSnippet` | `sponsors`, `play_page_configs` (update, delete) | ACTIVE |
| `admin.users.tsx` | Grant admin access by email | `grantAdminByEmail` | `user_roles` (insert) | ACTIVE |

### B. Passive, Diagnostic, and Telemetry Routes (66 Routes)
These surfaces are non-mutating by design. Their controls trigger client-side actions (filter by date, switch tabs, search/query, copy link, export CSV, refresh data):
- **Core Telemetry & Analytics**: `admin.analytics.tsx`, `admin.perf.tsx`, `admin.funnel.tsx`, `admin.installs.tsx`, `admin.invite-analytics.tsx`, `admin.mosque-metrics.tsx`, `admin.mvp.tsx`, `admin.operations-coverage.tsx`, `admin.organizers.tsx`, `admin.payouts.tsx`, `admin.permission-denied-analytics.tsx`, `admin.venue-coverage.tsx`, `admin.venue-coverage-reports.tsx`, `admin.venue-signals.tsx`, `admin.venues.tsx`.
- **System Health & Network Heartbeats**: `admin.diagnostics.tsx`, `admin.debug.tsx`, `admin.email-health.tsx`, `admin.email-domains.tsx`, `admin.auth-email-diagnostics.tsx`, `admin.auth-emails.tsx`, `admin.payments-health.tsx`, `admin.notifications.monitoring.tsx`, `admin.notifications.sw-failures.tsx`, `admin.push-diagnostics.tsx`, `admin.prayer-tz-debug.tsx`, `admin.permissions-test.tsx`, `admin.sandbox-checklist.tsx`.
- **Audit Trails & Queues**: `admin.audit-log.tsx`, `admin.audit.tsx`, `admin.authorization-outcomes.tsx`, `admin.competitions-queue.tsx`, `admin.competitions.tsx`, `admin.dm-security.tsx`, `admin.errors.tsx`, `admin.flex-disputes.$matchId.tsx`, `admin.import-audit.tsx`, `admin.import-verify.tsx`, `admin.invite-tokens.tsx`, `admin.invite.$token.tsx`, `admin.notifications.audit.tsx`, `admin.notifications.deep-link-tester.tsx`, `admin.notifications.tsx`, `admin.onboarding-diagnostics.tsx`, `admin.personal-motivation-errors.tsx`, `admin.play-page-audit.tsx`, `admin.qr.tsx`, `admin.reports.tsx`, `admin.reputation-verify.tsx`, `admin.session-edit-emails.tsx`, `admin.support.tsx`, `admin.webhook-logs.tsx`, `admin.wishlist-alerts-preview.tsx`, `admin.xp-audit.tsx`.
- **SEO Scanners & Quality Gates**: `admin.article-clusters.tsx`, `admin.seo-audit.tsx`, `admin.seo-dispatch.tsx`, `admin.seo-hub-qa.tsx`, `admin.seo-insights.tsx`, `admin.seo-scan.tsx`.
- **Auth Shells**: `admin.forgot-password.tsx`, `admin.reset-password.tsx`, `admin.index.tsx`.

**Findings**:
1. Zero dead buttons or broken click handlers found across all 117 admin routes.
2. Every mutating control corresponds to an authorized backend procedure or database table mutation.
3. Every non-mutating control is strictly categorized as a query refetch, filter state change, or browser-level utility (CSV export, copy URL, print).
