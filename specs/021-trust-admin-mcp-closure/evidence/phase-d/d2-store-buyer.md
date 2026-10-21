# D2 — Store, buyer side: fixture invisibility (spec 021, Phase D)

Date: 2026-10-20 (started). Live app https://ilwirsports.app. This file grows as the D2 lane
progresses; §1 is the first closed check (§D2 step 1, second half).

## 1. QA fixtures are not reachable by an anon buyer — PASS (with one latent finding)

The requirement (§D2 step 1): "QA fixtures **never** visible (search, sitemap, llms.txt, feed)".
Ten QA-slug products exist in the DB; three are `published` with `catalog_visible = true`, two of
those also `is_active = true` (`qa-free-dua-card`, `qa-ramadan-training-plan` — both
`digital_download`, created 2026-10-04). Every buyer-reachable surface was probed:

| Surface | Method | Result |
| --- | --- | --- |
| Google / Meta / TikTok feeds (`/api/public/store-feed/*`) | curl, grep for `qa-` slugs | HTTP 200, **zero** QA rows |
| `/sitemap.xml` + `/sitemap-products.xml` | curl, grep `product/qa-` | index → 7 child sitemaps; products child lists 4 products, **zero** QA |
| `/llms.txt` | curl, grep | **zero** QA rows |
| `/store` catalogue (rendered, real browser) | `scripts/qa/d2-fixture-visibility.mjs`, anon | curated launch catalogue only (flagship + XP power-ups); **no** QA card, no `[QA]`/`QA TEST` text |
| `/store` search (client-side over the loaded set) | same script, typed `qa` | **no** fixture hits |
| Direct deep links `/product/<slug>` (×3, anon) | same script | all contained — PDP renders **"Piece unavailable — This piece is no longer available or may have moved."**, no title/price/CTA |

Script: `scripts/qa/d2-fixture-visibility.mjs` (committed). Evidence JSON:
`outputs/browser/d2-fixture-visibility-live.json` (6/6 checks pass, no page errors).

### 1.1 Latent finding (owner action, not a buyer-visible defect today)

The containment is **not** at the data layer. Proven live:

- `store_public_products` (the view every public reader uses) has **`catalog_visible = true` and
  `is_active = true` rows for both fixtures** — its WHERE clause
  (`is_active AND status='published' AND archived_at IS NULL AND draft_of IS NULL AND publish_at <= now
  AND (catalog_visible OR power_up)`) admits them, and so does the anon RLS policy `products public read`.
- They are held back only by an **in-app exact-slug stopgap**:
  `PUBLIC_CATALOGUE_EXCLUDED_SLUGS = ["qa-free-dua-card", "qa-ramadan-training-plan"]` in
  `src/lib/store-public-catalogue-eligibility.ts`, applied in `readPublicProductRows` — whose own
  comment says *"Delete once the owner data fix (OD-2) is verified live"* (the D5 service-role read
  found them ACTIVE, HANDOFF 2026-10-16).

**Risk:** any future public reader that forgets the filter — or the guard's removal before the owner
data fix — publishes two QA fixtures (one of which already caused real buyer-facing
`QUOTE_ZERO_TOTAL_USE_FREE_CLAIM` errors per live-status-2026-10-20). **Recommendation to the
owner:** archive/deactivate the two rows (OD-2), then the guard can be deleted. Re-verify after the
fix by re-running this script plus the feed/sitemap greps. Class: **finding, routed to owner /
D3**; no lane test change.

## 2. The live buyable catalogue on 2026-10-20 (the frame for every check below)

Read through the same predicate the public view uses (`store_public_products`:
`is_active AND status='published' AND archived_at IS NULL AND draft_of IS NULL AND
(publish_at IS NULL OR publish_at <= now()) AND (catalog_visible OR product_kind='power_up')`):

| Product | Kind | Price | Variants | Stock | Preorder |
| --- | --- | --- | --- | --- | --- |
| `ilwir-obsidian-energy` | physical | 79.00 (119.00 / 149.00 packages) | 30 (3 packages × 10 sizes) | **0 on every variant** | **true** |
| `ascend-2x-xp-7-days` | power_up | 29.00 | 1 | 1,000,000 | false |
| `momentum-2x-xp-24h` | power_up | 9.00 | 1 | 1,000,000 | false |
| `relentless-3x-xp-30-days` | power_up | 79.00 | 1 | 1,000,000 | false |

Two consequences that shape the lane (both recorded as gaps, not passes):
`ilwir-obsidian-energy.preorder = true`, so its 30 zero-stock variants are **correctly
selectable** (preorder is oversell-semantic and never reservation-gated — `store-availability.ts`),
and there is **no non-preorder physical product live** (every other physical row is
archived/draft/inactive), so the sold-out/`× (stock+1)` path has no live subject.
Every other product kind (digital download, bundle, free claim) is only reachable through
the two QA fixtures, which the slug stopgap contains (§1).

Deployed build: `/version.json` → `556481d63f670ad3a0e5ca932097bc7b80e38281` (branch `master`),
an **ancestor of local HEAD** `3bdae569e`; `git diff` on the store files examined here is empty,
so these findings apply to both the deployed build and this tree.

## 3. Anon PDP — PASS (script `scripts/qa/d2-pdp-anon.mjs`)

| Check | Live result |
| --- | --- |
| Flagship PDP loads, price `MYR 79.00` | PASS (`pdp-success`, title "ILWIR Obsidian Energy — gear") |
| Gallery has real pixels | PASS 3/4 images (the 4th is a lazy thumb that never entered view at measure time — informational) |
| Package switcher reprices 79 → 119 → 149 | PASS (`MYR 79.00` → `MYR 119.00` → `MYR 149.00`) |
| Preorder sizes stay selectable at zero stock | PASS 10/10 enabled (by design, see §2) |
| CTA blocked until the print is configured | PASS (`Choose your printing`, disabled) |
| No low-stock badge at zero stock | PASS (no fake urgency) |
| Power-up PDP shows a price | PASS 29.00 / 9.00 / 79.00 |
| Guest power-up = sign-in prompt state, not an error | PASS `data-sign-in-to-buy="true"` + `pdp-sign-in-note` on all three |
| QA fixture deep links contained | PASS `qa-free-dua-card`, `qa-ramadan-training-plan` → "Piece unavailable" |
| Unknown slug never crashes | PASS `Piece unavailable` |

No page errors. Evidence: `outputs/browser/d2-pdp-anon-live.json`.

## 4. Cart — PASS (script `scripts/qa/d2-cart-member.mjs`, `qa_buyer_free`)

The preorder flagship is an **express add**: the PDP CTA navigates straight to `/cart` with
the line in the bag (a guest goes to `/checkout/guest` instead — see §6).

| Check | Live result |
| --- | --- |
| Line appears with unit price | PASS `The Signal Jersey / M / Black / Emerald / Gold`, `MYR 79.00` |
| ×1 → ×5 | PASS `MYR 395.00`, quantity 5 |
| Survives a full refresh | PASS still ×5 |
| PDP stepper caps at 20 | PASS (`+` disabled at 20) |
| Quantity > 100 | PASS no crash; the bag itself **caps the line at 20**, so the server's 100 cap is unreachable through the UI (source: `commerce-quote.server.ts:107`) |
| Remove → empty state | PASS (`cart-empty-container`) |

Evidence: `outputs/browser/d2-cart-member-qa_buyer_free.json`.

## 5. Checkout by tier — PASS, and the number is the same on every surface

Power-up `ascend` (29.00) driven end to end on four tier accounts, stopping at the HitPay
drop-in. All runs: `payment_mode = sandbox`, status `pending` (nothing flips to paid without
the webhook), quote snapshot `grand_total_cents` == `orders.total_cents`.

| Buyer | Run | Discount that won | Discount | Total (PDP · cart · checkout · order · quote) |
| --- | --- | --- | --- | --- |
| free | 1 | welcome 10 % (`signup_discount_cents 290`) | 2.90 | 26.10 everywhere |
| plus | 1 | welcome 10 % | 2.90 | 26.10 everywhere |
| pro | 1 | welcome 10 % beats member 5 % | 2.90 | 26.10 everywhere |
| pro | 2 | **member 5 %** (`member_discount_cents 145`) | 1.45 | 27.55 everywhere |
| pro | 3 | promo `TSTBOT10` 10 % (promo ≠ member, max wins) | 2.90 | 26.10 everywhere |
| elite | 1 | **member 10 %** (ties welcome 10 %, member wins the tie) | 2.90 | 26.10 everywhere |

The rules match `commerce-quote.ts` (`benefits` = member / welcome / promo → `winner` = max,
ties favour member) and `store-pricing.ts` (`round(fixed × pct)`).

Promo states: valid `TSTBOT10` applies (−2.90); invalid `NOPE-9X9` → **"Code NOPE-9X9 is not
recognised."** (friendly copy, no raw code). Expired / wrong-product / min-quantity codes do
not exist in `discount_codes` today (the table has no product scoping and no min-qty column,
only `min_subtotal_cents`), so those three states are **blocked pending a QA code** — see D3.

### 5.1 Finding D2-F1 (P1) — the admin promo `ILWIR10` cannot be redeemed by anyone below Level 6

`ILWIR10` exists twice: as an **XP reward** (`src/lib/rewards-catalog.ts:11`,
`{ level: 6, code: "ILWIR10", percent: 10, label: "ILWIR+ Welcome" }`) and as an **admin-issued
`discount_codes` row** (`published`, percent 10, unlimited, no minimum — the "Round 16 active
promo code test"). `resolveRewardCode` (`orders.functions.ts:243`) looks the code up in
`REWARDS_CATALOG` **first** and only falls through to `resolveDiscountCode` when the catalog has
no such code — so the DB row is unreachable.

Live proof (signed in as `qa_buyer_pro`, checkout `#reward`):

```
input ILWIR10 → Apply → "Reach Level 6 to unlock ILWIR10."     total unchanged (27.55)
input TSTBOT10 → Apply → applied                                total 27.55 → 26.10
```

Aggravating detail: both checkouts use `ILWIR10` as the **placeholder**
(`checkout.rewardPlaceholder` = "e.g. ILWIR10", `checkout.guest.tsx:677`) — the UI advertises
the one code most shoppers cannot use. Route to the owner: rename one of the two, or give the
catalog entry precedence only when the user actually holds the unlock.

### 5.2 Finding D2-F2 (P2) — `orders.member_discount_pct` is always 0, and three surfaces print it

Every order that carries a real member discount has the percentage column at 0:

| Order | Tier | `member_discount_cents` | `member_discount_pct` |
| --- | --- | --- | --- |
| `5444c6f2…` | pro | 145 | **0** |
| `fa785f93…` | elite | 290 | **0** |

Readers that print the column: admin order drawer
(`src/routes/admin.orders.$id.tsx:519-520` "…% discount applied", `:639`
"Member discount (N%)"), packing slip (`src/routes/admin.orders_.$id.slip.tsx:194`), and the
checkout order block (`src/components/store/Checkout.tsx:1074-1076`). The customer-facing
pay step currently shows the quote-summary label ("Member discount", no percent) with the
correct −MYR amount, so money is right; the admin surfaces would read "Member discount (0%)"
next to a non-zero amount. Fix is to persist the winning percent when the quote is snapshotted.

## 6. Guest checkout — PASS (script `scripts/qa/d2-checkout-guest.mjs`)

| Check | Live result |
| --- | --- |
| Express add lands on `/checkout/guest?variant=…&qty=1&slug=…&draft=…` | PASS |
| Bad postcode (`abc`) | PASS refused with copy, stays on the form, no crash |
| Valid Malaysian address (50490) | PASS accepted |
| Promo `TSTBOT10` | PASS 79.00 − 7.90 + 10.00 delivery = **81.10** |
| Secure payment | PASS HitPay drop-in on `https://sandbox.hit-pay.com/hitpay-iframe.html` — **no live host anywhere** |
| DB row | PASS `guest_email`, `guest_token` present, `guest_expires_at` +30 days, subtotal 7900, shipping 1000, total 8110, quote 8110, `payment_mode sandbox`, `discount_code_id` set |

Boundary: the run stops at the drop-in — no card, no password, nothing typed inside HitPay
(standing law: sandbox only, agents never type cards). The card-entry half is owner-side.

## 7. Digital delivery authorization — PASS (script `scripts/qa/d2-download-auth.mjs`)

`GET /api/store/download/<entitlementId>` against the real free-claim entitlement
`f84c7be2…` (owned by another account):

| Probe | Expected | Live |
| --- | --- | --- |
| anon, real entitlement, no token | 401 | **401 `unauthenticated`** |
| anon, random UUID | no existence signal | **401** (anon always 401 — better than 404) |
| anon, real entitlement, wrong guest token | refused | **404 `not_owner`** |
| signed-in non-owner (qa_buyer_free) | 404, never 403 | **404 `not_owner`**, no signed URL |
| signed-in non-owner, random UUID | 404 | **404** (indistinguishable) |

Every decision against the real entitlement wrote exactly one `product_download_events` row
(`not_owner`, `user_id` null for anon / `aaa9a3a0…` for qa_buyer_free). `/library` empty state
renders honestly ("No downloads yet. Digital purchases appear here after payment.").

Informational: the two 401 `unauthenticated` decisions wrote **no** event row — the module's
header says every decision against an existing entitlement is audited, but identity is checked
before the entitlement read. Not a security gap; a doc/impl nuance for D12.

**Owner-side gap:** the positive download (right file, non-zero bytes, correct name/type,
re-download, 10-minute link expiry, `downloads_used` increment, 429 at the limit) needs the
**owning** account, `e2e_tester_0924@example.com` (order `08a3e917…`, entitlement
`ded8726f…`, one allowed download already in the audit table). Its credentials are not in the
QA set, so this half is recorded as an owner step rather than a pass.

## 8. Abandoned-order sweep and webhook signature — PASS (observed live, no secret used)

**Sweep** (`/api/public/hooks/sweep-pending-orders`, cron-gated, every 10 min): every order
created before the 15-minute cutoff flipped to `abandoned` with `reservation_released = true`
at 06:25/06:30/06:35/06:40 UTC; the promo order also shows `discount_released = true`; later
orders stayed `pending` (window respected). Re-running produced **one** transition per order
(`updated_at` unchanged afterwards) — no double release. `stock_restored` stayed false, which
is correct here (power-up stock is not reserved and the flagship is a preorder).

**Webhook** (`POST /api/public/webhooks/hitpay`):

| Forged request | Result |
| --- | --- |
| JSON body + bogus `hmac` | **401** |
| JSON body + bogus `hitpay-signature` header | **401** |
| empty body `{}` | **401** |
| `GET` | 200 — the SPA shell, no handler, no side effect |

`hitpay_webhook_events` stayed at 61 rows (newest 2026-10-17 00:04) — **zero** rows from the
forged attempts, and no order changed. A valid-signature replay ×3 needs the webhook salt
(owner-only), so replay idempotency is source-verified here and remains an owner step.

## 9. Product feeds — PASS (script `scripts/qa/d2-feeds.mjs`, 90 rows)

| Feed | Status | Type | Time | Rows |
| --- | --- | --- | --- | --- |
| `/api/public/store-feed/google.xml` | 200 | `application/xml` | under 5 s (2.9–3.1 s across runs) | 30 |
| `/api/public/store-feed/meta.csv` | 200 | `text/csv` | under 5 s (1.6–2.9 s) | 30 |
| `/api/public/store-feed/tiktok.csv` | 200 | `text/csv` | under 5 s (1.3–3.3 s) | 30 |

Every one of the 90 rows: price ∈ {79.00, 119.00, 149.00} matching its package, availability
`preorder` (matches `products.preorder = true`), image URL 200, link opens the right PDP
(rendered in a real browser). No QA fixture, no draft/archived, no zero-price, no image-less
row. Nonsense path `/api/public/store-feed/not-a-real-feed.xml` → **404**.

The power-ups are **absent by design** — `store-feed.server.ts:132-140` excludes
non-shippable kinds with an explicit reason ("non-shippable product_kind … excluded from
merchant feed"). Verifying that the admin feeds card *shows* that reason is a D3 check.

## 10. 375 px + Arabic RTL — PASS (script `scripts/qa/d2-mobile-rtl.mjs`)

Five surfaces (`/store`, flagship PDP, `/cart`, `/orders`, `/library`) × two locales
(`en`, `ar` via the real `ilwir_locale` cookie, so SSR and hydration agree):

- no horizontal scroll on any surface (0 px, `dir=rtl lang=ar` confirmed in Arabic);
- no element overflows the viewport once decoration inside `overflow-hidden` stages is excluded;
- every primary CTA is ≥ 44 px tall;
- Arabic prices keep currency-before-amount (`MYR 79.00`, never `79.00 MYR`) —
  screenshot `outputs/browser/d2-rtl-price-pdp-ar.png`;
- a focused checkout input sits fully inside the 375×812 viewport (keyboard proxy);
- no page errors.

## 11. Not closed in D2 (routed, with the reason)

| Item | Why it is not a pass | Route |
| --- | --- | --- |
| Free-claim rail (`QUOTE_ZERO_TOTAL_USE_FREE_CLAIM` never an error) | the only free digital products are the two contained QA fixtures; a claim cannot be started on a live product | owner: publish a non-QA free product, or OD-2 fix then delete the stopgap |
| Digital + free download end to end (right file, re-download, expiry, second-account 403, limit) | needs the owning account's session (§7) | owner credentials |
| Sold-out / `× (stock+1)` refusal | no non-preorder physical product live (§2) | D3: publish a QA physical briefly, then archive |
| Expired / wrong-product / min-quantity promo | no such rows exist in `discount_codes` | D3: create QA codes, then re-run |
| Payment success / failure / cancel / double-click / two tabs / replay ×3 | needs card entry + the webhook salt | owner |
| Emails (confirmation, shipped, refund) and order status transitions paid → shipped → delivered | need a paid order and admin fulfilment | owner + D3 |
| Admin order drawer / packing slip field inventory | admin console lane | D4 |

