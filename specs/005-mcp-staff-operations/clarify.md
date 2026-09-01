# 005 Clarify — MCP & Staff Operations

**Feature**: `specs/005-mcp-staff-operations/`
**Session**: 2026-09-02
**Status**: questions raised; PROPOSED answers are the coordinator's
recommendation, not owner-approved.

## Coverage scan

| Category | Status | Note |
|---|---|---|
| Functional scope | Clear | FR-M01…FR-M06 |
| Domain / data model | **Partial** | Q2 — role hierarchy unknown |
| Interaction / UX flow | Clear | MCP surface, no UI |
| Non-functional | Clear | — |
| Integration | **Partial** | Q3 — audit helper shape |
| Edge cases | **Partial** | Q1 — which tools a store manager may actually reach |
| Security / privacy | **Partial** | Q4 — the `anon` grant on `has_role` |
| Terminology | Clear | — |
| Completion signals | Clear | matrix test pins it |

---

## Q1 — Which store tools does `store_manager` get, and does it include destructive ones?

**Why it matters**: this is the whole point of the feature, and it is the
difference between delegating the store and handing over the database.

`tasks.md` T014–T016 proposes nine tools (five read, four write) and T017
deliberately withholds five: `admin-select`, `admin-insert`, `admin-update`,
`admin-delete`, `admin-list-tables`. Those five are **generic full-database
tools**, not store tools — `admin-delete` can delete any row in any table.

| Option | Scope |
|---|---|
| **A — Product tools only** (PROPOSED) | The nine in T014–T016. Generic DB tools stay `admin`-only. |
| B — Product tools, read-only | Store manager can inspect but not publish |
| C — Everything an admin can do | Includes `admin-delete` |

**PROPOSED: A.** A store manager who cannot publish a product is not managing
the store, so B is too narrow. C gives arbitrary delete on every table to a
role whose name promises only the store — that is a privilege escalation wearing
a job title.

## Q2 — Is `super_admin` currently locked out of all 25 admin tools?

**Why it matters**: if `has_role` is an exact match, the highest-privilege role
in the system fails `has_role(uid,'admin')` and cannot use a single admin tool.
That would be a live defect affecting the owner account class.

**Unresolvable from the repository.** `has_role` has no `CREATE FUNCTION`
anywhere in `supabase/migrations/` — like `clubs`, `sessions`, and `club_members`
it was created outside the repo, so its body cannot be read here.

**Needs one query (owner)**:

```sql
SELECT prosrc FROM pg_proc WHERE proname = 'has_role';
```

**PROPOSED** either way: `requireStaff` takes an explicit role *list* and never
assumes inheritance, so it is correct under both answers. If the query shows
exact-match, add `super_admin` to every list — which `STAFF_ROLES` and
`STORE_ROLES` in T005/T006 already do.

## Q3 — Can the existing audit helper record a non-`admin` actor?

**Why it matters**: FR-M05 requires every staff write to be attributable. If
`_admin-audit.ts` hard-codes an admin actor or writes to an admin-only table,
staff writes either fail or go unaudited — and an unaudited privileged write is
worse than no delegation at all.

T021 is written to *read* the helper and report the blocker rather than widen it.

**PROPOSED**: reuse the existing helper if it accepts an arbitrary actor id. If
it does not, **do not widen it in this feature** — report the blocker and stop.
Widening an audit path is a security change and deserves its own review, not a
side effect of a delegation feature.

## Q4 — Re-narrow the `anon` grant on `has_role`?

**Why it matters**: `20260813010000_store_prod_repair.sql:27` grants EXECUTE on
`has_role` to `anon, authenticated`, undoing the hardening at
`20260510164804_...sql:5` which revoked it from `PUBLIC, anon`. `has_role` is
`SECURITY DEFINER` and returns a boolean for an arbitrary uuid, so an
unauthenticated caller who holds a user id can test whether that user is an
admin.

Impact is genuinely low — uuids are not enumerable through the API — and the
grant looks incidental to a store repair rather than intentional.

| Option | Risk |
|---|---|
| **A — Re-narrow to `authenticated`** (PROPOSED) | Small chance something anonymous depends on it; must be tested before applying |
| B — Leave it | Accepts a small information-disclosure surface |

**PROPOSED: A**, but *only after* checking that no anonymous path calls it. The
earlier revoke/grant history on this function shows it has been changed
carelessly in both directions before, so this one gets a migration of its own
with a stated rollback — never bundled into another change.

## Q5 — Do `moderator` and `tournament_manager` get lanes in this feature?

**Why it matters**: scope. `is_staff()` recognises five roles; this feature
delivers a lane for one and a half.

**PROPOSED**: no, and say so plainly. `tournament_manager` is blocked because
**zero competition tools exist** — building the tool before the behaviour would
fabricate an interface (Principle IX), which is why T028–T031 are marked BLOCKED
on 004 Phases 5 and 6 rather than being quietly dropped. `moderator` has no
identified operator need yet; inventing one would be speculative.

---

## Answers recorded

- Q1 → PROPOSED A · Q2 → *pending owner query* · Q3 → PROPOSED reuse-or-report
- Q4 → PROPOSED A, own migration, after a dependency check · Q5 → PROPOSED no

## Blocking vs non-blocking

**Blocking**: none. Every implementable task (T001–T027) proceeds under the
PROPOSED answers because `requireStaff` is correct regardless of Q2.
**Owner-gated**: Q2 and Q4 (T032–T034).
