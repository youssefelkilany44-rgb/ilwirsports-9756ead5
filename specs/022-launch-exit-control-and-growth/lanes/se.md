# Lane SE: status (only this lane writes here)

status: in progress (6 of 7 closed)
tasks: 6/7 (T021, T022, T023, T024, T025, T026)
last_commit: bb1144f28
focused_tests: PASS — 022-se-account-race 10/10, session-query-actor 6/6 (no regression),
  022-se-no-scaffold-copy 6/6, 022-se-private-share-link 3/3, 022-se-session-indexing 5/5;
  tsc --noEmit clean. `d5-paid-join.mjs --dry` prints its plan (exit 1 = missing storage
  states, correctly reported); `--run` exits 2 without PHASE_D=1.
  Plus, closing lane SEC's T041 REQUEST: 022-sec-participants-grants 14/14 and
  profiles-column-grants 1/1 now run with the exception list EMPTY (24/24 across both),
  committed as efb6c9274.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T021 | Scaffold copy (SOURCE PENDING / FRESHNESS / DO NEXT) is absent from every shipped source file — repo walk + a negative control on file count. | `bbf4032a1` |
| T022 | `share_link` builds `/join/<slug>` only for a PUBLIC session; a private one points at the authenticated view. | `bbf4032a1` |
| T024 | `scripts/qa/d5-paid-join.mjs`: 8 steps with their assertions, storage-state report, `--run` gated on `PHASE_D=1`. | `b0b955dd4` |
| T025 | Self-audit: no TODO in the touched files, one robots rule, no duplicated share-link logic. | — |
| T026 | Slug page now emits `index,follow` only for an open, upcoming, non-QA session (it had NO robots meta, so past/cancelled/QA pages were indexable). JSON-LD is `SportsEvent`, no roster or contact data, canonical unchanged. | `bbf4032a1` |
| T023 | `readForSessionActor` throws a typed `ActorChangedError`; the list, map and detail routes treat it as a discarded fetch. | `bb1144f28` |

## NOT DONE

| Task | Why |
|---|---|
| T020 `/sessions` INP p98 1 232 ms | INP is a browser measurement on a published SHA. There is no `src/routes/sessions.index.tsx` — the list route is elsewhere, and the long task has to be found with a Performance trace (`scripts/qa/d11-inp.mjs`) before anything is memoised. Guessing which handler is slow would ship a change with no evidence. |
| T020 `/sessions` INP p98 1 232 ms | Only task left. The route is `src/routes/_tabs.sessions.tsx` (there is no `sessions.index.tsx`). The derived lists are ALREADY `useMemo`'d, so the memoisation half is done; the unfixed half is that every tab click and every keystroke re-renders the whole 1 680-line route because the derivation lives inline in the component. See the T020 section below. |

## REQUESTS to other lanes

- **REQUEST to lane SEC** — none pending.
- **REQUEST to lane DX** — the "Account changed while loading sessions" error is worth a DiagnosticsCard
  entry (`src/components/staff/DiagnosticsCard.tsx`, T150): it is a race, not a fault, and the card's
  "What this means / What to do" wording is exactly the surface for it.

## REQUESTS received (done?)

- **from lane SEC (T041)**: `session_participants` column grants need `moderation_status` reads split behind a
  host-scoped view (`MySessionAccessRequestsSection.tsx:154`, `PlayerCommandSheetTabs.tsx:164`). **DONE** —
  `efb6c9274`. Lane SEC's original reading of the two component sites was wrong (both were already safe:
  the command sheet is fed by `supabaseAdmin`, and the access-requests section reads a realtime payload
  filtered to `user_id=eq.<self>`). The one real user-scoped offender in this lane was
  `src/lib/payments-flow.functions.ts:851`, which reads `moderation_reason` for the host console's
  block/remove badges. It now reads `session_participants_host`, the `security_invoker = false` view
  SEC T041 created, because column grants are role-wide and cannot express "host only". Lane SEC's
  pinned test exception was deleted in the same commit, so the client walk now asserts an EMPTY
  offender list — a second caller asking for a revoked column fails the walk instead of shipping.

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: a **paid-seat priority window** — Elite/Pro see a new session and can claim a paid seat 6 h
  before Free/Plus. Server-enforced through the existing join guard, not a client flag. Proposal only.

## T023 — closed, and the lane's own reasoning was stale

The "NOT DONE" entry said making the query key actor-scoped is "a cross-hook change in files this lane
does not own". Two parts of that were already false when the lane file was written:

1. **The key already carries the user id.** `session-query-actor.test.ts` "scopes all three route caches"
   pins `["nearby-sessions", viewerId, {...}]`, the map key and the detail key. That half was DONE.
2. **The error is not about the key.** It is about *timing*: `authBoot` notifies listeners
   synchronously, but React re-renders with the new `viewerId` on a later pass. For exactly one render
   the component still observes the OLD actor-scoped key whose fetch has just rejected — so the player
   saw a "server error" card with a Retry button that cleared itself a moment later.

So the fix is a **typed discard**, not a key change. `readForSessionActor` throws `ActorChangedError`
(a real class, not a string match) and each of the three routes returns its empty shape for it:
`{ items: [], nextCursor: null }` for the list, `{ items: [], nextCursor: null }` for the map,
`undefined` for the detail route so the existing last-known-good machinery (`classifySessionDetail`,
`lastGoodRef`) stays in charge. A look-alike plain `Error` with the same message is explicitly NOT
matched, so a genuine server fault can never be swallowed by this branch. That is why the test asserts
`isActorChangedError` is false for the look-alike — without it, the fix would be a bug factory.

**The DX REQUEST above still stands.** The error is a race, not a fault, so it belongs on the
DiagnosticsCard wording surface if it is ever surfaced at all.

## Blockers

- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED vs origin.
- T020 needs the browser measurement; the local half is a purity/memoisation proof only.
