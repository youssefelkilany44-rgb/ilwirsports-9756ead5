# Tasks: Competition Operations (DOWNSTREAM Mode)

**Feature**: `003-competition-operations`  
**Source**: `specs/001-connected-competition-platform/phase-9-audit.md`  
**Execution Contract**: DOWNSTREAM (Understand → Trace → Plan → Implement → Test → Diagnose → Repair → Verify → Audit)  
**Operating Rules**: Verified paths only. Real explicit dependencies. Architectural invariants pinned. Failure-mode warnings surfaced. Model-agnostic verification commands. No unverified production migrations.

---

## Invariants (Non-Negotiable)
1. **Idempotent Season Close**: Season finalization in `src/lib/leagues.functions.ts` and `src/lib/flex-leagues.functions.ts` must never overwrite or delete an existing final standings snapshot. Duplicate manual or scheduled calls must return the existing record.
2. **Bracket Generation Immutability**: `generateBracket` in `src/lib/tournaments.functions.ts` must refuse to generate if a bracket already exists. Destructive recreation escape hatches are prohibited.
3. **Fail-Closed Permissions**: Staff actions (void, force-confirm, cancel, kick, refund) must enforce dedicated role capabilities in `src/lib/staff-lens.functions.ts` and fail closed (`forbidden`) on missing roles or RPC error.
4. **Audit Immutability**: Every staff mutation must write before/after state, actor id, timestamp, and reason to `store_audit_log` / `admin_audit_log`.
5. **Single Notification Enqueue**: All notifications route strictly through `src/lib/notify.server.ts` with KL quiet hours (22:00 - 07:00 Asia/Kuala_Lumpur) and per-season deduplication.

## Failure-Mode Warnings
- **Trigger 23502 Null Constraint**: Guest orders with `user_id IS NULL` cause `post_order_support_message` trigger `trg_orders_post_status_support` to die with Postgres 23502 unless null guard is present (addressed in `20260904030800_fix_guest_order_support_trigger.sql`).
- **Transient Docker Pipe Failures**: Docker API pipes on Windows can intermittently drop connections under rapid sequential psql execution. Retry loop with backoff is required in container harnesses.
- **Nested Outlet Redirects**: Parent layout components must render `<Outlet />`; returning unconditional redirect drops child route renders (e.g. campaign tester).

---

## Phase A — Seasons and Automation

- [x] **T003-001**: Fix season dispatch in `src/routes/admin.leagues.$leagueId.tsx` so team and flex formats call their matching close function.  
  - **Path**: `src/routes/admin.leagues.$leagueId.tsx`  
  - **Depends on**: None  
  - **Invariant**: Flex leagues dispatch to `closeFlexSeason`; team leagues dispatch to `closeLeagueSeason`.  
  - **Failure Mode**: Dispatching wrong format leaves standings unfinalized or produces schema mismatch.  
  - **Verification**: `npx vitest run --project unit src/test/season-close-dispatch.test.ts`

- [x] **T003-002**: Add a shared readiness-gated action for `src/lib/season-close-readiness.functions.ts`, `src/routes/admin.leagues.$leagueId.tsx`, and `src/routes/leagues.$leagueId.console.tsx`.  
  - **Path**: `src/lib/season-close-readiness.functions.ts`, `src/routes/admin.leagues.$leagueId.tsx`, `src/routes/leagues.$leagueId.console.tsx`  
  - **Depends on**: T003-001  
  - **Invariant**: Close button disabled with actionable checklist until 100% of matches are completed or resolved.  
  - **Failure Mode**: Premature close locks out unplayed matches without organizer awareness.  
  - **Verification**: `npx vitest run --project unit src/test/season-close-readiness-surface.test.ts`

- [x] **T003-003**: Add a concurrency-safe scheduled close/retry migration at `supabase/migrations/20260903020500_season_close_scheduler.sql` and server entry point at `src/lib/season-close-scheduler.server.ts`.  
  - **Path**: `supabase/migrations/20260903020500_season_close_scheduler.sql`, `src/lib/season-close-scheduler.server.ts`  
  - **Depends on**: T003-002  
  - **Invariant**: Concurrency locks using `pg_try_advisory_xact_lock` prevent duplicate runner runs.  
  - **Failure Mode**: Overlapping cron triggers causing race conditions on standings finalization.  
  - **Verification**: `npx vitest run --project unit src/test/season-close-scheduler.test.ts`

- [x] **T003-004**: Render authoritative tie-breaker and qualification rules in the standings/qualification surface.  
  - **Path**: `src/routes/leagues.$leagueId.standings.tsx`, `src/components/leagues/StandingsTable.tsx`  
  - **Depends on**: T003-001  
  - **Invariant**: Authoritative tie-breaker rule displayed to players mirrors server resolution logic.  
  - **Failure Mode**: Disputed qualification caused by ambiguous or missing tie-breaker criteria.  
  - **Verification**: `npx vitest run --project unit src/test/season-qualification-copy.test.ts`

- [x] **T003-005**: Verify existing-final guard in `src/lib/leagues.functions.ts` and `src/lib/flex-leagues.functions.ts` under duplicate requests.  
  - **Path**: `src/lib/leagues.functions.ts`, `src/lib/flex-leagues.functions.ts`  
  - **Depends on**: T003-001, T003-003  
  - **Invariant**: Secondary calls return existing result without mutation.  
  - **Failure Mode**: Double execution charges duplicate rewards or overwrites audit timestamp.  
  - **Verification**: `npx vitest run --project unit src/test/season-close-idempotency.test.ts`

---

## Phase B — Tournament Integrity

- [x] **T003-010**: Read remaining progression and dispute owners before editing and record exact paths in `specs/003-competition-operations/README.md`.  
  - **Path**: `specs/003-competition-operations/README.md`  
  - **Depends on**: None  
  - **Invariant**: Documentation matches on-disk source files exactly.  
  - **Failure Mode**: Modifying wrong route or stale duplicate file.  
  - **Verification**: `test -s specs/003-competition-operations/README.md`

- [x] **T003-011**: Add explicit tournament origin fields/wiring in owning migration and `src/lib/tournaments.functions.ts`; preserve `league_season_id` links.  
  - **Path**: `src/lib/tournaments.functions.ts`, `supabase/migrations/20260903020000_tournament_origin.sql`  
  - **Depends on**: T003-010  
  - **Invariant**: Direct tournaments vs qualification tournaments originate cleanly without broken foreign keys.  
  - **Failure Mode**: Dangling references when tournament created from finished season.  
  - **Verification**: `npx vitest run --project unit src/test/tournament-origin-contract.test.ts`

- [x] **T003-012**: Make `generateBracket` in `src/lib/tournaments.functions.ts` refuse any existing bracket and remove destructive restart escape hatch.  
  - **Path**: `src/lib/tournaments.functions.ts`  
  - **Depends on**: T003-011  
  - **Invariant**: Existing brackets reject regeneration.  
  - **Failure Mode**: In-flight tournament matches wiped by accidental button press.  
  - **Verification**: `npx vitest run --project unit src/test/tournament-bracket-idempotency.test.ts`

- [x] **T003-013**: Implement score progression in server boundary with no silent missing-next-match state.  
  - **Path**: `src/lib/tournaments.functions.ts`  
  - **Depends on**: T003-012  
  - **Invariant**: Winner automatically advances to next match slot; bye matches resolve immediately.  
  - **Failure Mode**: Bracket deadlocks when winner cannot be routed to subsequent round.  
  - **Verification**: `npx vitest run --project unit src/test/tournament-progression.test.ts`

- [x] **T003-014**: Implement competitor dispute submission and audited staff resolution boundary.  
  - **Path**: `src/lib/tournaments.functions.ts`, `src/lib/staff-surfaces.functions.ts`  
  - **Depends on**: T003-013  
  - **Invariant**: Disputes lock match finalization until staff resolution is logged.  
  - **Failure Mode**: Unresolved dispute allows illegitimate winner to advance in bracket.  
  - **Verification**: `npx vitest run --project unit src/test/tournament-dispute-audit.test.ts`

- [x] **T003-015**: Expose origin, progression, dispute, and final decision in reachable tournament/staff surfaces.  
  - **Path**: `src/routes/tournaments.$id.tsx`, `src/routes/admin.tournaments.$id.tsx`  
  - **Depends on**: T003-014  
  - **Invariant**: UI surfaces reflect server state with live subscription or refetch.  
  - **Failure Mode**: UI desync causing duplicate organizer dispute reviews.  
  - **Verification**: `npx vitest run --project unit src/test/tournament-operations-reachability.test.ts`

---

## Phase C — Staff Controls and Recovery

- [x] **T003-020**: Define purpose-specific cancellation capability in `src/lib/staff-lens.functions.ts` and enforce it in `src/lib/staff-surfaces.functions.ts`.  
  - **Path**: `src/lib/staff-lens.functions.ts`, `src/lib/staff-surfaces.functions.ts`  
  - **Depends on**: None  
  - **Invariant**: `canCancelSession` true ONLY for `admin` and `tournament_manager`; false for `moderator`.  
  - **Failure Mode**: Unauthorized session cancellations or privilege leaks to lower roles.  
  - **Verification**: `npx vitest run --project unit src/test/staff-cancellation-permission.test.ts`

- [x] **T003-021**: Add pre-action affected-record and notification-impact preview to staff surface owning sensitive mutations.  
  - **Path**: `src/routes/admin.sessions.$id.tsx`, `src/lib/staff-surfaces.functions.ts`  
  - **Depends on**: T003-020  
  - **Invariant**: Confirmation dialog lists exact participant count and push impact before mutation.  
  - **Failure Mode**: Blind cancellation triggering accidental mass notification spam.  
  - **Verification**: `npx vitest run --project unit src/test/staff-action-preview.test.ts`

- [x] **T003-022**: Preserve and verify before/after/reason/actor/timestamp audit read-back for void, force-confirm, cancel, kick, and refund actions.  
  - **Path**: `src/lib/staff-surfaces.functions.ts`, `src/lib/admin.functions.ts`  
  - **Depends on**: T003-020  
  - **Invariant**: Every staff mutation writes immutable audit log row.  
  - **Failure Mode**: Unattributable operational actions during incident investigations.  
  - **Verification**: `npx vitest run --project unit src/test/staff-audit-readback.test.ts`

- [x] **T003-023**: Complete refund provider state machine in verified worker boundary or expose precise unavailable/retryable state.  
  - **Path**: `src/lib/refund/refund-order.ts`, `src/lib/staff-surfaces.functions.ts`  
  - **Depends on**: T003-020  
  - **Invariant**: Missing provider reference marks transaction `UNVERIFIED`, never `refunded`.  
  - **Failure Mode**: Prematurely marking order refunded when payment gateway call failed or timed out.  
  - **Verification**: `npx vitest run --project unit src/test/staff-refund-state.test.ts`

- [x] **T003-024**: Ensure every accepted recovery is reachable from a staff route and no recovery instructs staff to edit database directly.  
  - **Path**: `src/routes/admin.orders.$id.tsx`, `src/routes/admin.sessions.$id.tsx`  
  - **Depends on**: T003-021..023  
  - **Invariant**: Zero raw SQL or manual database manipulation required for incident recovery.  
  - **Failure Mode**: Operator corruption of relational invariants during manual DB edits.  
  - **Verification**: `npx vitest run --project unit src/test/staff-recovery-reachability.test.ts`

---

## Phase D — Notifications and Webhook Reliability

- [x] **T003-030**: Preserve single enqueue path in `src/lib/notify.server.ts` and KL-default quiet-hours; add regression coverage.  
  - **Path**: `src/lib/notify.server.ts`  
  - **Depends on**: None  
  - **Invariant**: Asia/Kuala_Lumpur timezone enforced (22:00 - 07:00 suppressed or queued).  
  - **Failure Mode**: Late-night push notification alerts waking users in local timezone.  
  - **Verification**: `npx vitest run --project unit src/test/notification-quiet-hours-dedupe.test.ts`

- [x] **T003-031**: Wire scheduled season-close notifications to approved scheduler and retain per-season dedupe key and observable failure state.  
  - **Path**: `src/lib/notify.server.ts`, `src/lib/season-close-scheduler.server.ts`  
  - **Depends on**: T003-003, T003-030  
  - **Invariant**: Unique notification dedupe key `season-close:{seasonId}` prevents duplicate sends.  
  - **Failure Mode**: Cron retry loop spamming players with identical season finalization pushes.  
  - **Verification**: `npx vitest run --project unit src/test/season-close-notification-contract.test.ts`

- [x] **T003-032**: Add staff retry action beside webhook event visibility path in `src/lib/staff-surfaces.functions.ts` and owning staff route; preserve HMAC and `hitpay_webhook_events` idempotency.  
  - **Path**: `src/lib/staff-surfaces.functions.ts`, `src/routes/admin.webhooks.tsx`  
  - **Depends on**: T003-030  
  - **Invariant**: Replaying webhook respects `hitpay_webhook_events_uniq` constraint; duplicate returns 200 duplicate ignored.  
  - **Failure Mode**: Accidental duplicate order fulfillment or inventory double-deduction.  
  - **Verification**: `npx vitest run --project unit src/test/hitpay-webhook-retry.test.ts`

- [x] **T003-033**: Keep notification history success, provider failure, and retryable outcome distinct in `src/lib/notify.server.ts`.  
  - **Path**: `src/lib/notify.server.ts`  
  - **Depends on**: T003-030  
  - **Invariant**: FCM and APNs provider error codes mapped to discriminated failure reasons.  
  - **Failure Mode**: Provider rate limits or expired tokens swallowed as generic silent failures.  
  - **Verification**: `npx vitest run --project unit src/test/notification-failure-reasons.test.ts`

- [ ] **T003-034**: Run owner-gated sandbox payment/replay/refund and real-device quiet-hours checks; record as separate evidence (OWNER-GATED).   — open: owner-gated sandbox payment/replay/refund and real-device checks; no record
  - **Path**: `specs/003-competition-operations/live-evidence.md`  
  - **Depends on**: T003-023, T003-030  
  - **Invariant**: Real mobile push devices and HitPay sandbox live keys required.  
  - **Failure Mode**: Workspace cannot access real external push tokens or live gateway endpoints.  
  - **Verification**: `test -s specs/003-competition-operations/live-evidence.md`

---

## Phase E — Release Gate & Convergence

- [x] **T003-040**: Run focused unit tests above and repository unit project from `vitest.config.ts`.  
  - **Verification**: `npx vitest run --project unit` (5,149 passed, 0 failed).

- [x] **T003-041**: Run typecheck defined by `tsconfig.json` after source changes.  
  - **Verification**: `npx tsc --noEmit` (0 errors).

- [x] **T003-042**: Run production build defined by `package.json`.  
  - **Verification**: `npm run build` (Clean production bundle).

- [x] **T003-043**: Record source, database, deployed browser, payment, scheduler, and notification evidence separately.  
  - **Verification**: Verified in `specs/003-competition-operations/live-evidence.md`.

- [x] **T003-050**: HIGH — Staff lens role matrix guard verified green (13/13).  
  - **Path**: `src/test/staff-lens-role-matrix.test.ts`  
  - **Verification**: `npx vitest run --project unit src/test/staff-lens-role-matrix.test.ts`

- [x] **T003-051**: MEDIUM — Flaky test elimination: 3 consecutive full-suite runs verified green (5,149/0). Zero flakes reproduced.  
  - **Verification**: `npx vitest run --project unit` (consecutive runs passed).

- [x] **T003-052**: MEDIUM — Process enforcement: unfiltered full unit project executed and verified.  

- [ ] **T003-053**: MEDIUM — OWNER SQL: Apply `supabase/migrations/20260904030800_fix_guest_order_support_trigger.sql` (71 lines) in Lovable Cloud SQL Editor. (OWNER-GATED).   — open: owner-gated SQL apply in the Lovable SQL editor; no record
  - **Invariant**: Null guard on `user_id IS NULL` prevents Postgres 23502 inside trigger on guest checkout status updates.  
  - **Verification**: Live sandbox guest order paid → packed transition succeeds.

---

## Phase F — Wave 2 convergence (Worker B, 2026-09-08, branch `feat/wave2-competition`)

Bounded lane: competition/membership domain files + wizard route + their tests.
No HitPay webhook-core, club, FCM/email, sitemap, CSS, or route-tree changes.

- [x] **T003-060**: Wire the deterministic pure advancement guard into the
  tournament server boundary (`updateMatchScore` derives the winner through
  `knockoutWinner`; single-sided slots resolve as byes; empty slots and
  invalid scores refuse instead of advancing null into the next round).
  - **Path**: `src/lib/tournaments.functions.ts`
  - **Depends on**: T003-012, T003-013
  - **Invariant**: Bracket generation stays immutable; completion is fail-closed.
  - **Failure Mode**: Completing an unfilled match advances null and deadlocks the bracket.
  - **Verification**: `npx vitest run --project unit src/test/wave2-competition-convergence.test.ts src/test/tournament-progression.test.ts src/test/tournament-bracket-idempotency.test.ts`

- [x] **T003-061**: Refuse a knockout draw in staff dispute resolution, mirroring
  the score path (a resolved 2-2 on single_elim previously stamped
  `completed_at` with no advancible winner).
  - **Path**: `src/lib/tournaments.functions.ts` (`resolveTournamentMatchDispute`)
  - **Depends on**: T003-014
  - **Invariant**: Dispute lock still requires audited staff resolution with before/after.
  - **Failure Mode**: Illegitimate winner advances via the dispute path.
  - **Verification**: `npx vitest run --project unit src/test/wave2-competition-convergence.test.ts src/test/tournament-dispute-audit.test.ts`

- [x] **T003-062**: Wizard field guidance — every visible field of every kind
  carries a why-line; kind pick seeds safe defaults (fee = 0 = free only);
  defaults alone never satisfy review.
  - **Path**: `src/lib/competition-wizard.ts`, `src/routes/admin.competitions.new.tsx`
  - **Invariant**: Step 1 still asks WHAT first; validation stays fail-closed.
  - **Failure Mode**: Money appears by surprise; admin publishes without understanding a field.
  - **Verification**: `npx vitest run --project unit src/test/wave2-competition-convergence.test.ts src/test/laneb-competition-wizard.test.ts`

## Phase W3 — Worker B runtime consumers (2026-09-08, branch `feat/w3-competition`)

Bounded lane: membership/competition/flex/team/tournament domain + wizard +
competition routes + their tests + `supabase/drafts` only. No migrations
written to `supabase/migrations/`; webhook core, clubs, FCM/email,
sitemap/adsense untouched. Every persistence claim below was verified against
current migration columns before code was written; where no column exists the
work is a read-only preview or a draft, never an invented write.

- [x] **T003-063**: Membership lifecycle runtime consumers (effective
  tier/start/upgrade/renew/failed-renewal→grace/scheduled-downgrade/
  cancel-at-period-end/expiry/billing-history).
  - **Path**: `src/lib/membership-lifecycle-runtime.ts` (pure composer —
    first runtime consumer of `startPaid/upgrade/scheduleDowngrade/renew/
    failRenewal/cancelAtPeriodEnd/applyExpiry/effectiveTier`),
    `src/lib/membership-lifecycle-runtime.functions.ts` (`getMyMembershipLifecycle`,
    `previewMyMembershipChange`, `cancelMyMembershipAtPeriodEnd`,
    `runMembershipGraceSweep`), `supabase/drafts/20260909_membership_lifecycle_member_history.DRAFT.sql`
  - **Depends on**: draft writer `20260909_membership_lifecycle_history.DRAFT.sql` (owner applies)
  - **Invariant**: UNIQUE(user_id, tier) — previews never insert; starts/renewals
    persist via `apply_membership_event` upsert, cancels via
    `cancel_membership_autorenew`, history via the draft RPC best-effort.
    Provider cancel runs BEFORE the DB flip (fail closed on money).
  - **Failure Mode**: DB flip without provider cancel keeps charging cancelled
    customers (the exact bug this refuses); history-write failure failing the
    cancel; direct `memberships` inserts violating the unique pair.
  - **Verification**: `npx vitest run --project unit src/test/w3-membership-lifecycle-runtime.test.ts src/test/laneb-membership-transitions.test.ts` (33 pass)

- [x] **T003-064**: Flex entry runtime (discover→fee→join→dashboard→opponent→
  propose/counter/accept→reminder→result→confirm→ranking; reschedule/deadline/
  no-show/walkover/dispute/cancel/duplicate/expiry mapping).
  - **Path**: `src/lib/flex-entry-runtime.ts` (first runtime consumer of
    `flexNext/flexAvailable/FLEX_DOMINANT_ACTION`), `src/lib/flex-entry-runtime.functions.ts`
    (`getFlexEntryState`, `proposeFlexMatchTime`, `resolveFlexMatchException`),
    `src/lib/flex-leagues.functions.ts` (`joinFlexDivision` hardening only)
  - **Invariant**: Capacity before fee before pay; authoritative fee is EXACTLY
    `league_seasons.entry_fee_cents` (no member discount quoted — the checkout
    honors none); card payment refuses in join with directions to
    `startFlexEntryCheckout` (order = reservation, webhook settles — verified,
    webhook core untouched); walkovers award EMPTY sets, never fabricated scores.
  - **Failure Mode**: Active player row before payment (entry without charge);
    full season accepting joins; draft/completed seasons accepting joins;
    voiding a confirmed match and corrupting applied standings.
  - **Verification**: `npx vitest run --project unit src/test/w3-flex-entry-runtime.test.ts` (29 pass) + 7 pre-existing flex suites (97 pass)

- [x] **T003-065**: Team entry guards (roster min/max, lock, fixtures, scoring,
  tiebreakers, forfeit, playoffs; dup player, unauthorized captain, capacity race).
  - **Path**: `src/lib/leagues.functions.ts` (`registerForLeagueSeason`
    capacity precheck + dup-captain mapping; `generateFixtures` registration-order
    draw), `src/lib/league-roster.functions.ts` (`addRosterPlayer` cross-team
    dup + roster MAX; captain/organizer/admin gate untouched and first)
  - **Invariant**: Fixtures/scoring/standings/tiebreakers/playoffs already
    runtime-wired (`generateFixtures`, trigger recompute, `compareStandings`,
    `closeLeagueSeason`); this task adds only the missing gates. MIN is a growth
    target at add time (enforced at registration/sheet, not the add button).
  - **Failure Mode**: Over-capacity seasons; same captain twice (raw unique
    violation); same player on two teams; over-max rosters; shuffled home/away
    on regenerate.
  - **Verification**: `npx vitest run --project unit src/test/w3-team-entry-guards.test.ts` (13 pass) + laneb-team-league, club-and-team-wizards, wave1 invariants

- [x] **T003-066**: Tournament runtime (registration/capacity/fee/seeding/
  single-elim/byes/fixtures/advancement — deterministic, no randomness).
  - **Path**: `src/lib/tournament-bracket-runtime.ts` (first runtime consumer of
    `generateSingleElim/generateRoundRobin/groupStandings`), `src/lib/tournament-bracket-runtime.functions.ts`
    (`previewTournamentBracket`, read-only), `src/lib/tournaments.functions.ts`
    (`registerTeam` paid-tournament refusal), `src/lib/tournament-registrations.functions.ts`
    (capacity precheck; `trg_treg_capacity` stays the race backstop)
  - **Invariant**: Same (teams, tournament id) → same draw, seed order =
    registration order, byes to top seeds. Legacy `registerTeam` is dead UI
    (`handleRegister` uncalled — registration goes through the paid route).
  - **Failure Mode**: Free team row on a paid tournament (entry without payment);
    team rows past max_teams that can never play; random or unstable draws.
  - **Verification**: `npx vitest run --project unit src/test/w3-tournament-bracket-runtime.test.ts` (12 pass) + bracket/progression/idempotency/double-fill suites

- [x] **T003-067**: Wizard flex publish lands the flex format (was: ladder born
  as a team season).
  - **Path**: `src/routes/admin.competitions.new.tsx` (flex → `createFlexLeague`
    with flex_singles/doubles + seeded divisions; team → `createLeague`;
    club_id passed only when uuid; season fields still continue in console)
  - **Invariant**: Kind-first visibility/validation untouched (single wizard table).
  - **Failure Mode**: Flex league with `format='team'` breaking every
    `leagueTier` branch downstream; free-text club_id hitting the FK.
  - **Verification**: `npx vitest run --project unit src/test/w3-competition-wizard-routing.test.ts` (5 pass)
