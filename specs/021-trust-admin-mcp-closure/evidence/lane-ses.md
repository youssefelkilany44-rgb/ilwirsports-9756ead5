# Lane SES — self-audit (T025)

Spec 021 · lane SES · T022–T025 · 2026-10-18
Branch `fix/017-launch-blockers` · no push, no build, no Publish.

## Requirements re-read

FR-008 (sessions radius recovery), with the OD-6 rule: an exact count or nothing.

## What changed

- `sessions.functions.ts`: `ignore_radius` input (distance-free mode), and `summariseRadiusRecovery()` returning `{beyondCount, complete}`.
- `_tabs.sessions.tsx`: `nextRadius()` step helper, `ignoreRadius` state threaded into the query key and params, and a radius recovery empty state with "Widen to N km" and "Show all distances" (44 px targets, `aria-live="polite"`).

## Invariants held

| Invariant | Evidence |
|---|---|
| Join, lifecycle, privacy and participant projection untouched | No diff in those paths; `session-core-contract` still passes |
| `beyondCount` is exact or `null` | `021-sessions-radius-contract` 6/6 — truncated pages return `null`, never an estimate |
| Unknown distance is neither inside nor beyond | contract test case with `null` distances |
| Boundary is inclusive at the radius | `50` inside, `50.0001` beyond |
| "Show all" removes ONLY distance | `ignore_radius` is a separate flag; the filter object is not reset |
| Error, auth and loading states take precedence | `021-sessions-radius-recovery` 6/6 asserts source order; a real ordering bug (recovery rendered before the error state) was caught and fixed |
| Query cache cannot serve a radius page for a distance-free request | `ignoreRadius` is in the query key |
| Cursor only for a full page | `021-sessions-radius-races` 7/7 |

## Focused tests

| File | Result | Exit |
|---|---|---|
| 021-sessions-radius-contract.test.ts | 6 passed | 0 |
| 021-sessions-radius-recovery.test.ts | 6 passed | 0 |
| 021-sessions-radius-races.test.ts | 7 passed | 0 |
| session-core-contract.test.ts (regression) | passed | 0 |

## Honest limits

- `beyondCount` is exact only within the fetched page; the handler therefore reports `complete:false` whenever the page is full. A production dataset larger than one page will show "More sessions may be further away" rather than a number — correct, but less informative until a server-side aggregate is approved.
- No browser measurement of focus retention, RTL layout or the 44 px targets; those are source-level assertions here.
- No live radius behaviour was exercised.

## Skills loaded for this lane

| Skill | Invoked how | Applied to |
|---|---|---|
| speckit-implement | Skill tool | Task order and evidence |
| react-patterns | Skill tool | Query key and state placement |
| postgres-patterns | Skill tool | Exact-count-only rule (OD-6) |

Not loaded for this lane and therefore not listed: react-testing, testing-reality-checker, security-review.
