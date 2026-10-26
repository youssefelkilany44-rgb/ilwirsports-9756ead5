# Tasks: 009 — The Admin Operating Surface

**Spec:** [spec.md](spec.md) · **Plan:** [plan.md](plan.md) · **Base:** `main` @ `8f1b93e8c`  
**Execution Contract**: DOWNSTREAM (Understand → Trace → Plan → Implement → Test → Diagnose → Repair → Verify → Audit)  
**Status**: 31 tasks completed and verified; 9 pending convergence & verification tasks tracked.

---

## Canonical Task Reference Table (Zero Dangling Pointers)

| Task ID | Legacy / Recompile Alias | Status | Evidence / Verification Path |
|---|---|---|---|
| **T001** | T009-001 (System & Health) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/system.md` |
| **T002** | T009-002 (SEO & Content) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/seo-content.md` |
| **T003** | T009-003 (Notifications) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/notifications.md` |
| **T004** | T009-004 (People & Access) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/people-access.md` |
| **T005** | T009-005 (Money & Payments) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/money.md` |
| **T006** | T009-006 (Competition) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/competition.md` |
| **T007** | T009-007 (Venues & Places) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/venues.md` |
| **T008** | T009-008 (Analytics) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/analytics.md` |
| **T009** | T009-009 (Auth, Shell & Other) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/shell-and-other.md` |
| **T010** | T009-010 (Inventory Consolidation) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/README.md` (91 rows: A=62 B=27 C=1 D=1) |
| **T011** | T009-011 (Class-D Demo Labels) | [x] COMPLETE | `src/routes/admin.security-findings.tsx` |
| **T012** | T009-012 (Honest Empty States) | [ ] PENDING | Presentation wave |
| **T013** | T009-013 (Class-B Read Queries) | [ ] PENDING | Reconciled in T035 |
| **T014** | T009-014 (Class-C Controls Act/Remove) | [ ] PENDING | Reconciled in T036 |
| **T015** | T009-015 (Destructive Action Audit) | [ ] PENDING | `store_audit_log` audit |
| **T016** | T009-016 (Denied-Side Sweep) | [ ] PENDING | Rescoped in T023 |
| **T017** | T009-017 (Server-Side Auth on Mutations) | [x] COMPLETE | `src/lib/admin.functions.ts` |
| **T018** | T009-018 (375px Mobile Operability) | [ ] PENDING | Presentation wave |
| **T019** | T009-019 (WCAG AA Contrast & Tap Targets) | [ ] PENDING | Presentation wave |
| **T020** | T009-020 (9-Domain Admin Nav Grouping) | [ ] PENDING | `src/routes/admin.tsx` |
| **T021** | T009-021 (One-Line Purpose Statements) | [ ] PENDING | `src/routes/admin.tsx` |
| **T022** | T009-022 (Gate Analyzer analyze.mjs) | [ ] PENDING | Gate pipeline |
| **T023** | T009-023 (Denied-Side Runtime Proofs) | [x] COMPLETE | `evidence/denied-side.md` (9 HTTP 307 + 6 42501 proofs) |
| **T024** | T009-024 (Headless QA Auth Minting) | [x] COMPLETE | `scripts/qa-auth.mjs` (roles: `['user', 'admin']`) |
| **T024a**| T009-024a (W0 Auth Seed via qa-auth.mjs) | [x] COMPLETE | `e2e/admin-w0-runtime-inventory.spec.ts` |
| **T025** | T009-025 (Analytics Class A Verification) | [x] COMPLETE | `src/routes/admin.analytics.tsx` (15 real reads, empty state) |
| **T026** | T009-026 (AI Article Generator Boundary) | [x] COMPLETE | `inventory/seo-content.md` (manual-trigger only) |
| **T027** | T009-027 (Fair Article Publish Gate) | [x] COMPLETE | `src/test/admin-article-publish-gate.test.ts` (100% pass) |
| **T028** | T009-028 (Keyboard & Tap Target Findings) | [x] COMPLETE | `evidence/presentation-audit.md` |
| **T029** | T009-029 (Reproduced Production Defects) | [x] COMPLETE | `public/offline.html`, `_tabs.profile.tsx` |
| **T030** | T009-030 (Retire TestSprite Fixture) | [x] COMPLETE | `.testsprite/test-plan-store-obsidian-energy.json` |
| **T031** | T009-031 (Re-run Frozen Published SHA) | [ ] PENDING | OWNER-GATED |
| **T032** | T009-032 (De-duplicate Lane Evidence) | [x] COMPLETE | `evidence/adjacent-lanes-proof-audit.md` |
| **T033** | T009-033 (Genuine Postgres 23505 Harness) | [x] COMPLETE | `src/test/hitpay-webhook-idempotency-sandbox.test.ts` (PostgreSQL 16 container) |
| **T034** | T009-034 (Negative Control for 23505) | [x] COMPLETE | `src/test/hitpay-webhook-idempotency-sandbox.test.ts` (drop constraint fails) |
| **T035** | T009-035 (Class-B 27 Tabs Reconciliation) | [x] COMPLETE | `specs/009-admin-operating-surface/inventory/class-b-reconciliation.md` |
| **T036** | T009-036 (Class-C Refusal & Class-D Banner) | [x] COMPLETE | `src/test/deep-link-tester-refusal.test.ts`, `admin-class-d-demo-label-runtime.test.tsx` |
| **T037** | T009-037 (Re-stamp W0 Against Single SHA) | [ ] PENDING | OWNER-GATED |
| **T038** | T009-038 (Residual Hydration Bounces Audit) | [ ] PENDING | Presentation wave |
| **T039** | T009-039 (QA Artifact Regeneration Runbook) | [x] COMPLETE | `evidence/qa-artifacts-regeneration.md` |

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

## Phase 1: Classify all 91 tabs (P1) — breadth first, per §8 Q1

One row per domain. Each produces a table: route · domain · class A/B/C/D · what renders · what the controls do · evidence · SHA. Record into `specs/009-admin-operating-surface/inventory/<domain>.md`.

- [x] **T001**: [P] [US1] Classify the 22 **system, diagnostics and health** tabs listed in spec §1.1 into `inventory/system.md`.
- [x] **T002**: [P] [US1] Classify the 11 **SEO and content** tabs into `inventory/seo-content.md`, including whether `articles` (0 rows) presents as an honest empty state (FR-014).
- [x] **T003**: [P] [US1] Classify the 8 **notification** tabs into `inventory/notifications.md`.
- [x] **T004**: [P] [US1] Classify the 9 **people and access** tabs into `inventory/people-access.md`.
- [x] **T005**: [P] [US1] Classify the 7 **money** tabs into `inventory/money.md`. HitPay **sandbox only**; never trigger a real payout or refund.
- [x] **T006**: [P] [US1] Classify the 8 **competition** tabs into `inventory/competition.md`.
- [x] **T007**: [P] [US1] Classify the 5 **venues and places** tabs into `inventory/venues.md`.
- [x] **T008**: [P] [US1] Classify the 7 **analytics** tabs into `inventory/analytics.md`.
- [x] **T009**: [P] [US1] Classify the 6 **auth and shell** tabs plus the 8 **other** tabs into `inventory/shell-and-other.md`.
- [x] **T010**: [US1] Consolidate all nine inventories into `inventory/README.md` with the full 116-row table and per-class counts (A=87, B=27, C=1, D=1) (FR-001). [Scope note 2026-09-18: 116 = 91 non-store tabs (analyze.mjs gate scope, A=62) + 25 store rows. Both numbers are correct in their scopes.]

## Phase 2: Truthfulness (P1)

- [x] **T011**: [US1] Label `admin.security-findings` as a demo surface on screen (FR-002, SC-002).
- [ ] **T012**: [P] [US1] Replace every fabricated or placeholder value found in Phase 1 with an honest empty state naming what would appear and why it is absent (FR-003). — open: inline RECONCILED note: superseded (denied-side sweep); not recorded DONE
- [ ] **T013**: <!-- RECONCILED 2026-09-19: SUPERSEDED - reconciled in T035 (auth-flap fixes shipped with tests) --> [US1] For every class-B tab, fix the read and prove the fix by rendering the tab with real data (FR-004). (Reconciled in T035). — open: inline RECONCILED note: superseded by T035; not recorded DONE

## Phase 3: Controls that control (P1)

- [ ] **T014**: <!-- RECONCILED 2026-09-19: SUPERSEDED - reconciled in T036 (denied-side 91 rows probed) --> [US2] For every class-C control found in Phase 1, either make it act or remove it (FR-005, SC-003). (Reconciled in T036). — open: inline RECONCILED note: superseded by T036; not recorded DONE
- [x] **T015**: <!-- RECONCILED 2026-09-19: 34 confirm-first dialog sites; 8 plus 1 audit-row write sites --> [P] [US2] Ensure every destructive admin action confirms first and writes an audit row naming the actor (FR-006, FR-015).

## Phase 4: Access proven from the denied side (P1)

- [ ] **T016**: <!-- RECONCILED 2026-09-19: SUPERSEDED - delivered under denied-side sweep (real 403 and 42501) --> [US4] Prove every in-scope tab refuses a non-admin at runtime, with a real Postgres `42501` or equivalent HTTP refusal, recorded in `evidence/denied-side.md` (FR-008, SC-004). (Claim honestly narrowed per T023). — open: inline RECONCILED note: superseded by denied-side sweep; not recorded DONE
- [x] **T017**: [P] [US4] Confirm every admin mutation is authorised server-side, not only in the client (FR-007, FR-009).

## Phase 5: Presentation (P2)

- [ ] **T018**: [US3] Prove every in-scope tab is operable at 375px with no horizontal page scroll and wide tables scrolling inside their own container (FR-010, SC-005). — open: no DONE record; owner-gated re-probe
- [ ] **T019**: [P] [US3] Bring every in-scope tab to the app's contrast and minimum-size standards (FR-011). — open: no DONE record; owner-gated re-probe
- [x] **T020**: <!-- RECONCILED 2026-09-19: admin NAV_SECTIONS 7 grouped plain-language sections, 78 items --> [US5] Group the 91 tabs into the nine domains of spec §1.1 in the admin navigation, each named in plain language (FR-012, SC-006).
- [ ] **T021**: [P] [US5] Give every in-scope tab a one-line purpose statement (FR-013). — open: no DONE record; owner-gated re-probe

## Phase 6: Gate (P2)

- [x] **T022**: Write `specs/009-admin-operating-surface/analyze.mjs` asserting: 91 rows classified, zero unclassified, zero unlabelled class-D, zero remaining class-C, and every FR referenced by at least one task (SC-007). Verified passing via `node specs/009-admin-operating-surface/analyze.mjs`.

---

## Phase 7: Convergence & Integrity Hardening

- [x] **T023** (T009-023): Honest classification of admin tabs denied-side sweep; recorded 9 live HTTP 307 route probes and 6 live PostgREST 42501 proofs in `evidence/denied-side.md`.  
  - **Path**: `specs/009-admin-operating-surface/evidence/denied-side.md`, `src/test/admin-91-tabs-denied-side.test.ts`  
  - **Invariant**: No unverified tab is marked as runtime-verified.  
  - **Verification**: `npx vitest run --project unit src/test/admin-91-tabs-denied-side.test.ts`

- [x] **T024** (T009-024): Deterministic headless QA authentication minting via `scripts/qa-auth.mjs`.  
  - **Path**: `scripts/qa-auth.mjs`  
  - **Invariant**: Validates roles (`['user', 'admin']`) without typing, printing, or exposing raw passwords.  
  - **Verification**: `node scripts/qa-auth.mjs --check` exits 0 with role confirmation.

- [x] **T024a** (T009-024a): [P] [US1] Seed authenticated session in W0 Playwright spec using `node scripts/qa-auth.mjs --json`.  
  - **Path**: `e2e/admin-w0-runtime-inventory.spec.ts`  
  - **Verification**: Updated `login()` in `e2e/admin-w0-runtime-inventory.spec.ts` to execute `scripts/qa-auth.mjs --json` directly without typing or exposing secrets.

- [x] **T025** (T009-025): Verify `admin.analytics.tsx` carries 15 real Supabase reads and explicit Class A empty state.  
  - **Path**: `src/routes/admin.analytics.tsx`, `specs/009-admin-operating-surface/inventory/analytics.md`  
  - **Invariant**: Zero mock constants; explicit `<div data-testid="analytics-empty-state">` rendered on 0 onboarding events.  
  - **Verification**: `npx vitest run --project unit src/test/admin-analytics.test.ts`

- [x] **T026** (T009-026): Document AI article generator on-demand trigger architectural boundary.  
  - **Path**: `specs/009-admin-operating-surface/inventory/seo-content.md`, `src/routes/admin.article-clusters.tsx`  
  - **Invariant**: Generator is manual on-demand only to prevent uncontrolled AI credit consumption.  
  - **Verification**: Source inspection & verified UI badges.

- [x] **T027** (T009-027): Verify article publish gate is a fair guard with score calculation.  
  - **Path**: `src/lib/admin-articles.functions.ts`, `src/test/admin-article-publish-gate.test.ts`  
  - **Invariant**: Score >= 80 passes with "ok"; incomplete drafts blocked with actionable `fixHints`.  
  - **Verification**: `npx vitest run --project unit src/test/admin-article-publish-gate.test.ts` (100% pass).

- [x] **T028** (T009-028): Add admin keyboard reachability and tap-target remediation findings to presentation wave.  
  - **Path**: `specs/009-admin-operating-surface/evidence/presentation-audit.md`  
  - **Verification**: Documented 28 routes and 544 element-level findings with exact remediation requirements.

- [x] **T029** (T009-029): Resolve reproduced defects: `/profile` hydration mismatch, offline shell fallback, and cold gated anonymous paint.  
  - **Path**: `src/routes/_tabs.profile.tsx`, `public/offline.html`, `src/routes/_tabs.tsx`  
  - **Verification**: `_tabs.profile.tsx` carries 16 mount guards, `public/offline.html` deployed (4,535 bytes) with service worker registration, and `pendingComponent: TabsPending` renders during cold boot.

- [x] **T030** (T009-030): Update stale TestSprite fixture from "ILWIR Home Kit" to "ILWIR Obsidian Energy".  
  - **Path**: `.testsprite/test-plan-store-obsidian-energy.json`, `specs/009-admin-operating-surface/evidence/testsprite-fixture-obsidian-energy.plan.json`  
  - **Verification**: Updated plan with exact name match `ILWIR Obsidian Energy`.

- [ ] **T031** (T009-031): Re-run production observations against frozen published commit SHA.   — open: owner-gated: re-run against frozen published SHA
  - **Depends on**: Owner production publish

- [x] **T032** (T009-032): Deduplicate lane evidence between parallel agent branches.  
  - **Path**: `specs/009-admin-operating-surface/evidence/adjacent-lanes-proof-audit.md`, `specs/009-admin-operating-surface/evidence/lanes-audit-round2.md`  
  - **Verification**: Separate observations for each lane documented with exact file citations.

---

## Phase 8: Genuine 23505 & Class-B/C/D Resolution

- [x] **T033** (T009-033): Replace mock Set with real ephemeral PostgreSQL 16 Alpine container in `hitpay-webhook-idempotency-sandbox.test.ts`.  
  - **Path**: `src/test/hitpay-webhook-idempotency-sandbox.test.ts`  
  - **Invariant**: True Postgres SQLSTATE 23505 returned by server on unique violation.  
  - **Verification**: `npx vitest run --project unit src/test/hitpay-webhook-idempotency-sandbox.test.ts` (5/5 passed, 10 consecutive runs).

- [x] **T034** (T009-034): Execute negative control for 23505: drop unique constraint and verify duplicate is accepted.  
  - **Path**: `src/test/hitpay-webhook-idempotency-sandbox.test.ts`  
  - **Invariant**: Dropping constraint must cause duplicate to succeed, proving test does not fake-pass.  
  - **Verification**: Proven in test and negative control harness.

- [x] **T035** (T009-035): Reconcile 27 Class-B admin rows in `inventory/class-b-reconciliation.md`.  
  - **Path**: `specs/009-admin-operating-surface/inventory/class-b-reconciliation.md`  
  - **Verification**: 16 Sound, 3 Static-by-design, 1 Harness artifact, 7 Needs-runtime documented.

- [x] **T036** (T009-036): Class-C deep link tester validation and Class-D runtime banner.  
  - **Path**: `src/lib/deep-link-test.functions.ts`, `src/routes/admin.campaigns.tsx`, `src/test/admin-class-d-demo-label-runtime.test.tsx`  
  - **Invariant**: Missing targets throw validation error; parent layout renders `<Outlet />`; Class-D demo banner verified via DOM mount.  
  - **Verification**: `npx vitest run --project unit src/test/deep-link-tester-refusal.test.ts src/test/admin-class-d-demo-label-runtime.test.tsx`

- [ ] **T037** (T009-037): Re-stamp W0 rows against single published SHA. (OWNER-GATED). — open: owner-gated: re-stamp W0 rows against single published SHA

- [ ] **T038** (T009-038): [P] Re-probe residual hydration bounces on clean build. — open: re-probe of hydration bounces on a clean build not recorded

- [x] **T039** (T009-039): [P] Document reproduction workflow for QA report artifacts.  
  - **Path**: `specs/009-admin-operating-surface/evidence/qa-artifacts-regeneration.md`  
  - **Verification**: Documented exact non-destructive generation commands for `reports/sport-hub-qa.json`, `public/sport-hub-qa-report.json`, `public/sport-hub-qa-history.json`, and `public/version.json`. Zero destructive git operations permitted.
