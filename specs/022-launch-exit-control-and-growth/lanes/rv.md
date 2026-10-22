# Lane RV: status (only this lane writes here)

status: in progress (1 of 16 closed; not converged)
tasks: 1/16 (T140)
last_commit: a4439fcda
focused_tests: PASS — `022-rv-session-reviews.pglite.test.ts` 18/18. Initial RED: 14/14 failed before the migration because `public.session_reviews` did not exist. LOCAL_TESTED only; not LIVE_DB_PROVEN. Full TSC deferred while the shared slot is held by the coordinator.

## REQUESTS to other lanes
- **REQUEST to lane LG** — the walkover note currently points at T145/T146 “journey docs,” but in the current `tasks.md` those IDs are article social and `/journal`; `plan.md` assigns `docs/journeys/*` to LG. Please remap the request to an RV-owned deliverable or have LG make the journey-doc change. RV will not edit LG-owned paths.

## REQUESTS received (done?)
- **from lane LG** — document `FLEX_WALKOVER_FORMAT` in the T145/T146 journey docs. **UNRESOLVED / OUT OF SCOPE** pending LG remap: those task IDs are not journey-doc tasks in the current Spec 022, and `docs/journeys/*` is LG-owned.

## TIER PERK IDEAS (owner approves in Phase C)
- none

## Closed

| Task | What changed | Commit |
|---|---|---|
| T140 | QR-attendance-gated review submit, single host reply, private reporting, staff hide/restore with audit, public-consent RLS, and basic email/phone/profanity filtering. | `a4439fcda` |

## NOT DONE

- T141, T142, T143, T144, T145, T146, T147, T148, T149, T180, T181, T182, T183, T184, T185 remain open.
- T145/T146 blog files remain untouched pending AD T102 handover; AD's lane report still lists T102 owner-blocked.

## Blockers
- Full TypeScript check waits for the coordinator to release the shared TSC slot.
- The LG request remains out of scope until LG remaps it to RV-owned work or makes its own journey-doc change.
