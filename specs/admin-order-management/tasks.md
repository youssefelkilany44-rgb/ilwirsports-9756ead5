# Tasks: Admin Order Management

## Phase 1: Database (migration)
- [ ] Create migration `20260821000000_admin_order_management.sql`
  - [ ] Add `refund_requested` to `order_status` enum
  - [ ] Create `order_notes` table (id, order_id, author_id, author_name, body, is_internal, created_at)
  - [ ] RLS: admin/store_manager can read/write all notes; customer can read non-internal notes for own orders
  - [ ] Index on `order_notes(order_id)`

## Phase 2: Server Functions
- [ ] Add `getOrderDetailAdmin(orderId)` to `admin.functions.ts`
  - Returns: order + items + payments + notes + audit timeline
  - Auth: assertStaff(['admin', 'store_manager'])
- [ ] Add `addOrderNote(orderId, body, isInternal)` to `admin.functions.ts`
  - Inserts into `order_notes`
  - Auth: assertStaff
- [ ] Add `cancelOrder(orderId, reason?)` to `admin.functions.ts`
  - Sets status → cancelled, audit log, notification to customer
  - Guard: cannot cancel if shipped/delivered
- [ ] Fix `refund_requested` in ORDER_STATUSES constant (already there, just needs DB enum)

## Phase 3: UI — Order Detail Page
- [ ] Create `src/routes/admin.orders.$id.tsx`
  - Route: `/admin/orders/$id`
  - Loads order via `getOrderDetailAdmin`
  - Sections: StatusBadge, CustomerInfo, ItemsList, PaymentInfo, ShippingInfo, Actions, Notes, Timeline
  - Mobile-first single-column layout
- [ ] Create `src/components/admin/OrderDetailCard.tsx`
  - Renders full order detail
- [ ] Create `src/components/admin/OrderTimeline.tsx`
  - Reads from `store_audit_log` entries
  - Chronological list with timestamps and actor names
- [ ] Create `src/components/admin/OrderActions.tsx`
  - Contextual buttons based on current status
  - Confirm Payment (pending + DuitNow)
  - Mark Processing (paid)
  - Add Tracking + Mark Shipped (processing)
  - Cancel (any non-terminal, with confirmation dialog)
- [ ] Create `src/components/admin/OrderNotes.tsx`
  - Text area for new note
  - Toggle: Internal vs Customer-visible
  - List of existing notes

## Phase 4: UI — Order List Improvements
- [ ] Update `admin.orders.tsx`
  - Replace inline status dropdown with tap-to-navigate
  - Add status badges (color-coded)
  - Keep WhatsApp button, remove inline editing
  - Show order count per status tab

## Phase 5: Tests
- [ ] Unit test: `getOrderDetailAdmin` returns order + items + payments + notes
- [ ] Unit test: `addOrderNote` inserts note with correct author
- [ ] Unit test: `cancelOrder` prevents cancellation of shipped orders
- [ ] TestSprite: Admin order flow (confirm → ship → deliver)
- [ ] TestSprite: Guest checkout → admin sees order
- [ ] TestSprite: Member checkout (all 4 tiers) with discount verification
- [ ] TestSprite: Digital product auto-delivery

## Phase 6: Verify
- [ ] `npx vitest run --project unit` — all pass
- [ ] `node node_modules\typescript\lib\tsc.js --noEmit -p tsconfig.json` — clean
- [ ] TestSprite: all tests pass
- [ ] Commit + push
