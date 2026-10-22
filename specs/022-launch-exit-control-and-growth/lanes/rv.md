# Lane RV: status (only this lane writes here)

status: in progress (2 of 16 closed; not converged)
tasks: 2/16 (T140, T141)
last_commit: 624a5de59
focused_tests: PASS — combined PGlite suite `022-rv-session-reviews.pglite.test.ts` + `022-rv-review-xp.pglite.test.ts`: 21/21 (T140 18/18, T141 3/3). T140 initial RED 14/14 failed because `public.session_reviews` was absent. T141 initial RED 3/3 failed because XP enum/event path was absent. T141 test applies the actual migration inside BEGIN/COMMIT, then invokes the real submit RPC after COMMIT to fire the trigger; 1★ and 5★ each receive +10, and duplicate retry leaves count=1,total=10. PGlite reports PostgreSQL 18.3; the repo's last stored DB apply record names Postgres 17.6. LOCAL_TESTED only; no live DB migration run. Full TSC deferred while the shared slot is held by the coordinator.

## REQUESTS to other lanes
- **REQUEST to lane LG** — the walkover note currently points at T145/T146 “journey docs,” but in the current `tasks.md` those IDs are article social and `/journal`; `plan.md` assigns `docs/journeys/*` to LG. Please remap the request to an RV-owned deliverable or have LG make the journey-doc change. RV will not edit LG-owned paths.

## REQUESTS received (done?)
- **from lane LG** — document `FLEX_WALKOVER_FORMAT` in the T145/T146 journey docs. **UNRESOLVED / OUT OF SCOPE** pending LG remap: those task IDs are not journey-doc tasks in the current Spec 022, and `docs/journeys/*` is LG-owned.

## TIER PERK IDEAS (owner approves in Phase C)
- **TIER PERK IDEA:** Same +10 base award for every tier; optional private contribution-history depth could vary by tier, owner approval only; no perk built.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T140 | QR-attendance-gated review submit, single host reply, private reporting, staff hide/restore with audit, public-consent RLS, and basic email/phone/profanity filtering. | `a4439fcda` |
| T141 | Added a rating-neutral +10 XP trigger through the existing `award_xp` authority; duplicate review retries cannot award twice. | `624a5de59` |

## NOT DONE

- T142, T143, T144, T145, T146, T147, T148, T149, T180, T181, T182, T183, T184, T185 remain open.
- T145/T146 blog files remain untouched pending AD T102 handover; AD's lane report still lists T102 owner-blocked.

## Blockers
- Full TypeScript check waits for the coordinator to release the shared TSC slot.
- The LG request remains out of scope until LG remaps it to RV-owned work or makes its own journey-doc change.
