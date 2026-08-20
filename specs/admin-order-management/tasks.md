# Tasks: Admin Order Management

## Phase 1: Database (migration)
- [x] Create migration `20260820000000_admin_order_management.sql` ✅ `00cb10e`
  - [x] Add `refund_requested` to `order_status` enum
  - [x] Create `order_notes` table (id, order_id, author_id, author_name, body, is_internal, created_at)
  - [x] RLS: admin/store_manager can read/write all notes; customer can read non-internal notes for own orders
  - [x] Index on `order_notes(order_id)`

## Phase 2: Server Functions
- [x] Add `getOrderDetailAdmin(orderId)` to `admin.functions.ts` ✅ `00cb10e`
- [x] Add `addOrderNote(orderId, body, isInternal)` to `admin.functions.ts` ✅ `00cb10e`
- [x] Add `cancelOrder(orderId, reason?)` to `admin.functions.ts` ✅ `00cb10e`

## Phase 3: UI — Order Detail Page
- [x] Create `src/routes/admin.orders.$id.tsx` ✅ `00cb10e`
- [x] All sections: StatusBadge, Timeline, Actions, Customer, Items, Payment, Notes

## Phase 4: UI — Order List Improvements
- [x] Rewrite `admin.orders.tsx` — tap-to-navigate cards ✅ `00cb10e`

## Phase 5: Tests
- [x] Unit test: status transitions, note shape, cancel guard ✅ `200fdc2` (18/18)
- [x] TestSprite E2E: guest + member + admin flows — RAN `2026-08-20`, 5/6 pass

## Phase 6: Verify
- [x] `npx vitest run --project unit` — 297 passed, 0 failed ✅
- [x] `tsc --noEmit` — clean ✅
- [x] Commit + push ✅
