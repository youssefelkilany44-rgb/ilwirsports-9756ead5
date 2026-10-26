<!-- source: phase-e/lg (2026-10-23_01:17) -->
claimed_by: none
heartbeat: -
# Lane SEC: status (only this lane writes here)

status: converged — 6 of 6 closed
tasks: 6/6 (T040, T041, T042, T043, T044, T045)
last_commit: efb6c9274 (follow-up closing lane SE's T041 REQUEST; the lane's own last commit was
  5d1320b93)
focused_tests: PASS — 022-sec-participants-grants.pglite 14/14, 022-sec-rpc-exposure.pglite 8/8,
  022-sec-admin-select-privacy 10/10, 022-sec-staff-surfaces-authz 12/12,
  022-sec-bundle-comments 6/6, profiles-column-grants 1/1. `tsc --noEmit` clean.
  The `022-sec-participants-grants` client walk now asserts an EMPTY offender list (the pinned
  lane-SE exception was deleted in `efb6c9274`), so a second caller asking for a revoked column
  fails the walk instead of shipping.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T040 | `has_role` no longer answers for another user unless the caller is staff (any role other than `user`) — closes the role oracle. AOV/GWP revokes re-asserted behind `to_regprocedure`. Migration `20261022092000_rpc_exposure_d10.sql`. | `2a1c2b86a` |
| T042 | Stripped the hardening prose (`EXECUTE revoked from PUBLIC/anon`, `service_role EXECUTE revoked`, `search_path='', fully qualified`) out of the browser-reachable `admin-operations-registry.ts`; the operator-meaningful behaviour stays. A walk test over >200 client modules keeps it out. | `(T042 commit)` |
| T043 | `admin_select` denies `prayer_logs`, `quran_cards` and anything matching `^(deen_|prayer_|salah_|quran_|mosque|worship|qibla)`, and masks email/phone + redacts bank columns on every table. | `(T043 commit)` |
| T044 | Proved, per action, that `voidFlexMatch`, `forceConfirmFlexMatch`, `cancelStaffSession`, `featureStaffClub`, `suspendStaffClub` resolve `assertPermission` before any local write, and that the actor comes from the session. | `7f7eb6393` |
| T045 | Self-audit: no TODO in the touched files; the 61 non-self `has_role` call sites enumerated and each traced to an `auth.uid()`-derived variable. | — |
| T041 | `session_participants` loses `reference_id`, `last_payment_id`, `moderation_reason` and `moderated_by` to `authenticated`, via the `20260930103000` snapshot-and-allowlist pattern. The four stay reachable to the session host through the new `session_participants_host` view. Migration `20261022095000_session_participants_grants.sql`. | `5d1320b93` |

## T041 — closed. The earlier blocker analysis was WRONG; recorded so it is not repeated.

**Correction first.** The previous version of this file called T041 blocked on three live read sites.
All three were misread, and the field list was wrong too:

- `PlayerCommandSheetTabs.tsx:164` renders `moderation_status` from `getPlayerSessionsAndClubs`
  (`src/lib/admin-player-command.functions.ts:79` and `:339`), which reads through
  **`supabaseAdmin`**. Column grants never applied to it.
- `MySessionAccessRequestsSection.tsx:154-165` reads `moderation_status` from a **`postgres_changes`
  payload filtered to `user_id=eq.<self>`** — the participant's own row, not a select.
- The one `select("*")` on the table (`staff-surfaces.functions.ts:623`) is also **`supabaseAdmin`**.
- `moderation_status` is **not one of the four fields D10-F5 names**. The finding names
  `reference_id`, `last_payment_id`, `moderation_reason`, `moderated_by`. Reading the finding instead
  of the earlier summary removed the blocker on its own.

**What the real blockers were.** A sweep of all 137 literal `.from("session_participants").select(...)`
call sites (48 service-role, 89 user-scoped) found exactly four user-scoped reads of a revoked column:

| Site | Column | Disposition |
|---|---|---|
| `src/lib/attendance.functions.ts:319` (`runScan`) | `reference_id` | **dropped** — no consumer reads it, and the scanner may be a co-host, not the host |
| `src/lib/attendance.functions.ts:918` (`listAttendance`) | `reference_id` | **dropped** — no consumer reads it |
| `src/lib/attendance.functions.ts:961` (`exportAttendanceCsv`) | `reference_id` | **kept**, moved to the host view — it is the CSV's first column; the host reconciles attendance against payment references |
| `src/lib/payments-flow.functions.ts:851` | `moderation_reason` | **CLOSED** — `efb6c9274`, lane SE moved it to `session_participants_host`. |

`reference_id` is real, unique and DB-generated (constraint `session_participants_reference_id_key`,
backfilled by `20260514013134`), so it is not dead weight — it is genuinely host-only data.

**The design answer.** Column grants are role-wide and cannot say "host only", so the four fields are
not simply revoked into the void. Migration `20261022095000_session_participants_grants.sql`:

1. narrows `authenticated` to a snapshot allowlist minus the four, following the
   `20260930103000_session_core_privacy_waitlist.sql` pattern verbatim (preflight, snapshot before
   revoke, fail closed on an unexpected table grant, postflight asserts);
2. re-asserts `GRANT ALL` to `service_role` — the admin/staff readers (`admin-player-command`,
   `admin-pulse`, `admin-live-globe`, `staff-surfaces`) keep every column;
3. adds `public.session_participants_host`, owner-evaluated (`security_invoker = false`,
   `security_barrier = true`) so it can surface the four revoked columns, bounded by the SAME
   predicate `"participants read relevant"` already trusts — `is_session_host(...) OR has_role(admin)`.

`moderation_status` stays granted **on purpose**: it drives the participant's own realtime
"your access was revoked" toast, and it is not one of the four named fields. `moderated_at` stays too
— `moderation_status` already discloses that moderation happened, so the timestamp adds nothing.

**Cross-lane edits made here** (no lane owns these files; both are recorded for the owning lanes):
- `src/lib/attendance.functions.ts` — 3 selects changed (above).
- `src/integrations/supabase/types.ts` — added the `session_participants_host` view entry so
  `.from("session_participants_host")` typechecks. Generated file; regenerate at Phase C.

**Ordering hazard, recorded not hidden:** the migration is NOT applied in Phase B. If it were applied
before the lane-SE change lands, the host payment console loses `moderation_reason` and the merge
throws `permission denied for table session_participants`. The client-walk test pins that one site as
a named exception, so a SECOND offender fails the suite instead of shipping.

## REQUESTS to other lanes

- **REQUEST to lane SE** (owner of `src/lib/payments-flow.functions.ts`) — **DONE in `efb6c9274`.**
  `:851` selected `moderation_reason` with the user-scoped client:
  ```ts
  const { data: parts } = await supabase
    .from("session_participants")            // was
    .select("user_id, moderation_status, moderation_reason, moderated_at")
    .eq("session_id", data.session_id);
  ```
  It is a host-only path and the host legitimately needs the reason for the block/remove badges, so
  the fix was to read `session_participants_host` instead of dropping the column — column grants are
  role-wide and cannot express "host only", which is why the view exists. Lane SE landed exactly that
  and the pinned exception is deleted, so the client walk now asserts an EMPTY offender list.
- **REQUEST to lane MCP** — none.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: security is not tiered — every tier gets the same masking and the same role rules.
  The only defensible tier hook is **support priority**: Elite/Pro get a human reply SLA on a flagged
  account, Free/Plus get self-service. Proposal only, nothing built.

## Blockers

- none open in this lane. The one REQUEST to lane SE (`payments-flow.functions.ts:851`) is **DONE**
  in `efb6c9274`: the read now goes through `session_participants_host` and the pinned exception in
  `022-sec-participants-grants.pglite.test.ts` is deleted, so the client walk asserts an empty list.
- Migrations `20261022092000_rpc_exposure_d10.sql` and `20261022095000_session_participants_grants.sql`
  are **NOT applied** (Phase B rule).
- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED vs origin.
