# SC-013 — user-reported CUJ regressions (T088)

**Success criterion SC-013: zero CUJ regressions first reported by a user rather than by
monitoring.**

This file is the standing measure. It is the only place the count lives; if the count is quoted
anywhere else, this table is the source.

## What counts

A row is added only when **all four** are true:

1. A real person — a player, host, club admin or staff member — reported the problem.
2. The problem broke one of the eight named journeys in `cuj.md`.
3. The report reached us **before** any monitor, synthetic check or TestSprite run flagged it.
4. The problem was live on a published build, not only on a local branch.

A defect found by monitoring, by CI, or by an agent reading code is **not** a row here. It belongs
to the normal defect flow. That distinction is the whole point of the measure: it counts the times
our own detection failed.

## The ledger

| # | Date (MYT) | CUJ | Route | Reported by | How it reached us | Would monitoring have caught it? |
|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — |

**Count: 0.**

**Basis for the zero:** no user-reported CUJ regression is recorded in this worktree's history or
evidence. That is not proof none occurred — it means none was captured. The measure becomes
meaningful from the first publish that carries the synthetic CUJ run (T086), because from then on a
monitoring miss is observable rather than assumed.

## How the count is kept honest

- `src/test/sc-013-measure.test.ts` fails if a row names a CUJ that is not in `cuj.md`, if the
  stated count disagrees with the rows, or if the definition block is removed. A ledger that drifts
  from its own rule stops being a measure.
- The zero is a statement about records, never about users. Do not rewrite it as "no user has ever
  hit a bug".

## Not done

- No monitoring exists yet to compare against (T086 depends on a deployed build and TestSprite).
  Until it runs, condition 3 cannot be checked positively — only by absence of a report.
