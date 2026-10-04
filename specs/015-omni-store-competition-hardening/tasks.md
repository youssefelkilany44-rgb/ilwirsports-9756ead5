# Tasks — Spec 015 Omni-Store, Proof-of-Presence & Competition Hardening

**Base:** `c3fad8c6c` · **Worktree:** `D:/app/ilwirsports2/_codex_work/phase-c-0929` (branch `review/phase-c-0929`)
**Read first:** [spec.md](spec.md), [plan.md](plan.md) §3 decisions, §4 untouchable boundaries, §5 do-not-create, §6 migration package; [contracts/rpc-and-routes.md](contracts/rpc-and-routes.md); [data-model.md](data-model.md).

## Rules for the implementer (Phase B — fast model)
1. Do not re-plan or rewrite spec/plan. If a field would force you to invent architecture, stop that task, mark `[!]`, write why in `evidence/015/blockers.md`, continue with the next independent task.
2. One task = one commit: `feat(015): T0xx <title>`. After every **CHECKPOINT** line: run the listed gates, then `git fetch origin && git rebase origin/main && git push origin HEAD:refs/heads/main` (never force). If origin has bot commits, inspect `git diff HEAD origin/main` for removal of `previewAuthStorage` revision guard and restore from `9fc883a65` if removed.
3. **Never** apply SQL to production, never touch HitPay keys/mode, never message the Lovable agent, never edit an existing product's name/photos/price (NOT-02), never commit credentials.
4. Load the listed **Skills** with the Skill tool at task start and record them in `evidence/015/skills-table.md` (`| Task | Skill | Invoked how | What it changed |`). Unavailable skill → write `not available`. Never fabricate a row.
5. Status markers: `[ ]` queued · `[x]` source done + local tests · `[✓]` runtime proven (Phase D only) · `[!]` blocked.
6. Tests use the repo stack: vitest (`node node_modules/vitest/vitest.mjs run <files>`), PGlite harness pattern of `scripts/verify-phase-c-guards-migration.cjs`, Playwright specs under `e2e/` (listing only; live runs are Phase D).
7. Migrations: new files only (plan §6), `BEGIN; SET LOCAL lock_timeout='5s'; …; COMMIT;`, idempotent, `SECURITY DEFINER` + pinned `search_path`, REVOKE from PUBLIC/anon, column discovery via `pg_attribute` on `regclass`. Every migration has a harness with ≥1 negative control and an `auth.sessions` decoy table.
8. User-facing errors are mapped codes + i18n (`src/lib/i18n-domain-resources.ts`, all 7 locales: en, ms, ar, id, tr, ur, fr). Never surface raw DB text.
9. No unfiltered realtime subscriptions, no polling < 30 s, SSR loaders wrapped in `withDeadline` (`src/lib/ssr-deadline.ts`).

## Task field legend
Each task lists: **Expert** (role persona) · **Skills** (Skill-tool names, verified installed 2026-10-03) · **Plugin** (WorkBuddy plugin providing extra agents/skills) · **Objective** · **Files** · **Depends** · **Constraints** · **Security/data** · **Acceptance** · **Tests (+)** · **Negative controls (−)** · **Proof** · **Evidence path**.

Installed skills used below (all verified on disk): `postgres-patterns`, `database-migrations`, `security-review`, `security-sweep`, `api-design`, `backend-patterns`, `react-patterns`, `react-testing`, `frontend-patterns`, `tdd`, `e2e-testing`, `webapp-testing`, `browser-qa`, `accessibility`, `better-accessibility`, `better-ui`, `better-layout`, `better-writing`, `apple-design`, `react-performance`, `engineering-payments-billing-engineer`, `unified-notifications-ops`, `email-ops`, `agent-mcp-builder`, `code-review`, `engineering-code-reviewer`, `canary-watch`, `hitpay` (repo `.claude/skills`), `ilwir-admin-orders`, `ilwir-product-importer`, `ilwir-product-media-standard`, `ilwir-session-broadcaster`. Plugins: `superpowers` (systematic-debugging, test-driven-development, verification-before-completion), `ui-ux-pro-max`, `frontend-design-pro`, `backend-development`, `full-stack-orchestration`, `code-review-ai`, `error-diagnostics`, `playwright-cli`; experts `engineering-assurance-team`, `senior-developer`.

---

# Phase 1 — Setup

- [x] T001 Create evidence scaffold `specs/015-omni-store-competition-hardening/evidence/015/` with `skills-table.md`, `blockers.md`, `gates.md` (headers only)
  - **Expert:** Senior Developer · **Skills:** none (mechanical) · **Plugin:** —
  - **Acceptance:** three files exist with table headers; committed.
  - **Evidence path:** `evidence/015/`

- [x] T002 Record baseline gates at base SHA in `evidence/015/gates.md`: `tsc`, full vitest summary (list failing test names), all `scripts/verify-*.cjs` exit codes, `git diff --check`
  - **Expert:** QA Lead (engineering-assurance-team/testing-expert) · **Skills:** `tdd` · **Plugin:** superpowers (verification-before-completion)
  - **Acceptance:** baseline failing set recorded; must match plan §1 known list (any other failure → `[!]` and report).
  - **Negative control:** introduce a deliberate type error in a scratch file, confirm `tsc` exits non-zero, revert.
  - **Evidence path:** `evidence/015/gates.md`

---

# Phase 2 — Foundational (blocks all stories)

- [x] T010 Migration `supabase/migrations/20261003100000_omni_store_capabilities.sql` + harness `scripts/verify-omni-store-capabilities-migration.cjs`
  - **Expert:** Database Architect · **Skills:** `postgres-patterns`, `database-migrations` · **Plugin:** backend-development
  - **Objective:** add capability override columns, `external_url`, `requires_package`, `free_claim_limit`, `download_limit` to `products`; widen `product_kind` CHECK with `digital_download`, `external_link`; add `store_settings.min_badge_paid_units` (default 10), `delivery_window_text`, `returns_policy_text` (jsonb). Backfill `requires_package=true` only where `slug='ilwir-obsidian-energy'`.
  - **Files:** new migration + harness only.
  - **Depends:** T002
  - **Constraints:** atom CHECK values copied verbatim from `src/lib/product-capabilities.ts:49-71`; nullable overrides; no data rewrite except the one backfill.
  - **Security/data:** no grant changes on `products`; columns follow existing public view projection only if `store_public_products` view is recreated — **do not** expose `external_url` until published (view filter unchanged).
  - **Acceptance:** harness applies twice idempotently; existing kinds still insert; `power_up` row unaffected.
  - **Tests (+):** insert digital_download with valid atoms; read back defaults.
  - **Negative (−):** invalid atom `fulfillment_type='teleport'` rejected; `external_url='http://…'` rejected (https only); `auth.sessions` decoy present.
  - **Proof:** harness PASS line. · **Evidence:** `evidence/015/T010.md`

- [x] T011 [FR-A01 FR-A02] Extend capability resolver for overrides: `src/lib/product-capabilities.ts` (`resolveCapabilities(kind, overrides)`), types in `src/lib/store-product-schema.ts` (add new kinds + fields), tests `src/test/015-capabilities.test.ts`
  - **Expert:** Backend Architect · **Skills:** `backend-patterns`, `tdd` · **Plugin:** backend-development
  - **Depends:** T010
  - **Constraints:** resolver is the only reader of overrides; unknown atom → refusal object, never default.
  - **Acceptance:** physical/power_up results identical to current (snapshot test); digital_download → delivery `download`, no shipping; billing_model free composes with physical (ships) and digital (download).
  - **Negative (−):** subscription billing → `supported:false` with reason; unknown kind → refused.
  - **Evidence:** test output in `evidence/015/T011.md`

- [x] T012 [FR-A03 FR-B01] Product authority module `src/lib/store/product-authority.server.ts` (`createProductDraft`, `updateProductDraft`, `setVariants`, `attachDigitalAsset`, `publishProduct`, `unpublishProduct`) + capability-aware `evaluatePublishReadiness` in `src/lib/store-product-truth.ts`; refactor `upsertProduct`/publish paths in `src/lib/admin.functions.ts:1093-1149,1441` to call it; tests `src/test/015-product-authority.test.ts`
  - **Expert:** Backend Architect · **Skills:** `backend-patterns`, `api-design`, `security-review` · **Plugin:** backend-development
  - **Depends:** T011
  - **Constraints:** server-only (`.server.ts`); staff role check via existing `assertStaff`/`getRoles` helpers; audit row into `store_audit_log` for every write; drafts never `catalog_visible`.
  - **Security/data:** service client used only after role check; no client-supplied price for free (billing_model drives it).
  - **Acceptance:** readiness rules per FR-A03 (physical ≥1 variant with price & stock policy; digital has current asset; free price 0 + billing free; external https; all kinds title, slug, ≥1 image with alt, description). Existing admin UI behaviour unchanged for physical/power_up (existing store admin tests green).
  - **Tests (+):** each kind ready → ok; publish sets `is_active=true,status='published',catalog_visible=true` in one update.
  - **Negative (−):** physical with 0 variants → `PUBLISH_NOT_READY` reasons include `no_variants`; image without alt → `missing_alt`; non-staff → 403; paid digital without asset → refused.
  - **Evidence:** `evidence/015/T012.md`

- [x] T013 [FR-A04] Migration `20261003103000_publish_visibility.sql` (`publish_product_atomic`, repair invisible-published rows with a reported count) + harness; wire `publishProduct` to RPC; fix `src/lib/product-lifecycle.ts:60,70`, `src/lib/import-draft.server.ts:55`, duplicate at `src/lib/admin.functions.ts:1845` to stay drafts (not published) so visibility is consistent
  - **Expert:** Database Architect · **Skills:** `postgres-patterns`, `database-migrations` · **Plugin:** backend-development
  - **Depends:** T012
  - **Acceptance:** after migration no row has `is_active ∧ status='published' ∧ ¬catalog_visible`; repair logs count via RAISE NOTICE.
  - **Negative (−):** anon/authenticated cannot execute RPC; unpublish clears all three flags atomically.
  - **Evidence:** `evidence/015/T013.md`
  - **CHECKPOINT A** — gates: tsc, `src/test/015-*`, existing store tests (`ls src/test | grep -E "store|product|commerce|cart|checkout"`), all harnesses. Commit + push.

- [x] T014 [FR-A06] Replace slug-coupled rules with `requires_package`: `src/lib/commerce-quote.server.ts:98,109`, `src/lib/cart.functions.ts:190`, `src/components/store/ProductDetail.tsx` (grep `ilwir-obsidian-energy`); keep jersey preset gating by config, not slug; tests `src/test/015-requires-package.test.ts`
  - **Expert:** Senior Developer · **Skills:** `backend-patterns`, `tdd` · **Plugin:** —
  - **Depends:** T010
  - **Untouchable:** jersey behaviour byte-identical (run `src/test/product-personalization*.test.*`, `store-pdp-buy-now.test.tsx`, `pdp-guest-add-to-cart-contract.test.tsx`).
  - **Negative (−):** a cloned product with `requires_package=false` buys without a package; jersey without package still `QUOTE_PACKAGE_UNAVAILABLE`.

- [x] T015 [FR-E05] Quote robustness (FR-E05): a misconfigured offer/tier/gift is skipped with an admin alert instead of failing every quote (`src/lib/commerce-quote.server.ts:129-166`); mixed currency, zero total and missing shipping return mapped codes `QUOTE_MIXED_CURRENCY`, `QUOTE_ZERO_TOTAL_USE_FREE_CLAIM`, `QUOTE_SHIPPING_UNAVAILABLE` rendered by `src/components/store/Cart.tsx` and `Checkout.tsx` with i18n; tests `src/test/015-quote-robustness.test.ts`
  - **Expert:** Payments & Billing Engineer · **Skills:** `engineering-payments-billing-engineer`, `tdd` · **Plugin:** —
  - **Depends:** T014
  - **Constraints:** Principle II: one formula; skipping an offer must never lower price below the correct total (skip = offer not applied).
  - **Negative (−):** unscoped volume tier no longer throws store-wide; zero-total cart never calls `startQuotedStorePayment`.

---

# Phase 3 — US1/US2 Digital products (P0) — MVP

- [x] T020 [FR-C01 FR-C02] [US1] Migration `20261003101000_product_entitlements.sql`: `product_digital_assets`, `product_entitlements`, `product_download_events`, private bucket `store-digital` (no anon/authenticated object policies), `grant_product_entitlements_for_order(_order_id)` invoked from the same paid transition that calls `activate_xp_boosts_for_order` (`supabase/migrations/20260708195642_…sql:141` — add a new trigger function, do not edit the old file), `revoke_product_entitlements_for_order` called by refund settlement path; harness `scripts/verify-product-entitlements-migration.cjs`
  - **Expert:** Database Architect + Payments Engineer · **Skills:** `postgres-patterns`, `database-migrations`, `engineering-payments-billing-engineer`, `security-review` · **Plugin:** backend-development
  - **Depends:** T010
  - **Security/data:** entitlement rows only via definer fns; RLS owner-select; download events admin-only; bucket private; email stored hashed.
  - **Acceptance:** paid order with a digital line → exactly one active entitlement per line; replaying the paid transition → still one; refund → revoked.
  - **Negative (−):** pending order → 0 entitlements; authenticated INSERT into `product_entitlements` → denied; anon reading bucket object → denied; physical-only order → 0 entitlements.

- [x] T021 [FR-C01] [US1] Admin digital asset upload + versioning in product dialog: `src/routes/admin.store.products/-product-dialog.tsx`, new `src/routes/admin.store.products/-digital-asset-panel.tsx`, server fn `attachDigitalAsset` (T012) uploading to `store-digital` with service client; max 200 MB, mime allow-list (pdf, zip, epub, mp4, mp3, png, jpg); tests `src/test/015-digital-asset-admin.test.tsx`
  - **Expert:** Frontend Developer · **Skills:** `react-patterns`, `react-testing`, `better-ui`, `accessibility` · **Plugin:** frontend-mobile-development
  - **Depends:** T020, T012
  - **Negative (−):** `.exe` rejected; non-staff call → 403; replacing asset bumps version and keeps old object for audit.

- [x] T022 [FR-C03] [US1] Download route `src/routes/api.store.download.$entitlementId.ts (mirror convention of src/routes/api.public.og.join.$slug.ts; authenticated server route)` + `src/lib/store/digital-delivery.server.ts` (owner check incl. guest token, status, limit, 600 s signed URL, audit row, admin alert on missing object via existing `notify-admins.server.ts`); tests `src/test/015-download-route.test.ts`
  - **Expert:** Security Engineer · **Skills:** `security-review`, `api-design`, `tdd` · **Plugin:** —
  - **Depends:** T020
  - **Negative (−):** other user → 403 (audited `allowed=false`); revoked → 410; limit → 429; missing object → 404 + one admin alert (deduped).

- [x] T023 [FR-C04] [US1] "My library" page `src/routes/library.tsx` (+ bottom of `src/routes/orders.tsx` link) using `listMyLibrary`; receipt email adds library link (`src/lib/email-templates/order-receipt.tsx`); admin resend/revoke in `src/routes/admin.orders.$id.tsx`; i18n keys; tests `src/test/015-library.test.tsx`
  - **Expert:** Frontend Developer · **Skills:** `react-patterns`, `better-ui`, `better-writing`, `email-ops` · **Plugin:** ui-ux-pro-max
  - **Depends:** T022
  - **Acceptance:** loading/empty/failed/success states; 375 px no overflow; download button 44 px.

- [x] T024 [FR-C05] [US2] Digital-only carts skip shipping (FR-C05) in `src/lib/commerce-quote.ts` (shipping only when any line's delivery is `shipping`) and checkout forms hide address (`src/components/store/Checkout.tsx`, `src/routes/checkout.guest.tsx`); tests `src/test/015-digital-no-shipping.test.ts`
  - **Expert:** Payments Engineer · **Skills:** `engineering-payments-billing-engineer`, `tdd` · **Plugin:** —
  - **Depends:** T011
  - **Negative (−):** mixed physical+digital still charges shipping once; jersey unchanged.

- [x] T025 [FR-A01] [US2] PDP for digital/external kinds: `src/components/store/ProductDetail.tsx` shows format/size/"Instant download after payment" (no size picker, no delivery row), external-link CTA with `rel="noopener noreferrer"` and target rules; `src/components/store/Storefront.tsx` card label; tests `src/test/015-pdp-kinds.test.tsx`
  - **Expert:** UI/UX Designer · **Skills:** `better-ui`, `better-layout`, `apple-design`, `accessibility` · **Plugin:** ui-ux-pro-max, frontend-design-pro
  - **Depends:** T011
  - **CHECKPOINT B (MVP)** — gates: tsc, `src/test/015-*`, store suites, all harnesses, `git diff --check`. Commit + push.

---

# Phase 4 — US1/US3 Free claim (P0)

- [x] T030 [FR-D01 FR-D02] [US3] Migration `20261003102000_free_claim_rail.sql`: `free_claims`, `claim_free_product(...)` per contract (server recompute via stored prices, `payment_mode='free'`, atomic stock decrement with existing reservation semantics, per-user/email limit, entitlement for digital lines) + harness
  - **Expert:** Payments Engineer + DB Architect · **Skills:** `engineering-payments-billing-engineer`, `postgres-patterns`, `database-migrations` · **Plugin:** backend-development
  - **Depends:** T020
  - **Negative (−):** paid product → `FREE_CLAIM_NOT_FREE`; 2nd claim same email → returns first result (idempotent), 3rd distinct beyond limit → `FREE_CLAIM_LIMIT`; concurrent last-unit claims → exactly one succeeds (two-connection PGlite test); anon direct execute without service path → denied.

- [x] T031 [FR-D03 FR-D04] [US3] Server fn `claimFreeProduct` in `src/lib/store/free-claim.functions.ts` (auth or guest email + passwordless link via `src/lib/guest-account.server.ts`), UI "Get it free" flow in `src/components/store/ProductDetail.tsx` + `src/components/store/useAddToCartFlow.ts` (free items bypass cart/HitPay), success screen reuses `src/routes/checkout.success.tsx`; tests `src/test/015-free-claim.test.tsx`
  - **Expert:** Full-stack Developer · **Skills:** `react-patterns`, `react-testing`, `security-review` · **Plugin:** full-stack-orchestration
  - **Depends:** T030
  - **Negative (−):** `startQuotedStorePayment` spy never called for free; email validation; free physical requires address.

- [x] T032 [FR-D02] [US1] Admin free-claim visibility: claims listed in `src/routes/admin.orders.tsx` with "Free" chip; exports include them; analytics exclude free from revenue (`src/lib/store-admin.functions.ts`, `store-today.ts`, `store-brain.functions.ts`); tests `src/test/015-free-claim-admin.test.ts`
  - **Expert:** Senior Developer · **Skills:** `ilwir-admin-orders`, `react-patterns` · **Plugin:** —
  - **Depends:** T030
  - **CHECKPOINT C** — same gates. Commit + push.

---

# Phase 5 — US4 Creation channels: admin, MCP, chat (P0)

- [x] T040 [FR-A03] [US4] Admin product dialog becomes capability-aware: kind picker (Physical, Digital download, External link, Power-up), "Free" toggle (billing_model), field visibility from `src/lib/product-field-visibility.ts`, readiness checklist panel listing `evaluatePublishReadiness` reasons; files `src/routes/admin.store.products/-product-dialog.tsx`, `-product-details.tsx`; tests `src/test/015-admin-product-form.test.tsx`
  - **Expert:** UI/UX Designer + Frontend · **Skills:** `better-ui`, `better-writing`, `react-testing`, `accessibility` · **Plugin:** ui-ux-pro-max
  - **Depends:** T012
  - **Negative (−):** publish button disabled with reasons; changing kind of an ordered product refused (existing rule kept).

- [x] T041 [FR-A05] [US4] Generic custom input blocks for any product (FR-A05): expose `-product-input-editor.tsx` for non-jersey products (text/digit/choice/conditional), jersey preset stays locked; tests `src/test/015-input-blocks.test.tsx`
  - **Expert:** Frontend Developer · **Skills:** `react-patterns`, `tdd` · **Plugin:** —
  - **Depends:** T040
  - **Untouchable:** `OBSIDIAN_INPUT_PRESET` and jersey published rev.

- [x] T042 [FR-B02 FR-B04] [US4] MCP tools via product authority: new `src/lib/mcp/tools/store-create-product-draft.ts`, `store-update-product-draft.ts`, `store-set-variants.ts`, `store-attach-digital-asset.ts` (URL fetch → private bucket, size/mime checks), `store-publish-product-with-confirmation.ts` (two-step token, re-runs readiness); make `publish-product-page.ts` two-step; apply `draft-edit-product-fields` patch at publish; register in MCP index; tests `src/test/015-mcp-store-tools.test.ts`
  - **Expert:** MCP Builder · **Skills:** `agent-mcp-builder`, `security-review`, `ilwir-product-importer`, `ilwir-product-media-standard` · **Plugin:** backend-development
  - **Depends:** T012, T021
  - **Security/data:** staff guard `_staff.ts`; publish requires admin or store_manager; every call audited; tool descriptions never instruct inventing price/stock (FR-B04).
  - **Negative (−):** non-staff token → denied; publish without confirm token → preview only; expired confirm token → refused; draft never in `/store`.

- [x] T043 [FR-B03 FR-B04] [US4] Ask ILWIR staff store actions in `src/lib/ask-ilwir/registry.ts`: `store_draft_product`, `store_update_price_stock`, `store_publish_product` (confirm=true) calling the same authority; hidden for non-staff; ambiguity → one clarifying question; tests `src/test/015-ask-store-actions.test.ts`
  - **Expert:** AI Product Engineer · **Skills:** `api-design`, `security-review`, `better-writing` · **Plugin:** —
  - **Depends:** T042
  - **Negative (−):** non-staff sees no store actions; missing price → asks, never guesses.

- [x] T044 [FR-B05] [US4] Product media standard doc + enforcement (FR-B05): `docs/store/product-media-standard.md` (sizes 1600×2000 4:5 main, ≥1200 px min edge, alt text required, ≤ 1.5 MB webp/avif), surfaced in MCP tool descriptions and admin media panel; readiness check uses it; tests in `015-product-authority.test.ts`
  - **Expert:** Brand/Media Lead · **Skills:** `ilwir-product-media-standard`, `better-writing` · **Plugin:** —
  - **Depends:** T012
  - **CHECKPOINT D** — gates + commit + push.

---

# Phase 6 — US5 Proof-of-presence attendance (P0)

- [x] T050 [FR-G01 FR-G02 FR-G03 FR-G04 FR-G06] [US5] Migration `20261003104000_presence_attendance.sql` per data-model/contracts: tables, `geo_distance_m`, `sessions.geofence_m`, `post_attendance_presence`, scoring in `consume_attendance_challenge` (new optional `_scanner_geo`, TTL 30 s, mint 10/min), `get_session_checkin_code`, `checkin_with_rotating_code`, `resolve_attendance_review`, legacy lockdown (`get_session_qr_token` host/co-host only; `checkin_with_qr_self` → max `review` + anomaly), `user_devices`; harness `scripts/verify-presence-attendance-migration.cjs` covering research §7 negatives 1–11, 13, 14
  - **Expert:** Security Architect + DB Architect · **Skills:** `postgres-patterns`, `database-migrations`, `security-review` · **Plugin:** backend-development
  - **Depends:** T002
  - **Constraints:** read latest live definitions of `mint_attendance_challenge`/`consume_attendance_challenge` from `20260923091000_attendance_challenge_p1_repair.sql` and `20260918090000_…sql`; CREATE OR REPLACE preserving existing return keys (add keys only); host alone never validates.
  - **Security/data:** NO lat/lng columns anywhere (harness asserts via `pg_attribute`); presence purge function; secrets tables no grants.
  - **Negative (−):** screenshot replay, expired, relay 25 km, t−2 code, denied location ≠ accept, mock far, same device multi-account → review + anomaly, outside window, non-host scanner, self-scan → 42501, legacy self path ≤ review, RLS cross-user read denied.

- [x] T051 [FR-G01 FR-G02 FR-G08] [US5] Client presence + rotating pass: `src/components/sessions/QrAttendancePass.tsx` (permission priming copy, getCurrentPosition best-of-3 ≤ 8 s, presence ping every 10 s while visible, re-mint 12 s, countdown ring, `aria-live`, 6-char backup code, reduced motion) + `src/lib/attendance/presence.ts`; i18n; tests `src/test/015-attendance-pass.test.tsx`
  - **Expert:** Mobile Web Engineer · **Skills:** `react-patterns`, `accessibility`, `better-accessibility`, `react-performance` · **Plugin:** frontend-mobile-development
  - **Depends:** T050
  - **Negative (−):** permission denied → pass still shows with "Host will confirm"; tab hidden pauses pings; no coordinates sent anywhere except the presence RPC.

- [x] T052 [FR-G03 FR-G04 FR-G08] [US5] Host scanner decisions + review queue: `src/routes/sessions_.$sessionId.scan.tsx` (send scanner geo, show Accepted/Needs review/Rejected chips with plain reasons, typed backup code input), review list + confirm/deny in host console (`src/routes/sessions_.$sessionId.host.tsx` slot), `src/lib/attendance.functions.ts` wrappers mapping codes; tests `src/test/015-host-scan-decisions.test.tsx`
  - **Expert:** UX Engineer · **Skills:** `react-patterns`, `better-writing`, `accessibility` · **Plugin:** ui-ux-pro-max
  - **Depends:** T050
  - **Negative (−):** anomaly-flagged proof → host confirm disabled ("Admin review"); co-host allowed; non-host 403.

- [x] T053 [FR-G05] [US5] Attendance anomaly agent: migration `20261003107000_attendance_anomaly_cron.sql` (`attendance_anomaly_sweep()` + pg_cron every 5 min + presence purge daily), staff notification via existing `enqueue_notification`, admin list `src/routes/admin.attendance-anomalies.tsx`; harness + tests `src/test/015-anomaly-admin.test.tsx`
  - **Expert:** Trust & Safety Engineer · **Skills:** `postgres-patterns`, `unified-notifications-ops`, `security-review` · **Plugin:** —
  - **Depends:** T050
  - **Negative (−):** sweep idempotent (no duplicate anomalies); non-admin cannot read list.

- [x] T054 [FR-G03] [US5] XP/attendance consumers read only accepted proofs: audit `src/lib/session-wrapup.functions.ts`, `src/lib/sessions/attendance-verification.ts`; review/reject never award XP; tests `src/test/015-xp-accepted-only.test.ts`
  - **Expert:** Senior Developer · **Skills:** `tdd`, `security-review` · **Plugin:** —
  - **Depends:** T050
  - **CHECKPOINT E** — gates + all harnesses + session-core contract (`scripts/verify-session-core-contract.cjs`, `src/test/session-core-contract.test.ts`) + commit + push.

---

# Phase 7 — US6 Session extensibility (P0)

- [x] T060 [FR-F01 FR-F02] [US6] Registry + hook runner: `src/lib/sessions/feature-registry.ts`, `src/lib/sessions/features/index.ts`, `src/lib/sessions/hook-runner.server.ts` (2 s timeout per hook, user-safe veto codes, telemetry warn on timeout); tests `src/test/015-session-registry.test.ts`
  - **Expert:** Software Architect · **Skills:** `backend-patterns`, `api-design`, `tdd` · **Plugin:** backend-development
  - **Depends:** T002

- [x] T061 [FR-F02 FR-F03] [US6] Wire hooks into lifecycle without behaviour change: `src/lib/sessions.functions.ts` (create :116, join :563, leave :481), `src/lib/attendance.functions.ts` (after check-in), `src/lib/session-wrapup.functions.ts` (after end); register `sport_settings` and `payments` as features (settings stored under existing `sport_settings`, migration-free); tests: full session-core suite + `015-session-hooks.test.ts`
  - **Expert:** Senior Developer · **Skills:** `backend-patterns`, `tdd` · **Plugin:** superpowers (test-driven-development)
  - **Depends:** T060
  - **Untouchable:** `join_session` RPC semantics; 39/39 PGlite contract must stay green.

- [x] T062 [FR-F04] [US6] `join_session` lifecycle guard + mapped errors (FR-F04): migration `20261003106000_competition_ops.sql` part 1 adds cancelled/ended check inside RPC under existing lock with stable codes (`SESSION_CLOSED`, `SESSION_FULL_WAITLISTED`, `SESSION_LOCKED`, `PHONE_REQUIRED`, `CATEGORY_RESTRICTED`); `src/lib/sessions.functions.ts:671` maps codes → i18n, never `error.message`; harness + tests `src/test/015-join-errors.test.ts`
  - **Expert:** DB Architect · **Skills:** `postgres-patterns`, `database-migrations`, `better-writing` · **Plugin:** —
  - **Depends:** T002
  - **Note:** 20260926100000 already added a lifecycle guard; read the live definition (`pg_get_functiondef` documented in `evidence/015/T062.md` from the repo's latest migration) and only add codes if missing — no duplicate guard.

- [x] T063 [FR-F01] [US6] Sample flagged feature `kit_colour` (off by default) in `src/lib/sessions/features/kit-colour.ts` with create-step slot + detail slot; prove SC-5: `git diff --stat` for this task touches no file listed in T061; tests `src/test/015-kit-colour-feature.test.tsx`
  - **Expert:** Senior Developer · **Skills:** `react-patterns`, `tdd` · **Plugin:** —
  - **Depends:** T061

- [x] T064 [FR-F05 FR-I02] [US6] Session UX defects: guests never see "0/0" (`src/components/cards/PremiumSessionCard.tsx`, detail header) → show "Spots open" when count unknown; share link stable across edits (`src/lib/share-poster.ts`, `src/routes/session.$slug.tsx` — slug immutable after first publish, title change keeps slug); `/sessions` hydration #418 fix (`src/routes/_tabs.sessions.tsx:544`, `src/components/sessions/GoldenWeekTeaser.tsx` — move time-dependent render to client effect); single empty state; tests `src/test/015-session-ux.test.tsx`
  - **Expert:** Frontend Developer · **Skills:** `react-patterns`, `react-testing`, `better-ui` · **Plugin:** error-diagnostics
  - **Depends:** T002
  - **CHECKPOINT F** — gates + session-core + commit + push.

---

# Phase 8 — US7/US8 Competition journeys (P1)

- [x] T070 [FR-G07] [US7] Flex rotating scan: migration `20261003105000_flex_rotating_scan.sql` (`flex_match_secrets`, `record_flex_scan(_match_id,_code,_geo)` v2: HMAC 15 s steps t/t−1, one consume per side, issuer self-scan still 42501, proof row kind `flex_scan`, pair distance → accept else review); keep old signature as wrapper returning `FLEX_CODE_UPGRADE_REQUIRED` for old clients; client `src/routes/flexmatch.$leagueId.$matchId.tsx` displays rotating code + scanner sends geo; rate-limit moved into SQL; harness + tests `src/test/015-flex-scan.test.ts`
  - **Expert:** Security Architect · **Skills:** `postgres-patterns`, `security-review`, `react-patterns` · **Plugin:** backend-development
  - **Depends:** T050
  - **Negative (−):** same code twice → rejected; static UUID → `invalid_qr_token`; both sides denied location → review.

- [x] T071 [FR-H01] [US7] Flex withdraw + dispute list + auto-confirm visibility: UI for `withdrawFlexEntry` (`src/lib/flex-leagues.functions.ts:431`) on season page before first match; new `src/routes/admin.flex-disputes.index.tsx`; verify cron `flex-auto-confirm-results` exists (it does live) and show last-run in admin; tests `src/test/015-flex-ops.test.tsx`
  - **Expert:** Product Engineer · **Skills:** `react-patterns`, `better-ui` · **Plugin:** —
  - **Depends:** T002

- [x] T072 [FR-H01] [US7] Season-end qualifier: `qualifier_rules` (migration 106 part 2) + `closeFlexSeason` (`src/lib/flex-leagues.functions.ts:1458`) creates a single-elimination tournament for top N per division (reuse `closeLeagueSeason` playoff creation at `src/lib/leagues.functions.ts:964-1000`, idempotent), notifies qualifiers via `enqueue_notification`; ties broken by rating then wins then earliest join; 0 qualifiers → no tournament + staff note; tests `src/test/015-flex-qualifier.test.ts`
  - **Expert:** Competition Systems Engineer · **Skills:** `backend-patterns`, `tdd`, `unified-notifications-ops` · **Plugin:** —
  - **Depends:** T071

- [x] T073 [FR-H02 FR-H03] [US8] Staff controls in admin + MCP: expose `voidFixture`, `autoConfirmStaleMatchSheets`, postpone, cancel, close season, notify in `src/routes/admin.leagues.$leagueId.tsx`; MCP `src/lib/mcp/tools/competition-staff-action.ts` two-step + audited; Team League results require both-captain sheet sign-off or attendance proof before standings (`src/lib/leagues.functions.ts:728-760`); tests `src/test/015-competition-staff.test.ts`
  - **Expert:** Backend Architect · **Skills:** `agent-mcp-builder`, `security-review`, `backend-patterns` · **Plugin:** backend-development
  - **Depends:** T042
  - **Negative (−):** non-staff → denied; organizer-only result without sign-off → `pending_confirmation`, not in standings.

- [x] T074 [FR-H04 FR-H05] [US8] Pending-payment hygiene + list hygiene: cron (migration 106 part 3) expires `pending_payment` registrations > 60 min with resume link before expiry (`src/routes/leagues.$leagueId.register.$seasonId.tsx:122`, `src/routes/tournaments.$tournamentId_.register.tsx:96`); `src/routes/tournaments.index.tsx:46-47` filter open/upcoming ordered by `starts_at`; admin audited "Archive test data" action for `klklkk`/`klllll` (no SQL deletes from code; owner runs action in Phase D); tests `src/test/015-competition-hygiene.test.ts`
  - **Expert:** Senior Developer · **Skills:** `backend-patterns`, `tdd` · **Plugin:** —
  - **Depends:** T002
  - **CHECKPOINT G** — gates + all harnesses + commit + push.

---

# Phase 9 — US9 Premium, honest UX (P0)

- [x] T080 [FR-I01] [US9] Splash scope (FR-I01): `src/lib/intro-splash-scope.ts` → play only on `/` and `display-mode: standalone` first launch, ≤ 1200 ms; remove splash `motion.h1` duplicate H1 (`src/components/intro/IntroSplash.tsx:289` → `p`/`div` with `aria-hidden`); tests `src/test/015-splash-scope.test.ts`
  - **Expert:** UX Engineer · **Skills:** `react-performance`, `accessibility` · **Plugin:** ui-ux-pro-max

- [x] T081 [FR-E02 FR-E04] [US9] Honest signals (FR-E02): `src/routes/membership.tsx:174,521` "MOST POPULAR" → "Recommended" unless real data; `src/lib/store-badges.server.ts:192` + `store-badges.ts:111` require `min_badge_paid_units`; remove unbacked copy in `src/lib/i18n.tsx` (grep "most players", "Limited · Numbered") unless metadata; hide 0 reviews and 0/N progress (`ProductDetail.tsx:731,1233-1245`); membership "Included today" vs "On the roadmap" split; tests `src/test/015-honest-signals.test.tsx` (grep-style assertions + render)
  - **Expert:** Conversion Copywriter + UX · **Skills:** `better-writing`, `better-ui` · **Plugin:** ui-ux-pro-max
  - **Depends:** T010

- [x] T082 [FR-E01 FR-E04] [US9] Delivery & returns truth (FR-E01): store settings editor fields (admin `src/routes/admin.store.settings.tsx`), PDP row + cart trust row component `src/components/store/TrustRow.tsx`, page `src/routes/shipping-returns.tsx` (SEO meta, sitemap entry in `src/routes/sitemap-pages[.]xml.ts`); fallback copy when unset; tests `src/test/015-trust-row.test.tsx`
  - **Expert:** E-commerce UX Lead · **Skills:** `better-ui`, `better-writing`, `accessibility` · **Plugin:** frontend-design-pro
  - **Depends:** T010

- [x] T083 [FR-E03] [US9] PDP sticky bar ≤ 80 px at 375 px with title+price above fold (`src/components/store/ProductDetail.tsx:2049-2160,2573`), keep flush-dock rule and measured `--pdp-buy-bar-height`; update `src/test/sticky-bar-docking.test.tsx`, `pdp-sticky-cta-layout-contract`, `lane-e-p2-mobile-fixes`
  - **Expert:** Mobile UI Engineer · **Skills:** `better-layout`, `apple-design`, `accessibility` · **Plugin:** ui-ux-pro-max
  - **Untouchable:** add-to-cart/buy-now behaviour and the personalisation CTA gating.

- [x] T084 [FR-E06 FR-I03 FR-I04 FR-I05] [US9] Overlaps, 401s, chat label, power-up guests: FAB collisions (`src/components/ask-ilwir/FloatingAskPill.tsx`, `src/routes/_tabs.clubs.tsx` — rename "FOUND" → "Start a club"), signed-out pages make no authed calls (`src/routes/cart.tsx`, `leagues.index.tsx`, `tournaments.index.tsx`, `_tabs.clubs.tsx` gate queries on user), chats "LIVE" → active dot (grep `LIVE` in `src/routes/_tabs.chats.tsx` / chat components), power-up CTA for guests "Sign in to activate" (`src/components/store/PowerUpRail.tsx`, `useAddToCartFlow.ts:130-147`), league titles `line-clamp-2` (`src/routes/leagues.index.tsx:166-169`); tests `src/test/015-ux-defects.test.tsx`
  - **Expert:** Frontend Developer · **Skills:** `better-layout`, `react-patterns`, `accessibility` · **Plugin:** ui-ux-pro-max
  - **Negative (−):** guest cannot purchase power-up (server also refuses: `commerce-quote.server.ts` → `QUOTE_SIGN_IN_REQUIRED` for power_up without user).

- [x] T085 [FR-I06] [US9] State completeness audit (FR-I06): for every route touched in 015, assert loading/empty/restricted/failed/success render (one test file per area under `src/test/015-states-*.test.tsx`), and a 320/375/430/768/1440 Playwright spec `e2e/015-matrix.spec.ts` (overflow, overlap via `elementFromPoint`, CTA visibility) — listing only locally, run live in Phase D
  - **Expert:** QA Lead · **Skills:** `e2e-testing`, `webapp-testing`, `browser-qa`, `testing-accessibility-auditor` · **Plugin:** playwright-cli, engineering-assurance-team
  - **Depends:** T080–T084
  - **CHECKPOINT H** — gates + commit + push.

---

# Phase 10 — Polish, security, convergence inputs

- [x] T090 [FR-C03 FR-G02] Security & data negative suite consolidation: `src/test/015-security-negatives.test.ts` (entitlements, downloads, free claim, MCP auth, presence privacy, anomaly RLS, staff controls) + run `security-sweep` over the 015 diff; record findings in `evidence/015/security.md`
  - **Expert:** Security Auditor · **Skills:** `security-review`, `security-sweep` · **Plugin:** code-review-ai

- [x] T091 Independent code review of the full 015 diff (`git diff c3fad8c6c...HEAD`) by a reviewer agent; findings P0/P1 fixed before converge; record in `evidence/015/review.md`
  - **Expert:** Code Reviewer · **Skills:** `code-review`, `engineering-code-reviewer` · **Plugin:** code-review-ai, superpowers (requesting-code-review)

- [ ] T092 Owner apply runbook for Phase C: `supabase/migrations/OWNER-APPLY-RUNBOOK-015.md` listing the 8 files in order with sha256, preconditions, verification SELECTs, rollback notes
  - **Expert:** Release Engineer · **Skills:** `database-migrations` · **Plugin:** —

- [ ] T093 Update `HANDOFF.md` top block and `docs/ai/RELEASE_STATE.md` with 015 state (in main vs live), and `evidence/015/skills-table.md` complete
  - **Expert:** Senior Developer · **Skills:** none · **Plugin:** —

- [ ] T094 [FR-J01] Final local gates (FR-J01 local half): `git diff --check`, tsc, full vitest (only plan §1 known failures allowed), all harnesses, production build (background), record in `evidence/015/gates.md`; push; verify `git ls-remote origin refs/heads/main` == local HEAD
  - **Expert:** Release Engineer · **Skills:** `canary-watch` · **Plugin:** superpowers (verification-before-completion, finishing-a-development-branch)
  - **FINAL CHECKPOINT** → run `/spec-converge`.

---

## Dependencies & order
Setup (T001–T002) → Foundational (T010–T015) → [US1/US2 digital T020–T025] → [US3 free T030–T032] → [US4 channels T040–T044] ; [US5 presence T050–T054] and [US6 sessions T060–T064] can run after T002 in parallel with store work; [US7/US8 T070–T074] after T050/T042; [US9 T080–T085] after T010; Polish T090–T094 last.

## Parallel opportunities
`[P]`-safe groups (different files): {T014, T020, T050, T060, T062, T064, T071, T074, T080} after T010/T002; {T021, T022, T024, T025} after T020/T011; {T081, T082, T084} after T010.

## MVP
Checkpoint B (digital paid + library) + Checkpoint C (free claim) = owner's "Gumroad" omni-store minimum. Presence (E) and sessions extensibility (F) are next P0.

## Success criteria → proof
SC-1 → T040/T042 + Phase D quickstart 1–4 · SC-2 → T020 harness audit query + T090 · SC-3 → T031 spy test + Phase D network log · SC-4 → T050 harness negatives + T070 · SC-5 → T063 diff-stat proof · SC-6 → Phase D quickstart 1–7 · SC-7 → T085 matrix + T083 · SC-8 → T081 grep assertions · SC-9 → T080 + Phase D lab measurement (Lighthouse mobile, 4G throttle)

## Traceability (FR → tasks)
A01–A04 → T010–T013 · A05 → T041 · A06 → T014 · B01 → T012 · B02 → T042 · B03 → T043 · B04 → T042/T043 · B05 → T044 · C01–C05 → T020–T024 · D01–D04 → T030–T032 · E01 → T082 · E02 → T081 · E03 → T083 · E04 → T081/T082 · E05 → T015 · E06 → T084 · F01–F03 → T060–T063 · F04 → T062 · F05 → T064 · G01–G06/G08 → T050–T054 · G07 → T070 · H01 → T071/T072 · H02/H03 → T073 · H04/H05 → T074 · I01 → T080 · I02 → T064 · I03/I04/I05 → T084 · I06 → T085 · J01 → T094 (+ Phase D).
