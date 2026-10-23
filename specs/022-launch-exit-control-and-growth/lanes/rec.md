# Lane REC: status (only this lane writes here)

status: in progress (1 of 3 closed; T120 partial, not complete)
tasks: 1/3 closed (T121); T120 batches 1–6: 150/202 task rows
last_commit: 09ac38914deb4ca6a834e11aa77744d4bd7a4417 — feat(022-rec): T120 checkpoint batch 6
focused_tests: git diff --check passed; isolated LF-normalized batch 6 section passes prettier.cmd --check with a trailing LF; no code tests or live DB reads were used.
failed: Whole-file .\node_modules\.bin\prettier.cmd --check specs/022-launch-exit-control-and-growth/reconciliation.md exited 1. The same check on an LF-normalized copy of the pre-batch-4 artifact at d4c08eb01 also exited 1, confirming a pre-existing file-wide baseline failure. The isolated batch 6 section passes; no broad reformat was applied.

## Closed

| Task | Evidence |
|---|---|
| T121 | SELECT version, name FROM supabase_migrations.schema_migrations WHERE version >= '20261017' → **15 rows**, the complete spec-021 set. Recorded in reconciliation.md §1. This contradicts HANDOFF.md:15 (receipt OCR "not applied" — 20261019140000 is tracked), HANDOFF.md:41 (atomic payment decision "NOT APPLIED" — 20261019170000 is tracked), and half of ledger N1. |

## NOT DONE

| Task | Why |
|---|---|
| T120 inventory | Batches 1–6 cover 150 of 202 open task rows from specs 001–009: 115 NEW-TASK, 22 OWNER, 13 STALE, 0 CLOSED-PROVEN. The remaining 52 declared task rows and five other source classes (checklist, owner-ledger, store-first, open-ledger, missing-ledger-dispositions) are not complete. Expected totals remain 140 checklist, 27 owner-ledger, 7 store-first, 204 open-ledger, and 368 missing-ledger-disposition rows; preliminary scans return 113 unchecked checklist rows and 8 store-first headings. Do not force those discrepancies. T120 remains open; no T122 appends. |
| T122 appended tasks | Depends on T120. |

## REQUESTS to other lanes

- none

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- none — this lane produces no user-facing surface.

## Blockers

- T120 remains open: 52 declared task rows and five other requested source classes remain. Preliminary checklist/store-first scans remain 113 unchecked and 8 headings versus expected totals of 140 and 7; preserve these source-boundary discrepancies until independently reconciled.
- git fetch origin main unavailable in this shell → base SHA UNVERIFIED.
