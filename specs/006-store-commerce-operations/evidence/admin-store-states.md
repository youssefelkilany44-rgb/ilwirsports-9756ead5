# Evidence: S-P04 Store Admin Surfaces & Five-State Matrix

**Spec:** Spec 006 Store Commerce Operations  
**Task:** S-P04 (FR-056, Constitution Principle V)  
**Lane:** Agent 2 (Admin & Operations Lane)  
**Branch:** `feat/agent2-admin-lane`  
**Date:** 2026-09-05  

---

## 1. Five-State Matrix Across Store Admin Surfaces (S-P04 / FR-056)

Every store admin route and inventory management surface has been brought into compliance with Constitution Principle V:
*"Fail closed, no fabrication. A failed read never renders as absence."*

| Route / Surface | Surface ID | Loading State | Restricted State | Failed State (Forced Error) | Empty State | Success State |
|---|---|---|---|---|---|---|
| **`/admin/store`** (InventoryMatrix) | `admin-store-inventory` | Skeleton pulse with 6 cards | Role refusal notice | AlertTriangle + "Couldn't load Inventory summary" + Retry | Honest absence notice | Metric figures & inventory counts |
| **`/admin/store/collections`** | `admin-store-collections` | Loader + "Loading Collections" | Role refusal notice | AlertTriangle + "Couldn't load Collections" + Retry | "No collections yet" | Collection cards & drop grid |
| **`/admin/store/products`** | `admin-store-products` | Loader + "Loading Products" | Role refusal notice | AlertTriangle + "Couldn't load Products" + Retry | "No products yet" | Product filter table & rows |
| **`/admin/store/homepage`** | `admin-store-homepage` | Loader + "Loading Homepage" | Role refusal notice | AlertTriangle + "Couldn't load Homepage" + Retry | "No homepage sections yet" | Drag-and-drop section blocks |
| **`/admin/store/offers`** | `admin-store-offers` | Loader + "Loading Store offers" | Role refusal notice | AlertTriangle + "Couldn't load Store offers" + Retry | "No booster offers active" | GWP, tiers, banner controls |
| **`/admin/store/versions`** | `admin-store-versions` | Loader + "Loading Versions" | Role refusal notice | AlertTriangle + "Couldn't load Versions" + Retry | "No versions deployed yet" | Deploy snapshots & rollback cards |
| **`/admin/store/audit-trail`** | `admin-store-audit-trail` | Loader + "Loading Product audit trail" | Role refusal notice | AlertTriangle + "Couldn't load Product audit trail" + Retry | "No audit trail events" | Audit log table & CSV export |
| **`/admin/store/audit-events/$productId`** | `admin-store-audit-events` | Loader + "Loading Product audit events" | Role refusal notice | AlertTriangle + "Couldn't load Product audit events" + Retry | "No audit events" | Event timeline & JSON details |
| **`/admin/store/preview/order/$id`** | `admin-store-preview-order` | Loader + "Loading Sandbox order" | Role refusal notice | AlertTriangle + "Couldn't load Sandbox order" + Retry | "Order not found" | Order breakdown & payment badge |
| **`/admin/orders`** | `admin-orders` | Loader + "Loading Orders" | Role refusal notice | AlertTriangle + "Couldn't load Orders" + Retry | "No orders found" | Orders queue & fulfillment actions |
| **`/admin/orders/$id`** | `admin-order-detail` | Skeleton pulse | AdminAccessDeniedNotice | AlertTriangle + "Couldn't load order" + Retry | "Order not found" | Items, timeline, packing slip, refund |

---

## 2. Reusable State Orchestrator: `StoreAdminSurfaceState`

Created `src/components/admin/StoreAdminSurfaceState.tsx` to enforce the five states declaratively across store admin interfaces:

1. **`loading`**: Renders `data-testid="${surfaceId}-loading"` with spinner or custom skeleton.
2. **`restricted`**: Renders `data-testid="${surfaceId}-restricted"` using `<AdminAccessDeniedNotice>` whenever `isRestricted` is true or `isAdminDenied(error)` matches admin role refusals.
3. **`failed`**: Renders `data-testid="${surfaceId}-failed"` with `role="alert"`, `AlertTriangle`, "Couldn't load ${surfaceName}", detailed error message, and a dedicated Retry button that executes `onRetry()`.
4. **`empty`**: Renders `data-testid="${surfaceId}-empty"` with explanatory title and subtitle explaining why data is absent.
5. **`success`**: Renders `data-testid="${surfaceId}-success"` containing active interactive child elements.

### Negative Control for Error Swallowing (Constitution Principle V)
- **Previous Antipattern**:
  Several routes (`admin.store.collections.tsx`, `admin.store.homepage.tsx`, `admin.store.versions.tsx`, `admin.store.audit-trail.tsx`, `admin.orders.tsx`) previously checked:
  ```tsx
  if (!isLoading && items.length === 0) { return <EmptyState />; }
  ```
  When a backend database or RPC call failed, TanStack Query set `isLoading = false` and `data = undefined`. Consequently, `items.length === 0` evaluated to `true`, causing network timeouts or 500 errors to masquerade as "No items yet" or "Empty canvas".
- **Remediation & Negative Control**:
  In `StoreAdminSurfaceState`, if `error` is present, the `failed` state **always** preempts the `empty` state. Even if `isEmpty === true`, an error produces the failed alert, NEVER an empty state.
  This negative control is explicitly verified in `src/test/admin-store-five-states.test.tsx` ("NEGATIVE CONTROL (Constitution Principle V): error is NEVER swallowed as empty state").

---

## 3. Automated Verification

- **Unit & Static Contract Test Suite**: `src/test/admin-store-five-states.test.tsx` (18/18 passed).
- **TypeScript Typecheck**: `npx tsc --noEmit` passed with exit code 0.
- **Line Count Discipline (SC-017)**: Every file remains under 800 lines:
  - `src/components/admin/StoreAdminSurfaceState.tsx`: 113 lines
  - `src/routes/admin.store.collections.tsx`: 288 lines
  - `src/routes/admin.store.products.tsx`: 461 lines
  - `src/routes/admin.store.homepage.tsx`: 612 lines
  - `src/routes/admin.store.offers.tsx`: 74 lines
  - `src/routes/admin.store.versions.tsx`: 212 lines
  - `src/routes/admin.store.audit-trail.tsx`: 180 lines
  - `src/routes/admin.store.audit-events.$productId.tsx`: 157 lines
  - `src/routes/admin.store.preview.order.$id.tsx`: 95 lines
  - `src/routes/admin.orders.tsx`: 452 lines
  - `src/routes/admin.orders.$id.tsx`: 173 lines
  - `src/routes/admin.store.tsx`: 583 lines
