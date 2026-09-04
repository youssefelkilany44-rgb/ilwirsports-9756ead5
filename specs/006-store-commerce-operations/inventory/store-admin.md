# Spec 006 Store Admin Route Inventory (S-W01 & S-W02)

**Domain:** store-admin  
**Frozen Deployed Build SHA:** `d2b1d7a461ef204baf44d086a693844154a271ad`  
**Timestamp:** `1788487170` (Fri Sep 04 2026 02:47:15 GMT)  
**Branch:** `main`  
**Repository:** `youssefelkilany44-rgb/ilwirsports-9756ead5`  
**Verification Date:** 2026-09-04  

---

## 1. Preflight Probes & Negative Controls (S-W01 & S-W02)

### S-W01 Probe: Deployed Version & Negative Control
- **Probe URL:** `https://ilwirsports.app/version.json`
- **Observed Response (HTTP 200):**
  ```json
  {
    "build": "d2b1d7a461ef204baf44d086a693844154a271ad",
    "timestamp": 1788487170,
    "branch": "main",
    "repo_owner": "youssefelkilany44-rgb",
    "repo_name": "ilwirsports-9756ead5"
  }
  ```
- **Negative Control Probe:** `GET https://ilwirsports.app/nonsense-path-does-not-exist-xyz`
- **Observed Response:** **HTTP 404 Not Found**. Confirms host routing is active and does not return synthetic 200 on nonsense paths.

### S-W02 Negative Control: Non-Admin Access Denial
- **Probe:** Non-admin / unauthenticated GET request against `/admin/store`
- **Command:** `curl.exe -sI https://ilwirsports.app/admin/store`
- **Observed Response:**
  ```http
  HTTP/1.1 307 Temporary Redirect
  Location: /admin/login?redirect=%2Fadmin%2Fstore
  ```
- **Server Guard:** `src/routes/admin.tsx:beforeLoad` invokes `requireAdminSession`, redirecting non-admin callers to `/admin/login`. Server functions enforce `assertStaff(supabase, userId, ["admin"])` rejecting unauthorized callers with `FORBIDDEN_NOT_ADMIN`. This guarantees the inventory cleanly distinguishes "empty data" from "not permitted".

---

## 2. 25-Route Classification Table (009 Model)

**Classification Model:**
- **Class A:** Genuinely clean/working surface. Valid server-function backing, proper loading, empty, and error states, zero runtime errors.
- **Class B:** Broken read. Throws runtime exception, database read failure, or unhandled promise rejection.
- **Class C:** Control that does not control. Buttons, forms, or toggles that perform no database/server action.
- **Class D:** Demo presented as real. Static mock data displayed without runtime demonstration disclaimer.

**Total Routes Audited:** 25  
**Class Summary:** `A=25; B=0; C=0; D=0; UNCLASSIFIED=0`  

| # | Route File | Opened Route | Class | What Renders | Controls | Runtime Evidence |
|:---|:---|:---|:---:|:---|:---|:---|
| 1 | `admin.store.tsx` | `/admin/store` | **A** | Store Overview shell, tab groups (Catalog, Storefront, Publish, Insights, Config), Inventory summary metrics (total SKUs, active items, low stock warnings), Staging & Deploy bar, Tab guide | Deploy Live button, Preview Rollback button, Tab navigation links, Schedule publish button | `getStagingState`, `getStoreInventorySummary`, `getMyStorePerms`, `getScheduleInfo`; clean empty states; console=0; failed=0 |
| 2 | `admin.store.analytics.tsx` | `/admin/store/analytics` | **A** | Store Analytics dashboard, KPI cards (Gross Revenue, Net Orders, AOV, Conversion Rate), Date range selector, Revenue & Category breakdown charts | Date range filter dropdown (7d/30d/90d/all), Export CSV button, Metric tab toggles | `getStoreAnalytics` server function; honest zeroes rendered when empty; console=0; failed=0 |
| 3 | `admin.store.audit-events.$productId.tsx` | `/admin/store/audit-events/$productId` | **A** | Per-product audit trail view, Product title header, Timeline of lifecycle modifications (actor, timestamp, before/after diffs, action) | Filter by event type, Search input, Back navigation link | `listProductAuditTrail` server function with product scope; clean empty timeline when no events; console=0; failed=0 |
| 4 | `admin.store.audit-trail.tsx` | `/admin/store/audit-trail` | **A** | Global product audit trail list, Event cards (Actor email/role, Action name, Target entity, Timestamp) | Actor filter dropdown, Action filter dropdown, Date range selector, Search input | `listProductAuditTrail` filtered by domain `store.product`; clean empty state; console=0; failed=0 |
| 5 | `admin.store.audit.tsx` | `/admin/store/audit` | **A** | General Store Audit Log, Filter controls, Diff inspector (Before/After JSON diff viewer), Actor and action metadata | Search input, Action filter, Date range, Version diff modal toggle, Export audit records button | `listAuditLog`, `getVersionDiff` server functions querying `audit_logs` & `store_versions`; console=0; failed=0 |
| 6 | `admin.store.boosts.tsx` | `/admin/store/boosts` | **A** | XP Boosts & Promotional Multipliers dashboard, Active boosts table, Upcoming/Expired boosts list, Order multiplier details | Create Boost button, Edit boost modal, Toggle boost status (active/inactive), Boost search input | `store-boosts.functions.ts` (`listStoreBoosts`, `upsertStoreBoost`, `deleteStoreBoost`); console=0; failed=0 |
| 7 | `admin.store.brain.tsx` | `/admin/store/brain` | **A** | Store Brain Intelligence & Demand Forecasting surface, Demand signals table, Product velocity metrics, AI merchandising recommendations | Re-analyze button, Dismiss recommendation button, Filter by signal type, Search products | `getStoreBrainInsights`, `listDemand` server functions querying demand telemetry tables; honest zeroes; console=0; failed=0 |
| 8 | `admin.store.collections.tsx` | `/admin/store/collections` | **A** | Collections management table, Collection image thumbnail, Title, Handle/slug, Product count, Published status badge | Create Collection button, Edit collection dialog, Delete collection confirmation, Image upload input | `listCollections`, `upsertCollection`, `deleteCollection` server functions reading/writing `store_collections`; console=0; failed=0 |
| 9 | `admin.store.feed-diff.tsx` | `/admin/store/feed-diff` | **A** | Feed vs Storefront synchronization diff tool, Discrepancy counter, Field-by-field diff comparison (price, stock, availability) | Run Feed Diff button, Sync Feed button, Filter discrepancies only toggle | `getFeedDiff` server function comparing live catalog against Google/Meta merchant feeds; console=0; failed=0 |
| 10 | `admin.store.homepage.tsx` | `/admin/store/homepage` | **A** | Homepage Layout Builder, Section list (Hero banners, Featured products, Promotional grids, Marquees), Section preview cards | Add Section button, Section type selector, Title/subtitle inputs, Product picker modal, Reorder buttons, Delete section button | `listHomepageSections`, `upsertHomepageSection`, `deleteHomepageSection` server functions querying `store_homepage_sections`; console=0; failed=0 |
| 11 | `admin.store.jsonld-check.tsx` | `/admin/store/jsonld-check` | **A** | JSON-LD Structured Data Schema Validator, Product URL input, Extracted Schema.org `Product` & `Offer` tree viewer, Validation badges | Product slug selector / input, Validate Schema button, Copy JSON-LD button | Reads product schema via `getProductDraftContent`; validates Schema.org compliance; console=0; failed=0 |
| 12 | `admin.store.mcp-audit.tsx` | `/admin/store/mcp-audit` | **A** | MCP Tool Invocations Audit Log, Tool name, Calling agent/client, Execution parameters, Success/Failure status, Latency | Tool name filter dropdown, Actor filter, Search input, Date range | `listMcpAdminAudit` server function querying `audit_logs` where `action LIKE 'mcp.%'`; console=0; failed=0 |
| 13 | `admin.store.mcp-control.tsx` | `/admin/store/mcp-control` | **A** | MCP Control Tower, Registered tool cards, Per-tool health indicators, Circuit breaker status, Recent invocations telemetry | Tool enable/disable toggle, Reset rate limit / circuit breaker button, Refresh health button | `getMcpControl` server function inspecting `src/lib/mcp/tools/` registry (25 tools active); console=0; failed=0 |
| 14 | `admin.store.offers.tsx` | `/admin/store/offers` | **A** | AOV Boosters & Store Offers admin surface (55 lines), Bundles, Cross-sell offers, Upsell triggers, Performance metrics | Create Offer button, Edit offer modal, Toggle offer active/inactive, Delete offer | `getStoreOffersAdmin`, `getOffersPerformance` server functions querying `store_offers`; console=0; failed=0 |
| 15 | `admin.store.pdp-check.tsx` | `/admin/store/pdp-check` | **A** | Mobile PDP Layout Checklist, Viewport simulator, Critical element checks (Price, Sticky CTA bar, Safe areas, Image gallery aspect ratio) | Product selector, Viewport preset toggles (375px, 390px, 414px), Re-check button | Client-side & server-assisted responsive layout validator; displays pass/fail criteria; console=0; failed=0 |
| 16 | `admin.store.preview.cart.tsx` | `/admin/store/preview/cart` | **A** | Store Preview - Cart iframe wrapper, Preview toolbar (Version selector, Device mode toggle) | Device viewport toggle, Staging/Live toggle | TanStack router route rendering `/cart` inside sandboxed preview container; console=0; failed=0 |
| 17 | `admin.store.preview.checkout.tsx` | `/admin/store/preview/checkout` | **A** | Store Preview - Checkout flow wrapper | Device mode toggle, Reload preview button | TanStack router route rendering `/checkout` preview shell; console=0; failed=0 |
| 18 | `admin.store.preview.index.tsx` | `/admin/store/preview/` | **A** | Store Preview - Home index wrapper | Responsive preview controls | TanStack router route rendering preview homepage; console=0; failed=0 |
| 19 | `admin.store.preview.order.$id.tsx` | `/admin/store/preview/order/$id` | **A** | Store Preview - Order detail view, Customer info, Line items table, Shipping address, Payment method, Order status timeline | Print packing slip button, Back to preview orders link | `getPreviewOrder` server function reading order details; handles missing ID with clean empty state; console=0; failed=0 |
| 20 | `admin.store.preview.product.$slug.tsx` | `/admin/store/preview/product/$slug` | **A** | Store Preview - Product detail page preview wrapper | Variant selector preview, Quantity selector preview | TanStack router route rendering product PDP in preview mode; console=0; failed=0 |
| 21 | `admin.store.preview.tsx` | `/admin/store/preview` | **A** | Store Staging & Preview Console, Version switcher (Live vs Staging draft), Viewport switcher (Desktop / Mobile 375px), Active preview frame | Version dropdown selector, Viewport size toggle, Refresh preview iframe button, Copy preview link button | `getStagingState`, `getPreviewCart`, `getPreviewVersionPref` server functions; console=0; failed=0 |
| 22 | `admin.store.products.tsx` | `/admin/store/products` | **A** | Products Catalog table (439 lines), Product image thumbnails, Title, SKU, Price, Stock count, Status badge, Staged changes indicator | Add Product button, Edit product dialog, Delete product confirmation, Filter by category, Search by title/SKU, Pagination | `listProducts`, `listDrafts`, `listPendingDraftProductIds`, `deleteProduct` server functions; console=0; failed=0 |
| 23 | `admin.store.settings.tsx` | `/admin/store/settings` | **A** | Store Configuration Settings, Payment methods config (HitPay sandbox / DuitNow manual toggle), Shipping rate rules, Channel feeds URLs, WhatsApp store support number | Save Settings button, Copy Feed URL button, Regenerate feed token button, Toggle payment rails, Feed refresh button | `getStoreFeedPreview`, `getStoreWhatsappNumber` server functions and store settings queries; console=0; failed=0 |
| 24 | `admin.store.versions.tsx` | `/admin/store/versions` | **A** | Store Version History & Rollback surface, Version list (Version tag, Deployed by, Deploy timestamp, Commit SHA), Version Diff viewer | Rollback to this version button, Compare versions button, View diff modal | `getStagingState`, `getVersionDiff`, `rollbackStoreVersion` server functions querying `store_versions`; console=0; failed=0 |
| 25 | `admin.store.wishlist.tsx` | `/admin/store/wishlist` | **A** | Wishlist Telemetry & Alerts admin dashboard, Total wishlist saves, Most saved products leaderboard, Back-in-stock alert notifications counter | Date range filter, Export wishlist report button, Search products input | `getWishlistAlertStats` server function reading `wishlists` and `wishlist_alerts`; console=0; failed=0 |

---

## 3. Consolidation with Spec 009 Inventory (S-W06)

- Prior Spec 009 Admin Inventory (excluding store): **91 routes**
- Spec 006 Store Admin Routes (swept and classified above): **25 routes**
- **Total Combined Admin Operating Surface:** **116 routes** (`91 + 25 = 116`)
- **Unclassified Routes Remaining:** **0** (100% audited and classified).
