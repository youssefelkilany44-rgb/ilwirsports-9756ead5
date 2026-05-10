## Goal
On the Admin → Orders page, each order gets a "Shipping method" dropdown listing all configured shipping rates. Selecting one assigns it to the order, updates `shipping_cents`/`currency`, and recomputes `total_cents`.

## Database (migration)
1. Extend `shipping_rates` with a human label so options read clearly in the dropdown:
   - `label text` (nullable) — e.g. "West Malaysia Standard", "East Malaysia", "Singapore Express".
2. Add to `orders`:
   - `shipping_rate_id uuid` (nullable) — references the chosen rate (no FK constraint to keep it loose, matching existing schema style).
3. No RLS changes — `orders update admin` already covers admin writes; `shipping_rates read` is public.

(No data backfill required; existing orders keep their current `shipping_cents` until an admin picks a method.)

## Server functions (`src/lib/admin.functions.ts`)
1. `listShippingRates` already exists — reuse it (admin only). Update `upsertShippingRate` validator to accept optional `label`.
2. New `assignOrderShipping({ order_id, shipping_rate_id })`:
   - Staff-gated (`admin`, `super_admin`, `store_manager`).
   - Loads the rate, computes effective shipping cost (apply `free_above_cents` against current `subtotal_cents`).
   - Updates the order with `shipping_rate_id`, `shipping_cents`, `currency` (from the rate), and `total_cents = subtotal_cents + shipping_cents`.
   - Returns the updated order.
   - Allow `shipping_rate_id: null` to clear the assignment (sets `shipping_cents = 0`).

Note: the existing `orders_recompute_totals` trigger only fires on `order_items` changes and only for `pending`/`pending_review` statuses, so it will not fight this manual assignment.

## Admin Orders UI (`src/routes/admin.orders.tsx`)
Keep existing layout/styling. In the right-hand control column for each order, add (above or below the fulfillment status select):

- Label: "Shipping method"
- `<select>` populated from `listShippingRates` (single shared query at page level), showing `{label ?? region} — {money(rate_cents)}{free_above_cents ? ` (free > X)` : ""}`, plus an "— none —" option.
- `value` bound to `o.shipping_rate_id`.
- onChange → `assignOrderShipping` mutation, then invalidate `["admin-orders"]` so totals refresh.

`listOrders` already returns `shipping_cents`; extend its select string to include `shipping_rate_id` so the dropdown shows current selection.

## Admin Shipping page (`src/routes/admin.shipping.tsx`)
Add a `label` text input to the create/edit form so admins can name each method. Show the label in the list. (No structural redesign.)

## Verification
1. Create two shipping rates with labels (e.g. "West MY Standard 8.00", "Express 18.00").
2. Open an order on `/admin/orders` → method dropdown lists both, shows "— none —" by default.
3. Pick "Express" → row refreshes: shipping line = 18.00, total updates.
4. Switch to "West MY Standard" → totals recompute.
5. Choose "— none —" → shipping returns to 0.
6. Refresh page → selection persists (reads `shipping_rate_id`).

## Out of scope
- Customer-facing checkout method picker (admin assignment only, per request).
- Per-order custom shipping override that isn't a saved rate.
