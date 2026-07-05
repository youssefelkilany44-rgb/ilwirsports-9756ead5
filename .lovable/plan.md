## STORE PASS F — Autonomous Wishlist Alert Engine

Scope: additive only. Reuses existing `wishlists`, `toggleWishlist`, `listWishlist`, `sendTransactionalEmailServer`, session-reminders cron pattern, `store_events`, `suppressed_emails`. HARD BAN respected: no new test/spec/story/CI/doc files.

---

### CH1 — Wishlist UI (guests + members)

**Schema** (single migration):
- `ALTER TABLE public.wishlists ADD COLUMN guest_email TEXT NULL, ADD COLUMN alert_prefs JSONB NOT NULL DEFAULT '{"back_in_stock":true,"price_drop":true,"low_stock":true}'::jsonb, ADD COLUMN unsubscribe_token TEXT NULL, ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();`
- Relax owner constraint: allow rows with `user_id IS NULL AND guest_email IS NOT NULL` (partial unique index on `(guest_email, product_id) WHERE user_id IS NULL`, keep existing `(user_id, product_id)` unique for members).
- Narrow `TO anon` INSERT policy: guests may insert only rows with `user_id IS NULL` + a non-null `guest_email`. `TO anon` SELECT stays denied — the wishlist view is member-only; guests get a "we'll email you" acknowledgement.
- `updated_at` trigger.

**Server fns** (`src/lib/store.functions.ts`, extend):
- `toggleWishlist` (auth): unchanged behavior; upsert `alert_prefs` on first save.
- `saveGuestWishlist` (public): `{ product_id, guest_email, alert_prefs? }` → validate email, check `suppressed_emails`, upsert into `wishlists` via server publishable client using anon policy above. Returns `{ saved: true }`.
- `listWishlist` (auth): also selects real-time stock summary (`product_variants(stock, price_cents)`) so the "small wishlist view" can show current price + stock + PDP link.

**UI**:
- `src/components/store/WishlistButton.tsx`: heart button, controlled by product id + slug. Auth users → `toggleWishlist`. Guests → inline popover asking for email with copy "Save your kit — we'll tell you the moment it's back in stock or drops in price". Persists local guest email in `localStorage` so subsequent saves skip the prompt.
- Mounted on: storefront grid cards (`Storefront.tsx`), rails (already share the card), and PDP (`ProductDetail.tsx`) near the CTA.
- `src/routes/_authenticated/wishlist.tsx` (small view): lists saved items, shows price + stock badge + "Shop now" button; uses existing `listWishlist`.

### CH2 — Autonomous alert engine

**Mechanism (chosen): DB triggers on `product_variants` + `products`, enqueue via pg_net → public server route.**
- Trigger `wishlist_variant_alerts_trg` AFTER UPDATE OF `stock` ON `product_variants`:
  - `BACK IN STOCK` when `OLD.stock <= 0 AND NEW.stock > 0`
  - `LOW STOCK` when `OLD.stock >= 10 AND NEW.stock < 10 AND NEW.stock > 0`
  - Fires `net.http_post` to `/api/public/hooks/wishlist-alerts` with `{ kind, product_id, variant_id, old_stock, new_stock, event_key: "stock:<variant_id>:<epoch>" }` and `apikey` header (Supabase anon), matching the session-reminders pattern.
- Trigger `wishlist_price_alerts_trg` AFTER UPDATE OF `price_cents` ON `products`:
  - `PRICE DROP` when `NEW.price_cents < OLD.price_cents` → posts `{ kind: "price_drop", product_id, old_cents, new_cents, event_key: "price:<product_id>:<new_cents>" }`.
- Variant-level price drops: same trigger on `product_variants.price_cents` for completeness.

**Route** `src/routes/api/public/hooks/wishlist-alerts.ts`:
- Validates the `apikey` header equals the Supabase anon key (project pattern; no rate limiting per platform guidance).
- Selects wishlisted subscribers for the affected `product_id` (both `user_id` rows joined to `profiles.email` and `guest_email` rows), filters by `alert_prefs[kind]`.
- Idempotency: inserts into `wishlist_alert_log(wishlist_id, product_id, variant_id, alert_type, event_key)` with `ON CONFLICT DO NOTHING` on `(wishlist_id, event_key)` — anyone who already got THIS event is skipped.
- Checks `suppressed_emails` before sending.
- Sends via `sendTransactionalEmailServer` with `idempotencyKey = "wishlist:<alert_type>:<wishlist_id>:<event_key>"` for a second layer of dedupe in `email_send_log`.
- Emits `store_events` row (`{ type: 'wishlist_alert', product_id, alert_type, count }`) for admin analytics.
- Failure of one email is caught; the batch continues; `email_send_log` records failures naturally.

### CH3 — Three branded templates

New files in `src/lib/email-templates/`:
- `wishlist-back-in-stock.tsx`
- `wishlist-price-drop.tsx` (shows old cents → new cents strike-through)
- `wishlist-low-stock.tsx`

All: ILWIR brand palette (`#0F1115` / `#D4AF37`), `Body` background `#ffffff`, mobile-first, "Shop now" button → `https://ilwirsports.app/store/{slug}` (works for logged-out visitors), footer contains `Manage alerts` + `Unsubscribe` links using per-wishlist `unsubscribe_token`.

Registered in `src/lib/email-templates/registry.ts`.

### CH4 — Guardrails

- **Idempotency**: `wishlist_alert_log` with unique `(wishlist_id, event_key)`. `event_key` derived from the actual DB transition, not wall-clock; a subsequent identical restock/price event never re-fires.
- **Suppression**: hook filters `suppressed_emails.email` before sending.
- **Alert prefs**: each wishlist row's `alert_prefs.<kind>` must be `true`.
- **Unsubscribe**: reuses existing `/email/unsubscribe` flow AND adds a wishlist-specific management link (`/wishlist/manage?token=…`) that toggles `alert_prefs`. Unsubscribing marks all `alert_prefs` false.
- **Honesty**: no scheduled synthetic nudges — the hook is called only by real DB transitions.
- **Failure-safe**: try/catch per recipient; hook always returns 200 with `{ sent, skipped, failed }` so pg_net doesn't retry-loop.

### CH5 — Admin visibility

Extends existing admin store analytics (`src/routes/admin.store.analytics.tsx` or nearest — will locate). Adds three real-data cards:
- Wishlist saves per product (top 10): `count(*) group by product_id` from `wishlists`.
- Alerts sent by type (last 30d): from `email_send_log` filtered on `template_name IN ('wishlist-back-in-stock','wishlist-price-drop','wishlist-low-stock')` deduped by `message_id`.
- Captured guest emails: `count(*) FROM wishlists WHERE guest_email IS NOT NULL`.
All via authenticated server fn using `requireSupabaseAuth` + `has_role(admin)`.

---

### Files changed
```text
DB migration                                  (columns + table + triggers + policies + grants)
src/lib/store.functions.ts                    (saveGuestWishlist + listWishlist stock, alerts prefs updater)
src/lib/wishlist-alerts.server.ts             (shared alert-dispatch helper, .server so it stays server-only)
src/routes/api/public/hooks/wishlist-alerts.ts
src/routes/_authenticated/wishlist.tsx
src/routes/wishlist.manage.tsx                (public token-based prefs page)
src/components/store/WishlistButton.tsx
src/components/store/Storefront.tsx           (mount heart on cards)
src/components/store/ProductDetail.tsx        (mount heart near CTA)
src/lib/email-templates/wishlist-back-in-stock.tsx
src/lib/email-templates/wishlist-price-drop.tsx
src/lib/email-templates/wishlist-low-stock.tsx
src/lib/email-templates/registry.ts           (register 3 templates)
src/routes/admin.store.analytics.tsx          (or nearest admin analytics — will locate; add 3 cards)
```

### Execution order
1. Migration first (approval gate).
2. After approval: server fns → hook → templates → registry → UI → admin.
3. `bunx tsgo --noEmit` must pass.

### Risk / rollback
- Additive schema only; drop the trigger + drop `wishlist_alert_log` + drop the added columns to revert. No existing rows changed.
- Guest anon INSERT policy is narrow (only rows with `user_id IS NULL AND guest_email NOT NULL`), so it cannot be used to write member-owned rows.

### Proof checklist to be delivered after implementation
- CH1 ✓ guest save + email capture path (client → server fn → anon insert). Wishlist view lists saved rows for members.
- CH2 ✓ two DB triggers named + hook route; fires only on real transitions.
- CH3 ✓ three template files + registry entries.
- CH4 ✓ `wishlist_alert_log` unique key + suppression check + unsubscribe + hook returns 200 on failure.
- CH5 ✓ three admin cards from real queries.
