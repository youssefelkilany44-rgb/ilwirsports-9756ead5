# Recovery Delta Implementation - 2026-09-26

## Scope And Identity

- Owner amendment: recovery delta and PR15 comment `5845216202`. Existing Specs001-014 and 22 Store cases preserved.
- Worktree: `D:\app\ilwirsports2\_codex_work\repair-runtime-0924`; branch `repair/runtime-0924`.
- Reconciled `origin/main` at `08547e3b24967bace12dcb124a8b630eb50c263d` into repair, merge `c3e5337586fd7ea4788235e351d84d815dcc5a0d`. No main integration/push. Main changed generated version metadata and preview-auth broker set synchronization only.
- Root is the sole writer. Three read-only Luna inventories/reviews completed through native Codex Orchestration. No claim of live agent synchronization.

## S-COUNT / T-014-327

- `get_session_occupancy(uuid[])` returns only ID and persisted joined/attended count, at most100 requested IDs. It uses the existing `can_view_session`/admin visibility boundary, pinned search path and explicit execute grants; no public roster grant or caller-supplied identity. Host counts only if actually enrolled.
- New forward file: `20260926120000_session_occupancy_aggregate.sql`, NOT APPLIED. Requires existing visibility helpers; additive read RPC, no writes/index/retention changes. Capture existing definition/ACL before an approved replacement. Revoking/dropping it before reverting callers would leave capacity unavailable, not a valid rollback sequence.
- Nearby discovery no longer serves mutable visibility/counts from a process-local edge cache. List/detail use the aggregate. Guests no longer query the private detail roster. Browser calls coalesce within a microtask per client AND actor, not across clients/actors or via a result cache; returned maps contain only each caller's requested IDs.
- Null is unavailable, distinct from proven zero. Card/detail/map/share copy suppresses invented places-left and zero-fill visuals. Unknown map occupancy is neutral; map CTA becomes View session. Direct join retains its existing immediate-join label plus an unavailable/waitlist warning; server admission remains authoritative.
- Snapshot scope and request guards prevent old session/account responses from restoring stale count/status. Existing realtime hub preserved. Guests refresh on focus/manual action, not a new polling loop.
- Root reviewed the worker findings: null CTA/visuals, identity bleed, actor-key cache partitioning and direct occupancy A-B-A races. All corrected. Route queries, placeholders, detail last-good state and map selection are actor-scoped; temporary auth listeners reject any in-flight identity departure, including A-B-A, for both route and occupancy reads and release their listener in finally. Coalescing tests observe two simultaneous same-actor callers becoming one RPC; no deployed load-savings claim.

## AUTH / T-014-330

- Preserved main's broker canonical-value/tombstone synchronization.
- Per-key revisions reject delayed get/set replies after login/logout, including A-B-A same-value transitions.
- Before fix: three reproduced failures, two controls passed. After fix: five tests passed. Not deployed preview proof.

## Actual Validation

- Existing Temp validation checkout reused with its installed frozen-lockfile dependencies; no new checkout/server/install. Shared-junction Vitest could not resolve PGlite; validation checkout resolved it. Sandbox initially blocked esbuild config access, then approved local execution succeeded.
- Actual migration executed twice in disposable PGlite. Five SQL controls passed: anon roster denial, public count1/14, proven empty0, private/cancelled visibility, member/host/admin/invite/request rules, attendance/privacy changes, input bound and ACL.
- Final focused run: six files31/31 (session-query-actor6, session-occupancy9, session-participation-occupancy3, capacity-realtime7, premium-card-cleanup2, smart-card-cleanup4), EXIT0. Earlier53/53,28/28,20/20,24/24 overlap; do not add them. Earlier unchanged SQL/auth/access/share/hub evidence remains applicable.
- Final exact-source TypeScript incremental check passed, EXIT0, as did git diff --check. The pre-compaction long check's exit was not recovered; a subsequent explicit check returned0, then a further final-source check returned0. No fresh production build claim yet. React motion test doubles emit known non-production prop warnings.
- TestSprite/candidate browser acceptance NOT RUN: repaired candidate is not deployed. Current build observations cannot pass the repaired candidate.

## Fresh Baseline (Not Candidate Acceptance)

- SQL at2026-09-26T10:07Z returned PostgreSQL17.6; target public session `3c2f065a-da99-4c86-843f-d87dad37620c` has capacity14, include_host=true, occupied1. Anon table SELECT=false.
- Live `pg_policies` and `can_view_session` definition returned successfully; confirmed existing guest/public and authenticated helper policies.
- Browser /sessions loaded an empty-result state. The exact session URL failed with the app's temporary-problem state. A bounded Retry returned HTTP200 with serialized `getSessionDetail` error `QUERY_FAILED`; another server function returned ok/at. HTTP200 is not a successful session journey.
- Normal login/refresh and representative Data API health still unproven in this continuation. No support email resent; no production mutation, SQL, merge, Publish, real payment or paid budget change.

## Next Source Work (Do Not Restart)

1. C-UNREAD: replace the nav and inbox per-thread count fan-out with one authenticated SECURITY INVOKER read model, explicit auth.uid ownership even for admins. Reuse dm_reads/session_chat_reads/session_dm_reads. Direct/group cutoff=max(read,last-own); private-session DM cutoff=reader/peer marker, excluding hidden/self messages. Key private threads=session:participant, never session alone. Keep lifecycle classification in existing helper by returning session metadata, with focused parity tests. Include pending incoming requests consistently. Club has no marker contract; do not invent a count. Support has its own user_unread_count; decide inclusion explicitly, don't silently mix it.
2. Share query key by actor between inbox/nav; clear on identity change, retain last good count with error status, coalesce realtime and serialize refreshes so old responses cannot win. Remove duplicated N+1 counts from fetchChats. Fix read-watermark races against actually rendered messages. Existing session-DM preview cap400 must not truncate the authoritative count.
3. PERF: optional allow-listed page/click batching only, explicit consent contract, stable client UUID/idempotent retry, row/byte/age bounds, account isolation. Do not batch money/security/provider/outbox writes. Share stable public sports catalog keys/TTL; keep personal preferences separate. No retention/deletion/paid resize.
4. Preserve the22-case Store checklist. Complete the actual read-only target/backup preflight and exact owner cutover decision before SQL/main/Publish; $5 CI proposal remains unapproved. Then sandbox Store/order/delivery/refund/support and whole-app acceptance on the exact published SHA.

## Skills Actually Loaded

| Skill | Invoked how | Effect |
|---|---|---|
| Codex Orchestration | SKILL.md and status --require-effective | Verified available delegation route; bounded read-only workers |
| fable-5.1-intelligence-superpowers | Local SKILL.md | Reproduced auth races, inspected source and executable controls |
| spec-converge | Local SKILL.md | Added only327-330 delta; source/runtime distinction retained |

NOT DONE: C-UNREAD, PERF, target-shaped PostgreSQL17 replay for the new RPC, final build, candidate deployment/responsive UI/TestSprite,22 Store cases, whole-app acceptance. No source-ready claim is production completion.
