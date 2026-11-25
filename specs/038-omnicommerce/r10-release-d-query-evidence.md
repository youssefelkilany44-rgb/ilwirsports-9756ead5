# Release D: private order-update query correction

## DID

Corrected independent findings R10-D-01 (P1) and R10-D-02 (P2) on base
`71b1534023ce5472c90d1c904a34b8aef9cf2834`, parent release C
`6ccf312f4c266c9e5cbc93baac7f7fc70a70da5f`.

The existing customer update query now explicitly returns no placeholder data
when its account/order key changes and keeps render errors inside the panel.
A failed notes request can show its existing safe alert/retry UI without
replacing the order route. Existing actor key, auth-confirmed gate, on-demand
loading, zero cache lifetime, server filtering and text rendering remain in
place. Only this query opts out of the application defaults.

The component and new test were formatted with the installed Prettier.
No global query policy, server function, database contract, package or lockfile
was changed.

## EVIDENCE

The new UI suite uses the actual `createAppQueryClient`, installed React Query
provider/observer and real component. Only authentication, server-function
transport and telemetry output are mocked. No query default is replaced.
Synthetic fixture data is local to the test.

Before the source fix, the suite returned exit 1: **three failed, two passed**.
Both mounted account/order transitions retained the prior private note.
A synthetic HTTP503 error activated the surrounding route error boundary.
Closed-panel and unconfirmed-authentication controls passed.

After the fix, **nine tests passed in two files**, exit 0, 3.77 seconds:

- Five UI tests cover an unopened panel, mounted account and order changes with
  the next request pending, an already-open panel when auth becomes unconfirmed,
  and ordinary error/local retry/recovery while order details remain visible.
- Four existing server tests retain owner/non-internal filters, projection,
  bounded result/truncation, malformed row denial and safe error behavior.

Command:
`node node_modules/vitest/vitest.mjs run --project unit --maxWorkers=1 --no-file-parallelism src/test/038-customer-order-notes-query.test.tsx src/test/038-customer-order-notes.test.ts`.

The new component suite uses happy-dom; the existing server suite retains its
Node environment directive. Both use a single bounded worker.

Scoped ESLint of the component and new test exited 0. Whitespace diff check
passed. Repository diff review is recorded in the accompanying bus receipt.

Durable shared-bus logs:

- `R10-release-d-query-red.log`
- `R10-release-d-query-green.log`
- `R10-release-d-query-lint.log`
- `R10-release-d-query-review.log`

## FAILED / BLOCKED / NOT DONE / NEXT

The original candidate's three reproduced regressions remain in the red log.
This is local source/test evidence. Full TypeScript, exclusive main guard,
independent corrected-delta review, remote push, deployment and signed-in live
acceptance were not run by this implementation helper. Root owns those gates.

Next: independently review the exact correction, then include it in root's
guarded release D and authenticated live acceptance.

## SKILLS TABLE

| Skill / source | Invoked how | Application |
| --- | --- | --- |
| Actual worktree AGENTS.md and relevant architecture/release instructions | Read local files | Isolated ownership, local evidence, no production/build actions |
| WorkBuddy hub and actual catalog | Read hub and searched actual catalog | Selected frontend expertise |
| wb-expert-frontend-developer | Read complete 285-line skill and embedded persona | Component state boundaries and real regression behavior |

Self-score: 9/10 for the scoped correction; independent and live gates remain open.
