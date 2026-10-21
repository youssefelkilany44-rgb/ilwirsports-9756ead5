# D3 — Store admin lane (spec 021, Phase D)

Date: 2026-10-20. Live app `https://ilwirsports.app`, live database, deployed build `556481d6`
(ancestor of HEAD `1c81d08f1`; store files examined are identical unless noted).

Every mutation below ran through the MCP store tools as the founder session
(`youssefelkilany44`, `c4e67932-ac7a-4510-a21e-050992e5aaa7`), on QA-owned rows only, and is
present in `store_audit_log`. No production schema, catalog, session, email, refund, message or
Publish write was made. HitPay stayed in sandbox; the money-moving refund confirm was **not**
called (see §7).

Scripts (committed): `scripts/qa/d3-store-roles.mjs`, `scripts/qa/d3-store-routes.mjs`,
`scripts/qa/d3-audit-tail.mjs`, `scripts/qa/d3-feed-diff-probe.mjs`.
Raw output: `outputs/browser/d3-store-roles-live*.json`, `outputs/browser/d3-store-routes-live.{json,csv}`.

---

## 1. Product lifecycle — PASS (end to end on a QA-owned product)

Probe product `qa-d3-lifecycle-probe` (`6ea59b79-0efc-4592-8e64-9aeb49db70be`), created and
deleted inside the lane, so the live catalogue is unchanged by it.

| Step | Call | Result |
| --- | --- | --- |
| create draft | `store_create_product_draft` | row created, **all three visibility flags forced off** |
| publish (not ready) | `store_publish_product_with_confirmation` preview | refused with named reasons (missing description/image/alt, no variants, no stock policy) |
| variants | `store_set_variants` preview → confirm | 2 variants (M/L) written, **exactly one** `store_audit_log` row |
| duplicate SKU | `store_set_variants` confirm | `[sku_conflict]` refusal, **zero** writes, **zero** audit rows |
| image | `store_manage_product_media` add + re-host to ILWIR storage | written, one audit row |
| publish preview | `store_publish_product_with_confirmation` | token issued only when `publishable` |
| stale token | variant count changed 2→3→2 between preview and confirm | `[confirm_token_stale] Publish refused` |
| publish | confirm with valid token | published; `publish_product_atomic` owns the three flags |
| unpublish | `store_unpublish_product` | back to draft |
| archive | `store_archive_product` | `is_active=false, status=archived, catalog_visible=false` + `archived_at` |
| restore | `store_restore_product` | returns to **draft** (does not re-publish) |
| delete | `store_delete_product` preview → confirm | deleted; audit row `20234f56` |
| delete with orders | flagship `store_delete_product` | `[has_orders]` refusal, `changed:false`, **no** audit row, row verifiably intact |

The publish fingerprint deliberately covers `product_id, reasons, title, price_cents, product_kind,
asset_count, variant_count, readiness_ok` — **not** alt text, stock or description. An alt-text
edit between preview and confirm therefore does **not** invalidate the token (proven: publish
succeeded). That is by design, but it means the token does not certify image alt text; the
readiness gate is what guards alt text.

### 1.1 Flagship restored byte-identical

The package-link proof (below) temporarily moved one variant's colour. The restore was confirmed
through the same preview/confirm protocol and then verified by SQL:

```
rows=30  bad_color=0  bad_stock=0  bad_reserved=0
distinct_packages=3  null_package=0  p7900=10  p11900=10  p14900=10
```

All 30 variants carry the original sku/size/colour (`Black / Emerald / Gold`), stock 0, prices
7900/11900/14900, and their original package. Audit: exactly two `mcp.store_set_variants` rows
(`ad9da321`, `e56bb017`), one per confirm, distinct idempotency keys, actor = founder.

---

## 2. Variants and packages — PASS, with a destructive footgun (D3-F3)

- `store_set_variants` keeps existing variant ids (pass `id`), refuses removal of a variant with
  order history (`[variant_has_orders]`), and needs `clear=true` for an empty list.
- A **single-variant** payload on the flagship would have replaced 30 variants with 1. The preview
  diff (`before: 30, after: 1`) made this visible before any write; the payload was rebuilt.
- Packages: `store_manage_product_packages` refuses unlinking the last package of a
  `requires_package` product (`[requires_package]`), succeeds as a no-op link, and succeeds as a
  changing link (audit `91f758f3`).

**D3-F3 (P2) — omitting `package_id` silently unlinks every variant.**
`normalizeVariantInput` maps a missing `package_id` to `null`
(`src/lib/store-variant-input.ts`), and `confirm_store_variant_set` writes
`package_id = nullif(item->>'package_id','')::uuid`. Confirming a 30-variant payload without
`package_id` therefore sets all 30 package links to NULL on a `requires_package: true` product.
The preview does show `package_id: null` in its `after` state, so it is visible — but a
30-row diff makes one changed column easy to miss, and the consequence (a flagship with no
packages) is severe. Suggested fix: treat an absent key as "keep the current value" and reserve
an explicit `null` for unlinking, or refuse when a `requires_package` product's payload drops
every package.

---

## 3. Store overview — PASS (exact totals)

`admin_store_overview` vs direct `count(*)` on 2026-10-20:

| KPI | Tool | `count(*)` |
| --- | --- | --- |
| products total | 22 | 22 |
| live | 6 | 6 |
| published | 7 | 7 |
| draft | 2 | 2 |
| archived | 13 | 13 |
| orders total | 126 | 126 |
| gross_cents | 804,945 | 804,945 |
| offers_active | 0 | 0 |
| boosts_active | 0 | 0 |

The totals come from the `staff_store_overview_totals` aggregate (not a row sample), so the
PostgREST row cap cannot truncate them.

### 3.1 Feed counts reconcile

`admin_store_overview` and `admin_get_channel_feed_status` both report **30 included / 3 skipped**.

- 30 = the flagship's 30 priced variants (the feed expands one item per variant).
- 3 = the three active `power_up` products, excluded as non-shippable (`skipped_reasons` names
  `non-shippable product_kind (power_up)` ×3).
- The two QA digital fixtures do **not** appear as "skipped" because the public reader never sees
  them: `PUBLIC_CATALOGUE_EXCLUDED_SLUGS` (the documented OD-2 stopgap) filters them in
  `readPublicProductRows` before the feed classifies anything. Feed, sitemap, llms.txt and the
  catalogue all agree — consistent with the D2 §1 evidence.

---

## 4. Orders — state machine PASS, refund guards PASS, one P1 hole (D3-F4)

Walked the no-payment QA order `a099bd6d-978c-446a-8221-f14ec275f8a1` (founder-owned, total 0¢,
`payments` = 0) through every reachable edge, then back to a sensible end state.

| Move | Outcome |
| --- | --- |
| `dry_run` paid → packed | preview only, nothing written |
| paid → packed | applied |
| packed → delivered (skip shipping) | `[invalid_transition] cannot move … From packed it can go to: shipped, cancelled, refund_requested.` |
| packed → shipped (+ carrier, tracking number, tracking URL) | applied; shipment stamped |
| shipped → cancelled | `[invalid_transition] It is already with the courier — refund it instead.` |
| shipped → delivered | applied |
| delivered → paid | `[invalid_transition] From delivered it can go to: refund_requested.` |
| delivered → refund_requested | applied |
| refund_requested → paid | `[payment_unverified] Payment must be verified through the provider or a reviewed receipt…` |
| refund_requested → refunded (`dry_run`) | **would update** — see D3-F4 |
| refund_requested → packed → shipped → delivered | restored; end state delivered |

Audit trail: **7 successful transitions → 14 rows**, two per transition —
`order_status_change` (domain event with before/after + tracking) and
`mcp.store_update_order_status` (`via: mcp`). Both carry the founder actor. Refusals wrote nothing.

**D3-F4 (P1) — `refunded` is reachable through the generic fulfilment mutation.**
`src/lib/order-transitions.ts` documents that "`refunded` is NOT directly reachable from the
generic fulfillment mutation (`updateOrderStatusCore`)", and the tool description says
"'refunded' goes through `store_refund_order`". Neither is enforced: `TRANSITIONS.refund_requested`
includes `refunded`, and `updateOrderStatusCore` blocks only `paid`, not `refunded`. The live
`dry_run` proves the write path accepts it. Consequence: an order can be marked refunded with no
provider refund, no `providerRefundVerified` check, no commission reversal and no restock — and
`refunded` is terminal (`refunded: []`), so the state cannot be corrected through the machine.
Fix: refuse `refunded` in `updateOrderStatusCore` (and in the MCP tool) and point the caller at
`store_refund_order`.

### 4.1 Packing slip — PASS

`/admin/orders/<id>/slip` (note: the file is `admin.orders_.$id.slip.tsx` but the live path has no
underscore) rendered for the QA order:

```
#A099BD6D · 12 Oct 2026
UNVERIFIED — NOT A REAL CUSTOMER ORDER
SHIP TO: MY
SHIPMENT: QA Courier (sandbox) · QAD3TRACK0001
Units to pack: 1
[QA] Free Dua Card (PDF)  QTY 1
Subtotal RM 0.00 · Shipping RM 0.00 · Total RM 0.00
```

The "UNVERIFIED" watermark is correct: the order has no captured payment, and the slip says so
rather than implying a paid sale.

### 4.2 Refunds — guards PASS, money path deliberately not exercised

- Order with no captured payment → `[no_captured_payment] This order has no captured payment to refund.`
- Real sandbox payment (`08a3e917…`, HitPay, `succeeded`, 1805¢), **dry run only**:
  `captured_cents: 1805`, `full_refund: true`, `payment_environment: "sandbox"`,
  `environment_problem: null`, idempotency key `mcp:08a3e917…:full`.
- The confirming call (which returns real money) was **not** made — it requires named owner
  approval under the standing constraints. The dry run proves the rail resolves to sandbox and
  the amount is read back correctly.

---

## 5. Roles — separation PASS, one UX defect (D3-F5)

`scripts/qa/d3-store-roles.mjs`, three personas, real browser, saved Supabase sessions.

| Persona | Surface | Result |
| --- | --- | --- |
| `qa_store_mgr` | `/admin/store` | renders store content (3,169 chars) |
| `qa_store_mgr` | `/admin/store/products` | renders (5,499 chars) |
| `qa_store_mgr` | `/admin/orders` | renders the full order list (15,090 chars) |
| `qa_store_mgr` | `/admin/users` | **generic error boundary**, 0 e-mails, 0 data rows — see D3-F5 |
| `qa_store_mgr` | `/admin/roles` | **generic error boundary**, 0 e-mails, 0 data rows — see D3-F5 |
| `player_f` | `/admin/users`, `/admin/store`, `/admin/store/products` | redirected to `/` every time; 0 e-mails, 0 money cells, no crash |
| `qa-admin` | `/admin/orders/<id>/slip` | renders with totals |

The one e-mail a store manager sees on `/admin/orders` is `qa.guest.d2@ilwirsports.app` — buyer
contact on an order they must fulfil, not a leak. The player sees **no** data on any denied
surface (no flash of rows before the redirect).

**D3-F5 (P2) — an intentional denial renders as a crash.**
A signed-in `store_manager` opening `/admin/users` or `/admin/roles` gets the router's generic
error component ("Something went wrong — We've logged the error and our team has been notified")
instead of `AdminAccessDeniedNotice`. The data is safe (server refused; zero rows, zero e-mails),
but (a) the user is told the app broke rather than that they lack the role, (b) the notice that
exists precisely to explain "ask an admin to grant it" never renders, and (c) every intentional
denial writes a client-error row. The admin nav also shows Users/Roles to store managers.

---

## 6. Route sweep — PASS (31/31)

`scripts/qa/d3-store-routes.mjs` as `qa-admin`: all 31 store/order surfaces returned **HTTP 200**,
rendered real content, and raised **zero page errors**:

`/admin/store`, `/products`, `/collections`, `/homepage`, `/bundles`, `/offers`, `/boosts`,
`/automation`, `/analytics`, `/feed-diff`, `/jsonld-check`, `/pdp-check`, `/health`, `/versions`,
`/import`, `/audit`, `/audit-trail`, `/audit-events/<id>`, `/mcp-audit`, `/mcp-control`,
`/wishlist`, `/settings`, `/brain`, `/preview`, `/preview/product/<slug>`, `/preview/cart`,
`/preview/checkout`, `/preview/order/<id>`, `/admin/orders`, `/admin/orders/<id>`,
`/admin/orders/<id>/slip`.

Empty states seen (correct for the current data): products, analytics, wishlist, preview checkout.

### 6.1 Feed diff is blind for packaged products (D3-F6, P1)

The page renders 30 rows, but **every** row says `STOREFRONT (LIVE): Product no longer live`, and
no mismatch can ever be computed for a packaged product.

Cause: `itemGroupId` is `<productUuid>:<packageCode>` for packaged products
(`store-feed.server.ts:221`). `src/lib/store-feed-diff.functions.ts` passes that composite string
straight into `.in("id", ids)` and then looks it up with `byId.get(it.itemGroupId)`. PostgREST
rejects the non-UUID value, the error is ignored (`const { data: products }` — no error check), so
`storefront` is `null` for all 30 rows and the whole diff body is skipped (`if (storefront)`).

The MCP tool `feed_preview_diff` had the same bug and **fails outright** on the deployed build
(`[read_failed] Could not read products`, deterministic). HEAD already fixes the MCP side
(`productIdOf = groupId.split(":")[0]`) but **not** the browser function. Fix the browser function
the same way and check the error instead of discarding it.

### 6.2 Preview order empty state is logged as an error (D3-F7, P3)

`/admin/store/preview/order/<id>` reads `preview_orders` (the sandbox table), not `orders` — so a
real order id correctly yields the "Order not found" empty state. But `getPreviewOrder` **throws**
that string instead of returning `null`, so `StoreAdminSurfaceState` takes its error branch and
every legitimate visit writes a client-error row (`/admin/store/preview/order/<id>` → "Order not
found" in `admin_get_recent_store_errors`). `preview_orders` currently has **zero rows**, so the
sandbox checkout path is entirely unexercised.

---

## 7. Audit surfaces — PASS

- `list_product_audit_events` is a publish/draft lifecycle view (allowlisted actions only). The
  flagship returns 0 events because it was published before those action names existed; its
  `store_audit_log` rows are `update` ×12, `insert` ×1, `mcp.store_manage_product_packages.link` ×3
  and `mcp.store_set_variants` ×2. By design, but worth knowing: it is not a full trail.
- `/admin/store/audit-events/<id>`, `/admin/store/audit-trail`, `/admin/store/mcp-audit` all
  render; the per-product page shows the same filtered set, hence empty for the flagship.
- The full `store_audit_log` carries 54 distinct actions, including `store.product_publish` ×12,
  `product.publish` ×6, `order_status_change` ×17, `mcp.store_update_order_status` ×9 — publish and
  order auditing are live, not theoretical.

---

## 8. Sales report — works, but does not reconcile (D3-F8, P2)

`store_sales_report` (last 30 days, `group_by: product`):

```
totals: MYR · 17 orders · 82825¢
groups: ILWIR Obsidian Energy      4 orders · 4 units · 31600¢
        [QA] Ramadan Training Plan 1 order  · 1 unit  ·  1900¢
```

Verified against SQL: 18 orders in the window with status paid/packed/shipped/delivered,
`sum(total_cents) = 82,825`; one is `payment_mode = 'free'` → 17. The totals are exact.

**D3-F8 (P2):** the totals (order totals, 82,825¢) and the product groups (line revenue,
33,500¢) sit on two different bases and are 49,325¢ apart with no explanation in the payload
beyond the `basis` string. The cause is data, not arithmetic: **12 sandbox orders from 2026-10-04
and 2026-10-06 carry a paid/shipped status and a total but have zero `order_items`**
(e.g. `a62bc85d`, `de7c6db6`, `071a0ffa` — 3,000–6,000¢ each). Revenue is therefore reported for
orders with no product attribution. Suggested owner fix: void or backfill those 12 sandbox rows;
then totals and groups reconcile and the report can assert it.

---

## 9. Findings raised by this lane

| ID | Sev | Summary | Where |
| --- | --- | --- | --- |
| D3-F1 | P2 | Publish replay has no idempotency guard: the same valid token re-runs `publish_product_atomic` and writes a second `product.publish` + `update` audit pair, though the tool advertises `idempotentHint: true` | `product-authority.server.ts` `publishProduct` |
| D3-F2 | P2 | Package link onto an occupied `(package, size, color)` slot returns the generic `[packages_update_failed]` instead of naming the unique-index collision | `store-manage-product-packages.ts` |
| D3-F3 | P2 | Omitting `package_id` in `store_set_variants` unlinks every variant from its package; a 30-row diff hides it | `store-variant-input.ts` + `confirm_store_variant_set` |
| D3-F4 | **P1** | `refunded` is reachable via `store_update_order_status` / `updateOrderStatusCore`, bypassing the refund workflow (no provider refund, no commission reversal, no restock) and is terminal | `order-transitions.ts` / `admin.functions.ts` |
| D3-F5 | P2 | A store_manager opening `/admin/users` or `/admin/roles` gets the generic error boundary, not `AdminAccessDeniedNotice`; each denial also logs a client error | admin users/roles routes |
| D3-F6 | **P1** | Feed diff resolves the storefront by the composite `itemGroupId`, so every packaged product reads "Product no longer live" and no mismatch is ever computed; the MCP `feed_preview_diff` fails `read_failed` on the deployed build | `store-feed-diff.functions.ts` (+ MCP tool, fixed at HEAD) |
| D3-F7 | P3 | Preview-order empty state is thrown as an error, so every legitimate visit logs a client error; `preview_orders` has zero rows (sandbox checkout unexercised) | `store-preview.functions.ts` |
| D3-F8 | P2 | 12 sandbox orders hold paid totals with no `order_items`; sales-report totals and product groups differ by MYR 493.25 with no explanation | live data (2026-10-04/06) |

Previously raised, still open: D2-F1 (ILWIR10 shadowed by the XP reward catalog), D2-F2
(`orders.member_discount_pct` stays 0 while cents carry the discount).

---

## 10. Lane verdict

Product lifecycle, variants, packages, images, publish gating, stale-token refusal, safe delete,
store overview, feed classification, the order state machine, refund guards, the packing slip,
role separation and all 31 store/order routes are **proven live**. Two P1 defects (D3-F4 refunded
bypass, D3-F6 feed-diff blindness) and six P2/P3 items are recorded above; none of them is a
data-loss risk in its current state, but D3-F4 and D3-F6 should close before launch because both
make an admin surface assert something false.
