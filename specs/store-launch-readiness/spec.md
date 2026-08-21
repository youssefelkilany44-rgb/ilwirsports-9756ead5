# Spec: Store Launch Readiness ("Green Light")

**Status:** in-main (draft v1) · **Owner-gated to go live:** yes (Publish + migrations)
**Created:** 2026-08-21 · **Constitution:** v1.0.0 (all 7 principles binding here)

## Why this spec exists

The owner asked one question repeatedly: *"When do I get the green light that the store is
feature-proof and ready?"* A green light cannot be a feeling — it must be a checklist where every
store surface has (a) a defined acceptance criterion, (b) a guard test that proves it, and (c) an
honest status naming **in-main** vs **live-for-customers** (Constitution Principle I).

This spec is that checklist. "GREEN" means: acceptance met, guard test green, and either already
live or blocked only on an owner-gated action (Principle VI) that is explicitly listed.

## Definition of Green Light (exit criteria)

The store is GREEN when **all P0 rows** below are `PASS (in-main)` or `PASS (live)`, the full unit
suite is green (`npx vitest run --project unit`), `tsc --noEmit` is clean, and at least one **live**
guest render has been verified against production (Principle IV). Member/Admin live E2E is GREEN
either via CI QA creds or is explicitly deferred to the owner (agent must not enter credentials).

## Readiness Matrix

Legend: **P0** = blocks launch · **P1** = launch-desirable · Status = PASS / GAP / OWNER-GATED.

| # | Surface | Acceptance criterion | Guard | Priority | Status |
|---|---------|----------------------|-------|----------|--------|
| 1 | Catalog / grid | Products list renders; quick-add adds default variant straight to cart | live guest TestSprite; `listProducts` projection | P0 | PASS (in-main) — guest live test passed 2026-08-21 |
| 2 | PDP | Kit/size chooser only on PDP; JSON-LD Product present | live probe `/product/<slug>` | P0 | PASS (live) — 2026-08-21 prod probe: Product+Brand+AggregateOffer+BreadcrumbList+FAQPage JSON-LD, canonical + og:*, keyword-rich title |
| 3 | Cart | Badge count ≠ line-items key collision fixed; member savings display = total | `cart` query-key tests; `memberSavingsForCart` (7 tests) | P0 | PASS (in-main) |
| 4 | Pricing | Single formula: `orders_recompute_totals()` == `computeStoreOrderTotals()` | `store-order-totals.test.ts` | P0 | PASS (in-main) |
| 5 | Promo codes | percent redeem live; amount/free-ship engine + admin CRUD | `amount_freeship_promo` (22 tests) | P0 | PASS in-main; migration `20260818160000` OWNER-GATED |
| 6 | Member discount | Plus/Pro/Elite checkout discount enforced server-side | member-discount tests | P0 | PASS (live) — migration applied+verified 2026-08-16 |
| 7 | Checkout totals | DB-trigger authoritative; no inline math | trigger + mirror | P0 | PASS (in-main) |
| 8 | Customer orders | Order receipt + status visible to buyer | order-receipt template | P0 | PASS (in-main) |
| 9 | Admin orders | Needs-action summary, revenue, empty state, detail page, notes, cancel | `admin-order-management` spec (18 tests) | P0 | PASS in-main; migration `20260820000000` OWNER-GATED |
| 10 | Admin sale alert | On every paid order admin gets **push AND email** immediately, deduped | `notify-admins-on-sale.test.ts` (7 tests) | P0 | PASS (in-main) |
| 11 | FCM registration | Register self-heals; no "registered→no device" flap; reason codes | fcm tests (32) | P0 | PASS (in-main) — fix `5d7a55c` |
| 12 | Email fallback | Users with 0 fcm_tokens get email for events w/ template | notify.server tests | P0 | PASS (in-main) |
| 13 | Tier perks | Advertised perks are enforced or delisted (no phantom perks) | tier-enforcement audit; `store-order-totals.test.ts` (elite/pro shipping) | P1 | PASS (in-main) — re-audited live 2026-08-21: 0 phantoms; 23 built+gated, 15 unbuilt "Coming soon"-chipped, 2 cosmetic; free-ship coupling test-locked. 15 unbuilt = roadmap builds, not an integrity gap |
| 14 | SEO | Sitemaps, JSON-LD, article engine; GSC submitted | live prod probe | P1 | PASS (live) infra — 2026-08-21: robots walls admin/checkout, 7 fresh sitemaps (application/xml on GET, lastmod today), rich SSR JSON-LD+canonical+OG. GAP = operational only: GSC submit + article-engine runs (owner/web tools) |
| 15 | Importer | One-link product import (AliExpress/Shopee) | `product-import.functions.ts` | P1 | PASS in-main (shipped); rebrand `#21` partial |
| 16 | Perf | LCP < 2.5s, CLS < 0.1 on store routes | lighthouse; `img-webp-sibling.test.ts` | P1 | PROGRESS (in-main) — live-measured /store 6.36MB (5.09MB images!); shipped webp-sibling for static /store PNGs + dropped 2.5MB splash icon (`ec989bb`) → est. ~2.0MB. TTFB 4.2s was cold-start. Remaining: main.js 875KB (i18n split lever). Re-measure after Publish |

## Live guest verification (2026-08-21, prod, no login)

Guest buyer-path routes all render with **no auth-guard bounce to /login** (disproves the historical
AdSense-rejection risk on store routes): `/store` ✓, `/product/ilwir-obsidian-energy` ✓ (rich PDP: 3
packages, XS–6XL, MYR 79/119/149, Founding-30, JSON-LD), `/cart` ✓ (empty-bag state), `/checkout` ✓
(empty-cart state). Add-to-cart→populated-checkout intentionally not exercised on prod to avoid
creating draft-order data; covered by the passing guest TestSprite (store loads + products render).

## P0 verdict (this iteration)

**All P0 code rows are PASS (in-main).** Two P0 rows are **live** (member discount, pricing formula
via applied migration). The remaining P0 "live" gap is a single **owner Publish** plus applying two
migrations (`20260818160000` promo, `20260820000000` admin orders). No P0 code defect is open.

## Owner-gated actions to flip in-main → live (the only thing between here and full green)

1. **Publish the app** (Lovable republish) — makes rows 1,2,3,9,10,11,12 live.
2. **Apply migration `20260818160000`** (amount/free-ship promo) — makes row 5 fully live.
3. **Apply migration `20260820000000`** (admin order mgmt: `refund_requested`, `order_notes`) — row 9.
4. **(P1) HitPay live keys** — real purchase → real admin push+email E2E (row 10 live proof).
5. **(P1) QA login creds in CI** — unblocks Member/Admin/Elite TestSprite lanes the agent must not log into.

## Non-goals

Marketing content generation (handled by the marketing loop), and any action in Principle VI's
owner-gated list. This spec reports status; it does not perform launch.

## Next SpecKit steps

clarify → plan → tasks → analyze → converge, focused on closing P1 rows 13/14/16 and collecting the
two pending live TestSprite results, since P0 is already code-complete.

**Roadmap spun out:** the 15 "Coming soon" perks' highest-leverage build (5 perks via one system) is
now specced at `specs/tier-ranker/` (spec+plan+tasks) with Phase 1 (pure tested boost helper) shipped
`cd3befa`; Phases 2-4 are owner/founder-gated (migration + wiring + 3 small decisions).
