# Spec 036 — A69 Offline Arena Players, Goals & Top Scorers

Date: 11 November 2026 (MYT). Owner annotated the public `/arena` Team A panel.

## Owner acceptance criteria

- Keep the familiar dual-team scoreboard, clock, sounds, team rename, fouls, red cards, Undo Play, game history and standings intact.
- Each team panel has an **optional**, collapsed "Players & goals" section: add fast by name, rename inline with Save/Cancel, remove with inline confirmation/cancel, and add one named goal with one tap. No names are required to use the old score +/- buttons.
- Score + without a player records an **unassigned** goal that can be assigned later, without changing the score again.
- Goal log supports reassignment and confirmed deletion; deletion removes precisely one team goal and decreases score by one, Undo restores both the score and the removed goal. Existing fouls/cards correction Undo still works.
- Per-game local player rosters and goal ledger are saved with existing `ilwir.staff-arena.v1` and finished series history. Existing stored results with no player fields must still load.
- "Top scorers" displays an on-device, per-series player goal tally. Team standings continue to derive only from completed saved game results, not XP, QR attendance or the official session Arena.
- UX: high-contrast small controls, minimum viable tap targets, no score-number overflow, optional roster collapsed on small phones.
- Offline: no server dependencies, no automatic data upload. Existing `/arena-sw.js` only caches anonymous public Arena shell/chunks, never private authentication/checkout/paid sessions. Offline readiness requires cache handshake success, not merely registering a worker.

## Source changes

- `src/lib/arena-player-goals.ts`: pure local player, attributed/unassigned goal, adjustment, reassignment, deletion and scorer-aggregate functions, with safe name and count bounds.
- `src/lib/arena-local-events.ts`: extended existing Undo event to restore/remove linked goal metadata, retaining all prior penalty logic.
- `src/lib/arena-series.ts`: backward-compatible persisted roster and goals in per-game snapshots/reopen; history/standings unchanged.
- `src/components/arena/ArenaPlayerGoalsPanel.tsx`: collapsed, per-team accessible controls with inline Cancel confirmation states.
- `src/components/arena/StandaloneArenaPage.tsx`: uses the new panel under each team and shows top scorers under existing history.
- `src/test/036-arena-players-goals.test.ts`: new focused tests. Existing offline worker, series, score controls and milestone tests are left intact.

## Verification at source checkpoint

- 5 test files / **34 tests passed** including new roster/goal regressions, old Arena history/standings, sound and offline cache.
- No new remote calls, session joins, Supabase writes, service-role access, payment operations or backend migrations.
- **Not yet complete** until full TypeScript/protected push guard, GitHub fast-forward, Lovable source sync/build + published mobile QA, and actual browser offline re-open / goal attribution / rename / undo acceptance pass.

## Concurrent Lovable GA4 audit

- Connected Lovable app+chat `Thomas's Google Analytics` is **not linked to ILWIR project**. This is separate from the existing built-in `gtag` config, whose matching measurement ID sends existing GA4 page views to the `ILWIR SPORTS` property.
- Avoid adding any second loader/config tag. Linking only is a project metadata action; no code changes are necessary for current page_view collection. Conversion tracking still needs event QA.
- Lovable plan-mode audit unexpectedly produced remote bot commits through `41b5b1850`. Preserve new manifest entries and schema updates, but **restore the prior revision-based preview-auth race guard** that the bot commit dropped. Do not force-push or overwrite bot commits.


## 2026-11-11 20:40 MYT ? Arena live acceptance discovered SSR reload issue

- Published Arena mobile @390px now contains the new `Players & goals` control. After client hydration, Playwright successfully **added a player, attributed a goal, renamed the scorer, deleted the goal, undid deletion, found top scorers, saw no horizontal overflow and confirmed local persistence after reload**.
- On the persisted-state reload, the browser emitted **React hydration error #418**. Cause: `StandaloneArenaPage` initialized `useState(() => loadState())` and archives with `loadArchive` during the initial client render, while SSR returned defaults. This creates different server/client markup on returning users. **A69 not fully accepted.**
- Fresh mobile browser showed an activated `/arena-sw.js` service worker with **25 cache entries (15 JS, 2 CSS, anonymous HTML)**. Earlier test wrongly searched for the `Offline shell prepared` badge via a *visible mobile text locator*, but the badge is deliberately `hidden sm:inline-flex` at <640px; do not treat that check as proof the worker failed. Actual network-disabled reload still must be tested.
- Public `/sessions` QA on 11 Nov showed **one** exact-title `RSX 9pm to 11 pm` card (prior eight visible), HTTP 200, no JS errors; weekly exact rollover and signed-in History QA remain open.
- New isolated SSR fix: initialize scoreboard and archives with deterministic defaults on server/client, load legacy localStorage after mount, and **gate saves until restoration** so prior scores/goals are never overwritten. Timer duration restored too. New `036-arena-ssr-reload.test.ts` regression checks.
- **Still pending** targeted tests, full protected guard, GitHub fast-forward, Lovable publish, actual persisted-state reload with no hydration error, offline reload with network disabled.
