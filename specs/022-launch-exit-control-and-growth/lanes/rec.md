# Lane REC: status (only this lane writes here)

status: in progress (1 of 3 closed)
tasks: 1/3 (T121)
last_commit: T121 commit (phase-e/rec)
focused_tests: n/a — this lane writes one file and closes rows against live reads.

## Closed

| Task | Evidence |
|---|---|
| T121 | `SELECT version, name FROM supabase_migrations.schema_migrations WHERE version >= '20261017'` → **15 rows**, the complete spec-021 set. Recorded in `reconciliation.md` §1. This contradicts `HANDOFF.md:15` (receipt OCR "not applied" — `20261019140000` is tracked), `HANDOFF.md:41` (atomic payment decision "NOT APPLIED" — `20261019170000` is tracked), and half of ledger N1. |

## NOT DONE

| Task | Why |
|---|---|
| T120 inventory | 202 rows across specs 001–020 plus 140 checklist items, 27 ledger rows, 7 store-first rows, 204 `open-ledger.json` and 368 `missing-ledger-dispositions.json`. Each row needs a file:line or SELECT and a negative control. Batching it badly would mark live gaps as CLOSED-PROVEN, which is the one failure mode this lane exists to prevent. Not attempted rather than half-done. |
| T122 appended tasks | Depends on T120. |

## REQUESTS to other lanes

- none

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- none — this lane produces no user-facing surface.

## Blockers

- T120 needs a long, focused session of its own (batches of 25 with a proof per row).
- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED.
