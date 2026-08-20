# Plan: Admin Order Management

## Architecture

### New Files
- `src/routes/admin.orders.$id.tsx` — Order detail page (NEW)
- `src/components/admin/OrderDetailCard.tsx` — Order detail component
- `src/components/admin/OrderTimeline.tsx` — Status change timeline
- `src/components/admin/OrderActions.tsx` — Contextual action buttons
- `src/components/admin/OrderNotes.tsx` — Internal notes panel
- `src/lib/order-management.functions.ts` — Server functions for order management

### Modified Files
- `src/routes/admin.orders.tsx` — Add tap-to-navigate, clean up inline actions
- `src/lib/admin.functions.ts` — Add `getOrderDetailAdmin`, `addOrderNote`, `confirmDuitnowPayment`
- `supabase/migrations/20260821000000_admin_order_management.sql` — Add `refund_requested` to enum, add `internal_notes` column, add `order_notes` table

### Database Changes

#### 1. Fix `refund_requested` enum
```sql
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'refund_requested';
```

#### 2. Add internal notes support
```sql
CREATE TABLE IF NOT EXISTS order_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id),
  author_name text NOT NULL,
  body text NOT NULL,
  is_internal boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE order_notes ENABLE ROW LEVEL SECURITY;

-- Admin can read/write all notes
CREATE POLICY "order notes admin all" ON order_notes
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'store_manager'));

-- Customer can read non-internal notes for their own orders
CREATE POLICY "order notes customer read" ON order_notes
  FOR SELECT TO authenticated
  USING (
    is_internal = false
    AND EXISTS (
      SELECT 1 FROM orders WHERE orders.id = order_notes.order_id
      AND orders.user_id = auth.uid()
    )
  );
```

### Server Functions

#### `getOrderDetailAdmin(orderId: string)`
- Auth: `assertStaff(['admin', 'store_manager'])`
- Returns: order + items + payments + notes + timeline
- Query: `orders` + `order_items` + `payments` + `order_notes` + `store_audit_log`

#### `confirmDuitnowPayment(orderId: string)`
- Auth: `assertStaff`
- Action: Update payment status → `succeeded`, order status → `paid`
- Side effects: notification to customer, audit log entry
- Guards: Only if order has a `pending_review` payment with DuitNow provider

#### `addOrderNote(orderId: string, body: string, isInternal: boolean)`
- Auth: `assertStaff`
- Action: Insert into `order_notes`
- Side effects: none (internal notes are silent)

#### `cancelOrder(orderId: string, reason?: string)`
- Auth: `assertStaff`
- Action: Set status → `cancelled`, add audit log entry
- Side effects: notification to customer, restore stock (if implemented)
- Guards: Cannot cancel if already shipped/delivered

### UI Components

#### Order Detail Page (`admin.orders.$id.tsx`)
- Loads order via `getOrderDetailAdmin`
- Renders: status badge + timeline, customer card, items card, payment card, shipping card, actions card, notes card
- Mobile-first layout: single column, full-width cards

#### Status Badge
- Color-coded: pending=yellow, paid=green, processing=blue, shipped=purple, delivered=green, cancelled=red, refunded=orange
- Shows current status + icon

#### Action Buttons
- Contextual: only shows relevant actions for current status
- Confirm Payment: green, only for pending + DuitNow
- Mark Processing: blue, only for paid
- Add Tracking: opens inline form, only for processing
- Mark Shipped: purple, only for processing with tracking
- Cancel: red, requires confirmation dialog

#### Order Timeline
- Chronological list from `store_audit_log`
- Each entry: timestamp, action, author
- Reverse chronological (newest first)

#### Order Notes
- Text area for new note
- Toggle: Internal (admin-only) vs Customer-visible
- List of existing notes
- Author name + timestamp

### TestSprite Tests (new)

1. **Admin order flow: create → confirm → ship → deliver**
   - Admin creates a test order (or uses existing pending order)
   - Confirms DuitNow payment
   - Adds tracking number
   - Marks as shipped
   - Verifies status transitions and notifications

2. **Admin order: cancel order**
   - Admin cancels a pending order
   - Verifies cancellation notification sent

3. **Admin order: add internal note**
   - Admin adds a note to an order
   - Verifies note appears in timeline

4. **Guest checkout → admin sees order**
   - Guest completes checkout
   - Admin opens orders page
   - Admin can see the guest order
   - Admin can confirm payment

5. **Member checkout (all tiers)**
   - Free member: full price
   - ILWIR+ member: 10% discount
   - Pro member: 15% discount
   - Elite member: 20% discount
   - Each tier verified at checkout summary

6. **Digital product: XP Boost auto-delivery**
   - Member buys XP Boost
   - Payment confirmed → order auto-completes
   - No manual fulfillment needed
