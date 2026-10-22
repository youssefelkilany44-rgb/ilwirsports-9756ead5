# Lane DX: status (only this lane writes here)

status: in progress (3 of 4 closed)
tasks: 3/4 (T150, T152, T153)
last_commit: T152 commit (phase-e/dx)
focused_tests: PASS — 022-dx-diagnostics-card 6/6, 022-dx-staff-lens 11/11.

## Closed

| Task | What changed |
|---|---|
| T150 | New `src/components/staff/DiagnosticsCard.tsx`: plain-language name, status chip, value WITH its threshold, and only when not ok "What this means" / "What to do" + a copy-the-error button. Empty list renders "No data", never a green all-clear; the card summary takes the worst status. |
| T152 | The gold strip had no first-use explainer and no way back. Added one sentence (shown once, `ilwir.staff_lens_explained`, private-mode safe) and a "Back to member view" button. Pinned that `enabled = isStaff && killSwitchEnabled && optedIn` and that the hook asks the server (`getMyStaffStatus`), not a client flag. |
| T153 | Self-audit: no TODO, no duplicate status vocabulary (one `DiagnosticStatus` union), the card is the only new surface. |

## NOT DONE

| Task | Why |
|---|---|
| T151 per-user error view | "This member hit N errors today" needs a server function that groups `client_errors` by user AND a staff-role check on it. `client_errors` rows carry no user id today (the reporter stores route/message/context), so the grouping key does not exist yet — this is a schema question (who is the user on a client error?) before it is a UI question. Inventing a join would produce a wrong number on a member's profile, which is worse than no card. |

## REQUESTS to other lanes

- **REQUEST to lane SEC** — T151 needs a decision: `client_errors` has no `user_id`. Either the reporter
  starts sending it (privacy review needed: an error row would then be personal data) or the per-user view
  is dropped from FR-077. Do not build the card on a guess.
- **REQUEST to lane UX** — the DiagnosticsCard is the natural home for the "Account changed while loading
  sessions" race note (from lane SE). Pass the check in; do not build a second card.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: diagnostics are staff-only, never tiered. A defensible member-facing hook would be
  **"why is this slow?"** in the help sheet for Pro/Elite (a plain-language latency line), with Free/Plus
  seeing a generic retry. Proposal only.

## Blockers

- T151 blocked on the `client_errors.user_id` question.
- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED.
