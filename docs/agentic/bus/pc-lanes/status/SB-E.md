# SB-E status — Waitlist on "Out" (SB-14 / SB-15)

Worktree: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-sb-e-1027` (base 366862630, detached, not committed).

## Task 1 — SB-14: setRsvp "out" promotes via atomic RPC
- Files: `src/lib/rsvp.functions.ts` (JS count-then-update block at ~L74-112 replaced by `admin.rpc("promote_next_waitlist_player", { p_session_id })`; graceful fallback codes PGRST202/42883/42704; `waitlist_promoted` notify uses RPC-returned id, dedup `waitlist-promote:<sid>:<uid>`; `sess` select trimmed to `title`).
- Red-first: `src/test/session-waitlist-rsvp-out.test.ts` on the old JS code → `Tests 4 failed | 5 passed (9)`.
- Green: `npx vitest run --project unit --minWorkers=1 --maxWorkers=1 src/test/session-waitlist-rsvp-out.test.ts` → `Tests 9 passed (9)`.
- Negative control: restored old `rsvp.functions.ts` (md5 3f8148bb…) → `Tests 4 failed | 5 passed (9)`; restored new file, `cmp` identical (md5 d40c028c…).

## Task 2 — wire pins for setRsvp
- Files: `src/test/session-waitlist-wire.test.ts` (appended describe block: 4 source pins on `setRsvp`).
- Run with fix: included in the focused set below (16 tests in this file, all green).
- Negative control: old `rsvp.functions.ts` → `Tests 4 failed | 12 passed (16)` (the 4 new setRsvp pins go red); restored, md5 d40c028c… unchanged.
- Note: the 4 pins are SOURCE pins (regex on file text), not behaviour tests. Behaviour is pinned in task 1.

## Task 3 — SB-15: concurrency suite (blocked on infra)
- Files: NEW `src/test/session-waitlist-backfill.test.ts`. `describe.skipIf(!process.env.SESSION_TEST_PG_URL)`; two postgres connections race `promote_next_waitlist_player` on one free seat; asserts exactly one promotion.
- Driver import uses a non-literal specifier + `/* @vite-ignore */` because `postgres` is in package.json but NOT installed in this worktree (`node_modules/postgres` absent); a static import broke file collection even while skipped.
- Result without env var: `↓ 1 skipped`. This is BLOCKED (Q17 disposable Postgres pending), NOT PASS.
- Not run against a live DB. UNVERIFIED — concurrency behaviour is only argued from migration source (FOR UPDATE row lock).

## Focused run (final)
- Command: `env -u SESSION_TEST_PG_URL npx vitest run --project unit --minWorkers=1 --maxWorkers=1 src/test/session-waitlist-wire.test.ts src/test/session-waitlist-backfill.test.ts src/test/session-core-contract.test.ts src/test/session-waitlist-rsvp-out.test.ts src/test/guardrail-*.test.ts`
- Result: `Test Files 6 passed | 1 skipped (7)`, `Tests 66 passed | 1 skipped (67)`.
- Guardrail glob matched 3 files (inside the 6 passing).
- CONTRACT: `npx vitest run src/test/session-core-contract.test.ts` green. `node scripts/verify-session-core-contract.cjs` NOT run: `@electric-sql/pglite` is not installed in this worktree (node_modules lacks it).

## Lint / hygiene
- `git diff --check` → clean.
- `eslint --fix` on the 4 files: test files clean after removing all `any`. `rsvp.functions.ts` keeps 17 `no-explicit-any` errors, identical count to HEAD (pre-existing `as any` casts on `context`/`admin`; my hunk adds none).

## Blockers
- SB-15 live concurrency: needs disposable Postgres + `SESSION_TEST_PG_URL` (Q17). Skipped, BLOCKED.
- T-60 confirmation + arrival-time prompt: NOT in this lane (Q4 pending). Not built.

## Not done / next
- Coordinator: `npm`/`tsc`/build NOT run by worker (per lane rule). UNVERIFIED — type-check of the new RPC call (`admin` is `any`, so no typing risk in this file; the `as never` cast used in sessions.functions.ts is not needed here).
- No migration added (lane did not ask for one; RPC already exists).
- Route tree untouched.

## Files (absolute)
- D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-sb-e-1027/src/lib/rsvp.functions.ts (M)
- D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-sb-e-1027/src/test/session-waitlist-wire.test.ts (M)
- D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-sb-e-1027/src/test/session-waitlist-rsvp-out.test.ts (new)
- D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-sb-e-1027/src/test/session-waitlist-backfill.test.ts (new)
- D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-sb-e-1027/docs/agentic/bus/pc-lanes/status/SB-E.md (new)
