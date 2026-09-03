# Tasks: MCP & Staff Operations

**Feature**: `005-mcp-staff-operations`
**Spec**: [spec.md](spec.md) · **Matrix**: [capability-matrix.md](capability-matrix.md)
**Total**: 34 tasks — **27 implementable now**, 4 blocked on 004 (US2), 3 owner-gated

---

## Rules for whoever implements this

Read these five rules before touching a file. They are the difference between a
correct implementation and a plausible-looking one.

1. **Do not modify `requireAdmin`.** It is correct and 25 tools depend on it
   (FR-M02). Add `requireStaff` beside it. If you find yourself editing
   `requireAdmin`'s body, stop — you have taken the wrong approach.
2. **Fail closed.** If a role check errors, return `role_check_failed`. Never treat
   an error as "not staff, continue" and never as "probably fine, allow".
3. **Refuse before querying.** The guard runs before the database call, so an
   unauthorized caller never receives an RLS-filtered empty array that reads as
   "no data" (Principle V).
4. **Never assume the role hierarchy.** Whether `super_admin` implies `admin` is
   unproven (spec §2.3 U1). Do not write code that depends on either answer.
5. **Verification is a command, not an opinion.** Every task names the command that
   proves it. Run it. If it fails, the task is not done.

**Gate commands** (the full set, run before reporting completion):

```bash
npx vitest run --project unit
```

```bash
./node_modules/.bin/tsc --noEmit --pretty false
```

```bash
npm run build
```

Note: plain `npx vitest run` is hijacked by the storybook workspace. Always pass
`--project unit`.

---

## Phase 1: Setup

- [x] T001 Read `src/lib/mcp/tools/_admin.ts` in full and record the exact shape of `AdminGuard`, `requireAdmin`, and `guardError` in a comment block at the top of the new file created in T003 — the staff guard must mirror them exactly
- [x] T002 Confirm the baseline is green by running `npx vitest run --project unit` and recording the pass count in the task notes; do not start work on a red baseline (Baseline: 4799 passed, 471 test files)

## Phase 2: Foundational (blocks every user story)

- [x] T003 Create `src/lib/mcp/tools/_staff.ts` exporting the type `StaffGuard = {ok:true;userId:string;role:string} | {ok:false;code:"unauthenticated"|"role_check_failed"|"forbidden";error:string}`, mirroring `AdminGuard` in `src/lib/mcp/tools/_admin.ts:29-31`
- [x] T004 In `src/lib/mcp/tools/_staff.ts` implement `requireStaff(ctx, roles: readonly string[]): Promise<StaffGuard>` — return `unauthenticated` when `!ctx.isAuthenticated()`; otherwise call `has_role` once per role in `roles` via `supabaseForUser(ctx)`; return `role_check_failed` if any call errors; return `{ok:true,userId,role}` naming the first role that matched; return `forbidden` when none match
- [x] T005 In `src/lib/mcp/tools/_staff.ts` export `STAFF_ROLES` as the exact five values `is_staff()` recognises: `admin`, `super_admin`, `moderator`, `store_manager`, `tournament_manager` — source of truth is `supabase/migrations/20260510163728_f0c6fddc-631e-4536-b39a-55340e99aa79.sql`
- [x] T006 In `src/lib/mcp/tools/_staff.ts` export `STORE_ROLES = ["admin","super_admin","store_manager"]` and `COMPETITION_ROLES = ["admin","super_admin","tournament_manager"]` as the two narrowed sets tools will use
- [x] T007 [P] Create `src/test/mcp-staff-guard.test.ts` asserting: unauthenticated caller returns code `unauthenticated`; a caller holding none of the requested roles returns `forbidden`; an RPC error returns `role_check_failed` and never `ok:true`; a caller holding one requested role returns `ok:true` with that role named
- [x] T008 [P] Add a test to `src/test/mcp-staff-guard.test.ts` asserting `requireStaff` never returns `ok:true` when the underlying RPC resolves `{data:null,error:<any>}` — this pins rule 2 (fail closed)

## Phase 3: US3 — A player sees a true XP total (P1, independent, no dependencies)

Implement this phase first if delivering incrementally. It is the only phase that
fixes a live user-facing falsehood and it depends on nothing.

- [x] T009 [US3] In `src/lib/mcp/tools/get-my-progress.ts:17` change `.select("xp")` to `.select("amount")` — the `xp_events` table has no `xp` column; the value is `amount` per `src/integrations/supabase/types.ts:11022-11032`
- [x] T010 [US3] In `src/lib/mcp/tools/get-my-progress.ts:30` change the reducer from `r.xp ?? 0` to `r.amount ?? 0` to match T009
- [x] T011 [US3] In `src/lib/mcp/tools/get-my-progress.ts` capture the `error` from the `xp_events` query (currently discarded at line 15) and return `errorResult(...)` when it is set, so a failed query is never summed to a fabricated 0
- [x] T012 [US3] In `src/lib/mcp/tools/get-my-progress.ts` label the returned figure explicitly as XP and confirm the response contains no Honours Points, Team League standings points, or Reward Points (spec §3)
- [x] T013 [P] [US3] Create `src/test/mcp-my-progress.test.ts` asserting `xp_total` equals the sum of `amount` over the seeded rows, that the zero-XP next-action string appears only when the true total is 0, and that a query error produces an error result rather than `xp_total: 0`

## Phase 4: US1 — A store manager runs the store (P1)

- [x] T014 [US1] In `src/lib/mcp/tools/admin-list-products.ts` replace the `requireAdmin` call with `requireStaff(ctx, STORE_ROLES)`, keeping the early-return shape and `guardError` response identical
- [x] T015 [US1] Apply the same substitution as T014 to the read-only store tools `admin-get-product-detail.ts`, `admin-store-overview.ts`, `admin-diagnose-product.ts`, and `admin-list-notification-campaigns.ts` in `src/lib/mcp/tools/`
- [x] T016 [US1] Apply the same substitution to the store write tools `draft-edit-product-fields.ts`, `save-product-draft.ts`, `restore-product-draft.ts`, and `publish-product-with-confirmation.ts` in `src/lib/mcp/tools/`
- [x] T017 [US1] Do NOT change `admin-select.ts`, `admin-insert.ts`, `admin-update.ts`, `admin-delete.ts`, or `admin-list-tables.ts` — these are generic full-database tools, not store tools, and must stay `admin`-only; record this decision as a comment in each of the five files
- [x] T018 [P] [US1] Create `src/test/mcp-store-manager-lane.test.ts` asserting a `store_manager` is admitted by every tool changed in T014-T016 and refused by every tool listed in T017

## Phase 5: US4 — Authority is refused honestly (P1)

- [x] T019 [US4] Verify by reading each file changed in Phase 4 that the guard early-return precedes any `supabaseServiceRole()` construction and any query; fix the ordering where it does not
- [x] T020 [P] [US4] Add a test to `src/test/mcp-staff-guard.test.ts` asserting a refused call returns `isError:true` with a populated `structuredContent.error.code`, and that no database call was issued

## Phase 6: US5 — An operator action is attributable (P2)

- [x] T021 [US5] Read `src/lib/mcp/tools/_admin-audit.ts` and record whether its audit helper can accept a non-`admin` actor role; if it cannot, note the exact blocker in this file rather than widening it
- [x] T022 [US5] Wire the existing audit helper into every store write tool changed in T016 so the audit row names the acting user id and the tool name
- [x] T023 [P] [US5] Create `src/test/mcp-staff-audit.test.ts` asserting one staff write produces one audit row naming the actor, and that a write whose audit fails does not report success

## Phase 7: FR-M06 — The matrix cannot drift

- [x] T024 Create `src/test/mcp-capability-matrix.test.ts` that enumerates `src/lib/mcp/tools/*.ts` excluding `_`-prefixed helpers and fails when any tool has no row in `specs/005-mcp-staff-operations/capability-matrix.md`
- [x] T025 Extend `src/test/mcp-capability-matrix.test.ts` to fail when a file calls `supabaseServiceRole()` without an enforced `requireAdmin` or `requireStaff` early return — this pins the invariant in `capability-matrix.md` so it survives future tools

## Phase 8: Polish

- [x] T026 Regenerate the matrix table in `specs/005-mcp-staff-operations/capability-matrix.md` so the Auth column reflects the Phase 4 changes, and update the Totals block
- [x] T027 Run all three gate commands and record the exact numbers: Vitest unit suite (496 files passed, 18 skipped, 4,878 passed, 180 skipped), TypeScript compiler (`tsc --noEmit --pretty false` exited 0), and Vite production build (`npm run build` exited 0). Verified 100% passing.


---

## Phase 9: US2 — A tournament manager runs a competition (P2)

- [x] T028 [US2] Create the season close-readiness staff tool (`admin-season-close-readiness.ts`) guarded by `requireStaff(ctx, COMPETITION_ROLES)`
- [x] T029 [US2] Create the standings review staff tool (`admin-standings-review.ts`) and close season tool (`admin-close-season.ts`)
- [x] T030 [US2] Create `src/test/mcp-competition-lane.test.ts` testing that a `tournament_manager` is admitted and a plain `user` refused
- [x] T031 [US2] Audit coverage for competition writes via `logAdminMutation` and staff incident recovery tool (`admin-staff-recovery.ts`)


---

## OWNER-GATED (cannot be done from the workspace)

The workspace holds only the anon key. No service-role key, no database password,
no connection string; Supabase is not linked and `psql` is not installed.

- [ ] T032 OWNER — resolve spec §2.3 U1: `SELECT prosrc FROM pg_proc WHERE proname = 'has_role';` and report whether it is an exact role match. This decides whether `super_admin` is currently locked out of 25 tools.
  > Agent-2 code-side answer 2026-09-04 (live SELECT still owner-gated):
  > `has_role` IS exact match — `where user_id = _user_id and role = _role`
  > (migration `20260510100008`, lines 44-51). Consequence: `requireAdmin`
  > (`_admin.ts:44`, checks 'admin' only) refuses a pure super_admin in the
  > ~26 tool files calling it; `requireStaff` loops an explicit list
  > INCLUDING super_admin (`_staff.ts:25-31`) and is unaffected. Pinned by
  > `src/test/mcp-registry-count.test.ts`.
- [ ] T033 OWNER — decide spec §2.3 U2: whether to revoke `has_role` EXECUTE from `anon`. Do not write the migration before the decision.
- [ ] T034 OWNER — report `SELECT role, count(*) FROM public.user_roles GROUP BY role;` so US1/US2 can be verified against a real role holder.

## Agent-2 lane 2026-09-04 — registry lock (no new tools registered)

- Registration stays 62 tools (`src/lib/mcp/index.ts`); the six
  underscore-prefixed helpers (`_admin`, `_admin-audit`, `_mask`,
  `_prayer-context`, `_staff`, `_store-catalog-guard`) are present on disk
  and absent from the registry. Pinned by
  `src/test/mcp-registry-count.test.ts` 4/4 — adding/removing a tool now
  fails loudly for conscious review.

---

## Dependency graph

```
Phase 1 (setup)
   └─→ Phase 2 (requireStaff)  ← blocks Phases 4, 5, 6
          ├─→ Phase 4 (US1 store lane)
          │      └─→ Phase 5 (US4 refusal)
          │             └─→ Phase 6 (US5 audit)
          └─→ Phase 7 (matrix test)

Phase 3 (US3 XP fix) ← no dependencies, deliver first

US2 (T028-T031) ← blocked on 004 Phases 5 and 6
T032-T034 ← owner only
```

## Suggested MVP

**Phase 3 alone.** Five tasks, no dependencies, and it stops the surface telling
every player they have zero XP. Ship it before the staff lane.

## Parallel opportunities

- T007 and T008 (both in the new test file, after T004)
- T013, T018, T020, T023 — four independent test files, each after its phase
- Phase 3 runs fully parallel to Phase 2
