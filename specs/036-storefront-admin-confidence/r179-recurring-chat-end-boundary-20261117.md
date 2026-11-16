# Spec036 R179 — recurring chat rollover at fixture end (A178 follow-up)

## Root cause
R178 grouped seven RSX future weekly session chats by the real `parent_session_id`, but its inbox winner priority treated the old `lifecycle='active'` row as current through the post-match **3-hour chat grace period**. That interval is intentional for reading or replying in the ended fixture, yet the _live inbox shortcut_ should move on to the next fixture at its scheduled `sessions.end_at`. The original transcript must remain accessible by its session link and Archive rules; no data/permission deletion or member transfer.

## Scope
- Fetch only caller-RLS visible session `id,parent_session_id,recurrence_rule,end_at` in the already-bounded 100-row batches, no server privilege, no new database migration.
- Project a validated millisecond `recurrenceEndsAtMs` for tagged series only; choose an in-progress row when unended, otherwise earliest future occurrence, otherwise most recent ended row, preserving all source rows, unrelated sessions and direct messages.
- Use a one-shot client timer at the nearest explicit session end (capped to the browser's 32-bit delay maximum, following MDN) and a `visibilitychange` correction on tab return. Avoid fast polling, page refresh and double notification triggers; React Query already handles stale refetch on focus.
- No change to the separate 3-hour transcript access policy, which remains enforced by the session-chat lifecycle service. A direct deep link to any future child remains intact.

## Acceptance
- [x] Exact handoff at `end_at`, including while old session is still `active` for grace period; end-minus-1ms stays on current fixture, end instant advances.
- [x] Last occurrence remains visible when no newer child exists.
- [x] Historic records and unrelated same-name sessions retained.
- [x] Time-aware passive timer/visibility test, caller-RLS query contract and pagination regression.
- [x] Focused 38/38 tests from the four-file run after test expectation update.
- [ ] Protected full 8 GB TS/guard, diff review, PR merge; exact Lovable SHA and deployment header.
- [ ] Authorized 320/375/505/desktop live logged-in device proof with a host account at actual rollover; no destructive QA session edits.

References: https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout (32-bit delay) and https://tanstack.com/query/latest/docs/framework/react/guides/window-focus-refetching (stale data on focus). External docs explain timer/refetch behavior; production RSX source confirmed by read-only DB. This is a continuation of A178, **not a new annotation**.
