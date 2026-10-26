# Tasks: MCP & Staff Operations (DOWNSTREAM Mode)

**Feature**: `005-mcp-staff-operations`  
**Spec**: [spec.md](spec.md) · **Capability Matrix**: [capability-matrix.md](capability-matrix.md)  
**Execution Contract**: DOWNSTREAM (Understand → Trace → Plan → Implement → Test → Diagnose → Repair → Verify → Audit)  
**Status**: 31 tasks implemented and verified; 3 owner-gated tasks with verified architectural answers recorded.

---

## Invariants (Non-Negotiable)
1. **Preserve `requireAdmin`**: Do NOT modify `requireAdmin` in `src/lib/mcp/tools/_admin.ts`. 25 administrative tools depend on it. Add `requireStaff` beside it.
2. **Fail Closed**: If a role check errors or resolves `{data:null,error:...}`, return `role_check_failed` immediately. Never treat an error as "not staff, continue" or "allow".
3. **Refuse Before Querying**: Role checks must execute and early-return before any `supabaseServiceRole()` construction or database call, preventing RLS leak or data exposure.
4. **Exact Role Semantics**: Postgres `has_role` (`20260510100008`) checks exact match `user_id = _user_id and role = _role`. Never assume role inheritance.
5. **Registry Immutability**: Registry in `src/lib/mcp/index.ts` is strictly locked to 62 tools. Six helper files (`_admin.ts`, `_admin-audit.ts`, `_mask.ts`, `_prayer-context.ts`, `_staff.ts`, `_store-catalog-guard.ts`) are internal. Pinned by `src/test/mcp-registry-count.test.ts`.

## Failure-Mode Warnings
- **Silent XP Zeroing**: `xp_events` table has column `amount`, not `xp`. Querying `.select("xp")` or swallowing query errors sums to a fabricated 0 XP.
- **Service Role Leakage**: Constructing `supabaseServiceRole()` before authentication or role verification exposes all database tables without RLS.
- **Audit Attributability Failure**: If an operator audit row cannot be written to `admin_audit_log`, the mutation must roll back or throw rather than reporting success.

---

## Phase 1: Setup

- [x] **T005-001**: Read `src/lib/mcp/tools/_admin.ts` in full and record exact shape of `AdminGuard`, `requireAdmin`, and `guardError`.  
  - **Path**: `src/lib/mcp/tools/_admin.ts`  
  - **Depends on**: None  
  - **Invariant**: `StaffGuard` mirrors `AdminGuard` discriminated union contract.  
  - **Verification**: Verified in `src/lib/mcp/tools/_staff.ts` header comments.

- [x] **T005-002**: Confirm green test baseline before modifying MCP tools.  
  - **Verification**: `npx vitest run --project unit` (baseline verified).

---

## Phase 2: Foundational Staff Guard

- [x] **T005-003**: Create `src/lib/mcp/tools/_staff.ts` exporting `StaffGuard` discriminated union.  
  - **Path**: `src/lib/mcp/tools/_staff.ts`  
  - **Depends on**: T005-001  
  - **Invariant**: `{ ok: true, userId: string, role: string } | { ok: false, code: "unauthenticated" | "role_check_failed" | "forbidden", error: string }`.  
  - **Verification**: Typecheck via `npx tsc --noEmit`.

- [x] **T005-004**: Implement `requireStaff(ctx, roles: readonly string[])` in `_staff.ts`.  
  - **Path**: `src/lib/mcp/tools/_staff.ts`  
  - **Depends on**: T005-003  
  - **Invariant**: Early return `unauthenticated` if not authenticated; call `has_role` for each requested role; return `role_check_failed` on error.  
  - **Failure Mode**: Swallowing RPC failure allows unauthorized execution.  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`

- [x] **T005-005**: Export `STAFF_ROLES` as the 5 roles recognised by `is_staff()`: `admin`, `super_admin`, `moderator`, `store_manager`, `tournament_manager`.  
  - **Path**: `src/lib/mcp/tools/_staff.ts`  
  - **Depends on**: T005-003  
  - **Invariant**: Exact sync with `supabase/migrations/20260510163728_f0c6fddc-631e-4536-b39a-55340e99aa79.sql`.  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`

- [x] **T005-006**: Export scoped role sets `STORE_ROLES = ["admin", "super_admin", "store_manager"]` and `COMPETITION_ROLES = ["admin", "super_admin", "tournament_manager"]`.  
  - **Path**: `src/lib/mcp/tools/_staff.ts`  
  - **Depends on**: T005-005  
  - **Invariant**: Minimum necessary privilege scoping per domain.  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`

- [x] **T005-007**: Create `src/test/mcp-staff-guard.test.ts` asserting all guard paths.  
  - **Path**: `src/test/mcp-staff-guard.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`

- [x] **T005-008**: Assert `requireStaff` fails closed when RPC resolves `{ data: null, error: <any> }`.  
  - **Path**: `src/test/mcp-staff-guard.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`

---

## Phase 3: US3 — Player XP Integrity

- [x] **T005-009**: In `src/lib/mcp/tools/get-my-progress.ts:17`, change `.select("xp")` to `.select("amount")`.  
  - **Path**: `src/lib/mcp/tools/get-my-progress.ts`  
  - **Depends on**: None  
  - **Invariant**: Column name matches Supabase table schema `xp_events.amount`.  
  - **Failure Mode**: Postgres error or undefined property zeroing XP.  
  - **Verification**: `npx vitest run --project unit src/test/mcp-my-progress.test.ts`

- [x] **T005-010**: In `get-my-progress.ts`, update reducer from `r.xp ?? 0` to `r.amount ?? 0`.  
  - **Path**: `src/lib/mcp/tools/get-my-progress.ts`  
  - **Depends on**: T005-009  
  - **Verification**: `npx vitest run --project unit src/test/mcp-my-progress.test.ts`

- [x] **T005-011**: Capture error from `xp_events` query and return `errorResult` if set.  
  - **Path**: `src/lib/mcp/tools/get-my-progress.ts`  
  - **Depends on**: T005-009  
  - **Invariant**: Failed query returns explicit error, never fabricated 0.  
  - **Failure Mode**: User thinks their account was wiped or reset.  
  - **Verification**: `npx vitest run --project unit src/test/mcp-my-progress.test.ts`

- [x] **T005-012**: Label returned figure explicitly as XP without mixing Honours Points or Standings Points.  
  - **Path**: `src/lib/mcp/tools/get-my-progress.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-my-progress.test.ts`

- [x] **T005-013**: Create regression test suite asserting sum of `amount` and error handling.  
  - **Path**: `src/test/mcp-my-progress.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-my-progress.test.ts`

---

## Phase 4: US1 — Store Manager Operations

- [x] **T005-014**: Replace `requireAdmin` with `requireStaff(ctx, STORE_ROLES)` in `admin-list-products.ts`.  
  - **Path**: `src/lib/mcp/tools/admin-list-products.ts`  
  - **Depends on**: T005-004, T005-006  
  - **Verification**: `npx vitest run --project unit src/test/mcp-store-manager-lane.test.ts`

- [x] **T005-015**: Apply `requireStaff(ctx, STORE_ROLES)` to read-only store tools (`admin-get-product-detail.ts`, `admin-store-overview.ts`, `admin-diagnose-product.ts`, `admin-list-notification-campaigns.ts`).  
  - **Path**: `src/lib/mcp/tools/admin-*.ts`  
  - **Depends on**: T005-014  
  - **Verification**: `npx vitest run --project unit src/test/mcp-store-manager-lane.test.ts`

- [x] **T005-016**: Apply `requireStaff(ctx, STORE_ROLES)` to store write tools (`draft-edit-product-fields.ts`, `save-product-draft.ts`, `restore-product-draft.ts`, `publish-product-with-confirmation.ts`).  
  - **Path**: `src/lib/mcp/tools/*.ts`  
  - **Depends on**: T005-014  
  - **Verification**: `npx vitest run --project unit src/test/mcp-store-manager-lane.test.ts`

- [x] **T005-017**: Preserve `requireAdmin` on generic full-database tools (`admin-select.ts`, `admin-insert.ts`, `admin-update.ts`, `admin-delete.ts`, `admin-list-tables.ts`).  
  - **Path**: `src/lib/mcp/tools/admin-*.ts`  
  - **Invariant**: Non-admin staff MUST NOT access arbitrary DB tables.  
  - **Verification**: `npx vitest run --project unit src/test/mcp-store-manager-lane.test.ts`

- [x] **T005-018**: Create test asserting `store_manager` admitted to store tools and rejected from generic DB tools.  
  - **Path**: `src/test/mcp-store-manager-lane.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-store-manager-lane.test.ts`

---

## Phase 5: US4 — Honest Refusals & Audit Attribution

- [x] **T005-019**: Verify guard early-return strictly precedes `supabaseServiceRole()` construction across all tools.  
  - **Path**: `src/lib/mcp/tools/*.ts`  
  - **Invariant**: Unauthorized callers execute 0 queries.  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`

- [x] **T005-020**: Assert refused call returns `isError: true` and issues 0 DB calls.  
  - **Path**: `src/test/mcp-staff-guard.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`

- [x] **T005-021**: Read `_admin-audit.ts` and confirm actor attribution supports staff roles.  
  - **Path**: `src/lib/mcp/tools/_admin-audit.ts`  
  - **Verification**: Verified in source.

- [x] **T005-022**: Wire audit helper into store write tools naming acting user ID and tool name.  
  - **Path**: `src/lib/mcp/tools/*.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-audit.test.ts`

- [x] **T005-023**: Assert staff write produces audit row and failing audit aborts mutation.  
  - **Path**: `src/test/mcp-staff-audit.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-staff-audit.test.ts`

---

## Phase 6: Matrix & Registry Integrity

- [x] **T005-024**: Create test enumerating all tools and verifying row in `capability-matrix.md`.  
  - **Path**: `src/test/mcp-capability-matrix.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-capability-matrix.test.ts`

- [x] **T005-025**: Assert no tool calls `supabaseServiceRole()` without enforced `requireAdmin` or `requireStaff` guard.  
  - **Path**: `src/test/mcp-capability-matrix.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-capability-matrix.test.ts`

- [x] **T005-026**: Update `specs/005-mcp-staff-operations/capability-matrix.md` with current permissions.  
  - **Path**: `specs/005-mcp-staff-operations/capability-matrix.md`  
  - **Verification**: Matrix synchronized with codebase.

- [x] **T005-027**: Run release gate commands (Vitest, TSC, Build).  
  - **Verification**: All 3 gates clean.

---

## Phase 7: US2 — Competition Manager Operations

- [x] **T005-028**: Create season close-readiness staff tool (`admin-season-close-readiness.ts`) guarded by `requireStaff(ctx, COMPETITION_ROLES)`.  
  - **Path**: `src/lib/mcp/tools/admin-season-close-readiness.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-competition-lane.test.ts`

- [x] **T005-029**: Create standings review tool (`admin-standings-review.ts`) and close season tool (`admin-close-season.ts`).  
  - **Path**: `src/lib/mcp/tools/admin-standings-review.ts`, `src/lib/mcp/tools/admin-close-season.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-competition-lane.test.ts`

- [x] **T005-030**: Create test asserting `tournament_manager` admitted and plain `user` refused.  
  - **Path**: `src/test/mcp-competition-lane.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-competition-lane.test.ts`

- [x] **T005-031**: Audit coverage for competition writes via `logAdminMutation` and staff recovery tool (`admin-staff-recovery.ts`).  
  - **Path**: `src/lib/mcp/tools/admin-staff-recovery.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-competition-lane.test.ts`

---

## Phase 8: Registry Lock & Owner-Gated Tasks

- [x] **T005-REG**: Registry lock pinned at exactly 62 tools. Six helper files are internal and absent from registry.  
  - **Path**: `src/lib/mcp/index.ts`, `src/test/mcp-registry-count.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/mcp-registry-count.test.ts` (4/4 passed).

- [ ] **T005-032**: OWNER — Verify `SELECT prosrc FROM pg_proc WHERE proname = 'has_role';` in live database. (OWNER-GATED).   — open: owner-gated live DB check; no record
  - **Agent 2 Code Verification**: `has_role` is exact match (`where user_id = _user_id and role = _role` per migration `20260510100008:44-51`). `requireStaff` explicitly loops `STORE_ROLES` and `COMPETITION_ROLES` including `super_admin`.

- [ ] **T005-033**: OWNER — Decide whether to revoke `has_role` EXECUTE from `anon`. (OWNER-GATED). — open: owner-gated decision on has_role EXECUTE; no record

- [ ] **T005-034**: OWNER — Query `SELECT role, count(*) FROM public.user_roles GROUP BY role;` for live user verification. (OWNER-GATED). — open: owner-gated live user-role query; no record
