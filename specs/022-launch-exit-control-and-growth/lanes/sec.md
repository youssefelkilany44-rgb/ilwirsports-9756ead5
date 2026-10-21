# Lane SEC: status (only this lane writes here)

status: in progress (5 of 6 closed; T041 blocked on a lane decision)
tasks: 5/6 (T040, T042, T043, T044, T045)
last_commit: 7f7eb6393 (+ the T042 commit)
focused_tests: PASS — 022-sec-rpc-exposure.pglite 8/8, 022-sec-admin-select-privacy 10/10,
  022-sec-staff-surfaces-authz 12/12, 022-sec-bundle-comments 6/6.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T040 | `has_role` no longer answers for another user unless the caller is staff (any role other than `user`) — closes the role oracle. AOV/GWP revokes re-asserted behind `to_regprocedure`. Migration `20261022092000_rpc_exposure_d10.sql`. | `2a1c2b86a` |
| T042 | Stripped the hardening prose (`EXECUTE revoked from PUBLIC/anon`, `service_role EXECUTE revoked`, `search_path='', fully qualified`) out of the browser-reachable `admin-operations-registry.ts`; the operator-meaningful behaviour stays. A walk test over >200 client modules keeps it out. | `(T042 commit)` |
| T043 | `admin_select` denies `prayer_logs`, `quran_cards` and anything matching `^(deen_|prayer_|salah_|quran_|mosque|worship|qibla)`, and masks email/phone + redacts bank columns on every table. | `(T043 commit)` |
| T044 | Proved, per action, that `voidFlexMatch`, `forceConfirmFlexMatch`, `cancelStaffSession`, `featureStaffClub`, `suspendStaffClub` resolve `assertPermission` before any local write, and that the actor comes from the session. | `7f7eb6393` |
| T045 | Self-audit: no TODO in the touched files; the 61 non-self `has_role` call sites enumerated and each traced to an `auth.uid()`-derived variable. | — |

## BLOCKED — T041 `session_participants` column grants

A blanket `REVOKE SELECT (reference_id, last_payment_id, moderation_status, moderated_by)` from
`authenticated` **breaks the live sessions UI**:

- `src/components/admin/PlayerCommandSheetTabs.tsx:164` renders `moderation_status`;
- `src/components/sessions/MySessionAccessRequestsSection.tsx:154-165` reads it to drive the
  block/remove state machine;
- one call site selects `*` on the table, which a column grant would turn into an error.

The moderation fields are legitimately visible to the session **host**, so "hide from non-owners"
needs an owner/host-scoped view (or a `SECURITY DEFINER` read), not a column revoke. That is a
design change, not a grant edit, so it is not in this pass.

**REQUEST to lane SE** (owner of `src/routes/sessions*` + `src/components/sessions/*`):
split the reads — host surfaces move to a `session_participants_host` view, participant surfaces to
`session_participants_self`; then SEC can revoke the columns in one migration. Say when it lands and
T041 finishes in the same file (`20261022095000_session_participants_grants.sql`).

## REQUESTS to other lanes

- **REQUEST to lane SE** — see T041 above: `src/components/sessions/MySessionAccessRequestsSection.tsx:154`
  and `src/components/admin/PlayerCommandSheetTabs.tsx:164` read `moderation_status` directly; move them
  behind a host-scoped view so the column can be revoked.
- **REQUEST to lane MCP** — none.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: security is not tiered — every tier gets the same masking and the same role rules.
  The only defensible tier hook is **support priority**: Elite/Pro get a human reply SLA on a flagged
  account, Free/Plus get self-service. Proposal only, nothing built.

## Blockers

- T041 as specified cannot ship without the SE view split (evidence above).
- Migrations `20261022092000_rpc_exposure_d10.sql` is **NOT applied** (Phase B rule).
- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED vs origin.
