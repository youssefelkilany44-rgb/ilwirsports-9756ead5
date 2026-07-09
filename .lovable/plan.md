# Fix: concurrent arena scoring can leave screens out of sync

## Confirmed problem
In `src/routes/sessions_.$sessionId.arena.tsx`, `scheduleStateSync` and `scheduleRecordsSync` early-return when `Date.now() - lastLocalWriteAt.current < 1200`. Combined with `patchArenaScore` / `patchArenaDuration` mutations that only patch the local write's column (e.g. `adjustScore` in `src/lib/session-arena.functions.ts` returns `{ score: next }` for one side), a realtime notification from the other device inside the 1.2s window is dropped and the opposite column stays stale until an unrelated invalidating mutation, tab focus, or manual resync.

## Approach (small, bounded)
Do not drop remote realtime events — only debounce our own echo.

1. Track the id/version of the last local write (e.g. stamp `lastLocalWriteId` per mutation) rather than gating purely on time.
2. In the realtime handler, still invoke `silentResync` (or a merge patch) when the incoming payload does not match the last local write signature, even inside the 1.2s window.
3. Keep the 1.2s echo suppression only for the exact column the local write mutated; always apply the *other* side's payload.
4. Restore a low-frequency safety poll (e.g. `silentResync` every 15s while the arena tab is visible) so a missed realtime event cannot persist.
5. Add a test / manual smoke: two clients score within 500ms → both screens converge within 2s without a manual resync.

## Files
- `src/routes/sessions_.$sessionId.arena.tsx` — refine `scheduleStateSync` / `scheduleRecordsSync` gates; add visible-tab safety interval.
- `src/lib/session-arena.functions.ts` — consider returning both score columns from `adjustScore` so cache patches never leave the opposite side stale.

## Risk
Medium. Touches live-match state sync. Mitigate with the 15s safety poll and by preserving the echo-suppression for the mutated column only.

## Rollback
Revert the arena route + `session-arena.functions.ts` changes; no schema changes.