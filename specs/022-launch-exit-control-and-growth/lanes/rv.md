# Lane RV: status (only this lane writes here)

status: in progress (2 of 16 closed; not converged)
tasks: 2/16 (T140, T141); T143 implementation committed but remains open pending SE route wiring
last_commit: 4f120ab5d
focused_tests: PASS — combined PGlite suite `022-rv-session-reviews.pglite.test.ts` + `022-rv-review-xp.pglite.test.ts`: 21/21 (T140 18/18, T141 3/3). T140 initial RED 14/14 failed because `public.session_reviews` was absent. T141 initial RED 3/3 failed because XP enum/event path was absent. T141 test applies the actual migration inside BEGIN/COMMIT, then invokes the real submit RPC after COMMIT to fire the trigger; 1★ and 5★ each receive +10, and duplicate retry leaves count=1,total=10. PGlite reports PostgreSQL 18.3; the repo's last stored DB apply record names Postgres 17.6. LOCAL_TESTED only; no live DB migration run. T143 `022-rv-nudges.test.ts` passed 6/6 after an initial missing-module RED; fresh post-polish `node node_modules/typescript/bin/tsc --noEmit` exited 0.

## REQUESTS to other lanes
- **REQUEST to lane SE** — wire the committed T143 nudge components into the SE-owned `src/routes/sessions.$sessionId.tsx`: show the host collect-review card on the host's ended-session view and the player prompt only for attended players without a review. Keep T143 open until this integration is complete. Coordinate the player's `#leave-review` anchor with RV T142. RV did not edit the SE-owned route.
- **REQUEST to lane LG** — the walkover note currently points at T145/T146 “journey docs,” but in the current `tasks.md` those IDs are article social and `/journal`; `plan.md` assigns `docs/journeys/*` to LG. Please remap the request to an RV-owned deliverable or have LG make the journey-doc change. RV will not edit LG-owned paths.

## REQUESTS received (done?)
- **from lane LG** — document `FLEX_WALKOVER_FORMAT` in the T145/T146 journey docs. **UNRESOLVED / OUT OF SCOPE** pending LG remap: those task IDs are not journey-doc tasks in the current Spec 022, and `docs/journeys/*` is LG-owned.

## TIER PERK IDEAS (owner approves in Phase C)
- **TIER PERK IDEA:** Same +10 base award for every tier; optional private contribution-history depth could vary by tier, owner approval only; no perk built.
- **TIER PERK IDEA:** Consider a private review-trend insight for hosts after enough verified reviews exist; preserve base reminders and review access for every tier. Proposal only; not built.

## In progress

| Task | What changed | Commit | Remaining |
|---|---|---|---|
| T143 | Added host/player review nudges through the existing notification path, with session ownership/eligibility checks and a two-attempt cap. Focused suite 6/6; fresh TSC exit 0. | `4f120ab5d` | SE route wiring requested above; leave task unchecked until integrated. |

## Closed

| Task | What changed | Commit |
|---|---|---|
| T140 | QR-attendance-gated review submit, single host reply, private reporting, staff hide/restore with audit, public-consent RLS, and basic email/phone/profanity filtering. | `a4439fcda` |
| T141 | Added a rating-neutral +10 XP trigger through the existing `award_xp` authority; duplicate review retries cannot award twice. | `624a5de59` |

## NOT DONE

- T142, T143, T144, T145, T146, T147, T148, T149, T180, T181, T182, T183, T184, T185 remain open. T143 source is committed, but its route integration is not done.
- T145/T146 blog files remain untouched pending AD T102 handover; AD's lane report still lists T102 owner-blocked.

## Blockers
- T143 remains open until SE wires the nudge components into the session route.
- The LG request remains out of scope until LG remaps it to RV-owned work or makes its own journey-doc change.
