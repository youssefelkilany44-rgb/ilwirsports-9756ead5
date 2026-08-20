# Spec: Admin Order Management — Shopify-Style Simple

## User Story

As a store owner (admin), I want to manage orders from my phone with a clean, simple interface so I can confirm payments, pack orders, add tracking numbers, and mark orders as shipped — without needing a desktop or a complex ERP system.

## Current State

The admin orders page (`/admin/orders`) exists but has UX issues:
- Flat list of 200 orders max, no search/filter beyond status tabs
- Inline status dropdown + shipping assignment + tracking field — all on one card
- No order detail page — everything is crammed into the list view
- `refund_requested` status is in the UI but NOT in the DB enum (bug)
- No bulk actions
- No order timeline/history visible to admin
- No visual status progression (just a dropdown)

## Desired State

A clean, mobile-first order management flow inspired by Shopify/WooCommerce:

### Order List Page (`/admin/orders`)
- **Status tabs**: All | Pending | Paid | Processing | Shipped | Delivered | Cancelled
- **Order cards** showing: order ID, customer name, total, date, status badge
- **Tap to open** order detail (not inline editing)
- **Quick actions** on cards: WhatsApp message button

### Order Detail Page (`/admin/orders/$id`)
- **Status badge** at top with visual progression timeline
- **Customer info**: name, phone, email (if member), shipping address
- **Items list**: product name, variant, quantity, price
- **Payment info**: method (HitPay/DuitNow), status, transaction ID
- **Shipping info**: carrier, tracking number (editable)
- **Action buttons** (contextual based on current status):
  - `pending` + DuitNow → [Confirm Payment]
  - `paid` → [Mark Processing]
  - `processing` → [Add Tracking] → [Mark Shipped]
  - `shipped` → [Mark Delivered]
  - Any non-terminal → [Cancel Order]
  - `paid`/`confirmed` → [Request Refund]
- **Order timeline**: chronological list of status changes with timestamps
- **Internal notes**: admin-only notes (not visible to customer)

### Status Flow
```
pending → paid (HitPay auto / DuitNow manual confirm)
       → cancelled (admin or auto-sweep)
       
paid → confirmed (admin reviews)
    → processing (admin packs)
    → shipped (admin adds tracking)
    → delivered (admin confirms or auto)
    
paid → refunded (admin issues refund)
```

### Notifications
- Order placed → customer (in-app + push) + admin (in-app)
- Payment confirmed → customer (in-app + push)
- Order shipped → customer (in-app + push + tracking number)
- Order cancelled → customer (in-app + push)

## Acceptance Criteria

1. Admin can tap an order card to open a detail page
2. Detail page shows customer info, items, payment, shipping, timeline
3. Admin can confirm DuitNow payment with one tap
4. Admin can add tracking number and mark as shipped
5. Admin can cancel an order (with confirmation dialog)
6. Status changes trigger notifications to customer
7. Every status change is recorded in audit trail
8. `refund_requested` status works (added to DB enum)
9. Mobile-first: works on 375px screen
10. Digital products (XP power-ups) auto-complete on payment — no manual steps

## Out of Scope (v1)
- Bulk actions (add later if needed)
- Partial refunds
- Return/exchange workflow
- Email notifications (in-app + push only for now)
- Order search by text (status filter is enough for v1)
- Pagination beyond 200 orders
