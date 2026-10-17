# Implementation Plan: Trust, Admin Authority & MCP Store Closure (v2)

**Branch**: work on `fix/017-launch-blockers` (do not switch) · **Date**: 2026-10-17 · **Spec**: [spec.md](./spec.md)
**Inputs**: spec.md (47 FRs, 13 SCs), the 12 PIPs in `pips/` (201 work items; 141 in 021), the constitution I–XV

## Summary

This plan delivers 113 of the 174 PRD FRs, grouped into 47 spec FRs and split across six lanes. Each lane owns its own files.

Scope by lane:
- **PUB**: per-request locale, honest public counts, ad collapse, worship and ads privacy gate, headings.
- **SES**: radius recovery.
- **ADM**: admin authority, exact aggregates and paging, KPI states, merged journey.
- **COM**: MCP G1–G10, QA-product exclusion, membership truth.
- **VER**: characterization tests for the unchanged sports flows. This lane writes test files only.
- **OPS**: CI hygiene and the Phase D prompt.

Every PIP item tagged 021 maps to a task in `tasks.md`. Each task names its PIP item for the change shape, the test file and the skill.

## Technical Context

**Language/Version**: TypeScript 5 (strict), React 19, SQL (Postgres 15, Supabase)
**Primary Dependencies**: TanStack Start / Router, @tanstack/react-query, zustand 5, zod, @lovable.dev/mcp-js, Supabase JS, Vitest 3.2.7, Playwright
**Storage**: Supabase Postgres with RLS and column grants. Private Storage bucket for digital assets.
**Testing**: Vitest, serial, one file at a time. Run it with the managed Node binary: `C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe node_modules/vitest/vitest.mjs run <file> --maxWorkers=1`. `npx vitest run <file>` is acceptable if it is equivalent. Type checking uses `node_modules/.bin/tsc --noEmit` with `NODE_OPTIONS=--max-old-space-size=4096`. **Never** run `npm run typecheck` or `npm run build`: their lifecycle hooks run `scripts/bump-version.mjs` and rewrite `public/version.json`.
**Target Platform**: Cloudflare Workers (SSR), mobile-first web at 375 px, Capacitor shells
**Project Type**: web application (single repo, `src/` + `supabase/`)
**Performance Goals**:
- Public snapshot counts are cached with an explicit TTL. One aggregate query per snapshot, with no N+1.
- An admin journey page returns ≤ 50 events in ≤ 1.5 s p75 on a seeded > 10k-event user.
- `/store` keeps its existing budget. PHD5-004 is out of scope.
**Constraints**:
- No local `vite build`. Migrations are forward-only and idempotent, use `lock_timeout ≤ 8s`, and are applied by the owner.
- HitPay stays in sandbox. Do not edit `src/integrations/supabase/types.ts` by hand; new RPCs are called with local typed wrappers.
- Stage explicit paths only. Never stage `src/routeTree.gen.ts` or `public/version.json`.
**Scale/Scope**:
- 359 route files.
- 107 MCP tools today, rising to 110: `store-delete-product`, `store-create-digital-upload` and `store-manage-product-packages` are new.
- 7 locales, including ar and ur RTL.

## Constitution Check (pre-design) — PASS

| Principle | How this plan complies |
|---|---|
| I Git ≠ Live | Phase C ends at push. Phase D Step 0 binds evidence to `x-deployment-id`, the bundle hash and `/version.json`. A push is never reported as a deploy. |
| II One Pricing Formula | No pricing change. Store and competition discounts stay separate (C15). Price docs follow FR-044. |
| III RLS + Column Grants | The `has_role` superset keeps the signature, SECURITY DEFINER, search_path and net grants (anon + authenticated, per `20260813010000:27`). The journey reads through the service role behind the canonical admin check and returns no contact columns. |
| IV Live Evidence | Each SC is verified in Phase D on the published SHA. Source tests are labelled as source evidence only. |
| V Fail Closed, No Fabrication | Counts show unknown or error, never 0. Unknown roles stay unknown. A tier fails closed only when it has no rail. QA products are hidden. No invented history. |
| VI Owner-Gated | OD-1..10. Migration apply, data fixes, Publish and LIVE keys are owner actions only. |
| VII Modesty / Brand | No new imagery. Copy changes go through `better-writing`, with no fabricated proof (FR-043). |
| VIII Authority from Owning Record | Admin authority comes from `user_roles`. Confirmations re-read the product and actor at confirm time. Recipients come from roles, never from cached lists. |
| IX Shipped = Reachable | New MCP tools are registered and counted. The journey is mounted in the existing admin user sheet. Radius actions are rendered and focusable. |
| X No Paid Door w/o Rail | FR-032 as corrected: the door stays open on a valid rail and fails closed without one. |
| XI Spec Kit Discipline | Full chain: specify → clarify → plan → checklist → tasks → analyze, recorded in `analyze.md`. Phase B starts only after "SWITCH MODEL NOW". |
| XII One Sports Identity | No identity changes. VER characterization covers affiliation and doubles identity. |
| XIII Staff Owns Official Competition | VER proves the staff two-step and the result authority. Policy is unchanged (OD-9). |
| XIV Mobile-First Luxury | Every UI task covers 375 px, 44 px targets, RTL, reduced motion, light and dark AA, and six states. |
| XV Honest Reporting | Phase prompts require DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT plus a skills table. Unprovable claims are marked UNVERIFIED. |

## Architecture & design decisions (details in research.md)

1. **Per-request locale (FR-001/002/040).**
   - The root route loader resolves `RequestLocale` from the request using a new pure function, `src/lib/locale-resolution.ts`. The result is serialized in the loader data.
   - `RootComponent` creates one store per app instance inside a `LocaleStoreProvider` (React context), seeded from the loader data before any descendant renders.
   - `useLocaleStore(selector)` reads the context store. The module singleton `export const useLocaleStore = createLocaleStore()` (`src/lib/i18n.tsx:6923`) is **deleted**, with no compatibility shim (AUTH-FR-03).
   - The `persist.rehydrate()` call in `__root.tsx` moves into the provider and runs client-only.
   - Tests that call `useLocaleStore.setState` are rewritten to render inside a test provider.
2. **One public snapshot (FR-003/004).**
   - A new `src/lib/public-discovery-stats.server.ts` exports `getOpenSessionSnapshot({asOf})`. It runs one exact head count with the FR-003 predicate and caches by `(definitionVersion, asOfBucket)`.
   - `home.functions.ts` and `play-page.functions.ts` both call it. The players figure is omitted (OD-1).
3. **Ads collapse and privacy gate (FR-006/041).**
   - The non-staff collapse condition becomes `isFailure || isIdle || !configured`, and the slot then renders `null`.
   - A shared `isAdForbiddenRoute(pathname)` covers worship, private messages, checkout, orders, library, settings and admin. It is checked in `__root.tsx` before the AdSense loader mounts and in `AdSlot`.
4. **Worship privacy (FR-042).**
   - A new `src/lib/worship-privacy.ts` exports `isWorshipContext(pathname)`.
   - `src/lib/analytics.ts` drops every event whose path or route is in worship context, including global page events, and the server write boundary refuses them too.
   - Deen route event calls are removed. The cross-user aggregate is out of scope (OD-5).
5. **Admin authority (FR-011..014).**
   - A forward-only migration `supabase/migrations/20261017090000_has_role_admin_superset.sql` makes `has_role(_uid,'admin')` true for `super_admin` holders and keeps every other role exact-match. It re-asserts the net-unchanged grants so that review-diff R11 passes. The SQL is in contracts/has-role-superset.sql.md.
   - TS gates use `hasAdminAuthority` / `assertAdmin` from `src/lib/require-admin.server.ts`. UI gates use the existing admin hook backed by the same set.
   - A new `listAdminRecipientIds()` in `src/lib/notify-admins.server.ts` returns the de-duplicated union. Each of the 15 known `.eq("role","admin")` sites is classified as either a gate (→ helper) or a recipient lookup (→ listAdminRecipientIds).
6. **Exact aggregates and paging (FR-015/016/017).**
   - Every capped `.limit(N)` that feeds a total is replaced by a `count:"exact", head:true` query, or by a SECURITY DEFINER aggregate RPC where a group-by is needed. Lists use `.range(from,to)` with `count:"exact"` and a stable order: primary sort plus `id`.
   - KPI results carry `{state: loading|empty|error|auth_lapse|ok|offline, value}`.
7. **Journey (FR-018/019).**
   - A new `src/lib/admin-user-journey.functions.ts` (`listUserJourney`) reads each source through per-source adapters. Each adapter returns `JourneyEvent` rows strictly after the cursor `(occurred_at, source, id)`, limited to page+1. The server merges, sorts and slices, so every page is exact with no per-source lifetime cap.
   - Every read is audited in `admin_audit_log`, as `admin.user_journey.read` or `admin.user_journey.denied`.
   - The journey is mounted in `src/components/admin/PlayerCommandSheetTabs.tsx`.
8. **MCP store closure (FR-020..030).**
   - All mutations go through `src/lib/store/product-authority.server.ts`. Its shared confirm protocol is: preview returns `{diff, diffHash}`; confirm requires `diffHash`, re-reads the product and re-checks staff; then one transaction writes the change plus a single audit row keyed by `idempotency_key = hash(tool, productId, diffHash)`.
   - Safe delete runs through a new SECURITY DEFINER RPC `delete_store_product_if_unordered(p_product_id uuid, p_actor uuid)`, executable by `service_role` only. It works as follows:
     - It takes an explicit verified actor. This is needed because server callers use the service role, where `auth.uid()` is NULL.
     - It locks the product row `FOR UPDATE` and checks `NOT EXISTS` over `order_items` across all variants.
     - It maps the FK `order_items.variant_id … ON DELETE RESTRICT` violation to `has_orders`. That covers an order committed after the EXISTS check.
     - Contract: `contracts/mcp-store-tools.md`.
9. **Membership truth (FR-031/032/044/045).**
   - One availability-aware perk renderer reuses `isPerkUnbuilt`.
   - Recurring-rail readiness is computed as plan-backed, ad hoc, or none.
   - Boosts are rendered from authoritative state.
10. **CI hygiene (FR-034/035/036).**
    - A new `scripts/env-secret-scan.cjs` with an allow-list runs in `push-gate.yml`.
    - The `review-diff.cjs` R10 PROTECTED map gains `src/lib/ssr-error-sanitizer.ts: "if (response.status < 500) {"` and the second A-B-A marker.
    - `.env` stays **tracked**. It is publishable-only, and Lovable builds may depend on it, so removing it is an owner decision. The scan is the control.
    - FR-036 is verify-and-document: `bump-version.mjs:32-50` already falls back for detached HEAD. The stale stamp comes from the platform (Lovable build env has no git), so it is documented in the quickstart.

## Lanes and file ownership (disjoint; shared files are serialized by explicit dependencies)

| Lane | Owns (edit rights) | Must not edit |
|---|---|---|
| **PUB** | src/lib/i18n.tsx, src/lib/locale-resolution.ts (new), src/routes/__root.tsx, src/routes/$locale.tsx, src/components/settings/LanguageSettings.tsx, src/components/seo/PageLocaleSwitcher.tsx, src/lib/public-discovery-stats.server.ts (new), src/lib/home.functions.ts, src/lib/play-page.functions.ts, src/routes/play.tsx, src/routes/_tabs.index.tsx, src/routes/compete.tsx, src/components/home/HomeIntro.tsx, src/components/home/GlobalProofTiles.tsx, src/components/ads/*, src/lib/ads-config.ts, src/lib/worship-privacy.ts (new), src/lib/analytics.ts, src/lib/analytics-registry.ts, src/routes/_tabs.deen.tsx, src/routes/settings.barakah.tsx, src/components/ask-ilwir/FloatingAskPill.tsx, src/routes/auth.callback.tsx, src/components/legal/LegalConsentGate.tsx, src/lib/redirect-allowlist.ts | membership.tsx (COM), _tabs.sessions.tsx (SES) |
| **SES** | src/routes/_tabs.sessions.tsx, src/lib/sessions.functions.ts, src/components/sessions/SessionsFilterSheet.tsx | i18n.tsx (keys via T006) |
| **ADM** | supabase/migrations/20261017090000_has_role_admin_superset.sql (new), 20261017091000_admin_aggregates_journey.sql (new), src/lib/require-admin.server.ts, src/lib/staff-guard.server.ts, src/lib/notify-admins.server.ts, src/lib/admin*.functions.ts (incl. admin.functions.ts), src/lib/admin/*.functions.ts, src/lib/admin-user-journey.functions.ts (new), the 15 recipient-site files, src/lib/mcp/tools/_admin.ts, src/lib/mcp/tools/admin-store-overview.ts, src/routes/admin.index.tsx, src/routes/admin.users.tsx, src/routes/admin.orders.tsx, src/routes/admin.analytics.tsx, src/components/admin/StoreTodayStrip.tsx, src/components/admin/PlayerCommandSheetTabs.tsx, src/components/admin/MissionControlTelemetry.tsx | product-authority.server.ts (COM) |
| **COM** | src/lib/store/product-authority.server.ts, src/lib/product-lifecycle.ts, src/lib/store-product-schema.ts, src/lib/store/digital-asset-upload.ts, src/lib/mcp/tools/store-*.ts (incl. 3 new), src/lib/mcp/tools/_staff.ts, src/lib/mcp/index.ts, supabase/migrations/20261017092000_store_safe_delete_and_audit.sql (new), src/lib/store.functions.ts, src/lib/store-public-catalogue.server.ts, src/routes/_tabs.store.tsx, src/routes/_tabs.product.$slug*.tsx, src/routes/sitemap-products[.]xml.ts, src/routes/api.public.store-feed.*, src/lib/membership-perks.ts, src/lib/membership-billing.functions.ts, src/routes/membership*.tsx, src/components/membership/*, src/components/store/BoostBanner.tsx, src/routes/checkout.success.tsx | admin.functions.ts (ADM wires deleteProduct to the COM authority in T046) |
| **VER** | new `src/test/021-ver-*.test.ts` files only | any `src/` non-test file |
| **OPS** | scripts/env-secret-scan.cjs (new), scripts/review-diff.cjs, scripts/pre-push-main-guard.cjs, .github/workflows/push-gate.yml, specs/021-…/phase-*.md, specs/021-…/evidence/* | any `src/` file |

Cross-lane serialization (the only shared edits):
- **`src/lib/i18n.tsx` keys**: T006 (PUB) adds every new key listed in contracts/i18n-keys.md before the SES, ADM and COM UI tasks start.
- **`src/integrations/supabase/types.ts`**: never hand-edited.
- **`src/lib/admin.functions.ts` `deleteProduct`**: T046 (ADM) runs after T057 (COM).

## Phases (B executes in this order)

1. **Setup T001–T005**: baseline, inventories, RED reproduction of PHD5-003 and the counters.
2. **Foundation T006–T010**: i18n keys, locale resolution contract, shared confirm/audit protocol, admin authority migration, worship and ad route policies.
3. **Story lanes**, run in parallel by lane with dependencies as listed:
   - US1 / US9: PUB
   - US2–US5: ADM
   - US6–US7: COM
   - SES
   - US8: OPS
   - US10: VER
4. **Final**: registry counts, serial focused gate, lane self-audits, phase-B handoff.

## Risks

| # | Risk | L×I | Mitigation |
|---|---|---|---|
| R1 | The locale provider refactor touches every `useLocaleStore` consumer | M×H | T002 inventories consumers. Selector API kept. Tests rewritten to use the provider. The 50-request concurrency test runs before the UI. |
| R2 | The `has_role` change widens access unexpectedly | L×Crit | Only `_role='admin'` gains `super_admin`. A characterization test covers all six roles × six args. Grants stay net-unchanged. The owner applies the migration. |
| R3 | Safe-delete races an order insert | M×H | Row lock plus NOT EXISTS inside one SECURITY DEFINER RPC. The FK is RESTRICT. A test covers both interleavings and more than 1000 variants. |
| R4 | Exact counts are slow on large tables | M×M | `head:true` plus indexed predicates, an aggregate RPC for group-bys, and a recorded query budget. |
| R5 | The Lovable bot strips guards again | H×H | CI R10 markers (FR-035) catch it on main as well as on pre-push. |
| R6 | Journey reads expose PII | L×Crit | Adapters use explicit column lists. The test asserts no email, phone or address keys. Admin only, with audited reads. |
| R7 | Ad collapse hides staff diagnostics | L×L | `isAdDebug()` and a staff role still render the badge. |
| R8 | Usage or interrupt loss during Phase B | M×M | One lane per agent, one commit per lane, and a file-based handoff in `HANDOFF.md`. |
| R9 | The Spec Kit CLI on PATH is 0.16.4, while skills and integration are 1.1.2 and upstream is v1.2.1 | L×L | Skills drive the flow, so the CLI is not needed for Phase B. Upgrade after Phase C with `uv tool install specify-cli --force --from git+https://github.com/github/spec-kit.git@v1.2.1`. |
| R10 | `.env` is tracked in git despite `.gitignore` | M×H | The CI scan blocks non-public keys. Untracking is owner decision OD-10 (Lovable build dependency). |

## Constitution Check (post-design) — PASS

No new violations. Design decision 10 records `.env` tracking as owner gate OD-10, so it is not silently changed.

## Complexity Tracking

| Item | Why needed | Simpler alternative rejected because |
|---|---|---|
| A new SECURITY DEFINER RPC for safe delete | Atomic and race-safe across all variants | A client-side count-then-delete has a TOCTOU race (FR-021) |
| A durable audit with an idempotency key | Exactly one audit per change, even on retry (FR-030) | The best-effort `logAdminMutation` can double-write or drop rows |
| The journey merges N adapters | No per-source cap with an exact cursor (FR-019) | A UNION ALL view needs a migration over 12 tables with mixed grants; adapters are reversible |
