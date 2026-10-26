<!-- source: phase-e/rv (2026-10-23_15:06) -->
claimed_by: none
heartbeat: -
# Lane RV: status (only this lane writes here)

status: in progress (5 of 16 closed; not converged)
tasks: 5/16 (T140, T141, T142, T147, T148); T143 implementation committed but remains open pending SE route wiring
last_commit: 7af474a8b
focused_tests: PASS — combined PGlite suite `022-rv-session-reviews.pglite.test.ts` + `022-rv-review-xp.pglite.test.ts`: 21/21 (T140 18/18, T141 3/3). T140 initial RED 14/14 failed because `public.session_reviews` was absent. T141 initial RED 3/3 failed because XP enum/event path was absent. T141 test applies the actual migration inside BEGIN/COMMIT, then invokes the real submit RPC after COMMIT to fire the trigger; 1★ and 5★ each receive +10, and duplicate retry leaves count=1,total=10. PGlite reports PostgreSQL 18.3; the repo's last stored DB apply record names Postgres 17.6. LOCAL_TESTED only; no live DB migration run. T143 original `022-rv-nudges.test.ts` passed 6/6 after an initial missing-module RED. The one-push correction regression caught 4 pushes for 2 eligible players; the legacy-key regression then failed red because prior `:1`/`:2` history still allowed 2 new pushes. The helper now checks the stable key and both legacy keys, while new sends retain the stable key; the preserved suite plus new regression passes 8/8. Fresh `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --incremental --tsBuildInfoFile $tsBuildInfo --pretty false` exited 0 with `$tsBuildInfo` set to an isolated temp file `phase-b-rv-t143-legacy-typecheck.tsbuildinfo`. `notifyUsers` idempotency was checked in source: the full unique `(user_id,dedupe_key)` index backs `upsert(... ignoreDuplicates: true).select(...)`, and FCM dispatch uses only returned inserted rows; the same stable key therefore cannot dispatch another push on repeat host requests, supporting the retained `idempotentHint: true`. The 14-day review window remains aligned with T140's `submit_session_review` acceptance. `022-rv-mcp-content.test.ts` passed 6/6 after its initial missing-module RED. T148 `022-rv-connector-guide.test.tsx` passed 1/1 after an initial missing-heading RED; the earlier fresh TSC exit 0 included T148.
T145 DB/API slice: initial RED failed because the article social tables and RPC were absent. Final focused `022-rv-comments.pglite.test.ts` passed 9/9, including signed-in-only comments, published-article gating, profanity/PII rejection, five-per-hour throttling, one reaction per user, public/staff RLS, report dedupe, audited moderation, and RPC-only writes. Fresh `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --incremental false --pretty false` exited 0. Commit `5db6cf44e`. LOCAL_TESTED only; no live DB migration run.
T142 review UI: initial RED failed because `SessionReviewForm` did not exist. Final focused `022-rv-review-ui.test.tsx` passed 5/5, covering accessible star/tag controls, session-bound submit payload, XP disclosure, RTL direction, reduced-motion-safe animation wiring, and validation. Fresh `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --incremental false --pretty false` exited 0. Commit `1bbbd7891`. LOCAL_TESTED only; route integration is not proven.
T145 privacy correction: initial regression RED because browser roles could select `moderated_by`, `moderation_reason`, and `moderated_at` from a visible row. Final focused `022-rv-comments.pglite.test.ts` passed 10/10, proving anon and ordinary authenticated users retain public-column reads while hidden metadata is denied, and service_role can still read the metadata. Fresh `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --incremental false --pretty false` exited 0. Commit `7af474a8b`. Preserved the 8s lock timeout, migration timestamp, forward-only SQL, RPC path, rate limit, and no production apply.
T145 PII-threshold audit: FR-074 requires a profanity/PII filter but does not specify a minimum digit count or locale-specific phone rule. The existing guard rejects strings containing 8 or more digits, and the focused test covers a formatted Malaysian-style phone example; repository phone patterns use different, context-specific thresholds. No repository evidence establishes that every 7-digit string is phone PII, so the threshold was not changed and no migration/test source was edited. T145 remains open pending the AD T102 handoff.

## REQUESTS to other lanes
- **REQUEST to lane MCP** — register `get_session_reviews`, `host_request_reviews`, `admin_reviews_moderate`, `share_article`, and `admin_article_comments_moderate` in MCP-owned `src/lib/mcp/index.ts`, using the existing `wrapTools` telemetry path. RV has not edited the registry. `admin_article_comments_moderate` depends on RV T145 supplying the audited `moderate_article_comment(_comment_id, _status, _reason)` RPC.
- **REQUEST to lane SE** — wire the committed T143 nudge components into the SE-owned `src/routes/sessions.$sessionId.tsx`: show the host collect-review card on the host's ended-session view and the player prompt only for attended players without a review. Keep T143 open until this integration is complete. Coordinate the player's `#leave-review` anchor with RV T142. RV did not edit the SE-owned route.
- **REQUEST to lane SE** — after the ended-session + eligible attended-player checks, wire RV's `SessionReviewForm` from `src/components/reviews/SessionReviewForm.tsx` into the SE-owned `src/routes/sessions.$sessionId.tsx`, passing the route session id and a caller-owned submit boundary for `submit_session_review`. Preserve the player prompt's `#leave-review` anchor, avoid duplicating auth/eligibility, and keep the 375px/RTL/reduced-motion behavior. RV did not edit the SE-owned route.
- **REQUEST to lane LG** — the walkover note currently points at T145/T146 “journey docs,” but in the current `tasks.md` those IDs are article social and `/journal`; `plan.md` assigns `docs/journeys/*` to LG. Please remap the request to an RV-owned deliverable or have LG make the journey-doc change. RV will not edit LG-owned paths.

## REQUESTS received (done?)
- **from lane LG** — document `FLEX_WALKOVER_FORMAT` in the T145/T146 journey docs. **UNRESOLVED / OUT OF SCOPE** pending LG remap: those task IDs are not journey-doc tasks in the current Spec 022, and `docs/journeys/*` is LG-owned.

## TIER PERK IDEAS (owner approves in Phase C)
- **TIER PERK IDEA:** Same +10 base award for every tier; optional private contribution-history depth could vary by tier, owner approval only; no perk built.
- **TIER PERK IDEA:** Consider a private review-trend insight for hosts after enough verified reviews exist; preserve base reminders and review access for every tier. Proposal only; not built.

## In progress

| Task | What changed | Commit | Remaining |
|---|---|---|---|
| T143 | Added host/player review nudges through the existing notification path with session ownership/eligibility checks. Corrected pushes to one stable dedupe key per eligible player; recognize prior `:1`/`:2` history to preserve the cap across upgrades; the in-app prompt is the second channel. The red-first tests caught the original duplicate-push behavior and legacy-key gap; focused suite 8/8, fresh TSC exit 0. `notifyUsers`' unique-index/upsert/select path justifies the retained idempotency hint. Kept the 14-day review window per T140 acceptance. | `4f120ab5d`, `08e7278de`, `679fd7a06` | SE route wiring requested above; leave task unchecked until integrated. |
| T145 DB/API slice | Added `article_comments`, `article_reactions`, `article_comment_reports`, and private hourly rate-limit buckets with RLS. Added authenticated comment/reaction/report RPCs, conservative profanity/PII filtering, role-checked audited moderation, and column-level grants that keep moderation metadata server-side. | `5db6cf44e`, `7af474a8b` | Article layout and comment-fragment `noindex` remain blocked on AD T102 handoff; MCP registry registration remains with MCP after this RPC gate. |
| T142 | Added the accessible `SessionReviewForm` with a 1–5 animated star picker, tags, optional text, public-consent checkbox, honest-feedback XP disclosure, session-bound submit contract, RTL-safe direction, and reduced-motion-safe animation. | `1bbbd7891` | SE route wiring and `#leave-review` anchor remain requested; no route file changed. |

## Closed

| Task | What changed | Commit |
|---|---|---|
| T140 | QR-attendance-gated review submit, single host reply, private reporting, staff hide/restore with audit, public-consent RLS, and basic email/phone/profanity filtering. | `a4439fcda` |
| T141 | Added a rating-neutral +10 XP trigger through the existing `award_xp` authority; duplicate review retries cannot award twice. | `624a5de59` |
| T147 | Added role-guarded review and article MCP tools with privacy filtering, audited moderation calls, and published-article checks. Focused suite 6/6; initial RED failed because the tool modules did not exist. | `442c1f65e` |
| T148 | Added the accessible MCP connector guide with role-based tool descriptions and example prompts. Focused suite 1/1; initial RED failed because the guide heading was absent. | `49ea45be6` |

## NOT DONE

- T143, T144, T145, T146, T149, T180, T181, T182, T183, T184, T185 remain open. T143 source is committed, but its route integration is not done. T142's component is committed, but its SE-owned route handoff is not done.
- T145 migration/RPC is committed and tested, but T145 remains open until AD formally hands over `src/routes/blog.$slug.tsx` after T102. T145/T146 blog files remain untouched; AD's lane report still lists T102 owner-blocked.

## Blockers
- T143 remains open until SE wires the nudge components into the session route.
- MCP registry registration remains pending; article-comment moderation depends on the T145 RPC.
- AD T102 handoff remains required before RV edits the premium article layout or adds comment-fragment `noindex` metadata.
- The LG request remains out of scope until LG remaps it to RV-owned work or makes its own journey-doc change.
