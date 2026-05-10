## Phase 10 — Store & Ecommerce

Scope for this loop: full storefront, cart, wishlist, reviews, checkout, HitPay online payments, manual DuitNow QR + receipt upload + WhatsApp handoff, and order management. Phases 11–17 follow in later loops.

### ⚠️ Security first — must do before any code

The HitPay API key and salt were pasted in chat as plain text. They are now considered exposed.

1. You will be prompted to **re-enter** them through the secret form so they go into the secret store, never the codebase.
2. After this phase ships, **rotate both values in the HitPay dashboard** and update the secrets — treat the originals as compromised.
3. Secret names used in code: `HITPAY_API_KEY`, `HITPAY_SALT`, `HITPAY_MODE` (`sandbox`/`live`), `WHATSAPP_ORDER_NUMBER` (your receiving WA number, e.g. `60123456789`).

Note on Lovable's stance: the recommended path for physical goods is Shopify (built-in, no keys, handles inventory + shipping + tax). You've chosen HitPay primary now and Shopify later — this plan respects that, and a future loop can layer Shopify on top without throwing away the catalog.

---

### What already exists

- DB tables: `products`, `product_variants`, `product_images`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `reviews` — all with RLS.
- `payments.provider` enum + `payment_status` enum already in place.
- `src/routes/_tabs.store.tsx` uses mock data and needs to be wired to the DB.

### What this phase builds

**1. Catalog**
- `src/lib/store.functions.ts` — `listProducts`, `getProduct(slug)`, `listFeatured`, `searchProducts({ q, club_id, sort })`.
- Routes:
  - `_tabs.store.tsx` — rewrite: hero, search, category chips (Jerseys / Shorts / Hoodies / Socks / Accessories), featured drops, sponsor strip, club-jersey strip, infinite list.
  - `store.$slug.tsx` — PDP: image carousel (front/back/detail) with mobile swipe + pinch zoom, variant picker (size/color), stock indicator, size chart drawer, add-to-cart, add-to-wishlist, reviews block, related items.
- Components: `ProductCard`, `ImageGallery`, `VariantPicker`, `SizeChart`, `Price`, `StockBadge`, `ReviewsList`, `ReviewForm`.

**2. Cart & Wishlist**
- `wishlists` table (new): `user_id`, `product_id`, unique pair, RLS = own.
- `src/lib/cart.functions.ts` — `getOrCreateCart`, `addToCart`, `updateQuantity`, `removeItem`, `clearCart`, `getCartSummary` (subtotal + shipping estimate).
- Realtime cart count badge in tab bar via Supabase channel on `cart_items`.
- Routes: `cart.tsx` (line items, qty steppers, promo input stub, totals, "Checkout"), `wishlist.tsx`.

**3. Reviews**
- Allow review only if user has an `orders.status = 'paid'` row containing the product. Validated server-side in `submitReview`.
- 5-star rating with body, edit/delete own.

**4. Checkout flow** (`checkout.tsx`, single page, 3 collapsible steps)
1. **Shipping** — name, phone, address, city, postcode, country (default Malaysia), notes. Saves to `orders` on draft create.
2. **Payment method** — choice card:
   - **Pay online (HitPay)** — cards, FPX, GrabPay, Apple/Google Pay (whatever the merchant has enabled).
   - **DuitNow QR (manual)** — download QR, transfer, upload receipt, send to WhatsApp.
3. **Review & confirm** — itemized totals, place order.

Server functions:
- `createDraftOrder({ items, shipping })` → returns `order_id` with `status='pending'`.
- `startHitpayCheckout({ order_id })` → server route at `/api/public/checkout/hitpay/create` that calls HitPay's `/payment-requests` API with `redirect_url`, `webhook` and `reference_number = order.id`. Returns hosted checkout URL.
- `/api/public/webhooks/hitpay` (server route) — verifies HMAC using `HITPAY_SALT` (HitPay docs: HMAC-SHA256 over sorted body params), then upserts `payments` row, marks `orders.status='paid'` on success, `failed` otherwise. Idempotent on `provider_ref`.
- DuitNow path:
  - `manual-payments` storage bucket (private). Receipt upload via signed URL.
  - `submitDuitNowProof({ order_id, receipt_path })` → inserts `payments` row with `provider='duitnow'`, `status='pending_review'` (extend enum), order stays `pending`.
  - WhatsApp handoff: `wa.me/${WHATSAPP_ORDER_NUMBER}?text=...` prefilled with order id, items, sizes, qty, customer name, total, receipt URL. Opens in new tab after submission.
  - Admin (Phase 14) confirms receipt → flips order to `paid` + payment to `succeeded`.

**5. Shipping**
- Flat-rate config table `shipping_rates` (region, rate_cents, free_above_cents). Shown on cart and checkout. Country-defaulted to MY.

**6. Orders & customer order history**
- `account.orders.tsx` (list) and `account.orders.$id.tsx` (detail with status timeline, tracking number field, reorder).
- Status enum extended: `pending → paid → packed → shipped → delivered → cancelled`. `pending_review` for DuitNow.

**7. UI/UX**
- Matte black + emerald + gold tokens already present; PDP uses gold accents on price + CTA, emerald on stock, subtle hover zoom on gallery, swipe gestures on mobile (390px target viewport).
- Empty states, skeletons on list/PDP/cart.

### Database migrations (one migration)

- `wishlists` table + RLS (own).
- `shipping_rates` table + RLS (read all, write admin).
- `manual-payments` storage bucket (private) + RLS (owner upload/read, admin read all).
- Extend `payment_status` enum with `pending_review`.
- Extend `payment_provider` enum with `hitpay`, `duitnow` if missing.
- Extend `order_status` enum with `packed`, `shipped`, `delivered`, `cancelled` if missing.
- Trigger `orders_set_total` to recompute totals on `order_items` change while order is `pending`.
- Trigger `wishlist_unique` (unique constraint).
- Index `products(is_active, created_at)`, `cart_items(cart_id)`, `orders(user_id, created_at)`.

### Server-side architecture

- `src/lib/store.functions.ts`, `src/lib/cart.functions.ts`, `src/lib/orders.functions.ts` — `createServerFn` + `requireSupabaseAuth` for all user-scoped reads/writes (RLS-respecting).
- `src/routes/api/public/checkout/hitpay/create.ts` — POST, creates HitPay payment request server-side using `HITPAY_API_KEY`. Returns `{ url, reference }`.
- `src/routes/api/public/webhooks/hitpay.ts` — POST, HMAC verify with `HITPAY_SALT`, then `supabaseAdmin` updates. Always responds 200 after signature validation to prevent retry storms; logs errors.
- All HitPay calls happen **server-side only**. The browser only ever sees the redirect URL.

### File map (new)

```
src/lib/store.functions.ts
src/lib/cart.functions.ts
src/lib/orders.functions.ts
src/lib/hitpay.server.ts            (HMAC + API client, server-only)
src/components/store/ProductCard.tsx
src/components/store/ImageGallery.tsx
src/components/store/VariantPicker.tsx
src/components/store/SizeChart.tsx
src/components/store/Price.tsx
src/components/store/StockBadge.tsx
src/components/store/ReviewsList.tsx
src/components/store/ReviewForm.tsx
src/components/store/CartLineItem.tsx
src/components/store/OrderStatusBadge.tsx
src/components/checkout/ShippingForm.tsx
src/components/checkout/PaymentMethodPicker.tsx
src/components/checkout/DuitNowFlow.tsx
src/components/checkout/OrderSummary.tsx
src/routes/store.$slug.tsx
src/routes/cart.tsx
src/routes/wishlist.tsx
src/routes/checkout.tsx
src/routes/checkout.success.tsx
src/routes/account.orders.tsx
src/routes/account.orders.$id.tsx
src/routes/api/public/checkout/hitpay/create.ts
src/routes/api/public/webhooks/hitpay.ts
public/duitnow-qr.png               (you upload via the chat)
supabase/migrations/<ts>_phase_10_store.sql
```

### What I need from you before building

1. Approve this plan.
2. Provide via the secret form (do not paste in chat): `HITPAY_API_KEY`, `HITPAY_SALT`, `HITPAY_MODE` (`sandbox` for testing, `live` later), `WHATSAPP_ORDER_NUMBER` (international format, no `+`).
3. Upload your **DuitNow QR image** (drag into chat) — it'll be saved to `public/duitnow-qr.png` and shown on the manual-payment screen.
4. Confirm: shipping flat-rate Malaysia (e.g. `RM 10`, free above `RM 200`) or different?

### Out of scope this loop (intentional)

- Promo codes (UI placeholder only)
- Tax handling (HitPay/manual only at this stage)
- Shopify migration (separate later loop)
- Admin order moderation panel (Phase 14)
- Push notifications on order status (Phase 13)
