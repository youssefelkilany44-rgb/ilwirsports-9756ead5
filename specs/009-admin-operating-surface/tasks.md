# Tasks: Admin Operating Surface (DOWNSTREAM Mode)

**Feature**: `009-admin-operating-surface`  
**Spec**: [spec.md](spec.md)  
**Execution Contract**: DOWNSTREAM (Understand → Trace → Plan → Implement → Test → Diagnose → Repair → Verify → Audit)  
**Status**: Core integrity, Class-B reconciliation, Class-C/D proofs, and 23505 container harness completed; remaining presentation/W0 browser audits tracked.

---

## Invariants (Non-Negotiable)
1. **Real Postgres Constraint Proofs**: Database constraints (e.g. `hitpay_webhook_events_uniq`) must be proven on real Postgres containers with negative controls (dropping constraint proves duplicate is accepted), never with in-memory Sets.
2. **Layout Outlet Integrity**: Any parent route layout (e.g. `admin.campaigns.tsx`) MUST render `<Outlet />` to allow child routes (e.g. `admin.campaigns.deep-link-tester.tsx`) to mount without route hijacking.
3. **Fail-Closed Route & Data Guards**: All 91 admin tabs and endpoints must return HTTP 307 or PostgREST 42501 to unauthenticated or non-admin callers.
4. **Honest Surface Categorization**:
   - Class A: Fully functional production views with real queries and explicit empty states.
   - Class B: Reconciled read views with documented projections.
   - Class C: Interactive testing utilities with server-side validation.
   - Class D: Demo/mock telemetry clearly marked with persistent demo badges (`data-testid="class-d-demo-banner"`).
5. **No Secret Printing**: QA auth scripts (`scripts/qa-auth.mjs`) and credential checkers must output token validity and role lists only, never printing raw secrets.

## Failure-Mode Warnings
- **Parent Layout Hijacking**: Parent route returning a redirect without `<Outlet />` completely unmounts and starves all child routes.
- **Docker Engine Windows Pipes**: Ephemeral Docker containers on Windows can fail transiently with pipe errors. Query retry with timeout (`psql -tAc "SELECT 1;"`) is mandatory before issuing test assertions.
- **Harness vs Credential Confusion**: An unreachable backend (`ERR_CONNECTION_REFUSED`) manifests as a failed login attempt; scripts must distinguish transport unreachability from credential rejections.

---

## Phase 1 through 6: Core Capabilities & Surface Baseline

- [x] **T009-001**: Admin dashboard shell, navigation hierarchy, and tab layout structure established.  
  - **Path**: `src/routes/admin.tsx`, `src/routes/admin.index.tsx`  
  - **Verification**: `npx vitest run --project unit src/test/admin-routing.test.ts`

- [x] **T009-002**: Orders operating surface with status filtering, search, and action dispatch.  
  - **Path**: `src/routes/admin.orders.tsx`, `src/lib/admin.functions.ts`  
  - **Verification**: `npx vitest run --project unit src/test/admin-order-management.test.ts`

- [x] **T009-003**: Store catalog admin surface with product and variant management.  
  - **Path**: `src/routes/admin.store.products.tsx`, `src/routes/admin.store.products/`  
  - **Verification**: `npx vitest run --project unit src/test/store-product-schema.test.ts`

- [x] **T009-004**: Offers, promotions, and GWP management surface.  
  - **Path**: `src/routes/admin.store.offers.tsx`, `src/routes/admin.store.offers/`  
  - **Verification**: `npx vitest run --project unit src/test/store-e2e-comprehensive.test.ts`

---

## Phase 7: Convergence & Integrity Hardening

- [x] **T009-023**: Honest classification of admin tabs denied-side sweep; recorded 9 live HTTP 307 route probes and 6 live PostgREST 42501 proofs in `evidence/denied-side.md`.  
  - **Path**: `specs/009-admin-operating-surface/evidence/denied-side.md`, `src/test/admin-91-tabs-denied-side.test.ts`  
  - **Invariant**: No unverified tab is marked as runtime-verified.  
  - **Verification**: `npx vitest run --project unit src/test/admin-91-tabs-denied-side.test.ts`

- [x] **T009-024**: Deterministic headless QA authentication minting via `scripts/qa-auth.mjs`.  
  - **Path**: `scripts/qa-auth.mjs`  
  - **Invariant**: Validates roles (`['user', 'admin']`) without typing, printing, or exposing raw passwords.  
  - **Verification**: `node scripts/qa-auth.mjs --check` exits 0 with role confirmation.

- [ ] **T009-024a**: [P] [US1] Seed authenticated session in W0 Playwright spec using `node scripts/qa-auth.mjs --json`.  
  - **Path**: `e2e/admin-w0.spec.ts`  
  - **Depends on**: T009-024  
  - **Failure Mode**: Spec failing on dead server confused with credential invalidity.

- [x] **T009-025**: Verify `admin.analytics.tsx` carries 15 real Supabase reads and explicit Class A empty state.  
  - **Path**: `src/routes/admin.analytics.tsx`, `specs/009-admin-operating-surface/inventory/analytics.md`  
  - **Invariant**: Zero mock constants; explicit `<div data-testid="analytics-empty-state">` rendered on 0 onboarding events.  
  - **Verification**: `npx vitest run --project unit src/test/admin-analytics.test.ts`

- [x] **T009-026**: Document AI article generator on-demand trigger architectural boundary.  
  - **Path**: `specs/009-admin-operating-surface/inventory/seo-content.md`, `src/routes/admin.article-clusters.tsx`  
  - **Invariant**: Generator is manual on-demand only to prevent uncontrolled AI credit consumption.  
  - **Verification**: Source inspection & verified UI badges.

- [x] **T009-027**: Verify article publish gate is a fair guard with score calculation.  
  - **Path**: `src/lib/admin-articles.functions.ts`, `src/test/admin-article-publish-gate.test.ts`  
  - **Invariant**: Score >= 80 passes with "ok"; incomplete drafts blocked with actionable `fixHints`.  
  - **Verification**: `npx vitest run --project unit src/test/admin-article-publish-gate.test.ts` (100% pass).

- [ ] **T009-028**: Add admin keyboard reachability and tap-target remediation findings to presentation wave.  
  - **Path**: `specs/009-admin-operating-surface/evidence/presentation-audit.md`  
  - **Depends on**: Presentation audit data

- [ ] **T009-029**: Resolve reproduced defects: `/profile` hydration mismatch, offline shell fallback, and cold gated anonymous paint.  
  - **Path**: `src/routes/profile.tsx`, `src/routes/__root.tsx`

- [ ] **T009-030**: Update stale TestSprite fixture from "ILWIR Home Kit" to "ILWIR Obsidian Energy".  
  - **Path**: `.testsprite/`

- [ ] **T009-031**: Re-run production observations against frozen published commit SHA.  
  - **Depends on**: Owner production publish

- [ ] **T009-032**: Deduplicate lane evidence between parallel agent branches.

---

## Phase 8: Genuine 23505 & Class-B/C/D Resolution

- [x] **T009-033**: Replace mock Set with real ephemeral PostgreSQL 16 Alpine container in `hitpay-webhook-idempotency-sandbox.test.ts`.  
  - **Path**: `src/test/hitpay-webhook-idempotency-sandbox.test.ts`  
  - **Invariant**: True Postgres SQLSTATE 23505 returned by server on unique violation.  
  - **Verification**: `npx vitest run --project unit src/test/hitpay-webhook-idempotency-sandbox.test.ts` (5/5 passed, 10 consecutive runs).

- [x] **T009-034**: Execute negative control for 23505: drop unique constraint and verify duplicate is accepted.  
  - **Path**: `src/test/hitpay-webhook-idempotency-sandbox.test.ts`  
  - **Invariant**: Dropping constraint must cause duplicate to succeed, proving test does not fake-pass.  
  - **Verification**: Proven in test and negative control harness.

- [x] **T009-035**: Reconcile 27 Class-B admin rows in `inventory/class-b-reconciliation.md`.  
  - **Path**: `specs/009-admin-operating-surface/inventory/class-b-reconciliation.md`  
  - **Verification**: 16 Sound, 3 Static-by-design, 1 Harness artifact, 7 Needs-runtime documented.

- [x] **T009-036**: Class-C deep link tester validation and Class-D runtime banner.  
  - **Path**: `src/lib/deep-link-test.functions.ts`, `src/routes/admin.campaigns.tsx`, `src/test/admin-class-d-demo-label-runtime.test.tsx`  
  - **Invariant**: Missing targets throw validation error; parent layout renders `<Outlet />`; Class-D demo banner verified via DOM mount.  
  - **Verification**: `npx vitest run --project unit src/test/deep-link-tester-refusal.test.ts src/test/admin-class-d-demo-label-runtime.test.tsx`

- [ ] **T009-037**: Re-stamp W0 rows against single published SHA. (OWNER-GATED).

- [ ] **T009-038**: [P] Re-probe residual hydration bounces on clean build.

- [ ] **T009-039**: [P] Document reproduction workflow for QA report artifacts.
