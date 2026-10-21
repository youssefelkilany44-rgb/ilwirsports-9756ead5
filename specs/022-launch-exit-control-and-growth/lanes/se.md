# Lane SE: status (only this lane writes here)

status: in progress (5 of 7 closed)
tasks: 5/7 (T021, T022, T024, T025, T026)
last_commit: b0b955dd4
focused_tests: PASS — 022-se-no-scaffold-copy 6/6, 022-se-private-share-link 3/3,
  022-se-session-indexing 5/5; tsc --noEmit clean. `d5-paid-join.mjs --dry` prints its plan
  (exit 1 = missing storage states, correctly reported); `--run` exits 2 without PHASE_D=1.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T021 | Scaffold copy (SOURCE PENDING / FRESHNESS / DO NEXT) is absent from every shipped source file — repo walk + a negative control on file count. | `bbf4032a1` |
| T022 | `share_link` builds `/join/<slug>` only for a PUBLIC session; a private one points at the authenticated view. | `bbf4032a1` |
| T024 | `scripts/qa/d5-paid-join.mjs`: 8 steps with their assertions, storage-state report, `--run` gated on `PHASE_D=1`. | `b0b955dd4` |
| T025 | Self-audit: no TODO in the touched files, one robots rule, no duplicated share-link logic. | — |
| T026 | Slug page now emits `index,follow` only for an open, upcoming, non-QA session (it had NO robots meta, so past/cancelled/QA pages were indexable). JSON-LD is `SportsEvent`, no roster or contact data, canonical unchanged. | `bbf4032a1` |

## NOT DONE

| Task | Why |
|---|---|
| T020 `/sessions` INP p98 1 232 ms | INP is a browser measurement on a published SHA. There is no `src/routes/sessions.index.tsx` — the list route is elsewhere, and the long task has to be found with a Performance trace (`scripts/qa/d11-inp.mjs`) before anything is memoised. Guessing which handler is slow would ship a change with no evidence. |
| T023 "Account changed while loading sessions" race | The guard is `src/lib/session-query-actor.ts` (`readForSessionActor`), used by 6 chat/feed hooks. Making the query key actor-scoped is a cross-hook change in files this lane does not own, and it has to be done together or the error moves rather than disappears. Needs a lane decision. |

## REQUESTS to other lanes

- **REQUEST to lane SEC** — none pending.
- **REQUEST to lane DX** — the "Account changed while loading sessions" error is worth a DiagnosticsCard
  entry (`src/components/staff/DiagnosticsCard.tsx`, T150): it is a race, not a fault, and the card's
  "What this means / What to do" wording is exactly the surface for it.

## REQUESTS received (done?)

- **from lane SEC (T041)**: `session_participants` column grants need `moderation_status` reads split behind a
  host-scoped view (`MySessionAccessRequestsSection.tsx:154`, `PlayerCommandSheetTabs.tsx:164`). **NOT DONE** —
  it is a view + component change and belongs with the sessions components this lane owns, but it was not
  reached in this pass. It blocks SEC T041.

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: a **paid-seat priority window** — Elite/Pro see a new session and can claim a paid seat 6 h
  before Free/Plus. Server-enforced through the existing join guard, not a client flag. Proposal only.

## Blockers

- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED vs origin.
- T020/T023 need a measurement / a cross-lane key change.
