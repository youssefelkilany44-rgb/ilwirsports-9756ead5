# Implementation Plan: MCP & Staff Operations

**Feature**: `specs/005-mcp-staff-operations/`
**Spec**: [spec.md](spec.md) · **Clarify**: [clarify.md](clarify.md) ·
**Matrix**: [capability-matrix.md](capability-matrix.md) · **Tasks**: [tasks.md](tasks.md)
**Created**: 2026-09-02
**Constitution**: v1.2.0 (III, V, VI, IX, XIII, XV)

---

## 1. Technical context

| | |
|---|---|
| Stack | TanStack Start + React 19 SSR, TypeScript, Vitest |
| MCP runtime | `@lovable.dev/mcp-js`, `defineTool`, `ToolContext` |
| Surface | `src/lib/mcp/tools/` — 58 tools, all registered in `src/lib/mcp/index.ts` |
| Authorization today | `requireAdmin` in `_admin.ts`, checking `has_role(uid,'admin')` only |
| Database | Supabase Postgres; RLS is the boundary (Principle III) |
| Verification | `npx vitest run --project unit` · `tsc --noEmit` · `npm run build` |

**No migration is required by this feature.** `requireStaff` queries roles that
already exist through an RPC already granted to `authenticated`. That is a
deliberate design constraint, not an accident: it keeps the whole feature
reversible by code alone.

## 2. Architecture

The existing model is sound and is extended, not replaced:

```
tool handler
   │
   ├─ requireAdmin(ctx)              ← unchanged, 25 call sites
   │     └─ has_role(uid,'admin')
   │
   └─ requireStaff(ctx, ROLES)       ← NEW, additive
         └─ has_role(uid, r) for r in ROLES   (first match wins)
                │
                ├─ ok    → supabaseServiceRole()   (RLS bypassed — guarded)
                └─ !ok   → guardError(g)           (refuse BEFORE any query)
```

Three properties carry over deliberately, because they are what makes the
current surface safe:

1. **The guard precedes the client.** The service-role client is constructed
   only after an early return on failure. Verified true for all 25 existing
   tools; FR-M06 turns that from a habit into a test.
2. **Failure is typed, not prose.** `unauthenticated` / `role_check_failed` /
   `forbidden` with a stable `error.code`.
3. **Fail closed.** An RPC error is `role_check_failed`, never a pass.

### Why a role *list* rather than a hierarchy

`requireStaff(ctx, roles)` takes an explicit list and checks membership. It never
encodes "super_admin implies admin", because whether `has_role` is exact-match or
hierarchical **cannot be determined from this repository** — `has_role` has no
`CREATE` in `supabase/migrations/` (clarify Q2). A list is correct under either
answer; a hierarchy would be a guess that silently locks out `super_admin` if
wrong.

## 3. Moves

### Move 1 — The staff guard (Phase 2, T003–T008)

New file `src/lib/mcp/tools/_staff.ts`. Mirrors `_admin.ts` exactly in shape and
error codes. Exports `StaffGuard`, `requireStaff`, and three role sets:
`STAFF_ROLES` (the five `is_staff()` recognises), `STORE_ROLES`,
`COMPETITION_ROLES`.

*Depends on*: nothing. *Blocks*: Moves 3, 4, 5.

### Move 2 — The XP truth fix (Phase 3, T009–T013)

`get-my-progress.ts` selects `amount`, not the non-existent `xp`; captures the
discarded error; labels the figure XP.

*Depends on*: **nothing.** *Blocks*: nothing. **This is the MVP** — it is the
only part of the feature that repairs a live user-facing falsehood, and it can
ship on its own the same day.

### Move 3 — The store lane (Phase 4, T014–T018)

Nine store tools move from `requireAdmin` to `requireStaff(ctx, STORE_ROLES)`.
Five generic full-database tools (`admin-select/insert/update/delete`,
`admin-list-tables`) deliberately stay `admin`-only and get a comment saying why
(clarify Q1) — they are not store tools and `admin-delete` reaches every table.

*Depends on*: Move 1.

### Move 4 — Refusal ordering (Phase 5, T019–T020)

Verify per changed file that the early return precedes any client construction
or query, so an unauthorized caller never receives an RLS-filtered empty array
that reads as "no data".

*Depends on*: Move 3.

### Move 5 — Attribution (Phase 6, T021–T023)

Reuse the existing audit helper if it accepts an arbitrary actor id. If it does
not, **report the blocker and stop** — widening an audit path is a security
change and gets its own review (clarify Q3).

*Depends on*: Move 3.

### Move 6 — The matrix cannot drift (Phase 7, T024–T025)

A test enumerates the tool directory and fails when a tool has no matrix row, or
when a file calls `supabaseServiceRole()` without an enforced guard.

*Depends on*: nothing. Can run in parallel with everything.

## 4. Dependency graph

```
Move 2 (XP fix)      ← no deps — SHIP FIRST
Move 6 (matrix test) ← no deps — parallel

Move 1 (requireStaff)
   └─→ Move 3 (store lane)
          ├─→ Move 4 (refusal ordering)
          └─→ Move 5 (attribution)

BLOCKED: competition tools (T028–T031) ← 004 Phases 5 and 6
OWNER:   T032 has_role body · T033 anon grant · T034 role holders
```

## 5. Risks

| Risk | Mitigation |
|---|---|
| `super_admin` locked out of 25 tools today | Unproven (clarify Q2). Role lists are correct either way; owner query T032 settles it. |
| Widening who can write | `requireStaff` only routes roles the database already grants. RLS is untouched. No migration. |
| A future tool bypasses the guard | Move 6 makes it a test failure, not a review miss. |
| Store manager reaching destructive tools | T017 withholds the five generic DB tools explicitly, with an in-file comment so it is not "tidied up" later. |
| Audit helper is admin-shaped | Move 5 reports and stops rather than widening. |

## 6. Out of scope

Competition operator tools (spec §6 D1 — depends on 004), role hierarchy changes
(D2 — depends on T032), any RLS or migration change, any new database privilege.

## 7. Verification

Every task in `tasks.md` names its own command. The feature is complete when all
three gates pass and the matrix test accounts for 100% of registered tools:

```bash
npx vitest run --project unit
```

```bash
./node_modules/.bin/tsc --noEmit --pretty false
```

```bash
npm run build
```

A gate passing is not proof the delegation works end to end. Proving US1 needs a
real `store_manager` role holder, which is owner action T034.
