---
name: ilwir-admin-orders
description: Shopify-grade ILWIR store order operations — status stepper transitions, tracking-number updates, and free-text order search. Use when fulfilling orders, adding tracking numbers, or finding an order for a customer.
---

# ILWIR Admin Orders

Order operations for the store fulfillment flow.

## Status stepper (order-status-flow.ts)

Legal transitions only — the stepper refuses invalid jumps:

```
pending → paid → processing → shipped → delivered
                      ↘ cancelled / refunded (from pre-shipped states)
```

Server fn: `updateAdminOrderStatus` in `src/lib/admin.functions.ts`
(accepts optional `tracking_number`, ≤120 chars, trimmed).

## Tracking updates

- Set/replace a courier tracking number while shipping an order.
- Change is audit-logged (previous vs new) — never silent.

## Order search (src/lib/order-search.ts)

Pure filter across: order id, customer name, guest email, phone, city.
Case-insensitive, whitespace-tolerant, unit-testable without rendering.

## Rules

- Fulfillment actions require staff auth (`admin | store_manager`).
- Refunds/cancellations trigger the opt-in restock path
  (commit c223783) — stock returns only when configured.
- Never edit money fields directly; totals belong to the
  `orders_recompute_totals` trigger.

## Usage

```
User: mark order 8f3… shipped, tracking POSLaju 123456789
Agent: updateAdminOrderStatus { id, status: "shipped", tracking_number }
       → verify audit row → report back
```
