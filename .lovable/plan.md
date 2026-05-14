## Goal

Build an Admin Store Preview & Staging system: admins can fully edit, preview, and stage the ILWIR Store (products, layout, checkout, payments, XP rewards) in a private sandbox that mirrors live behavior 1:1, then publish atomically with one "Deploy Live" action and roll back if needed.

## Architecture: Draft vs Published

The simplest model that delivers true staging without code branches is **versioned snapshots**:

- All store entities (products, variants, images, categories, collections, banners, homepage sections, shipping rates, discounts, XP-reward rules) gain a `status` of `draft` / `scheduled` / `published` and a `version` integer.
- A `store_version` table holds named immutable snapshots. The currently-live snapshot id is stored in a singleton `store_deployment` row.
- The customer-facing `/store` reads only `published = true` rows tied to the active deployment. The admin preview reads from drafts.
- "Deploy Live" copies current draft set into a new immutable version and atomically flips `store_deployment.active_version_id`. "Rollback" flips it back to a previous version.

## Database (new tables / columns)

```text
store_categories       (id, slug, title, sort, is_active, draft_of, version_id)
store_collections      (id, slug, title, hero_url, sort, draft_of, version_id)
store_homepage_sections(id, kind, payload jsonb, sort, version_id)   -- banners, drop teasers, featured grids
products + product_variants + product_images
  └─ add: status enum(draft|scheduled|published|archived),
          publish_at timestamptz, archived_at,
          xp_unlock_threshold int, xp_redeem_cost int,
          preorder boolean, drop_at timestamptz,
          draft_of uuid (links draft → live row), version_id
discount_codes         (code, kind, value, starts_at, ends_at, max_uses, status)
shipping_zones + shipping_rates  (extend existing)
store_versions         (id, label, created_by, created_at, notes, snapshot jsonb)
store_deployment       (id=singleton, active_version_id, updated_by, updated_at)
store_audit_log        (id, actor, action, entity, before, after, at)
```

RLS: all writes admin-only via `has_role(... 'admin')`. Public reads scoped to `status='published'` AND part of `active_version_id`. Audit log admin-read only, server-insert via SECURITY DEFINER.

## Admin Control Center — `/admin/store`

Replace the current thin `admin.store.tsx` with a full ecommerce CMS, structured as nested routes:

```text
/admin/store                       Dashboard (KPIs, draft vs live diff, deploy bar)
/admin/store/products              List + bulk actions (publish, archive, duplicate)
/admin/store/products/new
/admin/store/products/$id          Editor: details, variants, images (drag reorder),
                                   pricing, stock, XP rules, preorder, drop schedule
/admin/store/collections           Drag-and-drop ordering, hero banners
/admin/store/homepage              Drag-and-drop section builder (hero / drop / grid /
                                   XP-reward strip / countdown)
/admin/store/discounts             Coupon CRUD, schedule, usage limits
/admin/store/shipping              Zones + rates + couriers
/admin/store/payments              Toggle methods (DuitNow, card, COD), test flows
/admin/store/xp-rewards            XP unlock thresholds + redemption costs
/admin/store/preview               Full live mirror (mobile/desktop toggle) of draft
/admin/store/preview/$path*        Any draft route inside an iframe with preview cookie
/admin/store/versions              Version history, deploy, rollback, diff view
/admin/store/analytics             Sales, conversion, top products
```

Top of every admin store page: a sticky "Staging Bar" showing
`X drafts · Last deploy 3h ago · [Preview] [Deploy Live] [Rollback]`.

## Preview Mode (sandbox that mirrors live)

- A `?preview=<token>` query param + `ilwir_store_preview` cookie set by `/admin/store/preview` flips a `useStoreMode()` hook from `live` to `draft`.
- Every store data fetcher (`listProducts`, `getProduct`, `getCart`, `listCollections`, `homepageSections`, `shippingRates`, `discounts`) accepts `mode` and reads the matching row set.
- Server functions enforce: `mode='draft'` requires `has_role('admin')`. Non-admins get live data regardless of cookie.
- Carts in preview mode use a separate `preview_carts` table so test sessions never touch live carts.
- Payments in preview mode call a sandbox path that simulates DuitNow/card success/failure deterministically (no real charge); orders are written to `preview_orders` and never trigger fulfillment.
- Result: admin walks the **exact** real flow — browse → product → variant → add to cart drawer → checkout → shipping → payment terminal → XP redemption → order confirm — with identical UI and animations.

## Deploy / Rollback

- "Deploy Live" runs a single transaction: snapshot all `draft`/`scheduled` rows ready to publish into a new `store_versions` row, mark them `published`, flip `store_deployment.active_version_id`, log to `store_audit_log`. Realtime channel `store_deployment` notifies clients to re-fetch.
- "Schedule Launch" sets `publish_at`; a pg_cron job calls a server function that performs the same deploy when due.
- "Rollback" flips `active_version_id` back to a chosen previous version. Drafts untouched.

## Customer Store UX (live experience the preview mirrors)

Refresh the existing tabs to match the cinematic spec while staying inside one shared component set used by both modes:

- Cinematic product cards (already have `ProductCard`) + new `ProductHeroCard` for drops with emerald/gold sweep, shimmer on hover, magnetic CTA.
- Product detail page `/store/$slug`: image gallery with pinch zoom, variant pills, stock + ETA, XP unlock/redeem badge, sticky "Add to Cart" with motion.
- Cart drawer: floating sheet, animated qty, XP counter floats up on add.
- Checkout `/checkout`: multi-step (Address → Courier → Payment → Review) with progress rail, magnetic primary buttons, premium DuitNow + card terminals.
- Confirmation `/checkout/success`: cinematic XP earned scene, order tracking link, share card.

All driven by `useStoreMode()` so preview = live pixel-for-pixel.

## XP integration

- `xp_unlock_threshold` on products gates visibility/CTA.
- `xp_redeem_cost` lets users spend XP at checkout for a discount line.
- Locked product cards show animated progress bar to next unlock with AI motivational line (reuse `generateLockedMotivation`).

## Phased delivery

1. **Migrations + status/version columns + audit log** — foundation, no UI change yet.
2. **Admin shell** `/admin/store` with Products list/editor, Categories, Homepage builder, Staging Bar (drafts only, no deploy yet).
3. **Preview mode** — `useStoreMode`, draft-aware data fetchers, preview carts/orders, `/admin/store/preview` route iframing the live UI with admin token.
4. **Deploy/Rollback** — `store_versions`, `store_deployment`, server fn, realtime, audit log UI, scheduled launches via pg_cron.
5. **Discounts, Shipping, Payments admin pages** + sandbox payment terminal.
6. **XP rewards admin** + customer XP redemption at checkout.
7. **Refreshed customer UX** (product detail, cart drawer, checkout flow, confirmation scene).
8. **Analytics dashboard** for the live store.

Each phase is shippable on its own and keeps the existing `/store` working throughout.

## Open questions before I start

1. Phase order — do you want me to start with **Phase 1+2 (foundation + admin CMS shell with products/homepage editor)** this turn, or jump straight to the **preview/deploy flow** first?
2. Payments in preview: simulate locally (instant fake success/failure) or wire a real Stripe/Paddle test environment? Real test mode requires enabling Lovable Payments — extra setup step.
3. XP source of truth: do you already have an XP balance per user I should read from, or should this plan also define the XP ledger?
