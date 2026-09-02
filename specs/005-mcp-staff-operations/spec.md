# Feature Specification: MCP & Staff Operations

**Feature directory**: `specs/005-mcp-staff-operations/`
**Created**: 2026-09-01
**Status**: Specification — no implementation authorized by this document
**Constitution**: v1.2.0 (Principles III, V, VI, IX, XIII, XV)

---

## 1. Why this feature exists

ILWIR exposes 62 MCP tools ("Ask ILWIR") and a six-value staff role system. The two
were built independently and never reconciled:

- The **database** recognises five staff roles through `is_staff()`.
- The **MCP surface** recognises exactly one: `admin`.
- **No MCP tool performs any competition operation.** Every `admin-*` tool is a
  store tool. A `tournament_manager` — a role that exists solely to run
  competitions — has nothing to call.

Constitution Principle XIII states that staff own official competition. Today staff
authority stops at the database boundary and never reaches the operator surface.

This specification defines the staff operations lane, the authorization model that
governs it, and the corrections required to the tools that already exist.

**Non-goal**: this feature does not grant new database privileges, does not change
RLS, and does not widen who may write. It routes *existing* authority to the
operator surface under a guard that fails closed.

---

## 2. Audit of the current state (evidence-backed)

Every claim in this section cites a file and line. Nothing here is inferred.

### 2.1 What is CORRECT and must not be disturbed

**A1 — Service-role authorization is sound.** 25 tools construct a service-role
client (`supabaseServiceRole()`, `src/lib/mcp/tools/_admin.ts:16-21`), which
bypasses RLS entirely. All 25 call `requireAdmin` **and enforce the result with an
early return** before touching it. Verified mechanically across all 25 files, not
by reading the helper alone. There is no RLS-bypass hole in the MCP surface.

**A2 — The guard reports failure honestly.** `requireAdmin` (`_admin.ts:33-60`)
distinguishes `unauthenticated`, `role_check_failed`, and `forbidden`, and
`guardError` (`_admin.ts:67-73`) returns a stable machine-readable `error.code`. It
fails closed: an RPC error becomes `role_check_failed`, never a silent pass. This
satisfies Principle V and is the model the staff guard must copy.

**A3 — Registration is complete.** 62 tool files (68 files minus 6 `_`-prefixed helper modules), 62 registrations in
`src/lib/mcp/index.ts`. No orphaned or unregistered tool.

**A4 — `has_role` is executable by the caller.** `requireAdmin` calls `has_role`
with the *user's* token. Two early migrations revoke EXECUTE from `PUBLIC, anon`
(`20260510100043_...sql:10`, `20260510164804_...sql:5`), but
`20260813010000_store_prod_repair.sql:27` re-grants it to `anon, authenticated`.
The later grant wins, so the guard functions. *(Recorded because the revoke reads
like a break and is not one — do not "fix" it.)*

### 2.2 What is BROKEN

**B1 — `get_my_progress` reports zero XP to every user. (CRITICAL, user-facing)**
`src/lib/mcp/tools/get-my-progress.ts:17` runs
`sb.from("xp_events").select("xp")`. The `xp_events` table has **no `xp` column**;
the value is `amount` (`src/integrations/supabase/types.ts:11022-11032`). PostgREST
rejects the column, the error is discarded by the destructuring at line 15, and
`xpTotal` (line 30) sums `r.xp ?? 0` over an empty array. Every caller is therefore
told `xp_total: 0` and, at line 39, *"Join or host your first session to earn XP."*
— including a player with thousands of XP. This is a fabricated value presented as
fact, violating Principle V.

**B2 — Six roles collapse into one bit.** `requireAdmin` hardcodes
`has_role(_user_id, "admin")` (`_admin.ts:44`), the only role literal anywhere in
the tool tree. `app_role` has six values (`types.ts:12050-12056`): `admin`,
`moderator`, `user`, `super_admin`, `store_manager`, `tournament_manager`.
`is_staff()` (`20260510163728_...sql`) already recognises five of them.
Consequences:

- `store_manager` — the role that exists to manage the store — cannot call a single
  store tool.
- `tournament_manager` cannot call anything, and no competition tool exists to call.
- `moderator` has no lane.

**B3 — There is no competition operations surface at all.** Of 62 tools, 0 write to
leagues, seasons, standings, fixtures, or tournaments. `find-competitions.ts` and
`get-match-day-checklist.ts` are read-only, signed-in player tools. Principle XIII
assigns official competition to staff; staff have no operator tool.

### 2.3 What is UNVERIFIED (must not be assumed)

**U1 — Whether `has_role` is exact-match or hierarchical.** `has_role` is never
created in `supabase/migrations/` — no `CREATE FUNCTION public.has_role` exists in
the repository. Like `clubs` and `sessions`, it was created outside migrations and
its body cannot be read from here. This is decisive: if it is exact-match, a
`super_admin` **fails** `has_role(uid,'admin')` and is locked out of all 25 admin
tools despite outranking admin. Resolving U1 needs one live query (§7, owner
action). No task in this feature may assume either answer.

**U2 — `anon` can execute `has_role`.** `20260813010000_...sql:27` grants EXECUTE to
`anon` as well as `authenticated`, undoing the earlier hardening. `has_role` is
`SECURITY DEFINER` and returns a boolean for an arbitrary `uuid`, so an
unauthenticated caller who knows a user id can test whether that user is an admin.
Impact is low (uuids are not enumerable through the API) but it is a real widening
and the grant appears incidental to a store repair. Owner decides whether to
re-narrow.

---

## 3. Score taxonomy (binding constraint, inherited from 004)

This feature must not blur the four scores. They are separate and none is
convertible into another by any tool defined here:

| Score | Meaning | Owner surface |
|---|---|---|
| **XP** | engagement | player progress |
| **Honours Points** | Flex competitive standing | Flex League |
| **Team League standings points** | team results | league standings |
| **Reward Points** | store currency | store |

Any staff tool that reads a score MUST name which one it read. No staff tool may
write XP, mint Reward Points, or adjust Honours as a side effect of a competition
action. The B1 fix reads XP only and must continue to say "XP".

---

## 4. User scenarios

### US1 — A store manager runs the store (P1)

A user holding `store_manager` opens Ask ILWIR and lists products.
**Independent test**: with `store_manager` and no `admin` role, an admin store tool
succeeds. Before this feature it returns `forbidden`.

### US2 — A tournament manager runs a competition (P1)

A user holding `tournament_manager` reviews a season's close-readiness.
**Independent test**: the tool returns the checklist for a `tournament_manager` and
`forbidden` for a plain `user`.

### US3 — A player sees a true XP total (P1)

A player with XP asks Ask ILWIR for their progress and is told their real total.
**Independent test**: seed XP rows, call `get_my_progress`, assert the sum equals
`SUM(amount)` and that the next-action string is not the zero-XP copy.

### US4 — Authority is refused honestly (P1)

A plain `user` calls a staff tool and is told, with a machine-readable code, that
staff access is required — never a silent empty result.
**Independent test**: assert `error.code === "forbidden"` and `isError === true`.

### US5 — An operator action is attributable (P2)

Every staff write records who did it, what changed, and when.
**Independent test**: perform one staff write, assert an audit row naming the actor.

---

## 5. Functional requirements

Each requirement carries the 11 fields the owner required for 004.

---

**FR-M01 — A staff guard exists alongside the admin guard**

- **User journey**: staff member opens Ask ILWIR → calls a staff tool → is admitted
- **Screen/route**: MCP surface (no browser route)
- **Input**: caller bearer token; required role set
- **Output**: `{ok:true,userId,role}` or `{ok:false,code,error}`
- **Permission**: any role for which `is_staff()` is true, narrowed per tool
- **Database dependency**: `user_roles`; `is_staff()` / `has_role()`
- **Payment dependency**: none
- **Notification dependency**: none
- **Acceptance criteria**: `requireStaff(ctx, roles)` mirrors `requireAdmin`'s shape
  and codes exactly; returns `forbidden` when the caller holds none of `roles`;
  returns `role_check_failed` (never `ok:true`) when the RPC errors — fail closed.
  It MUST NOT widen who may write: it only routes roles the database already grants.
- **Verification command**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`
- **Browser evidence**: not applicable (no UI)

**FR-M02 — `requireAdmin` keeps working unchanged**

- **User journey**: existing admin calls any of the 25 admin tools → unchanged
- **Screen/route**: MCP surface
- **Input**: unchanged
- **Output**: unchanged
- **Permission**: `admin`
- **Database dependency**: `has_role`
- **Payment dependency**: none
- **Notification dependency**: none
- **Acceptance criteria**: no signature, code string, or behaviour of `requireAdmin`
  changes. `requireStaff` is additive. All 25 call sites compile untouched.
- **Verification command**: `./node_modules/.bin/tsc --noEmit --pretty false`
- **Browser evidence**: not applicable

**FR-M03 — `get_my_progress` reports the true XP total**

- **User journey**: player asks for progress → receives their real XP
- **Screen/route**: MCP surface
- **Input**: none (identity from token)
- **Output**: `xp_total` = `SUM(xp_events.amount)` for the caller
- **Permission**: signed-in, own rows only (RLS)
- **Database dependency**: `xp_events.amount`
- **Payment dependency**: none
- **Notification dependency**: none
- **Acceptance criteria**: selects `amount`, not `xp`; a PostgREST error is surfaced
  as an error result and never silently summed to 0; the zero-XP next-action string
  appears only when the true total is 0. The response labels the figure **XP** and
  includes no Honours, standings, or Reward Points (§3).
- **Verification command**: `npx vitest run --project unit src/test/mcp-my-progress.test.ts`
- **Browser evidence**: not applicable

**FR-M04 — Staff tools refuse rather than return empty**

- **User journey**: non-staff calls a staff tool → explicit refusal
- **Screen/route**: MCP surface
- **Input**: any
- **Output**: `isError:true` with `error.code`
- **Permission**: enforced before any query runs
- **Database dependency**: none (guard precedes the query)
- **Payment dependency**: none
- **Notification dependency**: none
- **Acceptance criteria**: refusal happens before the database call, so an
  unauthorized caller cannot be handed an RLS-filtered empty array that reads as
  "no data". Principle V.
- **Verification command**: `npx vitest run --project unit src/test/mcp-staff-guard.test.ts`
- **Browser evidence**: not applicable

**FR-M05 — Every staff write is audited**

- **User journey**: staff performs an operator action → an audit row is written
- **Screen/route**: MCP surface
- **Input**: actor id, tool name, target, before/after
- **Output**: audit row
- **Permission**: staff
- **Database dependency**: the existing admin audit path (`_admin-audit.ts`)
- **Payment dependency**: none
- **Notification dependency**: none
- **Acceptance criteria**: reuses the existing audit helper; no new audit table
  unless §7 proves one is required. A staff write that fails to audit fails.
- **Verification command**: `npx vitest run --project unit src/test/mcp-staff-audit.test.ts`
- **Browser evidence**: not applicable

**FR-M06 — The capability matrix is published and kept true**

- **User journey**: an operator or agent needs to know who may call what
- **Screen/route**: `specs/005-mcp-staff-operations/capability-matrix.md`
- **Input**: the tool tree
- **Output**: one row per registered tool
- **Permission**: documentation
- **Database dependency**: none
- **Payment dependency**: none
- **Notification dependency**: none
- **Acceptance criteria**: every registered tool appears with its auth mode, DB
  client, and whether it writes; a test fails if a tool is added without a row.
- **Verification command**: `npx vitest run --project unit src/test/mcp-capability-matrix.test.ts`
- **Browser evidence**: not applicable

---

## 6. Deliberately deferred

**D1 — Competition operator tools (B3).** Defining *which* competition actions get
an MCP tool depends on 004's season-close and standings work landing first. This
feature builds the lane (FR-M01, M04, M05) and the matrix; the individual
competition tools are specified once 004 Phases 5 and 6 are implemented. Building
them now would fabricate an interface for behaviour that does not yet exist
(Principle IX).

**D2 — Role hierarchy.** Whether `super_admin` inherits `admin` cannot be decided
until U1 is answered against the live database.

---

## 7. Owner actions required (cannot be performed from the workspace)

The workspace holds only `SUPABASE_PUBLISHABLE_KEY` (anon). There is no service-role
key, no database password, no connection string; Supabase is not linked and `psql`
is not installed. The following need the owner:

**O1 — Resolve U1.** Retrieve the body of `has_role`:
`SELECT prosrc FROM pg_proc WHERE proname = 'has_role';`
Report whether it is an exact role match. This decides D2 and whether `super_admin`
is currently locked out of 25 tools.

**O2 — Decide on U2.** Whether to re-narrow `has_role` EXECUTE by revoking from
`anon` (re-applying the intent of `20260510164804_...sql:5`). A migration for this
is written only after the owner decides.

**O3 — Confirm role assignment reality.** Report which roles actually have holders:
`SELECT role, count(*) FROM public.user_roles GROUP BY role;`
If `store_manager` and `tournament_manager` have zero holders, FR-M01 is correct to
build but US1/US2 cannot be verified live until a role is granted.

No production write, migration, deploy, or publish is requested by this document.

---

## 8. Success criteria

- **SC1** A `store_manager` can complete a store operation through Ask ILWIR that is
  refused today.
- **SC2** A player with non-zero XP is told their true total; the zero-XP message
  appears only at a true zero.
- **SC3** A plain `user` calling any staff tool receives `forbidden` before any query
  executes — never an empty success.
- **SC4** No admin tool changes behaviour for existing admins.
- **SC5** The capability matrix accounts for 100% of registered tools, enforced by a
  test rather than by review.
- **SC6** No tool reads one score and reports it as another (§3).

---

## 9. Assumptions

- `is_staff()` is the correct definition of "staff" and does not need widening.
- The existing audit helper is adequate for staff writes (revisit if §7 shows it is
  admin-shaped in a way staff cannot satisfy).
- Adding `requireStaff` does not require a migration: it queries roles that already
  exist through RPCs already granted to `authenticated`.
