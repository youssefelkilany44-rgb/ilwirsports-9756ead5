# Plan 013 — Store Platform Expansion

**Date:** 2026-09-16 · **Spec:** [`spec.md`](spec.md) · **Tasks:** [`tasks.md`](tasks.md)
**Data model:** [`data-model.md`](data-model.md)
**Nature:** additive brownfield extension of a live store that has taken real money
(9 paid orders, MYR 4,615.05 gross). Inspect the owning boundary first; smallest
evidence-backed change; never invent a duplicate system.

---

## 1. Technical context

- **Stack (from `package.json` on `e7a3a1d60`):** TanStack Start `1.163.3`
  (`@tanstack/react-router` + `react-start` + `router-plugin` + `zod-adapter`),
  React 19.2, `@tanstack/react-query` 5.101, Vite 7.3, Tailwind 4.2, Nitro 3 beta,
  `@supabase/supabase-js` 2.106, `firebase` 12.16, Capacitor 8.3, Cloudflare Vite plugin,
  `vite-plugin-pwa`. **This is not a plain Vite SPA** — server functions and SSR are real.
- **Routing:** flat file-based routes in `src/routes/*.tsx` with `routeTree.gen.ts`.
  Store surfaces: `_tabs.store.tsx`, `_tabs.product.$slug.tsx`,
  `_tabs.product.$slug.reviews.tsx`, `cart.tsx`, `checkout.tsx`, `checkout.guest.tsx`,
  `checkout.success.tsx`, `orders.tsx`, `wishlist.manage.tsx`.
- **Existing admin store surfaces (20+ routes — inventory before building):**
  `admin.store.tsx`, `.products.tsx` + `admin.store.products/` dir, `.preview.*`
  (index, cart, checkout, `product.$slug`, `order.$id`), `.collections`, `.offers` +
  `admin.store.offers/` dir, `.boosts`, `.homepage`, `.settings`, `.versions`,
  `.import`, `.audit`, `.audit-trail`, `.audit-events.$productId`, `.health`,
  `.pdp-check`, `.jsonld-check`, `.feed-diff`, `.analytics`, `.automation`, `.brain`,
  `.mcp-audit`, `.mcp-control`, `.wishlist`. Plus `admin.orders.tsx`,
  `admin.orders.$id.tsx`, `admin.orders_.$id.slip.tsx`, `admin.shipping.tsx`,
  `admin.payments.tsx`, `admin.payments-health.tsx`, `admin.webhook-logs.tsx`.
- **Store components:** `src/components/store/` — `ProductDetail.tsx` **110293 bytes**,
  `Storefront.tsx` 46447, `Checkout.tsx` 59676, `Cart.tsx` 28452, `ProductVideo.tsx` 8917,
  `ProductSpinViewer.tsx` 3687, `QuickAddSheet.tsx`, `CommerceQuoteSummary.tsx`,
  `useStorefrontData.ts`, `useAddToCartFlow.ts`, `types.ts`.
- **Payment endpoint:** `src/routes/api.public.webhooks.hitpay.ts` — the durable payment
  truth boundary. **Do not touch it without an explicit owner mandate plus named proof**
  (converge 2026-09-17: the pending-only paid CAS wiring `639feb1e` is the single
  recorded exception; verification logic itself is unmodified).
- **Feed endpoints:** `api.public.store-feed.google[.]xml.ts`,
  `.meta[.]csv.ts`, `.tiktok[.]csv.ts` — 33 variants currently included, 0 skipped.
- **Sitemap:** `sitemap-products[.]xml.ts` — must stay consistent with new visibility.
- **Existing QA hooks:** `npm run qa:commerce:precheck`, `npm run verify:public-catalogue`,
  `npm run audit:rls-mapping`, `npm run e2e:store-personas` (env `./.qa/store-personas.env`),
  `npm run test:rls-regression`. Reuse these; do not create parallel scripts.
- **Package-manager hazard:** `bun.lock`, `package-lock.json` and a `pnpm.overrides`
  block all coexist. Pick the manager the repo scripts already assume and do not
  regenerate a second lockfile in a planning or implementation commit.
- **Known environment hazard (amended 2026-09-17):** release evidence once recorded that
  **Playwright cannot launch** on the owner's machine and measurements were taken by
  driving system Chrome over CDP. In the implementation worktree Playwright launches and
  runs real passes (chromium-1243, e.g. the 35-cell store overflow/a11y sweep of
  2026-09-17). The owner-machine caveat stands historically: browser tasks must accept
  CDP-labelled evidence and must not report CDP output as a Playwright pass.

## 2. Constitution check

| Principle | Compliance |
|---|---|
| I Git ≠ Live | Every task names its evidence class. Publishing stays OG-104/OG-106. A merged planning branch is not a deployed feature. |
| II One pricing formula | No new pricing path. Free-claim sets price authority server-side but still resolves through the single quote authority; it does not compute its own totals. |
| III RLS + column grants are the boundary | New tables ship with RLS enabled and explicit policies. No existing grant widened. Digital-asset storage must not be made public. |
| IV Six independent claims | Source / deployed / database / browser / payment / notification kept separate. SC-104 requires the webhook claim specifically. |
| V Fail closed, no fabrication | FR-160; no unbuilt capability advertised; FR-144 forbids fabricated orders; SC-110 trust sweep. |
| VI Owner-gated actions named | OG-101–OG-107 in spec §9. No agent applies SQL, configures buckets, or publishes. |
| Worship free and private | Deen surfaces are untouched by this spec. No store or ad surface may be introduced into them. |
| Mobile-first accessible | FR-111–FR-115 + SC-102 at six widths, RTL, dark, reduced motion, ≥44px targets. |
| No force-push | Planning artifacts on a dedicated branch; merges only. |
| Honest reporting | T199 final report with mandatory NOT DONE. |

No violations requiring justification.

## 3. Research decisions (Phase 0, resolved)

1. **Kind vs capabilities.** Resolved as spec D-1/D-2: keep `product_kind` as the primary
   discriminator, add a fulfilment capability set derived from it with an explicit
   override. Rejected alternative: replace `product_kind` with pure flags — that migrates
   live commerce data for no user-visible gain.
2. **Where new kinds live.** `product_kind` is a live column with exactly two observed
   values. Whether it is a Postgres enum, a text column, or a text column with a CHECK
   constraint is **UNVERIFIED** and decides whether adding a value is `ALTER TYPE ... ADD
   VALUE` (not transaction-safe in older PG, and irreversible) or a constraint change.
   **T101 must determine this before T103 authors anything.** This is the single highest
   migration risk in the spec.
3. **Media storage.** Whether an ordered media table already exists is UNVERIFIED
   (`search_code` degraded, `admin_list_tables` broken). **T100 resolves it first.**
   If one exists, extend it. If not, add one — never encode an ordered gallery into
   `metadata` JSON, because ordering, alt text and variant linkage all need to be
   queryable for feeds and JSON-LD.
4. **Digital fulfilment mechanism.** Supabase Storage signed URLs are the architecture's
   native time-limited access primitive. Decision: private bucket + server-function
   endpoint that verifies entitlement then mints a short-lived signed URL. Rejected:
   public bucket with an obscure path (violates FR-130); rejected: streaming bytes through
   the server function (needless egress, breaks resumable downloads).
5. **Free-claim rail.** Decision: a distinct server function that creates the order/claim
   and entitlement directly, with an idempotency key, and **never** constructs a payment
   intent. Rejected: MYR 0 through HitPay (forbidden by FR-150); rejected: client-side
   "free" flag (violates FR-151).
6. **External link.** Decision: store the destination on the product, reveal through the
   same entitlement check as digital when payment is required, and render with
   `rel="noopener noreferrer"`. Rejected: server-side redirect endpoint in v1 — adds an
   open-redirect surface for no user benefit; may be revisited if click analytics demand it.
7. **Admin surface strategy.** Decision: extend `admin.store.products` and the existing
   preview/diagnose/publish tooling. Rejected: a new parallel admin area — with 20+
   existing store admin routes, a second one is a duplicate-ownership defect.
8. **`service` kind.** Deferred (spec D-3). No use case in evidence.

## 4. Architecture boundaries to preserve

**Untouchable (change = defect):**
- `calculateCommerceQuote()` and the quote-snapshot path.
- The HitPay webhook route, its signature verification, and the order state machine.
- `restock_order_items` and its service-role-only privilege.
- Existing RLS policies and column grants on `products`, `orders`, and order items.
- The 9 paid orders and all historical order/payment rows.
- Member-pricing resolution (server-side).
- Public catalogue projection semantics for the 4 currently live products.
- The single realtime hub invariant; no new per-card channels.

**Extension points (where this work belongs):**
- `products` table: additive nullable/defaulted columns only.
- New tables for media, digital assets, entitlements and claims, each RLS-enabled.
- Fulfilment executed **after** the order reaches paid, triggered from the same durable
  truth the existing state machine already commits — not from the client.
- Catalogue/feed/JSON-LD projections: add explicit per-kind handling with stated skip
  reasons.
- `admin.store.products` form + the existing diagnose/preview/publish confirmation chain.

## 5. Execution strategy — phases map to `tasks.md`

| Phase | Tasks | Content | Exit |
|---|---|---|---|
| 0 Discovery | T100–T105 | resolve every UNVERIFIED: media table, `product_kind` storage shape, existing admin capability inventory, slug policy, storage buckets, feed skip semantics | zero UNVERIFIED items remain; migration shape decided on evidence |
| 1 Capability model | T110–T113 | owner-gated migration package for kinds + capabilities; derived-capability resolver; catalogue/feed/JSON-LD per-kind handling; backward-compat regression | SC-108 green; OG-101 package ready for owner |
| 2 PDP media | T120–T125 | media data model, admin media manager, gallery component extraction, interaction matrix, variant sync, CLS proof | SC-102 |
| 3 Merchant admin | T130–T136 | conditional form by capability, lifecycle actions, readiness gate, audit, preview parity | SC-101, SC-103, SC-109 |
| 4 Fulfilment rails | T140–T152 | digital download (asset, entitlement, authorized endpoint, limits, resend), external link, free claim | SC-104, SC-105, SC-106, SC-107 |
| 5 Verification | T160–T163 | six-width browser matrix, trust sweep, security/negative suite, analytics | SC-102, SC-110 |
| 6 Report | T199 | honest completion report | all claims carry an evidence class |

**Strict ordering:** Phase 0 is first and blocking — no migration may be authored before
T101 returns. Phase 1 precedes Phases 2–4. Phase 5 is last before the report.
Within Phases 2–4, `[P]` tasks may interleave where file ownership is disjoint.

After each bounded group: focused tests → `npm run typecheck` → `git diff --check` →
commit. Then an explicit spec ↔ plan ↔ tasks ↔ code reconciliation (the `/speckit.converge`
semantics), since the slash command may be unavailable.

## 6. Risk register

| Risk | Severity | Mitigation |
|---|---|---|
| `product_kind` is a PG enum → adding values is irreversible and not fully transactional | **High** | T101 determines the shape before anything is authored; if enum, the owner migration adds values in a dedicated standalone step with its own postcheck and a documented no-rollback note |
| A media table already exists and gets duplicated | High | T100 is blocking; duplication is an explicit failure condition |
| Digital asset bucket left public to "make downloads work" | **High** | FR-130 + OG-102; a public bucket is a hard fail in the release checklist |
| Free claim double-grants under concurrency | High | idempotency key + unique constraint + a deliberate concurrent-submit test (SC-106) |
| Entitlement created before payment truth | **High** | FR-131; entitlement creation lives only on the paid transition; SC-104 includes a forged-webhook negative |
| New kinds emitted into channel feeds with invented shipping | Medium | FR-123 requires explicit skip with a stated reason; `feed_preview_diff` and `validate_product_jsonld` run before publish |
| Breaking the 4 live products or the 33 feed items | Medium | SC-108 is a gate, not a nicety; every new column nullable/defaulted |
| 110 KB `ProductDetail.tsx` edited broadly | Medium | T122 extracts only the gallery; no unrelated refactor in the same change |
| Slug change breaks live links/feeds | Medium | T104 decides immutable-vs-redirect on evidence before the form allows editing |
| Playwright cannot launch | Medium | accept CDP-labelled evidence; never relabel it as Playwright |
| Two lockfiles / three package managers | Low | do not regenerate lockfiles in this work |

## 7. What this plan deliberately does NOT do

No commerce-kernel rewrite. No checkout rebuild. No HitPay change. No pricing path. No
RLS relaxation. No public storage bucket. No live money. No publish. No production SQL
from any agent. No `service` kind. No Shopify integration. No re-plan of Specs 001–012.
No broad refactor of `ProductDetail.tsx`. No second store admin area.
