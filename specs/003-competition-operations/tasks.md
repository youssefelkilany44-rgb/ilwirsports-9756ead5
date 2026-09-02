# Tasks: Competition Operations

Feature: `003-competition-operations`
Source: `specs/001-connected-competition-platform/phase-9-audit.md`
Status: all tasks pending; every task requires implementation plus its listed
verification command. No task applies a production migration or changes payment
mode.

## Phase A — seasons and automation

- [x] T003-001 Fix season dispatch in `src/routes/admin.leagues.$leagueId.tsx` so
  team and flex formats call their matching close function.
  Verification: `npx vitest run --project unit src/test/season-close-dispatch.test.ts`
- [x] T003-002 Add a shared readiness-gated action for
  `src/lib/season-close-readiness.functions.ts`,
  `src/routes/admin.leagues.$leagueId.tsx`, and
  `src/routes/leagues.$leagueId.console.tsx`.
  Verification: `npx vitest run --project unit src/test/season-close-readiness-surface.test.ts`
- [x] T003-003 Add a concurrency-safe scheduled close/retry migration at
  `supabase/migrations/20260903020500_season_close_scheduler.sql` and its server
  entry point at `src/lib/season-close-scheduler.server.ts`; do not apply it.
  Verification: `rg -n "season.close|closeLeagueSeason|closeFlexSeason|dedupe" supabase/migrations/20260903020500_season_close_scheduler.sql src/lib/season-close-scheduler.server.ts`
- [x] T003-004 Render the authoritative tie-breaker and qualification rule in the
  standings/qualification surface identified by the implementation read.
  Verification: `npx vitest run --project unit src/test/season-qualification-copy.test.ts`
- [x] T003-005 Verify the existing-final guard in
  `src/lib/leagues.functions.ts` and `src/lib/flex-leagues.functions.ts` under
  duplicate manual and scheduled requests using a disposable database or
  owner-run probe; record live evidence outside the source test.
  Verification: `npx vitest run --project unit src/test/season-close-idempotency.test.ts`

## Phase B — tournament integrity

- [x] T003-010 Read the remaining progression and dispute owners before editing,
  then record the exact paths in `specs/003-competition-operations/README.md`.
  Verification: `test -s specs/003-competition-operations/README.md`
- [x] T003-011 Add explicit tournament origin fields/wiring in the owning migration
  and `src/lib/tournaments.functions.ts`; preserve `league_season_id` links.
  Verification: `npx vitest run --project unit src/test/tournament-origin-contract.test.ts`
- [x] T003-012 Make `generateBracket` in `src/lib/tournaments.functions.ts` refuse
  any existing bracket and remove the destructive restart escape hatch.
  Verification: `npx vitest run --project unit src/test/tournament-bracket-idempotency.test.ts`
- [x] T003-013 Implement score progression in the named server boundary discovered
  by T003-010, with no silent missing-next-match state.
  Verification: `npx vitest run --project unit src/test/tournament-progression.test.ts`
- [x] T003-014 Implement the competitor dispute submission and audited staff
  resolution boundary in the exact owners discovered by T003-010.
  Verification: `npx vitest run --project unit src/test/tournament-dispute-audit.test.ts`
- [x] T003-015 Expose origin, progression, dispute, and final decision in the
  reachable tournament/staff surfaces.
  Verification: `npx vitest run --project unit src/test/tournament-operations-reachability.test.ts`

## Phase C — staff controls and recovery

- [x] T003-020 Define a purpose-specific cancellation capability in
  `src/lib/staff-lens.functions.ts` and enforce it in
  `src/lib/staff-surfaces.functions.ts`.
  Verification: `npx vitest run --project unit src/test/staff-cancellation-permission.test.ts`
- [x] T003-021 Add pre-action affected-record and notification-impact preview to
  the staff surface owning each sensitive mutation.
  Verification: `npx vitest run --project unit src/test/staff-action-preview.test.ts`
- [x] T003-022 Preserve and verify before/after/reason/actor/timestamp audit
  read-back for void, force-confirm, cancel, kick, and refund actions.
  Verification: `npx vitest run --project unit src/test/staff-audit-readback.test.ts`
- [x] T003-023 Complete the refund provider state machine in the verified worker
  boundary, or expose a precise unavailable/retryable state if no worker exists.
  Verification: `npx vitest run --project unit src/test/staff-refund-state.test.ts`
- [x] T003-024 Ensure every accepted recovery is reachable from a staff route and
  no recovery instructs staff to edit the database directly.
  Verification: `npx vitest run --project unit src/test/staff-recovery-reachability.test.ts`

## Phase D — notifications and webhook reliability

- [x] T003-030 Preserve the single enqueue path in `src/lib/notify.server.ts`
  and the Kuala Lumpur-default quiet-hours migration; add regression coverage for
  quiet-hours and dedupe without a second taxonomy.
  Verification: `npx vitest run --project unit src/test/notification-quiet-hours-dedupe.test.ts`
- [x] T003-031 Wire scheduled season-close notifications to the approved scheduler
  and retain a per-season dedupe key and observable failure state.
  Verification: `npx vitest run --project unit src/test/season-close-notification-contract.test.ts`
- [x] T003-032 Add a staff retry action beside the webhook event visibility path in
  `src/lib/staff-surfaces.functions.ts` and the owning staff route; preserve HMAC
  and `hitpay_webhook_events` idempotency.
  Verification: `npx vitest run --project unit src/test/hitpay-webhook-retry.test.ts`
- [x] T003-033 Keep notification history success, provider failure, and retryable
  outcome distinct in `src/lib/notify.server.ts`.
  Verification: `npx vitest run --project unit src/test/notification-failure-reasons.test.ts`
- [ ] T003-034 Run the owner-gated sandbox payment/replay/refund and real-device
  quiet-hours checks; record them as separate evidence, not as unit-test claims (OWNER-GATED).
  Verification: `test -s specs/003-competition-operations/live-evidence.md`

## Release gate

- [ ] T003-040 Run the focused unit tests above and the repository unit project from
  `vitest.config.ts`.
  Verification: `npx vitest run --project unit`
- [ ] T003-041 Run the typecheck defined by `tsconfig.json` after source changes.
  Verification: `./node_modules/.bin/tsc --noEmit --pretty false`
- [ ] T003-042 Run the production build defined by `package.json` only after shared
  boundaries change.
  Verification: `npm run build`
- [ ] T003-043 Record source, database, deployed browser, payment, scheduler, and
  notification evidence separately, with `in main` versus `live for customers`.
  Verification: `test -s specs/003-competition-operations/live-evidence.md`

## Explicit blockers

- Production scheduler activation and all database migrations are owner-gated.
- HitPay remains sandbox and requires an owner-run cycle.
- The payments-admin refund worker and `recompute_flex_standings` RPC were not
  verified by T140 and must not be assumed.
- The remaining organizer dispute and roster-lock paths require the T003-010 read
  before their implementation can be considered complete.
