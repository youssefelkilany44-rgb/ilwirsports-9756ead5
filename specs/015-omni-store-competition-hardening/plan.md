# Plan 015 — Omni-Store, Proof-of-Presence & Competition Hardening

**Spec:** [spec.md](spec.md) · **Research:** [research.md](research.md) · **Data model:** [data-model.md](data-model.md)
**Contracts:** [contracts/](contracts/) · **Quickstart:** [quickstart.md](quickstart.md) · **Tasks:** [tasks.md](tasks.md)
**Base SHA:** `c3fad8c6c` (main, 2026-10-03) · **Worktree:** `D:/app/ilwirsports2/_codex_work/phase-c-0929` (branch `review/phase-c-0929`, fast-forwards `main`)

## 1. Technical context

| Item | Value |
|---|---|
| Runtime | TanStack Start 1.168 (react-start) on Cloudflare Workers via Lovable; React 19; Tailwind; shadcn/ui |
| Data | Supabase Postgres 17 (Lovable Cloud `mvsmlwgemeyhdeaecimf`), RLS + column grants, pg_cron, pg_net; **no PostGIS** |
| Payments | HitPay SANDBOX (`src/lib/hitpay-mode.ts`); webhook `src/routes/api.public.webhooks.hitpay.ts` |
| MCP | `src/lib/mcp/` (72 tools; guards `_admin.ts`, `_staff.ts`, `_store-catalog-guard.ts`) |
| Chat actions | `src/lib/ask-ilwir/registry.ts` (6 actions) |
| Storage | buckets: `store-assets` (public), `chat-media`/`dm-media` (private) … no digital-asset bucket |
| Tests | vitest (`node node_modules/vitest/vitest.mjs run`), PGlite harnesses `scripts/verify-*-migration.cjs`, Playwright `e2e/` |
| Gates | `node node_modules/typescript/bin/tsc --noEmit -p .`; build `node node_modules/vite/bin/vite.js build` (background, ~6 min; restore `public/version.json` after) |
| Known pre-existing failing tests (on `main`, not regressions) | `commerce-reservation-cas`, `hitpay-preflight-certification` (CERT-2 guest), `league-publish` (legacy organizer), `notify-admins-on-sale`, `store-e2e-comprehensive` (member section); load-flaky `pdp-guest-add-to-cart-contract` |

No `NEEDS CLARIFICATION` remains (spec §Clarifications).

## 2. Constitution check (pre-design)

| Principle | How this plan complies |
|---|---|
| I Git ≠ Live | Every task's proof separates SOURCE / TESTED_LOCAL / LIVE_DB / DEPLOYED_BROWSER |
| II One pricing formula | Free claim and digital lines go through `calculateCommerceQuote`; no second formula |
| III RLS + column grants | New tables RLS on, no client INSERT, SECURITY DEFINER RPCs with `search_path` pinned; private bucket |
| IV Live evidence | Phase D journeys on the published URL are the only acceptance |
| V Fail closed, no fabrication | Unknown capability atoms refused; no invented badges/stock/prices; location-denied never auto-accepts |
| VI Owner gates | HitPay LIVE, migrations apply, Publish, two-phone test listed as OG-1..5 |
| VII Modesty/brand | Generated product media follows `ilwir-product-media-standard`; "Kotam" never in copy |
| VIII Authority from owning record | Entitlements only from payment/claim records; attendance only from proofs |
| IX Shipped means reachable | Each feature has a route/entry point task; dead server fns (withdraw, void, dispute list) get UI |
| X No paid door without rail | Free claim is a real rail; digital never unlocks before webhook |
| XI Phase discipline | specify→clarify→plan→checklist→tasks→analyze→implement→converge |
| XII One identity | Guest claims link to the same passwordless account path as paid guests |
| XIII Staff owns competition | Staff controls via admin + MCP (FR-H03) |
| XIV Mobile-first luxury | 320–1440 matrix, ≤80 px sticky bar, 44 px targets, distinct states |
| XV Honest reporting | Task statuses use the 014 vocabulary; `[x]` ≠ `[✓]` |

**Gate: PASS.** No violation needs justification.

## 3. Architecture decisions

**AD-1 Kind + derived capabilities (extends 013 D-1..D-4).** Add nullable override columns
`fulfillment_type, billing_model, inventory_policy, delivery_method, payment_policy` to
`products` (CHECK against the closed atom sets already in `src/lib/product-capabilities.ts`).
Effective capabilities = `resolveCapabilities(kind, overrides)`; the resolver is the only
reader. New kinds `digital_download`, `external_link` are added to the kind CHECK. "Free" =
`billing_model='free'`. Live rows need no backfill (null override = kind default).

**AD-2 One product authority.** A new module `src/lib/store/product-authority.server.ts`
exports `createProductDraft`, `updateProductDraft`, `setVariants`, `attachDigitalAsset`,
`publishProduct`, `unpublishProduct`. `admin.functions.ts` server fns, MCP tools and Ask
ILWIR actions become thin callers. `publishProduct` runs `evaluatePublishReadiness`
(capability-aware, extends `store-product-truth.ts`) and sets `is_active`, `status`,
`catalog_visible` in one statement (fixes the invisible-published bug).

**AD-3 Digital fulfilment.** Private bucket `store-digital` (no public policy). Table
`product_entitlements` (separate from competition `order_entitlements`, whose CHECK must
not be widened). Rows created only by SECURITY DEFINER `grant_product_entitlements_for_order`
called from the existing paid transition (same trigger point as
`activate_xp_boosts_for_order`) and by `claim_free_product`. Download via server route
`/api/store/download/$entitlementId` → verifies owner + status + limit → `createSignedUrl`
(600 s) with service client → audit row. Refund settlement (`settle_order_refund`) revokes.

**AD-4 Free-claim rail.** RPC `claim_free_product(_product_id, _variant_id, _email, _shipping jsonb, _idempotency_key)`
server-recomputes the quote; if total ≠ 0 → `FREE_CLAIM_NOT_FREE`; else creates an order
`status='paid', payment_mode='free'` atomically with stock decrement and entitlement.
`commerce-payment.server.ts` never sees MYR 0 orders. Guests: same passwordless link as
`guest-account.server.ts`.

**AD-5 Session feature registry.** `src/lib/sessions/feature-registry.ts`: typed
`SessionFeature {id, settingsSchema (zod), defaults, hooks?, slots?}`; a registry module
`src/lib/sessions/features/index.ts` imports features explicitly (no dynamic discovery).
Server hook runner `runSessionHooks(phase, ctx)` (timeout 2 s per hook, returns
`{ok:false, code, message}` user-safe vetoes). Settings persist in the existing
`sessions.sport_settings` jsonb under `features.<id>` — **no new table**. Existing sport
settings and payments register first (behaviour-identical). A sample `kit_colour`
feature proves SC-5 and is behind a feature flag (off).

**AD-6 Proof-of-presence (research §6).** New tables `attendance_presence` (24 h TTL),
`attendance_proofs`, `attendance_anomalies`, `session_checkin_secrets`,
`flex_match_secrets`, `user_devices`; column `sessions.geofence_m int default 150`.
Distance via SQL `geo_distance_m()` (haversine, IMMUTABLE). Scoring inside
`consume_attendance_challenge` (contract unchanged + optional `_scanner_geo`) and new
`checkin_with_rotating_code`, `record_flex_scan` v2. TTL 60→30 s, re-mint 12 s, rate
limit 6→10/min. Anomaly agent = pg_cron `attendance-anomaly-sweep` every 5 min.
Static token retirement is staged: P0 lockdown in this spec; DROP is a later task gated
on 14 days of zero calls (telemetry counter).

**AD-7 Competition.** Season-close qualifier: extend `closeLeagueSeason`'s playoff
creation to Flex (`closeFlexSeason`) with `qualifier_rules` per season (top_n default 8).
Staff controls reuse existing server fns (`voidFixture`, `autoConfirmStaleMatchSheets`,
`withdrawFlexEntry`) and expose them in admin + MCP tools. Pending-payment expiry: cron.

**AD-8 UX.** Splash scope allow-list inverted (`/` + `display-mode: standalone` only);
badges require `min_paid_units` from store settings; sticky bar compact layout; trust row
component shared by PDP/cart; `useAuth`-gated queries for signed-out pages.

## 4. Untouchable boundaries (do not modify behaviour)
- Jersey personalisation rev `cbab8f2b`, `OBSIDIAN_INPUT_PRESET`, guest checkout flow, HitPay
  webhook signature/idempotency, `settle_order_refund` money math, membership billing.
- `join_session` locking/capacity semantics (only add the lifecycle guard + error codes).
- `previewAuthStorage.ts` A-B-A guard (Lovable's bot keeps removing it — restore if seen).
- Migrations already applied (17 + 2 on 2026-09-30/10-02) are never edited; new forward files only.

## 5. Do-not-create list
- No second pricing engine, no second product CRUD path, no PostGIS, no new auth system,
  no Arena tab (NOT-08), no email-based support (NOT-10), no "LIVE" chat label (NOT-06).

## 6. Migration package (forward-only, new files, Phase C applies)
| File | Purpose |
|---|---|
| `20261003100000_omni_store_capabilities.sql` | capability override columns + kind CHECK widen + `store_settings.min_badge_paid_units`, delivery/returns text |
| `20261003101000_product_entitlements.sql` | `product_entitlements`, `product_download_events`, `grant_product_entitlements_for_order`, revoke on refund, bucket `store-digital` + policies |
| `20261003102000_free_claim_rail.sql` | `claim_free_product`, `free_claims` idempotency table |
| `20261003103000_publish_visibility.sql` | `publish_product_atomic` RPC; repair rows `is_active ∧ status='published' ∧ ¬catalog_visible` (report count first) |
| `20261003104000_presence_attendance.sql` | presence/proofs/anomalies/secrets/devices, `geo_distance_m`, `sessions.geofence_m`, scoring in consume, `checkin_with_rotating_code`, `get_session_checkin_code`, `resolve_attendance_review`, legacy lockdown |
| `20261003105000_flex_rotating_scan.sql` | `flex_match_secrets`, `record_flex_scan` v2, one-consume-per-side |
| `20261003106000_competition_ops.sql` | `qualifier_rules`, pending-payment expiry cron, flex auto-confirm cron verified, `join_session` lifecycle error codes |
| `20261003107000_attendance_anomaly_cron.sql` | `attendance_anomaly_sweep()` + pg_cron, presence purge |

Each file: `BEGIN; SET LOCAL lock_timeout='5s'; … COMMIT;`, idempotent, PGlite harness
`scripts/verify-<name>-migration.cjs` with negative controls, **and** column discovery via
`pg_attribute` on `regclass` (never `information_schema` by table_name — `auth.sessions` clash).

## 7. Constitution re-check (post-design)
Unchanged: PASS. Risk register in [research.md](research.md) §R.
