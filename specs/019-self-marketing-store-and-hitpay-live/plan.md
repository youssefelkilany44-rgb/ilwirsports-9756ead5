# Implementation Plan: Spec 019 — Self-marketing Store via MCP + HitPay live readiness

**Branch**: `fix/017-launch-blockers` (base `c421d1d1d` + Spec 018 finish commit) | **Date**: 2026-10-09 | **Spec**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

## Summary
The work has five strands:
1. Make the MCP product contract complete for every `product_kind` × `billing_model`.
2. Collapse publishing onto the single authority (`publishProduct` / `unpublishProduct` in `src/lib/store/product-authority.server.ts`).
3. Hang a deterministic "publish side-effects" pipeline off that authority (SEO fill → article publish → launch announcement), with an exact inverse on unpublish.
4. Fix the broken marketing wiring.
5. Bind every HitPay surface to the mode it was created in, before the owner flips live.

## Technical Context
- **Stack**: TypeScript strict, React 19, TanStack Start SSR on Cloudflare Workers; Supabase (Postgres, RLS, PostgREST, pg_cron, pg_net); `@lovable.dev/mcp-js`; zod.
- **Tests**: Vitest + happy-dom (`node node_modules/vitest/vitest.mjs run`); tsc (`node node_modules/typescript/bin/tsc --noEmit -p .`). Live verification happens in Phase D v5.
- **Schema truth**: `src/integrations/supabase/types.ts`. Live facts are in research.md.
- **Constraints**:
  - Workers runtime: no Node fs, and AI calls are optional rather than on the publish path.
  - Never invent product claims.
  - HitPay stays sandbox until the owner flips it.
  - Migrations are forward-only and idempotent.
  - Do not touch the preview-auth guard.

## Constitution Check
| Gate | Plan |
|---|---|
| Never invent data | SEO and article generators are deterministic templates over product fields; no AI on the publish path; no reviews/ratings emitted |
| Single source of truth | One publish authority; `articles.product_id` replaces the ILIKE link; the mode is stored on the record |
| Money fail-closed | Mode-bound HitPay calls; cancel-404 counts as success only when the modes match; expiry on every payment request |
| Least privilege | Article MCP tools are staff-only and audited; migration grants nothing to anon |
| Idempotent side effects | Launch dedupe key `store_launch:<id>`; article upsert on `product_id`; SEO fills only empty fields |
| 7 locales / 375px / a11y | New template + strings in all 7 locales |

## Architecture

### A. Product contract (FR-019-01, 03)
- Shared zod contract `ProductCreateInput` in a new `src/lib/store/product-contract.ts`. It is a discriminated union on `product_kind`:
  - `physical`: variants with stock, weight/shipping optional
  - `digital_download`: asset reference via `store_attach_digital_asset`
  - `external_link`: `external_url` required, https only
  - `power_up`: `multiplier` 1.1–5, `duration_hours` 1–720
- `billing_model` is `free` | `one_time`. `subscription` is rejected with a clear message. Free means price 0 and no compare-at.
- Both MCP create tools parse with it and pass the full object to `createProductDraft`.
- Free power_up fix: the `claim_free_product` path must call the same activation the paid path uses. A trigger cannot work here — the claim inserts the order already `paid` before it inserts any `order_items`, so an `AFTER INSERT` trigger on `orders` would fire with no items to activate. The fix is an explicit `PERFORM public.activate_xp_boosts_for_order(_order_id)` added to a `CREATE OR REPLACE` of `claim_free_product` (migration `20261009200100`), next to the existing `grant_product_entitlements_for_order` call. A guest (`_uid IS NULL`) power-up claim is refused with `POWER_UP_REQUIRES_ACCOUNT`.

### B. Single publish authority (FR-019-02)
- Unregister `publishProductWithConfirmationTool` (`src/lib/mcp/index.ts:26,169`) and keep the file deleted. Update the pinned tool-count tests (103→102 plus the new article tools).
- The scheduled publisher no longer flips products in SQL. `process_scheduled_store_publishes` (migration `20261009200200`) has its `products` branch REMOVED — it only keeps the `store_collections` and `store_homepage_sections` branches — and a pg_cron job `ilwir-publish-due-products` (every 5 min) calls the new cron-gated route `/api/public/hooks/publish-due-products`, which runs `publishScheduledProduct` per due row. That path applies the same readiness gate, the same `publish_product_atomic` RPC, and the same publish effects as a manual publish, so a scheduled product can never bypass them. A not-ready product stays `scheduled` with a `store.scheduled_publish_blocked` audit row throttled to once per product per 24h.
- `store_bulk_update_products` (`src/lib/store-order-ops.server.ts:541`) calls the side-effects pipeline after each publish/unpublish.

### C. Publish side-effects pipeline (FR-019-04, 06, 07, 09)
- A new `src/lib/store/publish-effects.server.ts` exports `onProductPublished(productId, ctx)` and `onProductUnpublished(productId, ctx)`. They are called by `publishProduct` / `unpublishProduct` *after* the RPC succeeds and are best-effort: a failure is logged and audited and never rolls back publish.
- Each effect is idempotent and independently retryable.
  1. `fillProductSeo(product)` → `src/lib/store/product-seo.ts`. Pure function returning only the fields that are empty and not in `metadata.seo_locked`:
     - `seo_title` ≤60 chars, `seo_description` ≤155 chars — these are read by the PDP out of `products.metadata`, NOT out of columns (`products` has no `seo_*` columns; see `getProductSeo` in `store-public.functions.ts`), so `metadata` is the write target
     - `seo_keywords` from sport, kind and city
     - `faq` with 3–5 kind-specific Q&As: delivery, sizing or download access, refunds, what's included
     - `pillars` tags (single pillar list: re-export `PRODUCT_ARTICLE_PILLARS` from `product-article.functions.ts:30`; remove the other 3 copies or point them at it)
  2. `upsertProductArticle(product)` → deterministic markdown article (`src/lib/store/product-article-template.ts`):
     - H1, an answer-first intro, a pillar section, FAQ, and a CTA via the existing `ensurePdpCta` (`product-article.functions.ts:170`)
     - Upsert on `articles.product_id`, with `metadata.auto=true` and status `published`
     - Never overwrite an article whose `metadata.auto=false`
  3. `queueLaunchAnnouncement(product)` → only on FIRST publish (`products.metadata.launched_at` unset). Sets `launched_at`, then `notifyUsers` (`src/lib/notify.server.ts:366`) with category store/marketing and `dedupeKey store_launch:<id>`, plus email template `new-arrival`.
- Unpublish sets auto articles to `draft`, and marks queued-but-unsent launch notifications for that product as cancelled. `syncProductArticleVisibility` (ILIKE) becomes a thin wrapper over `product_id` for back-compat, then its callers are removed.

### D. SEO surfaces (FR-019-05, 08)
- `src/lib/store/product-jsonld.ts`: per-kind JSON-LD, used by the PDP route head (`src/routes/_tabs.product.$slug.tsx`) and by the `validate-product-jsonld` tool, so there is one builder.
- The PDP meta fallback comes from `fillProductSeo` output rather than the hard-coded apparel string at :21-28.
- New dynamic route `src/routes/llms[.]txt.ts` (or the repo's existing text-route convention) replaces `public/llms.txt`.

### E. Marketing fixes (FR-019-10, 11, 12)
- `admin-send-promo-campaign.ts:55`: drop `campaign_type` and map to the real `push_campaigns` columns: `audience, body, category, deep_link_target, image_url, scheduled_at, status, title, url, created_by, is_test`.
- Cart-abandonment cron: a migration that idempotently `cron.unschedule`s it if present, then reschedules it with the repo's existing secret-loading pattern. Copy the closest existing cron migration exactly.
- Article MCP tools: four new files under `src/lib/mcp/tools/store-*-article*.ts`, staff guard `requireStaff` (`_staff.ts`), audited via `store_audit_log`.

### F. HitPay mode binding (FR-019-13..16)
- Migration: nullable `payment_mode text check (payment_mode in ('sandbox','live'))` on `membership_billing_intents`, `memberships`, `club_memberships`. Backfill to `'sandbox'` (live has never been enabled).
- `membership-billing.functions.ts` (:85, 204, 491-522, 1019-1027) and `club-fees.functions.ts` (:216, 346-349):
  - stamp the mode on create
  - read the stored mode for verify and cancel via `assertHitpayReady(record.payment_mode)`
  - treat cancel-404 as success only when `record.payment_mode === resolveHitpayMode()`
- Webhook membership and club branches (`src/routes/api.public.webhooks.hitpay.ts` ~767-1142, 1170-1426): compare `deliveryModeFromSalt(verifiedWith)` with the record mode, using the same hold-for-reconciliation pattern as the store branch (:1602-1621).
- Entry and Flex: put `payment_mode` in the INSERT (`entry-checkout.server.ts:93`, `flex-leagues.functions.ts:631`), and add `expiry_date` to entry, Flex and club-fee payment requests.
- Health: `getHitpayBootStatus` in `hitpay-mode.ts:320-333` gains `sandbox` and `live` blocks with booleans per variable name, plus `sharedVarsPresent`. Render it in `src/routes/admin.payments-health.tsx`. `store-admin.functions.ts:962-970` accepts live.
- `HITPAY_DEBUG` redacts bodies (`membership-billing.functions.ts:515-535`).

## Migrations (one file each, forward-only, idempotent)
1. `20261009200000_s019_articles_product_id.sql`: column + FK + unique partial index + backfill from the ILIKE match.
2. `20261009200100_s019_power_up_free_claim.sql`: trigger `AFTER INSERT OR UPDATE OF status`, idempotent.
3. `20261009200200_s019_scheduled_publish_atomic.sql`: `process_scheduled_store_publishes` → `publish_product_atomic`.
4. `20261009200300_s019_cart_abandon_cron.sql`.
5. `20261009200400_s019_payment_mode_memberships.sql`.

Each one: `lock_timeout` ≤8s, guarded with `IF NOT EXISTS` / `to_regclass`, no grants to anon, and a re-run is a no-op.

## Risks
| Risk | Mitigation |
|---|---|
| Publish side effect fails and blocks publish | Effects run after the RPC, best-effort, audited, retryable via an MCP `store_rerun_publish_effects` |
| Generator overwrites owner copy | Fill only empty fields; `seo_locked`; article auto=false never touched |
| Launch spam | First-publish only, dedupe key, 1/24h per user, quiet hours |
| Mode backfill wrong | Live has never been on, so all rows are sandbox (verified: 0 tiers with plan ids; mode=sandbox) |
| Tool-count pin tests break | Update the pinned counts in the same task |

## Lanes (disjoint files)
- **P1 Product contract + publish authority**: product-contract.ts, MCP create tools, mcp/index.ts registration, product-authority.server.ts, store-order-ops bulk, migrations 2 and 3.
- **P2 SEO + articles + launch**: product-seo.ts, product-article-template.ts, publish-effects.server.ts, product-jsonld.ts, PDP head, llms route, article MCP tools, new-arrival template, migration 1.
- **P3 Marketing wiring**: admin-send-promo-campaign.ts, migration 4.
- **P4 HitPay mode binding**: membership-billing, club-fees, entry-checkout, flex-leagues (INSERT only), webhook membership/club branches, hitpay-mode.ts health, admin.payments-health.tsx, store-admin readiness, migration 5.

There is one cross-lane seam: P2's `onProductPublished` is called from P1's `publishProduct`. P1 calls it by dynamic import with a guard, so P1 can merge first and P2 can land next.
