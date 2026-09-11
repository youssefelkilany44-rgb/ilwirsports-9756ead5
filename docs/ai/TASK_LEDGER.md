# ILWIR SPORTS - Task Ledger

Snapshot: 2026-09-12, current `main` at `b0228b4ccc8783850d535ca007089af59c9b10d4`.

The counts below are direct counts of checkbox rows in each canonical
`specs/*/tasks.md`. An unchecked row is `UNTRIAGED`, not automatically missing.
Each unchecked row still needs code, test, database, or owner evidence before it
can be marked complete.

| Spec | Checked | Unchecked | Total | Current ledger state |
| --- | ---: | ---: | ---: | --- |
| 001 connected competition platform | 143 | 13 | 156 | UNTRIAGED unchecked rows |
| 002 club chat | 12 | 6 | 18 | UNTRIAGED unchecked rows |
| 003 competition operations | 35 | 2 | 37 | UNTRIAGED unchecked rows |
| 004 ILWIR experience expansion | 109 | 97 | 206 | UNTRIAGED unchecked rows |
| 005 MCP staff operations | 32 | 3 | 35 | UNTRIAGED unchecked rows |
| 006 store commerce operations | 56 | 64 | 120 | UNTRIAGED unchecked rows |
| 007 launch readiness programme | 10 | 78 | 88 | UNTRIAGED unchecked rows |
| 008 club competition journey | 25 | 0 | 25 | CHECKBOX-COMPLETE, runtime still requires proof |
| 009 admin operating surface | 28 | 12 | 40 | UNTRIAGED unchecked rows |
| 010 AdSense monetisation | 17 | 1 | 18 | UNTRIAGED unchecked rows |
| 011 store cutover | 19 | 16 | 35 | UNTRIAGED unchecked rows |
| **Total** | **486** | **292** | **778** | **No current converge proof** |

## Classification rules

Every unchecked row must become exactly one of:

- `DONE_BUT_UNCHECKED`: current code and focused evidence satisfy the row
- `PARTIALLY_IMPLEMENTED`: some path exists, but a required branch or proof is absent
- `ACTUALLY_MISSING`: no usable implementation exists
- `SUPERSEDED`: a newer contract replaced the row, with a cited decision
- `EXTERNAL_PROOF_REQUIRED`: code is present, but live provider, database, device,
  deployment, or owner evidence is required

## Current bookkeeping boundary

The previous release pointer recorded 35 owner-gated rows and 8 explicit stale or
superseded rows. A raw current text scan finds more owner/stale words because it
also matches prose and headings. Those marker counts are not treated as semantic
counts until each row is reviewed.

No `/spec-converge` run against current `main` was observed in this wave. Existing
converge markers are historical evidence only.

## First triage order

1. Spec 006 and 011 store/public-catalogue rows, because live errors are observed.
2. Spec 005 MCP/importer rows, because PR #1 is open and current main contains the
   importer pipeline.
3. Spec 009 admin rows, beginning with the failing Store overview path.
4. Spec 001, 003, and 008 competition/session rows, with controlled runtime data.
5. Spec 010 AdSense and Spec 007 launch evidence, without claiming account approval.
6. Remaining Spec 004 experience rows after the dependency rows are classified.
