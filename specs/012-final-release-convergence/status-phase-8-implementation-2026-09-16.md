# Spec 012 Phase 8 — implementation status (append-only)

Date: 2026-09-16
Branch: `implement/spec-kit-phase-b-2026-09-16`
Purpose: append-only status overlay. This file does not replace `tasks.md`, reset prior evidence,
or turn source inspection into CI/browser proof.

## Integrity incident and repair

The first T082 whole-file route write was truncated at 79,601 bytes and ended mid-JSX near
`className="text-center text-[11px] text-m`. T082 was immediately demoted: it was not
CODE_READY while the route was syntactically incomplete. The route was rebuilt by extracting
`SessionDetailActionBar`, `HostQuickActions`, `use-session-detail-realtime` and the existing
`SessionDetailParts`, then read back at 64,918 bytes with a complete tail before T084/T085 work
resumed. The current route is 66,059 bytes and was read back complete after wiring.

The T088 source guard now reproduces the truncation as a negative control and fails on checked
files that end on an incomplete token or become materially unbalanced. This is an invariant,
not a snapshot of the restored file.

## Task ledger overlay

| Task | Current class | Evidence / limit |
| --- | --- | --- |
| T080 | `PROVEN_SOURCE` | closed server error set documented; browser reproduction remains OG-8 |
| T081 | `PROVEN_RUNTIME` (isolated harness only) | 17 assertions + 256-state sweep; not in-repo CI |
| T082 | `CODE_READY / CI_PENDING` | route classifier wiring restored and complete; no runner compiled it |
| T083 | `CODE_READY / CI_PENDING` | authored recovery UI wired for every settled route state |
| T084 | `CODE_READY / CI_PENDING` | real `useAuth` state + invite-preserving sign-in redirect in all three paths |
| T085 | `CODE_READY / CI_PENDING` | `UNKNOWN != DENIED`; only successful access data can produce `INVITE_REQUIRED` |
| T086 | `PROVEN_SOURCE` | sibling-route audit completed; only the same anti-pattern was eligible for edits |
| T087 | `EXTERNAL_BLOCKED` (OG-8) | six-width browser matrix has not run; do not close |
| T088 | `CODE_READY / CI_PENDING` | classifier, route, action-bar, access-gate and completeness invariants + negative controls authored; guard not executed |
| T089 | `NOT_DONE` | depends on real CI and T087; Phase 8 is not converged |

## CI boundary

`typecheck.yml` now runs the existing route search test, `session-detail-state`,
`session-recovery-copy`, `session-access-gate`, then the T088 guard in the existing job. No
duplicate workflow was created.

`ACTIONS_INFRA=OWNER_GATED / NO_RUNNER_ALLOCATED`: observed failed runs had no steps, no logs,
3-second duration and `UBUNTU.total_ms = 0`. No application-code change may be labelled a CI
repair until a runner actually attaches. Once the owner clears the runner/billing gate, trigger
`typecheck.yml` once, verify non-zero runner usage and real steps, repair actual output, then run
`clean-ts-build.yml` and broader gates.

## NOT DONE

T087, T089, compiler proof, in-repo unit proof, guard execution, production build, deployment and
browser proof. The route is not live: Lovable still reflects `main`, not this implementation
branch. No claim in this file is `CI_GREEN`.
