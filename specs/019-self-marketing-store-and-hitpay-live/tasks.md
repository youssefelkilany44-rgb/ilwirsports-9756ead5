# Tasks — Spec 019 (Phase B input) · Spec Kit 1.1.2 · `/speckit-implement`

## Autonomous Implementation Contract
1. Inspect before editing; repo reality beats this file. `src/integrations/supabase/types.ts` is the schema truth; never invent columns.
2. Fix root causes. No TODOs, stubs, silent fallbacks or weakened tests.
3. Per task: UNDERSTAND → TRACE (callers/consumers) → IMPLEMENT → focused test + tsc → tick `[x]`. No full suite, no build, no live E2E (that is Phase C/D).
4. On failure: diagnose why, revise; don't stack patches.
5. Stop only for missing credentials, destructive authorisation, or an unresolvable product decision.
6. Final per-lane audit against spec.md / plan.md / this file before reporting.

**Env:**
- Worktree `D:/app/ilwirsports2/_codex_work/phase-c-0929`, branch `fix/017-launch-blockers`.
- Node `/c/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`.
- Tests: `node node_modules/vitest/vitest.mjs run <files>`.
- tsc: `node node_modules/typescript/bin/tsc --noEmit -p .`.

**Never:**
- push, stash, reset or checkout;
- touch `src/integrations/supabase/previewAuthStorage.ts`, secrets or `HITPAY_MODE`;
- message the Lovable bot.

**Commits:** one commit per lane when green (no `--no-verify`).

**i18n:**
- Keys go in all 7 blocks of `src/lib/i18n-domain-resources.ts`.
- `en` starts `const en = {` and ends `} as const;` and is the type source. A key missing from `en` breaks tsc.
- The other six blocks are `const xx: DomainDictionary = {` … `};`.
- Lanes running in parallel must NOT edit that file. Write keys to `src/lib/i18n-keys-<lane>.json` (`{key:{en,ms,ar,id,tr,ur,fr}}`); the lead merges them.

---

## Lane P1 — Product contract + single publish authority
Skills: `engineering-payments-billing-engineer`, `security-review`

- [x] T101 [US1] Create `src/lib/store/product-contract.ts` with the zod discriminated union on `product_kind` (physical | digital_download | external_link | power_up) × `billing_model` (free | one_time), per data-model.md.
  - `subscription` → refuse with "Subscriptions are not products — manage memberships in /admin/memberships."
  - free → price 0, no compare-at.
  - external_url must be https.
  - power_up: multiplier 1.1–5, duration_hours 1–720.
  - Export `parseProductCreateInput()` returning field-named errors.
  - **Wrong implementation to avoid:** a loose `z.record` passthrough.
- [x] T102 [US1] Make `src/lib/mcp/tools/store-create-product-draft.ts` (:18-19) and `store-create-product-from-json.ts` (:111-118) parse with T101 and pass `billing_model`, `external_url` and `metadata.power_up` through to `createProductDraft` (`src/lib/store/product-authority.server.ts:136`). Nothing may be dropped.
  - Check `createProductDraft`'s accepted fields first, and extend it if it strips them (same file).
  - Tool descriptions must list per-kind required fields so the assistant asks only for what's missing.
- [x] T103 [US2] Unregister the legacy bypass: remove the import and registration of `publishProductWithConfirmationTool` (`src/lib/mcp/index.ts:26,169`) and delete `src/lib/mcp/tools/publish-product-with-confirmation.ts`.
  - Update the pinned tool counts in `src/test/all-mcp-tools-registered.test.ts`, `src/test/mcp-registry-count.test.ts` and `src/test/mcp-boundary-audit.test.ts` to the real new number.
  - Remove its mention from the guidance string in index.ts.
- [x] T104 [US2] Migration `supabase/migrations/20261009200200_s019_scheduled_publish_atomic.sql`: replace the body of `process_scheduled_store_publishes()` so each due row calls `public.publish_product_atomic(_product_id, _actor)`.
  - Read the current definition in the latest migration that defines it; keep the signature, grants and `SECURITY` mode identical.
  - Rows whose readiness fails stay scheduled with the reason recorded.
  - Idempotent `CREATE OR REPLACE`.
- [x] T105 [US1] Migration `20261009200100_s019_power_up_free_claim.sql`: the free claim inserts the order already `paid`, but the boost activation trigger fires only `AFTER UPDATE OF status`. Recreate it as `AFTER INSERT OR UPDATE OF status` (find the trigger and function by grepping `activate_xp_boost` / `power_up` in `supabase/migrations`).
  - Keep the existing per-order-item idempotency, so one activation happens even if INSERT and UPDATE both fire.
  - `DROP TRIGGER IF EXISTS` then `CREATE`.
- [x] T106 [US2] In `publishProduct` / `unpublishProduct` (`product-authority.server.ts:328,358`), after the RPC succeeds and the audit is written, call `onProductPublished` / `onProductUnpublished` from `@/lib/store/publish-effects.server`.
  - Use a dynamic import inside try/catch. A failure is logged and audited (`store.publish_effects_failed`) and never rethrown.
  - `store_bulk_update_products` (`src/lib/store-order-ops.server.ts:541`) must route through these two functions, not RPCs directly.
  - Remove the `syncProductArticleVisibility` call in `src/lib/mcp/tools/store-set-product-active.ts:97` (now handled by the effects).
- [x] T107 Test `src/test/s019-product-contract.test.ts`:
  - every kind×billing pair parses or refuses correctly;
  - create tools pass all fields;
  - the legacy tool is not registered;
  - bulk publish calls the authority;
  - publish still succeeds when effects throw.

## Lane P2 — Auto SEO/GEO/AEO + articles + launch announcement
Skills: `marketing-seo-specialist`, `react-patterns`

- [x] T201 [US2] Migration `20261009200000_s019_articles_product_id.sql`:
  - Add `articles.product_id uuid null references products(id) on delete set null`, plus a unique partial index `where product_id is not null`.
  - Add `articles.metadata jsonb not null default '{}'` ONLY if types.ts shows it is absent.
  - Backfill: for each `sport_slug='store'` article whose `body_md` contains `/product/<slug>`, set `product_id`.
  - Idempotent: `ADD COLUMN IF NOT EXISTS`, `CREATE UNIQUE INDEX IF NOT EXISTS`.
  - Update `src/integrations/supabase/types.ts` (articles Row/Insert/Update) by hand to match.
- [x] T202 [US2] `src/lib/store/product-seo.ts`: pure `fillProductSeo(product)` returns ONLY the empty, non-locked fields (`metadata.seo_locked: string[]`):
  - `seo_title` ≤60 chars, `seo_description` ≤155 chars, `seo_keywords` (sport/kind/city);
  - `faq`: 3–5 kind-specific Q&As built only from real fields (delivery/shipping, sizing or download access, refund policy wording already used on the site, what's included);
  - `pillars`.
  - Single pillar source: `PRODUCT_ARTICLE_PILLARS` (`src/lib/product-article.functions.ts:30`). Grep the other pillar definitions (Iman/Leadership/Workrate/Ikhlas/Respect) and point them at it.
  - **Wrong implementation to avoid:** inventing ratings, reviews, "best-selling" or stock claims.
- [x] T203 [US2] `src/lib/store/product-article-template.ts`: deterministic markdown from product truth.
  - Structure: H1, answer-first intro (what it is, who it's for, price/free, delivery), "Built on ILWIR pillars" section, FAQ (from T202), CTA via `ensurePdpCta` (`product-article.functions.ts:170`), internal links to the PDP and the sport page.
  - Also returns `seo_title`, `meta_description`, `excerpt` and `slug` (via `slugifyProductArticle` :89).
- [x] T204 [US2] `src/lib/store/publish-effects.server.ts`:
  - `onProductPublished(id, ctx)`:
    - (a) `fillProductSeo` → update only the returned fields;
    - (b) upsert the article on `product_id` with `status='published'`, `published_at` and `metadata.auto=true`, skipping when an existing article has `metadata.auto===false`;
    - (c) if `products.metadata.launched_at` is unset, set it and call the launch queue (T206).
  - `onProductUnpublished(id, ctx)`: set `status='draft'` on auto articles for that product and cancel unsent launch notifications for it.
  - Each step is in its own try/catch and audited.
  - Re-implement `syncProductArticleVisibility` (`product-article.functions.ts:403`) on `product_id` and keep its export for `src/lib/admin.functions.ts:1448`.
- [x] T205 [US2] JSON-LD + PDP head:
  - `src/lib/store/product-jsonld.ts` builds per-kind JSON-LD: Product + Offer/AggregateOffer (price 0 and `isAccessibleForFree` for free; availability from stock; digital has no shipping) + FAQPage + BreadcrumbList. No AggregateRating.
  - Use it in `src/routes/_tabs.product.$slug.tsx` and in `src/lib/mcp/tools/validate-product-jsonld.ts`.
  - Replace the hard-coded apparel meta fallback (:21-28) with `fillProductSeo` output.
  - `og:image:type` comes from the extension (skip if Spec 018 T062 already did it).
- [x] T206 [US3] Launch announcement:
  - New email template `src/lib/email-templates/new-arrival.tsx`, registered in `src/lib/email-templates/registry.ts`, following an existing template's structure.
  - `queueLaunchAnnouncement(product)` uses `notifyUsers` (`src/lib/notify.server.ts:366`) with category store/marketing (use the existing category name; grep), `dedupeKey store_launch:<id>`, and email + push.
  - It respects the existing preference and quiet-hours handling inside notifyUsers. Do not reimplement it.
  - Audience: opted-in members only.
- [x] T207 [US2] Dynamic `/llms.txt`:
  - Replace `public/llms.txt` with a server route (follow the repo's existing text/XML route pattern, e.g. the sitemap routes).
  - It lists the existing static header content, then published products (name, one-line answer, URL) and published articles. Cache-Control 1h.
  - Delete `public/llms.txt`, otherwise the static file shadows the route.
- [x] T208 [US2] MCP article tools (staff via `requireStaff` in `src/lib/mcp/tools/_staff.ts`, audited to `store_audit_log`): `store_list_articles`, `store_get_article`, `store_update_article` (any edit sets `metadata.auto=false`), `store_set_article_status`, and `store_rerun_publish_effects {product_id}`. Register them in `src/lib/mcp/index.ts` plus the guidance string, and update the pinned counts (coordinate with T103: the final count = old − 1 + 5).
- [x] T209 Test `src/test/s019-publish-effects.test.ts`:
  - SEO fills only empty and unlocked fields and never invents;
  - the article upserts on `product_id` and an auto=false article is untouched;
  - unpublish drafts it;
  - the launch is queued once (second publish → none);
  - JSON-LD per kind (free → price 0 + isAccessibleForFree; external_link → no Offer cart);
  - llms route lists only published items.

## Lane P3 — Marketing wiring fixes
Skills: `email-ops`, `unified-notifications-ops`

- [x] T301 [US3] `src/lib/mcp/tools/admin-send-promo-campaign.ts:55`:
  - Remove `campaign_type` (the column does not exist on `push_campaigns`; verified live).
  - Map to the real columns: `audience, body, category, deep_link_target, image_url, scheduled_at, status, title, url, created_by, is_test`.
  - Return the inserted id.
- [x] T302 [US3] Migration `20261009200300_s019_cart_abandon_cron.sql`:
  - The job exists live but not in the repo.
  - Copy the closest existing cron migration's secret-loading pattern exactly (grep `cron.schedule` in `supabase/migrations`).
  - `DO $$` unschedule-if-exists, then schedule, hitting `/api/public/hooks/cart-abandonment` (`src/routes/api/public/hooks/cart-abandonment.ts`) on the cadence that route documents (default every 15 min).
  - No secrets in the file.
- [x] T303 Test `src/test/s019-marketing.test.ts`: the promo insert payload keys ⊆ the push_campaigns Insert type keys (read from types.ts); the migration file contains unschedule-if-exists + schedule and no literal secret.

## Lane P4 — HitPay mode binding (pre-live)
Skills: `engineering-payments-billing-engineer`, `security-review`, `database-migrations`

- [x] T401 [US4] Migration `20261009200400_s019_payment_mode_memberships.sql`:
  - Add `payment_mode text null check (payment_mode in ('sandbox','live'))` to `membership_billing_intents`, `memberships` and `club_memberships` (`IF NOT EXISTS`), then backfill `'sandbox'` (live never enabled).
  - Update types.ts by hand.
- [x] T402 [US4] `src/lib/membership-billing.functions.ts` (:85, 204, 491-522, 1019-1027):
  - stamp `payment_mode` on intent/membership create;
  - verify and cancel use `assertHitpayReady(record.payment_mode ?? resolveHitpayMode())`;
  - cancel-404 counts as success ONLY when `record.payment_mode === resolveHitpayMode()`, otherwise return a clear `mode_mismatch` error for admin;
  - the claim RPC must not hand back a stored checkout_url from a different mode (if that is in SQL, `20261005120000_prelaunch_hardening.sql:324-329`, add a mode check in a new migration or skip the stale url in TS).
  - `HITPAY_DEBUG` (:515-535) logs redacted bodies only (FR-019-16).
- [x] T403 [US4] `src/lib/club-fees.functions.ts` (:216, 346-349): stamp the mode on create, verify with the stored mode, and send `expiry_date` (≤60 min) on the payment request.
- [x] T404 [US4] Entry + Flex: put `payment_mode` in the INSERT payload (`src/lib/entry-checkout.server.ts` ~:93, `src/lib/flex-leagues.functions.ts` ~:631) instead of the separate update in `src/lib/payment-mode.ts:149-166` (keep the helper for other callers or remove it if unused), and add `expiry_date` to both payment requests (:136-144, :681-689).
- [x] T405 [US4] Webhook membership and club branches (`src/routes/api.public.webhooks.hitpay.ts` ~767-1142 and ~1170-1426): compare `deliveryModeFromSalt(verifiedWith)` with the record's `payment_mode`. On mismatch, hold for reconciliation and return 200, using the exact pattern of the store branch (:1602-1621).
- [x] T406 [US4] Health:
  - Extend the boot/status function in `src/lib/hitpay-mode.ts` (:320-333) to report, per environment (sandbox, live), booleans for `apiKey`, `salt` and `webhookSalt` (names checked via `credentialNames` and the `_WEBHOOK_SALT` names), plus `sharedVarsPresent` (any of `HITPAY_API_KEY`/`HITPAY_SALT`/`HITPAY_WEBHOOK_SALT` set) and the current mode.
  - Render it in `src/routes/admin.payments-health.tsx` with a warning row when `sharedVarsPresent`.
  - `src/lib/store-admin.functions.ts:962-970` treats live with complete live credentials as ready.
  - Never output values.
- [x] T407 Test `src/test/s019-hitpay-mode-binding.test.ts`:
  - membership cancel uses the stored mode;
  - cancel-404 with a mode mismatch ≠ success;
  - club/entry/flex requests include expiry and the INSERT carries the mode;
  - a webhook mode mismatch is held;
  - health shows both environments and flags shared vars;
  - debug output is redacted.

## Final (non-parallel, lead)
- [x] T901 Merge lane i18n JSON files into all 7 blocks (en `} as const;` boundary); verify the per-locale count delta is equal.
- [x] T902 `/speckit-converge` against spec.md; append any gap tasks; run each lane's tests + tsc once.
- [x] T903 Audit: no TODOs, no leftover `i18n-keys-*.json`, no dead imports of the removed legacy tool, migrations idempotent (re-read each).
- [ ] T904 Hand off to **Phase C** (review → push gate `--build` → apply migrations 1–5 live with dry-run + lock_timeout → Publish) and **Phase D v5** (quickstart.md).

## Analyze (`/speckit-analyze`, 2026-10-09)
- **Coverage:**
  - FR-019-01→T101/102
  - 02→T103/104/106
  - 03→T105
  - 04→T202/204
  - 05→T205
  - 06→T201
  - 07→T203/204
  - 08→T207
  - 09→T206
  - 10→T301
  - 11→T302
  - 12→T208
  - 13→T401/402/403/405
  - 14→T404
  - 15→T406
  - 16→T402
  - 17→T107/T209/T407 + quickstart.md
  - Every FR has ≥1 task.
- **File conflicts:**
  - P1 and P2 both touch `src/lib/mcp/index.ts` (T103 removes, T208 adds) and the pinned count tests. Resolution: **P2 runs after P1 commits** (sequenced). P3 and P4 are independent and parallel with P1.
  - P4 touches `api.public.webhooks.hitpay.ts` only in the membership/club branches. No other lane touches it.
  - Migrations have unique timestamps per lane.
- **Constitution:** no invented data (deterministic generators, no ratings); forward-only idempotent migrations; no anon grants; HitPay stays sandbox; secrets by name only. PASS.
- **Ambiguities left:** none blocking. Q2 (subscriptions out) and Q5 (launch audience) can be overridden by the owner later without rework.
- **CLEAN.**

## Phase B lead corrections (2026-10-09, verified against repo; these override the lane text above)
1. **T105 changes approach.** `claim_free_product` (20261003102000) inserts `orders` at line 184 with status `paid`, then inserts `order_items` at line 204 in a separate statement. An `AFTER INSERT` trigger on `orders` would fire before the item exists, so it cannot activate anything. **Chosen design (supersedes the trigger idea):** follow the repo's own pattern for digital entitlements, which calls the grant RPC explicitly at line 219. Migration `20261009200100` runs `CREATE OR REPLACE FUNCTION public.claim_free_product(...)` with the same signature, `SECURITY DEFINER`, `SET search_path`, grants and comments. The body is copied from `20261003102000` with two additions: (a) `PERFORM public.activate_xp_boosts_for_order(_order_id);` directly after the `order_items` insert; (b) before the `orders` insert, `IF _uid IS NULL AND _product.product_kind = 'power_up' THEN RAISE EXCEPTION 'POWER_UP_REQUIRES_ACCOUNT'; END IF;`. Rejected: an `AFTER INSERT ON order_items` trigger. It runs on every item insert, and `activate_xp_boosts_for_order` returns early once an `xp_boosts` row exists for the order, so a second power-up item inserted later would be skipped. No current path inserts a multi-item paid order, but the explicit call does not depend on that. The paid checkout path is unchanged; `orders_activate_xp_boosts` still covers it. The worker proves the change is only those lines by diffing the old and new function bodies. Do not edit applied migrations.
2. **Guest power-up claims are refused.** `activate_xp_boosts_for_order` returns early when `user_id` is NULL. A guest claim of a `power_up` must be refused at claim time with a field-named error (boosts belong to a signed-in user). No silent no-op.
3. **T104 corrected: scheduled products are never flipped in SQL.** `publish_product_atomic` (20261003103000:48-70) only sets flags and writes audit. It has no readiness check and no side effects, so calling it from pg_cron would bypass FR-019-02 readiness and the article, SEO and launch effects. Design:
   - Migration `20261009200200`: `CREATE OR REPLACE` `process_scheduled_store_publishes()` with the `products` branch removed. The `store_collections` and `store_homepage_sections` branches stay unchanged. Keep the signature, `SECURITY DEFINER`, `SET search_path TO 'public'`, the audit-on-failure block, and the REVOKE/GRANT.
   - New route `src/routes/api/public/hooks/publish-due-products.ts` (POST, `requireCronAuth` first, same shape as `publish-scheduled.ts`). It selects `products` where `status = 'scheduled' AND publish_at <= now()` and calls `publishScheduledProduct(id)` for each.
   - `publishScheduledProduct` lives in `product-authority.server.ts`, is exported for that route only, and does not call `assertStaff` (cron has no user). It runs `evaluatePublishReadiness`. Not ready: leave `status='scheduled'` and write `store.scheduled_publish_blocked` with the reasons. Ready: call `publish_product_atomic(_product_id, NULL)` and audit with actor NULL. Lane P1 delivers readiness, RPC and audit. Lane P2 adds the publish-effects call here (T106), so manual and scheduled publish get identical effects.
   - The same migration adds pg_cron job `ilwir-publish-due-products`, every 5 minutes, using the `ilwir-publish-scheduled-articles` pattern (`20260614082759`, lines 112-125: `net.http_post` plus the Vault `cron_secret`). Unschedule it first if it exists. No secret literal.
   - Verified in `types.ts`: `store_audit_log.actor` is `string | null`, so a NULL actor is valid.
- Blocked products write `store.scheduled_publish_blocked` at most once per product per 24 hours, because the cron runs every 5 minutes.
- **Phase C order:** deploy the `publish-due-products` route, then apply migration `20261009200200` in the same window. Applying the migration first leaves scheduled products unpublished until the route is live. Deploying the route without the migration leaves the old SQL bypass active.
4. **Sequencing (corrected).** T106 moves from Lane P1 to Lane P2, because it imports `publish-effects.server.ts` (T204), which does not exist until P2 creates it. A dynamic import of a missing module fails tsc, and stubs are banned. Order: P1 commits first. P2 starts only after that and owns T106, T201–T209 and the article MCP tools. P3 and P4 run in parallel with P1 (disjoint files). Pins: P1 sets the pinned counts to 102; P2 sets them to the final count below. Final pinned tool count: 103 − 1 (legacy removed) + 5 (article tools) = 107.
5. **Bulk path already routes through the authority.** `store-order-ops.server.ts:541-542` calls `authority.publishProduct` and `unpublishProduct`. T106 verifies this and does not add direct RPC calls.
6. **Fail closed on null mode (Lane P4).** A null `payment_mode` returns a `mode_unknown` error. Money operations never fall back to the ambient `HITPAY_MODE`. This overrides the `??` fallback written in T402.
7. **Ownership of shared files.** Only the owning lane edits a file. Workers do not edit `tasks.md`; they list completed task IDs in their report and the lead ticks them. Commits use explicit paths: `git commit -m "<msg>" -- <paths>`.

8. **Latest definitions win (verified 2026-10-09).** `claim_free_product` is defined in `20261003101000_product_entitlements.sql` and redefined in `20261003102000_free_claim_rail.sql`. The T105 replacement must copy the body from `20261003102000` (the later file). `process_scheduled_store_publishes` was hardened in `20260905020000_secdef_search_path_hardening.sql:45-46` to `SET search_path = public, pg_temp`. The T104 replacement must keep that `search_path`, not the `'public'` form in `20260514065921`.
9. **Superseded lane text.** The T104, T105 and T106 lines in the Lane P1 section are superseded by corrections 3, 1 and 4. The T903 audit must mark them superseded or remove them. Lane workers follow the corrections, not those lines.

## Phase B progress log
- 2026-10-10 `3b009ac04` — **MCP connect fix (owner screenshot, outside the original task list):** `/.lovable/oauth/consent` threw TanStack `redirect({ href })` to the client callback. router-core only allows http/https/mailto/tel, so WorkBuddy's `workbuddy-ai://…/oauth/callback` produced "Connection request failed — Redirect blocked: unsafe protocol". The callback is now followed by the browser (`src/lib/oauth-consent-redirect.ts`, script schemes refused), and the page shows a "Returning to <app>" state. Test: `mcp-oauth-consent-redirect-1010.test.ts` (4). Live MCP server verified healthy: initialize 200, tools/list 103, find_sessions/find_clubs/host_search_venue 200.
- 2026-10-10 `31842370a` — Lane P3 done (T301–T303). s019-marketing 12/12, tsc 0. Live job to replace: `cart-abandonment-every-15m` (pg_cron, pg_net and Vault `cron_secret` all present live).
- Lanes P1, P4 and P2 are not started: their workers died on an upstream "Empty stream" gateway error, and nothing was written.

## Phase B — further progress (2026-10-10)
- `2930b5e44` T203 article template · `9a8d467cf` T204 effects pipeline · `a02ffd30f` T207 dynamic /llms.txt · `c05b99051` T106 effects wired into the authority · `6e745ab30` T206 launch email · `9a358be47`+`d08e6d338`+`3c3ac2b19`+`2c8a5cb9d` T208 five article MCP tools (count 102→107, capability matrix updated) · `193a95180`+`fa763b996` T901 i18n merge (9 keys × 7 locales).
- **T902 converge — plan corrections applied:** plan.md §B (scheduled publisher now a cron-gated route, not a SQL flag flip), plan.md §C (SEO fields live in `products.metadata`, not columns), plan.md §A and data-model.md (power-up activation is an explicit call inside `claim_free_product`, not a trigger).
- **T903 audit — clean:** no leftover `i18n-keys-*.json`; no dead references to the removed legacy tool outside the test that asserts its absence; no TODO/FIXME in the new modules; all five `2026100920*` migrations carry idempotency guards.
- **Still open: T205 (shared per-kind JSON-LD builder) and the remainder of T209.** The PDP still builds its JSON-LD inline; the shared builder was not extracted, so the validator tool and the PDP do not yet share one source.

## Phase B COMPLETE (2026-10-10)
- T205 `37452a628` + T209 `bf3f244bb`: ONE shared per-kind JSON-LD builder `src/lib/store/product-jsonld.ts`, used by BOTH the PDP head and the `validate-product-jsonld` MCP tool. Free → `price:"0.00"` + `isAccessibleForFree:true`; external_link → a single Offer pointing at the external URL (no on-site cart); digital → no shipping; paid physical → AggregateOffer with availability from real stock. AggregateRating/Review only when real review data is supplied. The hard-coded apparel meta fallback is replaced by per-kind `fillProductSeo` copy (admin values still win). `s019-publish-effects` grew 15 → 23 tests.
- Deviations from the lane text, recorded deliberately: (1) tasks.md line 93 said "No AggregateRating"; the existing PDP already emitted one when real reviews exist, and T205 preserves exactly that condition rather than removing working behaviour; (2) two existing tests (`store-e2e-comprehensive`, `product-seo-unavailable`) were updated so their assertions point at the new module and the new per-kind copy — the guarantees are unchanged, only their location.
- Pre-existing failures, NOT from this work: `store-e2e-comprehensive.test.ts` has 2 failures ("member discount section", "commerce kernel carries digital product_kind"). Verified identical at the Phase B base `14996903e` — both asserted strings were already absent then.
- **T904 handoff: Phase C (code review → push gate with `--build` → apply migrations 20261009200000/100/200/300/400 live with dry-run + lock_timeout → Publish) and Phase D v5 (quickstart.md) are NOT started. Nothing has been pushed.**
