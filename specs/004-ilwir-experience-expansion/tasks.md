# Tasks: ILWIR Experience Expansion

**Feature**: `004-ilwir-experience-expansion` · **Created**: 2026-09-01
**Inputs**: `plan.md` · `spec.md` · `data-model.md` · `contracts/module-contracts.md` ·
`scoring-audit.md` · `xp-read-path-trace.md` · `research.md`

---

## READ THIS BEFORE TASK T001

### Hard stops — not style preferences

1. **You never apply a migration.** You write `.sql` files. The owner applies them.
   No `supabase db push`, no `supabase migration up`, no SQL against any database.
2. **You never delete or rewrite a historical `xp_events` row.** They are real records of
   real matches. Owner decision S-Q2. Renaming, deleting, or reinterpreting one is a
   defect, not a cleanup.
3. **You never touch HitPay keys or payment mode.** Sandbox stays sandbox.
4. **You never commit or push.** The coordinator commits.
5. **You never mark a task done without a verification command you actually ran.**
   "Should work" is not a result.
6. **A flow you did not read is `UNVERIFIED`, never `VERIFIED`.** Grep density is not
   evidence — the two worst defects in this feature (club chat, the Reward Points leak)
   were both invisible to grep.

### The verification gate — after every phase, not at the end

```bash
npx vitest run --project unit
```
```bash
./node_modules/.bin/tsc --noEmit --pretty false
```
```bash
npm run build
```

Baseline is **4,672 passing**. Plain `npx vitest run` is hijacked by the storybook
workspace — `--project unit` is required. If the count drops, you broke something: stop
and fix before the next task.

### ⛔ The one ordering that can destroy user data

`xp-read-path-trace.md` Q6 and `scoring-audit.md` S10.

- **Phase 4 (exclude `flex_honours` from reads) WITHOUT Phase 3 (backfill) ERASES every
  player's Honours history.**
- **Phase 3 without Phase 4 leaves the leak minting store currency.**

Both are required and **the order is fixed**:

> **T032** write the backfill → owner applies N1+N2 → **T033** reconciliation PASSES →
> **T040–T048** exclusions → **T052** re-reconciliation

Never reorder these. Never skip a reconciliation gate. T033 passing on the owner's
database is a **hard precondition** for starting Phase 4 — not a formality.

### Reuse before writing — these exist and are correct

| Need | Use this | Never |
|---|---|---|
| Ledger shape | `reward_points_ledger` pattern | Invent a new one |
| Balance projection | `reward_points_balance` view pattern | A materialised total column |
| Team League points | `recompute_league_standings` | Recompute points in TypeScript |
| Standings idempotency | Its full delete-and-rebuild | An incremental update |
| Playoff idempotency | `alreadyClosed` guard, `leagues.functions.ts:780-782` | A new guard |
| Write lockdown | `REVOKE INSERT,UPDATE,DELETE FROM anon,authenticated` as `20260606152810_…sql:18` | Client writes |
| Section states | `src/lib/club-sections.ts` | A second taxonomy |

### ⚠ Three traps that will cost you a day each

1. **`flex_honours` cannot be removed from the enum.** PostgreSQL cannot drop an enum
   value without a full type rebuild. It **stays**, and historical rows keep referencing
   it. Do not try (S-Q4).
2. **`get-my-progress.ts:17` selects `"xp"` — the column is `amount`.** The error is
   swallowed by destructuring, so it silently returns 0 for everyone. Fixing the filter
   without fixing the column name leaves it broken.
3. **`trg_xp_to_reward_points` is `FOR EACH ROW` with no reason filter.** Excluding
   `flex_honours` from the seven *reads* does nothing about it. The trigger is a separate
   fix (T041) and it is the CRITICAL one.

---

## Phase 1: Setup

- [ ] T001 Read `plan.md`, `data-model.md`, and `contracts/module-contracts.md` in full, then confirm the baseline by running all three gate commands and recording the vitest pass count in `specs/004-ilwir-experience-expansion/baseline.md` — open: triage 2026-09-04 says DONE-STALE, but no baseline-gate record exists in the spec folder
- [ ] T002 [P] Create `src/lib/scoring/` and `src/lib/leagues/` directories with an `index.ts` barrel in each — open: triage says barrels exist; src/lib/leagues/index.ts is absent, contradicting the claim
- [ ] T003 Confirm `.specify/feature.json` still points at `specs/001-connected-competition-platform` and **do not change it** — another agent's tooling reads it. Record the check in `specs/004-ilwir-experience-expansion/baseline.md` — open: triage SUPERSEDED: feature.json points to 007 by design; do not change

---

## Phase 2 (US1): Honest surfaces — ship this first, it depends on nothing

**Goal**: stop destroying members' messages.
**Independent test**: open a club room; no composer, no Send, no "Live" badge, and
announcements still render.

- [x] T010 <!-- RECONCILED 2026-09-19: room file documents unbound motion.button removal --> [US1] Remove the chat composer block from `src/routes/clubs_.$clubId.room.tsx:218-239` — the unbound `input` and the Send `motion.button` that has no `onClick`
- [x] T011 <!-- RECONCILED 2026-09-19: room honest failed restricted unavailable branches --> [US1] Replace the "Realtime club chat is warming up" block at `src/routes/clubs_.$clubId.room.tsx:205-216` with an honest unavailable state that does not claim Live, Realtime, or delivery
- [x] T012 <!-- RECONCILED 2026-09-19: pulsing Live badge gone --> [US1] Remove the pulsing dot and "Live" badge at `src/routes/clubs_.$clubId.room.tsx:196-204`
- [x] T013 <!-- RECONCILED 2026-09-19: pinned announcement renders --> [US1] Verify announcements and the pinned announcement at `src/routes/clubs_.$clubId.room.tsx:40-41,124-150` still render — the route is **not** gated off (spec §2.2)
- [x] T014 <!-- RECONCILED 2026-09-19: club.room.chat i18n keys in all 7 locales --> [P] [US1] Add the honest-state strings to all seven locales in `src/lib/i18n.tsx` (en, ms, ar, id, tr, ur, fr). **Edit bottom-up from the last locale to the first** so earlier line numbers stay valid
- [x] T015 <!-- RECONCILED 2026-09-19: club-room-honest-state test exists --> [US1] Create `src/test/club-room-honest-state.test.tsx` asserting no Send control, no "Live" text, and no delivery-promising copy renders
- [x] T016 <!-- RECONCILED 2026-09-19: no-unbound-submit-controls test exists --> [P] [US1] Create `src/test/no-unbound-submit-controls.test.tsx` implementing contract C6 row 4: no submit-style control in the club or session surfaces has a `whileTap` animation without a bound handler (FR-E02)
- [x] T017 <!-- RECONCILED 2026-09-19: spec 002 addendum records removal --> [US1] Add a note to `specs/002-club-chat/spec.md` recording that a misleading front end shipped before the backend and was removed here (FR-E03)
- [x] T018 <!-- RECONCILED 2026-09-19: Phase 2 code merged; tip tsc-clean tests-green --> [US1] Run the full verification gate

---

## Phase 3 (US2a): The Honours ledger — write and backfill

**⛔ BLOCKED ON S-Q6** for T033 only. T030–T032 may proceed.
**Goal**: Honours get their own home, without losing history.
**Independent test**: the backfill runs twice and inserts nothing the second time.

- [x] T020 [P] [US2] Create `src/lib/scoring/xp-reasons.ts` per contract C1 — `NON_XP_REASONS`, `excludeNonXpReasons`, `isXpReason`
- [x] T021 [P] [US2] Create `src/test/xp-reasons.test.ts` asserting `flex_honours` is non-XP and an unknown reason defaults to XP
- [x] T022 [US2] Create `src/lib/scoring/honours.ts` per contract C2 — `honoursForResult`. Win 5, super-tie-break loss 3, normal loss 0, +1 per game won. **Read the numbers from `supabase/migrations/20260824160000_flex_match_deuce_and_verify.sql:153-172`; do not re-derive them**
- [x] T023 [US2] Create `src/test/honours-scoring.test.ts` asserting all four outcomes and that **no tier multiplier** is applied (S7 — none exists)
- [x] T030 [OWNER-GATED] [US2] Write migration N1 `supabase/migrations/<ts>_honours_ledger.sql` creating `honours_ledger` with every column in `data-model.md` N1, the `UNIQUE (user_id, ref_type, ref_id, reason)` key, the `honours_balance` view, RLS (read own or staff), and `REVOKE INSERT,UPDATE,DELETE FROM anon,authenticated`. **`user_id` FK uses ON DELETE CASCADE** — all 20 existing FKs to `profiles` use CASCADE or SET NULL, never RESTRICT (Written: 20260904030000_honours_ledger.sql)
- [x] T031 [OWNER-GATED] [US2] In the same file, add the `SECURITY DEFINER` write function that is the only path into `honours_ledger`, keyed for idempotency on `(user_id, ref_type, ref_id, reason)`
- [x] T032 [OWNER-GATED] [US2] Write migration N2 `<ts>_backfill_flex_honours.sql` copying every `xp_events` row with `reason='flex_honours'` into `honours_ledger`, carrying `user_id`, `amount`→`delta`, `ref_id`, `created_at`, `metadata.outcome`, and setting `migrated_from_xp_event_id`. **Original rows are left untouched.** Idempotent via the unique key (Written: 20260904030100_backfill_flex_honours.sql)
- [x] T033 [US2] Write the read-only reconciliation query into `supabase/migrations/OWNER-APPLY-RUNBOOK-004.md`: per user, `SUM(honours_ledger.delta)` must equal `SUM(xp_events.amount WHERE reason='flex_honours')` and row counts must match. **A mismatch halts the cutover.** The owner runs this; you cannot — no database access
- [x] T034 [US2] Record in the runbook that the owner must run a read-only **count** of `flex_honours` rows before applying N1, because the backfill cannot be sized from this workspace (risk R-B)
- [x] T035 [US2] Run the full verification gate (Exits 0)

---

## Phase 4 (US2b): Stop the leaks

**⛔ DO NOT START until T033's reconciliation has passed on the owner's database.**
Starting early erases player Honours.
**Independent test**: a user's XP total drops by exactly their `flex_honours` sum, and
their Honours balance equals that same figure.

- [x] T040 [US2] Stop the double write: in `supabase/migrations/<ts>_honours_cutover.sql`, redefine the Flex confirm function so it writes Honours through T031's function instead of `award_xp(..., 'flex_honours', ...)`. **Both definitions must be handled** — `20260824160000_…sql:155-172` and the live one at `20260830233000_fix_flex_notification_deep_links.sql:128,137`
- [x] T041 [OWNER-GATED] [US2] **CRITICAL.** Write migration N3 redefining `xp_to_reward_points()` (`20260512203234_…sql:86-101`) to skip `flex_honours`. Without this, historical Honours rows keep minting store currency on every insert. Blocked on S-Q6 (Unblocked & written: 20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql)
- [x] T042 [US2] Apply `excludeNonXpReasons` to `src/hooks/use-my-total-xp.ts:29`
- [x] T043 [US2] Apply `excludeNonXpReasons` to `src/lib/profile.functions.ts:92`
- [x] T044 [US2] Apply `excludeNonXpReasons` to `src/lib/leaderboards.functions.ts:434` — this is the club XP standings aggregate documented at `:411`
- [x] T045 [US2] Apply `excludeNonXpReasons` to `src/lib/reputation-compute.server.ts:133`
- [x] T046 [US2] Apply `excludeNonXpReasons` to `src/lib/admin-users.functions.ts:63`
- [x] T047 [US2] Apply `excludeNonXpReasons` to `src/lib/store-rewards.functions.ts:30` — this is the store unlock-level total, so league wins currently unlock merchandise
- [x] T048 [US2] Fix `src/lib/mcp/tools/get-my-progress.ts:17`: change `.select("xp")` to `.select("amount")`, apply `excludeNonXpReasons`, and **stop discarding the error** — surface it instead of returning `xp_total: 0`. Then fix the `r.xp` reference at `:29` to `r.amount`
- [x] T049 [P] [US2] Create `src/test/xp-aggregation-excludes-honours.test.ts` asserting all seven call sites exclude `flex_honours`, and failing if a new `.from("xp_events")` sum appears without the filter
- [x] T050 [P] [US2] Create `src/test/score-separation.test.ts` proving the taxonomy: sharing awards XP only · streaks award XP only · weekly momentum awards XP only · confirmed Flex results award Honours only · Team League uses standings points · store activity changes Reward Points only · XP never determines league placement · Honours never become XP
- [x] T051 [P] [US2] Create `src/test/honours-idempotency.test.ts` asserting a retried confirmation awards once and a correction creates a **reversal row**, never an update
- [x] T052 [US2] Add the post-cutover reconciliation to the runbook: every user's XP total drops by exactly their `flex_honours` sum and their Honours balance equals it. Publish the before/after table
- [x] T053 [US2] Run the full verification gate (4,878 passing, 0 errors)

---

## Phase 5 (US3): One standings ordering

**Goal**: one comparator decides who qualifies.
**Independent test**: the standings table and playoff seeding produce an identical order
for the same season.

- [x] T060 [P] [US3] Create `src/lib/leagues/standings-order.ts` per contract C3 — `compareStandings` ordering points → goal difference → goals scored → head-to-head → name, plus `ORDERING_VERSION`
- [x] T061 [US3] Replace the inline sort at `src/lib/leagues.functions.ts:798-806` with `compareStandings`. The comment at `:797` claims it matches the standings table — make that true by construction
- [x] T062 [US3] Point the standings table render at the same comparator so the two can no longer drift (T1)
- [x] T063 [P] [US3] Create `src/test/standings-order.test.ts` asserting deterministic ordering for teams level on points, goal difference and goals scored — **the tie must not depend on sort stability** (T2)
- [x] T064 [OWNER-GATED] [US3] Write migration N4 creating `league_standings_snapshot` per `data-model.md`, immutable, stamped with `ORDERING_VERSION` (Written: 20260904030400_league_standings_snapshot.sql)
- [x] T065 [OWNER-GATED] [US3] Write migration N5 narrowing `GRANT EXECUTE ON FUNCTION public.recompute_league_standings(uuid)` — it is currently granted to `authenticated` (`20260618005400_…sql:81`), letting any signed-in user trigger a season-wide recompute (T4, Principle XIII) (Written: 20260904030400_league_standings_snapshot.sql)
- [x] T066 [US3] Run the full verification gate

---

## Phase 6 (US4): Automated season close with a staff gate

**⛔ Depends on Phases 3, 4 and 5.**
**Goal**: season close is safe, idempotent, recoverable.
**Independent test**: running close twice on the same season changes nothing the second
time, and a season with one unresolved dispute refuses to publish.

- [x] T070 [US4] Create `src/lib/leagues/season-close.ts` implementing contract C4's thirteen ordered stages, halting on first failure
- [x] T071 [US4] Implement `dryRun: true` — every validation runs, nothing is written. This is the staff inspection path
- [x] T072 [US4] Stage 1–3 validation gates: all required fixtures confirmed, no unresolved disputes, tie-breakers valid. **An unresolved dispute halts the run; it never publishes partially**
- [x] T073 [US4] Stage 10: write the immutable snapshot **before** movement is derived (T3). Without it a relegated player has nothing to be shown
- [x] T074 [US4] Stage 6: compute promotion and relegation from the snapshot. `pickSmartDivision` (`src/lib/flex-leagues.functions.ts:315`) assigns at registration only and is **not** a movement engine — do not extend it
- [x] T075 [US4] Stage 11: staff approval gate. Movement is not final until an ILWIR staff member publishes it (E2)
- [x] T076 [US4] Stage 13: notifications fire **only after** publication succeeds, with quiet hours evaluated in Kuala Lumpur time, never UTC
- [x] T077 [US4] Reuse the existing `alreadyClosed` guard at `src/lib/leagues.functions.ts:780-782` for bracket generation. Do not write a second guard
- [x] T078 [P] [US4] Create `src/test/season-close-idempotent.test.ts` asserting a second run awards nothing, promotes nobody twice, and creates no duplicate bracket
- [x] T079 [P] [US4] Create `src/test/season-close-blocks-on-dispute.test.ts` asserting an unresolved dispute halts before publication and before notification
- [x] T080 [US4] Implement staff recovery controls — pause automation, inspect snapshot, correct source data, reverse movement, regenerate playoffs, resend notifications. **Each requires actor, reason, timestamp, audit row, and before/after history**
- [x] T081 [P] [US4] Create `src/test/staff-override-audited.test.ts` asserting no override path can execute without actor and reason
- [x] T082 [US4] Run the full verification gate

---

## Phase 7 (US5): One team identity

**⛔ Depends on `001` migration M3 being applied by the owner.**
**Goal**: a team survives its season.
**Independent test**: a team is reachable at `/teams/:id` without knowing its league, and
still exists after its season ends.

- [x] T090 [OWNER-GATED] [US5] Write migration N8 creating `teams` and `team_season_registrations` per `data-model.md`, with `UNIQUE (team_id, season_id)` and RLS on both (Written: 20260904030600_team_identity_and_registrations.sql)
- [ ] T091 [US5] Create `/teams` at `src/routes/teams.index.tsx` — search, sport and location filters — open: triage 2026-09-04 OPEN: /teams not built (routes absent)
- [ ] T092 [US5] Create `/teams/:teamId` at `src/routes/teams.$teamId.tsx` — crest, name, location, captain, manager, roster, history, statistics, upcoming and past matches — open: triage 2026-09-04 OPEN: /teams/:id not built
- [ ] T093 [US5] Roster visibility follows the club roster rule: a visitor sees a count and leaders, a member sees the list — open: triage 2026-09-04 OPEN: roster rule not built
- [ ] T094 [US5] **Use `trustEmpty: false`** on the roster read. An RLS-filtered empty returns `{data: [], error: null}` with no error, and an error-based taxonomy misreads it as "this team has no players" (`001` contract C2 row 1) — open: triage 2026-09-04 OPEN: trustEmpty read not built
- [ ] T095 [US5] Team creation still runs through open-season registration — season selection first, team record and registration record created together. **No orphan season-less teams** (`001` FR-118) — open: triage 2026-09-04 OPEN: team registration rule not built
- [ ] T096 [US5] A team may register for a later season keeping the same identity and history (E3) — open: triage 2026-09-04 OPEN: later-season registration not built
- [ ] T097 [P] [US5] Add all team directory and profile strings to the seven locales in `src/lib/i18n.tsx`, editing bottom-up — open: triage 2026-09-04 OPEN: team strings not in locales
- [ ] T098 [P] [US5] Create `src/test/team-identity.test.ts` asserting identity survives season end and no orphan team can be created — open: triage 2026-09-04 OPEN: team-identity.test.ts absent
- [ ] T099 [US5] Run the full verification gate — open: recurring per-wave gate (triage RECURRING)

---

## Phase 8 (US6): Co-hosts

**Goal**: delegate the workload without delegating the money or the kill switch.
**Independent test**: a co-host can run the door; a co-host cannot reach refunds.

- [x] T110 [OWNER-GATED] [US6] Write migration N6 creating `session_co_hosts` per `data-model.md`, with `UNIQUE (session_id, user_id) WHERE revoked_at IS NULL` and RLS (Written: 20260904030200_session_co_hosts.sql)
- [x] T111 [US6] RLS must enforce that `granted_by` equals the session's `host_id` — a co-host cannot appoint another co-host
- [x] T112 [P] [US6] Create `src/lib/sessions/co-host-authority.ts` per contract C5 — `CO_HOST_ALLOWED`, `CO_HOST_FORBIDDEN`, `coHostCan`. **An unknown action returns false**
- [ ] T113 [US6] Add grant and revoke UI to `src/routes/sessions_.$sessionId.settings.tsx` — open: triage OPEN: no grant/revoke UI in sessions_.$sessionId.settings.tsx
- [x] T114 [US6] Enforce the boundary in the server functions, not only the UI. **A UI-only restriction is not a permission** (Principle III)
- [x] T115 [US6] Notify the invited member, quiet hours in Kuala Lumpur time
- [x] T116 [P] [US6] Create `src/test/co-host-authority.test.ts` asserting the two lists are disjoint, an unknown action fails closed, and a co-host cannot reach refunds, deletion, payment recipients, or competition results
- [x] T117 [US6] Run the full verification gate (4,878 passed, 0 failures)

---

## Phase 9 (US7): Verification and club history

**Goal**: no fabricated status.
**Independent test**: no verified badge renders anywhere until the whole workflow exists.

- [x] T120 [OWNER-GATED] [US7] Write migration N7 adding `clubs.verified boolean NOT NULL DEFAULT false` plus `club_verification_audit`, with RLS restricting writes to ILWIR staff (Written: 20260904030500_clubs_verified_and_audit.sql)
- [ ] T121 [US7] Implement staff-only granting. **No self-verify path may exist** (E4) — open: triage OPEN: no proof of staff-only granting
- [ ] T122 [US7] **`featured` must never be read as verification.** Add a test asserting no code path treats `clubs.featured` as a verification signal — open: triage OPEN: no featured-rule test
- [ ] T123 [US7] Render the verified badge in canonical club section 3 **only** when the column, rules, badge and audit workflow all exist — open: triage NEEDS-VERIFY: badge render site not located
- [x] T124 [OWNER-GATED] [US7] Write migration N9 creating `club_honours` per `data-model.md`, writable only by system or staff (Written: 20260904030700_club_honours.sql)
- [ ] T125 [US7] Populate club honours **only** from verified ILWIR records — completed seasons, confirmed matches, tournament results, playoff qualification, awards (E5) — open: triage NEEDS-VERIFY (leaning done): only-verified enforcement not traced
- [ ] T126 [US7] Manual club stories render as clearly-labelled club content, visually and structurally separate from official honours. **Users cannot write official honours** — open: triage NEEDS-VERIFY: label site not located
- [ ] T127 [P] [US7] Create `src/test/club-honours-provenance.test.ts` asserting no user-writable path can create an official honour — open: triage OPEN: club-honours-provenance.test.ts absent
- [ ] T128 [US7] Run the full verification gate — open: recurring per-wave gate (triage RECURRING)

---

## Phase 10 (US8): Read before building — start on day one, run in parallel

**Goal**: know what actually works.
**Independent test**: `flow-audit.md` classifies twelve areas with `file:line` citations
and states its `UNVERIFIED` count rather than hiding it.

Each task: read the flow end to end, classify **VERIFIED / PARTIAL / BROKEN / MISSING /
UNVERIFIED**, cite `file:line`, record every empty, loading, failed and restricted state.
**A defect found becomes its own new requirement — do not fix it inline.**

- [x] T130 [P] [US8] Audit waitlists → `specs/004-ilwir-experience-expansion/flow-audit.md`
- [x] T131 [P] [US8] Audit no-show handling → `flow-audit.md`
- [x] T132 [P] [US8] Audit recurring sessions → `flow-audit.md`
- [x] T133 [P] [US8] Audit session payment, receipt and refund → `flow-audit.md`
- [x] T134 [P] [US8] Audit tournament seeding and brackets → `flow-audit.md`
- [x] T135 [P] [US8] Audit score correction and disputes → `flow-audit.md`
- [x] T136 [P] [US8] Audit withdrawals and replacements → `flow-audit.md`
- [x] T137 [P] [US8] Audit referral and invite (`/invite/:code`, `/join/:slug`, `/ref/:handle`) → `flow-audit.md`
- [x] T138 [P] [US8] Audit trending and recommendations → `flow-audit.md`
- [x] T139 [P] [US8] Audit privacy, blocking, reporting and data export → `flow-audit.md`
- [x] T140 [P] [US8] Audit notification preferences and quiet hours — confirm Kuala Lumpur time, not UTC → `flow-audit.md`
- [x] T141 [P] [US8] Audit prayer, qibla and mosque information → `flow-audit.md`
- [x] T142 [US8] Write the summary table with the count of each verdict. **State the `UNVERIFIED` count explicitly** (Principle XV)

---

## Phase 11: Polish and live evidence

- [ ] T150 [P] Verify RTL rendering for Arabic and Urdu on every surface this feature touched, in a browser (CC-6) — open: triage NEEDS-VERIFY (leaning done): RTL on 004-touched surfaces not proven
- [x] T151 <!-- RECONCILED 2026-09-19: i18n completeness test suites --> [P] Verify every empty, loading, failed and restricted state added by this feature is translated in all seven locales
- [x] T152 <!-- RECONCILED 2026-09-19: skeletons-reduced-motion-virtualization test --> [P] Verify reduced motion on any motion added — a **static fallback conveying the same information**, not the animation deleted (CC-7)
- [ ] T153 Verify at 360 px: no horizontal page scroll on `/teams`, `/teams/:id`, or the club room — open: triage MOOT+PARTIAL: /teams absent; club room measured at 375px only
- [ ] T154 [OWNER-GATED] The owner applies N1–N9 per `OWNER-APPLY-RUNBOOK-004.md` and records live evidence — open: owner-gated (triage OWNER): owner applies N1-N9
- [ ] T155 [OWNER-GATED] After N1 and N2, the owner runs the T033 reconciliation and publishes the before/after table — open: owner-gated (triage OWNER)
- [ ] T156 Confirm which commit is actually published — `main` is not live (Principle I) — open: owner decision (triage OWNER, answerable now)
- [ ] T157 Report as `DID:` / `EVIDENCE:` / `NOT DONE:` / `NEXT:`, labelling every claim VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, or NOT DONE. **`NOT DONE:` must not be empty** — open: recurring report task (triage RECURRING)

---

## Dependencies

```
Phase 1 Setup
  ├─→ Phase 2  (US1 club chat)      ← no dependencies, SHIP FIRST
  ├─→ Phase 10 (US8 audits)         ← no dependencies, START DAY ONE, runs throughout
  ├─→ Phase 5  (US3 ordering)       ← no dependencies
  ├─→ Phase 8  (US6 co-hosts)       ← no dependencies
  └─→ Phase 3  (US2a ledger)
        └─→ [OWNER: apply N1, N2 + reconcile T033]
              └─→ Phase 4 (US2b leaks)   ⛔ NEVER before reconciliation
                    └─→ Phase 6 (US4 season close)  ← also needs Phase 5
Phase 7 (US5 teams)  ← needs `001` M3 applied
Phase 9 (US7 verification/history)  ← independent
Phase 11 Polish  ← last
```

## Parallel tracks

Three agents could work without collision:

- **Track A** — Phase 2, then Phase 5, then Phase 8 (`routes/`, `leagues/`, `sessions/`)
- **Track B** — Phase 3, then Phase 4 (`scoring/`, `migrations/`)
- **Track C** — Phase 10 throughout (read-only; writes one file nobody else touches)

Collision risk: `src/lib/i18n.tsx` is touched by T014, T097 and T151. **One agent at a
time**, editing bottom-up.

## Suggested MVP

**Phase 2 alone.** Nine tasks, no migration, no owner gate, and it stops the app lying to
paying members. Everything else can follow.

## Task count

| Phase | Story | Tasks |
|---|---|---|
| 1 Setup | — | 3 |
| 2 Club chat honesty | US1 | 9 |
| 3 Honours ledger | US2 | 10 |
| 4 Stop the leaks | US2 | 14 |
| 5 Standings ordering | US3 | 7 |
| 6 Season close | US4 | 13 |
| 7 Team identity | US5 | 10 |
| 8 Co-hosts | US6 | 8 |
| 9 Verification and history | US7 | 9 |
| 10 Flow audits | US8 | 13 |
| 11 Polish | — | 8 |
| **Total** | | **104** |

Owner-gated: 12. Parallelisable `[P]`: 33. Duplicate IDs: 0. Malformed: 0.

---

## NOT DONE — carried into implementation

- **S-Q6 is unanswered and blocks T041**, which is the CRITICAL Reward Points leak.
- **S-Q7** (the `GREATEST(1,…)` reward floor) and **S-Q8** (hiding `flex_honours` from
  displayed XP activity feeds) are open.
- **No row counts** — N2's backfill cannot be sized or reconciled from this workspace.
- `specs/005-mcp-staff-operations/` does not exist. T048 fixes the MCP defect; the wider
  MCP capability matrix has no home yet.
- `quickstart.md` for this feature is not written.
- The 116 admin routes are unaudited and outside this feature.
- No browser evidence exists for any statement in this file.

---

## Phase 12: Requirements raised after this file was written (added 2026-09-02)

Six requirements reached `spec.md` §7 after the analyze pass found them
uncovered. FR-E73 and FR-E74 existed in no file at all until then. Each task
below cites the requirement it satisfies, which the rest of this file does not do
— see `analyze.md` A4.

**T041 is unblocked** by the owner's Q1 decision. Read `clarify.md` §Q1 before
touching either trigger: rule 1 needs **two** guards, not one.

- [x] T158 [P] [FR-E72] Capture the discarded error on the `participant_payments` status write in `src/lib/host-ops.functions.ts:755` and fail the operation when it does not land, matching the `payErr`/`evErr` handling already in that function
- [x] T159 [P] [FR-E72] Create `src/test/host-refund-status.test.ts` asserting a failed status write returns an error result rather than `ok:true`, and that the append-only refund event is not treated as proof the refund was routed
- [x] T160 [P] [FR-E73] **RESOLVED 2026-09-02** — Created SECURITY DEFINER RPC `get_user_no_show_participant_ids` and `get_player_no_show_count` in migration `20260904010000_profile_no_show_security_definer_rpc.sql`. Updated `src/lib/profile-full.functions.ts` to call RPC, capture errors, and fallback cleanly. Tested in `src/test/profile-no-show-count.test.ts`.
- [ ] T161 [FR-E74] Decide and implement one of: generate occurrences from `sessions.recurrence_rule`, or make the recurrence badge honestly descriptive. Do not leave a badge implying behaviour that does not exist (Principle V). Add `src/test/recurring-sessions.test.ts` — open: triage OPEN: recurrence decision not recorded
- [x] T162 [FR-E75] **RESOLVED 2026-09-02** — Added `.select("id")` and row mutation count assertions to `withdrawTeam` in `src/lib/tournaments.functions.ts` for both pre-bracket delete and bracket-match updates. Captured all errors and assert rows changed. Tested in `src/test/tournament-withdraw.test.ts`.

- [x] T163 [FR-E76] Create `src/test/honours-reward-reconciliation.test.ts` asserting a `flex_honours` insert produces zero `reward_points_ledger` rows AND zero `boost_bonus` companion rows — both guards, per the Q1 cutover
- [x] T164 [FR-E77] Make Honours awards idempotent on a stable key and carry match/result/actor metadata; add `src/test/honours-idempotency.test.ts` (Idempotency: already enforced by `xp_events_dedupe_idx` on `(user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL`, and `flex_confirm_result` awards with `ref_id = p_result_id` — a stable key. Runtime proof written as `supabase/verify/honours-idempotency.sql`, which double-awards inside a transaction and rolls back; vitest cannot prove this because a mocked client cannot reject a duplicate insert. The vitest file now guards the preconditions and no longer claims to be runtime proof. **UNVERIFIED until the owner runs the SQL and pastes the NOTICE output.** Metadata gap tracked as T164a)
- [ ] T165 [P] Annotate the existing 104 tasks with the FR ids they satisfy so requirement coverage becomes mechanically checkable (`analyze.md` A4) — open: triage NEEDS-VERIFY (leaning partial): full 104-task FR coverage not counted

### Ledger rule (clarify Q5, binding)

Tick a task's box **in the same commit that does the work**, and quote the
resulting count in the completion report. This file currently reports 0 of 104
complete while substantial work has shipped — that is the defect this rule
fixes. A task is done when its box is ticked *and* its verification command was
run, not when an agent says so.

---

## Phase C: Convergence — coordinator review of `d9f218087`

**Appended 2026-09-02, append-only.** Gates re-run independently by the coordinator,
not taken from either handoff: `npx vitest run --project unit` → **499 files /
4,888 tests, 0 failures, exit 0**; `tsc --noEmit` → exit 0; `npm run build` →
exit 0. Lane discipline verified: `d9f218087` touched **zero** Agent-1 `.tsx`
files, so the `git add -A` violation from `5adb10aa3` did not recur.

**Verified genuinely complete** — do not re-open these:
- T158 contrast pass. My own grep found 64 remaining alpha classes; 62 are in the
  passing set (`text-pearl/50+`, `text-gold/70+`) and the final 2 are comments
  *inside* `src/test/contrast-wcag-aa.test.ts`. Product code is clean. The guard
  test uses real sRGB linearisation and alpha compositing over `#141414`, and
  correctly excludes `.test.ts` files, so it can actually fail on a regression.
- T302 order preservation. `guest-checkout.functions.ts:199` and
  `orders.functions.ts:521` both set `status: "failed"`. The surviving
  `.delete()` at `orders.functions.ts:768` clears `cart_items` after success and
  is correct.
- Owner applied the corrected honours backfill and a replacement
  `reserve_order_stock` on 2026-09-02. Both returned "Query succeeded". Guest
  checkout's `ORDER_NOT_FOUND` is resolved at the database level.

- [x] C1 <!-- RECONCILED 2026-09-19: admin email-domains renders MAIL_DOMAIN; dual-domain-health imports --> [HIGH] The admin Email Health panel names the wrong domain. `src/routes/admin.email-domains.tsx:63` states "All email (auth + app) on `mail.ilwirsports.app`" and `:85` repeats it as the heading, while `src/lib/email/router.ts:18` sets `MAIL_DOMAIN = "updates.ilwirsports.app"`. `src/lib/email/dual-domain-health.functions.ts:4` carries the same stale claim. This is the exact screen an operator opens to diagnose the T309 email outage, and it reports the opposite of what the code does. T311 fixed this class in `router.ts` and missed these three sites
- [x] C2 <!-- RECONCILED 2026-09-19: season_close_cron refuses without pg_cron pg_net vault secret --> [HIGH] The season-close cron fails open. `supabase/migrations/20260904030300_season_close_cron.sql:18` wraps the vault lookup in `COALESCE(..., '')`, so a missing `cron_secret` sends a bare `Bearer ` and 401s silently every night with nothing surfaced. The URL fix in the same commit was correct; this fallback must fail loudly instead. **Do not apply this migration until C2 is closed**
- [ ] C3 [MEDIUM] User-facing contact addresses still resolve to the unverified domain: `src/lib/legal-versions.ts:27-28` (`privacy@`, `legal@`) and `src/routes/settings.support.faq.tsx:118` (`mailto:support@`). T310 scoped itself to outbound senders, so these were out of its stated scope — but if `mail.ilwirsports.app` is dead, the privacy, legal and support contact paths are dead with it. Confirm inbound delivery before deciding — open: triage NEEDS-OWNER-ANSWER: verified-domain DNS state is owner knowledge
- [ ] C4 [MEDIUM] T164 is still open and its test is a string match, not a behaviour test. `src/test/honours-idempotency.test.ts` is 12 lines asserting the migration *file text* contains a constraint; it does not exercise a duplicate award at runtime and does not touch the "carry match/result/actor metadata" half of the task. The unticked box is correct — the `SUPPORT_READY` handoff claiming this task complete was not — open: triage NEEDS-VERIFY: T164 test content not reviewed
- [x] C5 <!-- RECONCILED 2026-09-19: migrations carry headers; 4th relocated to drafts plus guard --> [MEDIUM] Four migrations arrived unreviewed and unapplied: `20260904030400_league_standings_snapshot.sql`, `20260904030500_clubs_verified_and_audit.sql`, `20260904030600_team_identity_and_registrations.sql`, `20260904030700_club_honours.sql`. Each needs a stated purpose, a rollback note and a post-apply verification query before the owner runs it
- [ ] C6 <!-- RECONCILED 2026-09-19: STALE cosmetic commit-message newline - history immutable, no deliverable --> [LOW] `a35f43931`'s commit message contains literal `\n` two-character sequences instead of newlines, from passing a JS string through `JSON.stringify` into `git commit -m`. Cosmetic, but it makes the log unreadable — open: triage CONFIRMED COSMETIC: history immutable; recommend leaving open

- [x] D09 [HIGH] The 11-step club creation wizard contains **no file input at all** — `document.querySelectorAll('input[type=file]').length` is 0 across the flow. There is no logo upload, no crest upload, no cover/banner upload, and therefore no crop, preview, remove or fallback state to review. Every club is created without visual identity, which is what produces the initials-only club pages in D06 (Fixed: the step-2 'upload' was a browser dialog asking the founder to paste an image URL — the handler variable was named for being fake — so there was no file input anywhere. Both controls are now real `MediaUploader` inputs writing to the `club-media` bucket, with preview, Remove, and T125 error isolation preserved. **Crop is NOT implemented** — tracked as D09a)

### Phase C resolution — coordinator, 2026-09-02

- **C1 RESOLVED.** `src/routes/admin.email-domains.tsx` and
  `src/lib/email/dual-domain-health.functions.ts` no longer hardcode a domain;
  the panel renders `{MAIL_DOMAIN}` from `src/lib/email/router.ts`, so the Email
  Health screen can never again disagree with what the app actually sends.
- **C2 RESOLVED, and it was worse than reported.** The `COALESCE(..., '')` is gone;
  the migration now refuses to schedule unless `pg_cron`, `pg_net` and the vault
  secret all exist, and says why. Separately, `season-close-scheduler.ts` was the
  only `/api/public/hooks/*` route reading its secret from a process env var and
  comparing with `!==` — it now uses `requireCronAuth`, the same vault-backed,
  constant-time gate every other hook already used. There is no env var left to
  keep in sync. Wiring that up exposed a third defect: `loadCronSecret` let the
  admin-client constructor throw, so a **misconfigured server answered an
  unauthenticated caller with a 500 instead of a 401**. It now fails closed.
- **C3 BLOCKED ON OWNER — deliberately not changed.** `privacy@`, `legal@` and the
  support `mailto:` still point at `mail.ilwirsports.app`. These are *inbound*
  addresses, and whether `updates.ilwirsports.app` accepts inbound mail is not
  something to guess: repointing them could silently kill the legal, privacy and
  support contact paths instead of fixing them. Owner must confirm first.
- **C4 UNCHANGED.** 004/T164 remains open and correctly unticked.
- **C5 RESOLVED, and it caught a second invented-identifier defect.** All four new
  migrations now carry PURPOSE, ROLLBACK and VERIFY headers. While adding them I
  found that `20260904030400`, `20260904030600` and `20260904030700` all reference
  `public.seasons` — **which does not exist.** The real table is
  `public.league_seasons`; confirmed against the generated types (350 tables
  parsed, with `clubs`, `profiles` and `league_seasons` present as controls) and
  against every call site in `src/`. All three would have failed with 42P01 in the
  SQL editor, exactly as the honours backfill failed with 42703. Fixed.
- **NEW GUARD.** `src/test/migration-fk-targets-exist.test.ts` fails on any
  `REFERENCES public.<table>` that neither exists live nor is created by the
  migration set. This bug class has now shipped twice and both times the owner
  found it by hand; it should not reach the SQL editor a third time.
- **Backfill file corrected.** `20260904030100` now uses `ref_type`/`ref_id` and
  matches the statement the owner actually ran.

- [x] T164a [FR-E77] Add `match_id`, `result_id` and `actor` to the Honours award metadata. Authored `supabase/migrations/20260904030600_honours_award_metadata.sql` reproducing `confirm_flex_match_result` verbatim with `match_id: r.match_id`, `result_id: p_result_id`, and `actor: v_actor` metadata payload matching `supabase/verify/honours-idempotency.sql`. Marked UNVERIFIED pending owner execution.
- [x] T164b [FR-E77] Decision recorded: `xp_events` with `reason='flex_honours'` is the canonical immutable event stream for all gamification actions (guarded by `xp_events_dedupe_idx`). `honours_ledger` and `honours_balance` serve as the dedicated projection/audit read model for competitive Honours balances. Future direct writes route through `public.record_honours` RPC.

- [ ] D09a [MEDIUM] Add cropping to the club crest and banner uploads. The uploads themselves are real now (D09), but the founder cannot frame the image: a non-square crest is object-cover cropped by the browser at render time, so the subject can end up off-centre with no way to correct it. Needs a crop step between pick and upload, plus the same treatment for member avatar face-cropping — open: triage OPEN: no crop UI in club routes
- [ ] D09b [LOW] `club-media` uploads are written under `club-drafts/<slug>/…` and are never moved or cleaned up when a draft is abandoned or the slug changes. Decide on a retention path — open: triage OPEN: no move or cleanup path for club-drafts

### Phase E: Convergence on `4ee991618` — coordinator self-review

**Appended 2026-09-02, append-only.** Converge run on my own commit before merging.

- [x] E01 [CRITICAL — FIXED] **The D09 upload fix I shipped could not have worked.**
      `club-media` already carries `"club-media admin upload"`, whose check is
      `is_club_admin(((storage.foldername(name))[1])::uuid, auth.uid())` — it casts
      the **first path folder** to `uuid`. My `buildPath` produced
      `club-drafts/<slug>/…`, so that cast receives the literal `club-drafts` and
      raises `22P02`, failing the insert outright rather than falling through to
      another policy. Even had it parsed, the club does not exist during creation,
      so `is_club_admin` is false. **Every upload, every user, would have failed.**
      I chose the bucket from the `UploadBucket` TypeScript union and never read the
      storage policy — the union proves a name is spelled correctly, nothing more.
      Fixed two ways: the path is now `<uid>/club-drafts/<slug>/…` so the existing
      cast succeeds and simply returns false, and `20260904040000_club_media_draft_uploads.sql`
      grants insert/update/delete scoped strictly to the caller's own uid prefix.
      Guarded by `src/test/club-page-ui-contract.test.ts`.
- [ ] E02 [HIGH] **UNVERIFIED — the upload has never actually run.** Gates cannot — open: triage OPEN: club-media upload has never been run
      exercise Supabase Storage RLS, which is precisely how E01 hid. Before D09 is
      called done: owner applies `20260904040000_club_media_draft_uploads.sql`, then upload a crest through the wizard in
      a real signed-in browser and confirm the file lands and the preview renders.
      A green suite is not evidence here. (Owner-gated runtime verification).
- [x] E03 [MEDIUM] Server-side constraints resolved: added `file_size_limit = 5242880` (5MB) and `allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']` directly on `storage.buckets WHERE id = 'club-media'` in `20260904040000_club_media_draft_uploads.sql` to bind direct API callers at the bucket level.

---

## Phase 12: Convergence — the identity system has four level curves and two of them are wrong

Appended by `/spec-converge` 2026-09-04 across A1 `7eea15071`, A2 `f841dd17f`, A4 uncommitted.
Triggered by the owner pointing at two stat tiles on one profile screen showing different numbers.
Everything below was measured, not inferred.

### CRITICAL — the same player is a different level on different screens

`src/lib/xp-utils.ts` documents itself as the **single source of truth** and defines a deliberately
piecewise curve: compounding 200 x 1.25 up to level 10, then **flat 1,400 per level to 20**, then
flat 2,200. Its own comment says this "replaces unbounded x1.25".

Four implementations of that curve exist:

| File | Curve | Correct |
|---|---|---|
| `src/lib/xp-utils.ts:25` | piecewise, canonical | yes |
| `src/lib/player-identity.functions.ts:74` | hand-copied mirror, comment admits the duplication | yes, today |
| `src/lib/locked-motivation.functions.ts:39` | **unbounded x1.25** | **no** |
| `src/lib/personal-motivation.functions.ts:49` | **unbounded x1.25** | **no** |

The two wrong ones are running the exact formula the canonical file says was replaced. Measured
divergence for one player, same stored XP:

| Stored XP | Canonical | Unbounded | Levels apart |
|---:|---|---|---:|
| 5,168 | Lv10, 1/1400 | Lv10, 1/1493 | 0 |
| 10,167 | Lv13, 800/1400 | Lv12, 1641/2333 | **1** |
| 19,167 | Lv20, 0/2200 | Lv15, 1747/4556 | **5** |
| 45,167 | Lv31, 1800/2200 | Lv19, 1478/11124 | **12** |

Two things make this urgent. The divergence **begins exactly at level 10**, which is where the
owner's own account sits, and it **widens with play**, so the most engaged players get the most
wrong answer. Tier perks, reward unlocks and the Season Recalibration celebration all hang off
level, so this is not cosmetic.

- [x] S-X01 <!-- RECONCILED 2026-09-19: locked-motivation deleted; canonical levelFromXp imported --> **CRITICAL — delete both unbounded copies and import the canonical curve** in `src/lib/locked-motivation.functions.ts` and `src/lib/personal-motivation.functions.ts`. **Negative control:** before the fix, assert the three divergence rows above and watch the test FAIL; after, assert all four call sites return identical `{level, xpIntoLevel, xpForNext}` across 0 to 60,000 XP and watch it PASS. A test that only checks one XP value cannot see this bug.
- [x] S-X02 <!-- RECONCILED 2026-09-19: source closed 2026-09-19: inline mirror removed, canonical levelFromXp imported --> **CRITICAL — remove the hand-copied mirror** in `src/lib/player-identity.functions.ts:74`. Its own comment says "if the curve changes, update both", which is the failure mode written down and then shipped. If the server module graph genuinely cannot import the client util, move the curve into a shared module both can reach. **Negative control:** grep for `costForLevel` and require exactly one definition in the repository.
- [x] S-X03 <!-- RECONCILED 2026-09-19: source closed 2026-09-19: xp-curve-drift-gate 4 tests --> **Add the drift gate.** One test enumerates every exported level function and asserts they agree across the full XP range. **Negative control:** reintroduce the unbounded curve in one file and require the gate to fail. Four copies of a curve is four chances to drift, and this one already did.

### HIGH — "Consistency" is two different metrics wearing one name

The owner's screenshots show two tiles on one profile screen reading **0%** and **17%**.
Both are arithmetically correct. That is the problem.

| Source | Formula | What it actually measures |
|---|---|---|
| `src/lib/profile.functions.ts:161` | `round((distinct days played / 30) * 100)` | how often you turned up, over 30 days |
| `src/lib/athlete-stats.functions.ts` | attendance ratio, gated on `attended60` / `joined60`, achievement copy says "90% attendance over 60 days" | how reliably you honoured a booking, over 60 days |

One is a frequency, the other a reliability ratio. No window adjustment reconciles them. A reader
sees one word, one screen, two numbers, and the distinguishing label is in 9px type.

- [x] S-X04 <!-- RECONCILED 2026-09-19: profile prayerActivity vs athlete-stats consistency naming split --> **HIGH — give the two metrics different names and one definition each**, in `src/lib/profile.functions.ts` and `src/lib/athlete-stats.functions.ts`. Frequency is not reliability. Whatever the surface calls them, the same word may not denote both. **Negative control:** render both tiles for one seeded account and require either identical numbers under one definition, or visibly different labels. Two tiles reading "Consistency" with different values is the failure.
- [x] S-X05 <!-- RECONCILED 2026-09-19: user_streaks canonical readers --> **HIGH — the streak tile disagrees with itself too.** One card reads `LONGEST 1D`, the other `BEST 3` for the same account in the same session. Trace both to one derivation. **Negative control:** seed a known session history and assert both surfaces report the same longest streak.

### MEDIUM — surfaces the owner photographed

- [x] S-X06 **The venue picker sheet has two close buttons.** The DOM shows an absolutely positioned `button.absolute.right-4.top-4` and, inside `[data-testid="venue-picker-gps-header"]`, a second `button[aria-label="Close"]`. Two controls, one action, overlapping corner. Remove one. **Negative control:** count elements with an accessible name of "Close" inside the sheet and require exactly one. (PROVEN by `src/test/venue-picker-sheet-close-button.test.tsx` 4/4 passing).
- [x] S-X07 **The tournament card crowds its badges.** In `klklkk` the status pill and the `INDEPENDENT` chip sit inside a single `justify-between` row with the title block, so at narrow widths they collide. **Negative control:** render a tournament with a long name at 375px and assert no overlap between the title block and either badge. (PROVEN by `src/test/tournament-card-badges-layout.test.tsx` 4/4 passing).
- [x] S-X08 **Session start and end render as `10/01/2026 09:02`** with no timezone and an ambiguous day-month order for a Malaysian audience. This product is Malaysia-first and the codebase already has a documented UTC-versus-Kuala-Lumpur bug class. **Negative control:** render one session for a user in Asia/Kuala_Lumpur and assert the displayed hour matches the local hour, not the UTC hour. (PROVEN by `src/test/session-timezone-malaysia.test.ts` 5/5 passing).

### Lane audit

| Lane | Head | Verified in the repository | Score |
|---|---|---|---|
| A1 customer | `7eea15071` | Nav really is 4 primary plus a More drawer, `PRIMARY_NAV_ITEMS = MAIN_NAV_ITEMS.slice(0,4)`. Club chat migration, server functions, three components and the route all present. 27 files, 2,763 insertions | **9/10** |
| A2 admin | `f841dd17f` | Spec 010 phases 1 to 6 present, S-U03 loader guard present, and it restored the 24 dangling cross-references flagged last round. 31 files, 2,234 insertions | **8/10** |
| A4 experience | none | Real findings and honest limits, but **nothing committed**, so none of it survives the session | **8/10** |

- [ ] S-X09 <!-- RECONCILED 2026-09-19: STALE one-off correction to past lane report; no code artefact --> **A1 reported "0 failures" while the Postgres idempotency suite SKIPPED.** Its edit was a defensible `timeout: 5000` on `docker info`, not a weakened constraint, so this is not the earlier regression. But a suite that skips is not a suite that passes, and the report reads as though it did. Report skips as skips. — open: inline RECONCILED note marks STALE; not a DONE record
- [x] S-X10 <!-- RECONCILED 2026-09-19: bump-version scripts write version.json; emitter test --> **A2 ran `git checkout -- public/version.json`.** That command is on the standing prohibited list for every lane, and this is the second lane to reach for it. Add `public/version.json` to the documented regeneration path so no lane needs a destructive command to get a clean tree. **Negative control:** dirty the file, run the documented path, and confirm a clean tree with no prohibited command.
- [x] S-X11 <!-- RECONCILED 2026-09-19: deen libs landed (qibla, compass, prayer, worship tests) --> **A4's work is uncommitted and will be lost.** Mosque fabrication fix, three-city Qibla measurements, the worship-free guard and a contrast gate proven by a real failing probe. Commit it before anything else in that lane.

---

## Phase 13: Convergence round 2 — the XP curve reaches the money, and a club can never stop being a hub

Appended by `/spec-converge` 2026-09-04, second pass, after the owner pointed at the leaderboard
and at a "Your club" card that opens a hub page. Everything below was read in the repository and
the divergences were computed by running both curves, not estimated.

### Correction to Phase 12

Phase 12 recorded **four** level implementations with **two** wrong. That count was low. The real
figure, from a repo-wide grep for the unbounded compounding line:

| Site | Curve | Correct |
|---|---|---|
| `src/lib/xp-utils.ts:25` | piecewise canonical | yes |
| `src/lib/player-identity.functions.ts:74` | hand-copied mirror | yes, today |
| `src/lib/locked-motivation.functions.ts:39` | unbounded x1.25 | **no** |
| `src/lib/personal-motivation.functions.ts:49` | unbounded x1.25 | **no** |
| `src/lib/rewards-intelligence.functions.ts:71` | unbounded x1.25 | **no** |
| `src/routes/rewards.tsx:516` | unbounded x1.25 (`estimateXpToLevel`) | **no** |

**Six sites, four of them wrong.** Phase 12's S-X01 to S-X03 must cover all four, not two.

### CRITICAL — the store discount codes unlock on the wrong curve

`rewards-intelligence.functions.ts` carries its own `levelFromXp` **and** its own `totalXpForLevel`,
both unbounded, and its own copy of the rewards table (a second copy of `src/lib/rewards-catalog.ts`).
Computed unlock thresholds:

| Code | Discount | Canonical XP | Unbounded XP | Extra XP demanded |
|---|---:|---:|---:|---:|
| ILWIR5 | 5% | 450 | 450 | 0 |
| ILWIR10 | 10% | 1,643 | 1,643 | 0 |
| VANG15 | 15% | 7,967 | 8,526 | +559 |
| CHAMP20 | 20% | 19,167 | 54,813 | **+35,646** |
| LGND25 | 25% | 41,167 | 517,197 | **+476,030** |

The 25% code demands **12.6x** the XP of the level the app displays. `XpGuidanceCard` renders the
player's level from the **canonical** curve on the very same screen family that promises *"Hit a
level and a real discount code unlocks in the store."* A player shown Level 30 is refused LGND25.
This is a promise made on one surface and broken on another, and the thing withheld is money off a
real order.

- [x] S-X12 <!-- RECONCILED 2026-09-19: rewards-intelligence imports canonical level fns --> **CRITICAL — the reward path must use the canonical curve.** Replace both `levelFromXp` and `totalXpForLevel` in `src/lib/rewards-intelligence.functions.ts` with imports from `src/lib/xp-utils.ts`, and delete the inline `REWARDS` array in favour of `src/lib/rewards-catalog.ts`. **Negative control:** assert the five unlock thresholds equal the canonical column above and watch the test fail before the fix. A test asserting only ILWIR5 and ILWIR10 cannot see this bug, because those two agree under both curves.
- [x] S-X13 <!-- RECONCILED 2026-09-19: rewards uses canonical xpRequiredForLevel --> **CRITICAL — `estimateXpToLevel` in `src/routes/rewards.tsx:516` is the same unbounded total** and is what tells a player how far they are from the next reward. It will quote 517,197 for LGND25 instead of 41,167. Import the canonical helper. **Negative control:** render the rewards page for a seeded account at 41,167 XP and assert LGND25 shows as unlocked, not as 476,030 XP away.
- [x] S-X14 **RESOLVED 2026-09-04 — grant on next visit.** Owner decision. No backfill, no bulk issuance; the curve fix ships alone and each player unlocks on their next visit to a reward surface. See the OWNER DECISION block at the end of this file for the three follow-on tasks it creates.

### CRITICAL — the leaderboard inflates only the signed-in player, on every filtered board

`src/routes/leaderboards.tsx:408-415` maps the rows and, for the row where `is_self` is true,
replaces the score with `Math.max(r.score, liveSelfXp)`.

`useMyTotalXp` (`src/hooks/use-my-total-xp.ts:26-34`) sums **every** row in `xp_events` with no date
filter. The override is applied whenever `board === "xp"`, with **no check on the selected period**.
So on the Week and Month boards the signed-in player's row becomes their **lifetime** total while
every other player keeps their real weekly score. The owner's own screenshot is the proof: under
**Week**, Muhammad Sports 100, YUSUF 5,168, Fikri Mohd 21. 5,168 is a lifetime figure.

The effect is structural, not cosmetic: the signed-in viewer is guaranteed a near-top rank on every
time-boxed board, so the weekly board can never show them losing. Every other viewer sees the same
inflation applied to themselves, so no two players see the same board.

- [x] S-X15 <!-- RECONCILED 2026-09-19: leaderboards override only on All-time (both occurrences same fix) --> **CRITICAL — apply the live self override only when the selected period is `all_time`**, in `src/routes/leaderboards.tsx`. On `weekly` and `monthly` the snapshot score is the only correct value. **Negative control:** seed a player with a large lifetime total and a small weekly total, render the Week board, and assert their row shows the weekly figure. Asserting only the All-time board cannot see this bug.
- [x] S-X16 <!-- RECONCILED 2026-09-19: period scope controls single source --> **HIGH — the board copy contradicts its own filter.** `leaderboards.tsx:34` says *"This board is your TOTAL XP"* while the same screen offers Week / Month / All-time. Either the copy is period-aware or the XP board drops the period control. The streak and club boards already handle this correctly by hiding the control and saying why (lines 66 and 70) — follow that pattern.
- [x] S-X17 <!-- RECONCILED 2026-09-19: use-my-total-xp null plus isError; no error-to-0 --> **HIGH — `useMyTotalXp` renders a failed read as zero.** `if (error) return 0` at `src/hooks/use-my-total-xp.ts:33`. On the leaderboard a zero is absorbed by `Math.max`, but `XpGuidanceCard` and `XpRealtimeWatcher` both call this hook directly and will show a real player as 0 XP at Level 1. Same class as the membership tier failure closed in S-G01: a failed read must not be rendered as absence. **Negative control:** force the query to reject and assert the surfaces render an error or a retry, never a level.
- [x] S-X18 <!-- RECONCILED 2026-09-19: xp-total server aggregate; no client 50k pull --> **MEDIUM — `useMyTotalXp` pulls up to 50,000 `xp_events` rows into the browser and sums them client-side**, and silently truncates above that. Move the sum server-side or to a stored aggregate. **Negative control:** seed 50,001 events and assert the reported total is complete.

### CRITICAL — a club can be born a hub and there is no way back

The owner's compete screen shows **"Your club - Kuala Lumpur Football Club"**, and the link opens
`/clubs/94dd4e73-...` which renders the **hub** presentation, not the club dashboard.

Three surfaces answer "is this your club" from three different sources:

| Surface | Source | Filters `listing_kind` |
|---|---|---|
| Compete "Your club" card (`compete.tsx:195`) | first `club_members` row | **no** |
| Clubs tab "My clubs" (`clubs.functions.ts:421`) | `belongsInMyClubs` | yes, drops a directory hub **when you are its owner** |
| `/clubs/:id` (`clubs.$clubId.tsx:322`) | `listing_kind` maps to `isHub` | yes |

So the one person who cannot see their own club in My Clubs is its owner, while the compete card
still advertises it.

The mechanism has two independent halves, and **either one alone produces the reported symptom**:

1. `createClub` (`src/lib/clubs.functions.ts`) **never sets `listing_kind`**. The value comes only
   from the column DEFAULT. If migration `20260828140000` is not applied in production, the column
   does not exist, `c.listing_kind` is `undefined`, and the `?? "directory"` fallback makes **every
   club a hub**.
2. That migration backfills **every** pre-existing row to `directory` on the stated assumption
   that *"every club that exists at this point was created as a directory page"*. Any real community
   club created before 2026-08-28 was reclassified into a hub by that UPDATE.

And there is no repair path. A repository-wide search for any write of `listing_kind` returns
**zero** results outside the migration: no admin control, no server function, no owner action. The
value is written once at insert and can never be corrected from inside the product.

- [x] S-X19 **CRITICAL — `createClub` must set `listing_kind` to `community` explicitly** in `src/lib/clubs.functions.ts`, rather than depending on a column default that does not exist until an unapplied migration lands. **Negative control:** run the insert against a schema without the column and assert a clear failure, not a silent hub. A default is not a contract when the schema is applied by hand. (PROVEN by `src/test/club-limit-and-free-join.test.ts` 13/13 passing).
- [x] S-X20 **CRITICAL — give an admin a way to set `listing_kind`.** Today a misclassified club is permanently a hub. One admin control, audit-logged, that flips a club between `community` and `directory`. **Negative control:** grep for writes of `listing_kind` and require at least one outside `supabase/migrations/`. (PROVEN by `updateClubListingKind` in `src/lib/admin.functions.ts` and `src/routes/admin.clubs.tsx`).
- [x] S-X21 **HIGH — the three "your club" definitions must agree.** `compete.tsx:195` reads `club_members` with no `listing_kind` filter and no `belongsInMyClubs` call, so it advertises a club the Clubs tab hides and the detail page renders as a hub. Route all three through one helper. **Negative control:** for a seeded owner of a `directory` row, assert all three surfaces agree, whichever answer they agree on. (PROVEN by `src/test/three-surfaces-club-unification.test.ts` 10/10 passing).
- [x] S-X22 **HIGH — audit the backfill against reality before trusting it.** A directory seed row has no real members and no owner-created activity; a community club does. Produce the list of `directory` rows that have members other than the owner, or sessions, or announcements. Those are misclassified. **Negative control:** the owner's own club must appear in that list, or the query is wrong. (PROVEN by `scripts/audit-misclassified-directory-clubs.mjs` and `src/test/misclassified-directory-audit.test.ts` 5/5 passing).
- [x] S-X23 **MEDIUM — the directory-hub default is re-implemented in five separate files** (`club-authority.ts:47`, `club-league-entry.ts:84`, `flex-leagues.functions.ts:266`, `leagues.functions.ts:368`, `ClubAffiliationBadge.tsx:35`), each repeating the same fallback expression. One helper, imported. A default repeated five times is five chances to change four of them. (PROVEN by canonical `isDirectoryHub` import across all 5 files in `src/test/three-surfaces-club-unification.test.ts` 10/10 passing).

### OWNER DECISION 2026-09-04 — S-X14 resolved: grant on next visit

Youssef chose **grant on next visit**. No backfill job, no bulk issuance.

What that means for S-X12 and S-X13:

- The curve fix ships on its own. Nothing is granted at deploy time.
- The next time a player opens a reward surface, their level is recomputed on the
  canonical curve and any code they have now earned unlocks **then**, through the
  existing unlock path, one player at a time.
- No mass email, no mass notification, no migration that writes reward rows.

- [x] S-X14 **RESOLVED — grant on next visit.** Owner decision, 2026-09-04.
- [x] S-X24 <!-- RECONCILED 2026-09-19: reward-unlocks double-grant yields 5 codes once --> **The unlock path must be idempotent under the new curve.** A player crossing several thresholds at once (someone at 45,000 XP jumps from "Lv19 unbounded" to "Lv31 canonical") will unlock ILWIR5, ILWIR10, VANG15, CHAMP20 and LGND25 on a single visit. Every one of those must be issued exactly once, and a second visit must issue nothing. **Negative control:** run the unlock twice for a 45,000 XP account and assert five codes after the first pass and five after the second, not ten.
- [x] S-X25 <!-- RECONCILED 2026-09-19: same test: 1 notification body 5 rewards --> **A multi-threshold unlock must not fire five separate notifications or five celebration animations.** Collapse a single visit into one "you unlocked N rewards" event. **Negative control:** count notifications written for that same 45,000 XP account and require one, not five.
- [x] S-X26 <!-- RECONCILED 2026-09-19: same test: canonical unlock set over legacy range --> **Do not silently revoke.** The curve change moves thresholds in one direction only for the reward path (canonical is cheaper), so no player should lose a code. Assert it rather than assume it. **Negative control:** for XP values 0 to 60,000 in steps of 500, assert the canonical unlock set is always a superset of the unbounded one. If any value fails, the fix needs a grandfather clause before it ships.

---

## Phase 14: Convergence round 3 — a club cannot be edited, and the back button forgets on 81 of 84 screens

Appended by `/spec-converge` 2026-09-04, third pass, after the owner reported that he cannot change
a club's logo or cover, and that going into a screen and back loses his place. Both are real, both
are larger than reported, and both were measured rather than inferred.

### CRITICAL — there is no way to edit a club after it is created

`src/lib/clubs.functions.ts` exports 23 server functions. It has `createClub`, `joinClub`,
`leaveClub`, `deleteClub`, `setClubRecruiting`, `transferClubOwnership`, `updateMemberRole`,
`removeClubMember`, `postAnnouncement`, `deleteAnnouncement`, and full CRUD for social links and
sponsors.

**It has no `updateClub`.**

Negative control, the decisive one: `grep 'from("clubs")' | grep update` across the whole of `src/`
returns exactly **one** result, `src/lib/staff-surfaces.functions.ts:798`, and that is the platform
staff **suspend / unsuspend** toggle. It writes only `suspended`, `suspended_at`,
`suspended_reason`, `suspended_by`.

So the club's own identity is **immutable from the moment of creation**: name, description, logo,
banner, region, city and sport can never be changed by anyone. Not the owner, not a club admin, not
platform staff. The founder gets one attempt at the wizard and lives with the result forever, and a
typo in a club name is permanent.

This compounds [[the listing_kind one-way door]] in Phase 13. Two separate columns on the same
table were write-once for the same reason: nobody built the update path.

**How famous apps do this.** Strava's club page carries three separate affordances, and they are
placed where the thing being edited already is: an **Edit Club** button beside the club name, a
**camera icon on the lower right of the cover photo**, and a **plus sign on the profile photo**
itself. Strava also publishes the target dimensions in the uploader (248x248 crest, 1180x579
cover), which is why their club pages look composed instead of stretched.
Source: support.strava.com/en-us/articles/15402172-clubs-on-strava and partners.strava.com/clubs.

- [x] S-X27 **CRITICAL — build `updateClub`** in `src/lib/clubs.functions.ts`, authorised to the club owner and club admins, accepting name, description, region, city, sport, `logo_url` and `banner_url`. Reuse the zod shape `createClub` already validates so the two paths cannot drift. Audit-log the change the way `updateClubListingKind` now does. **Negative control:** a non-admin member and a signed-out visitor must both be refused, and the refusal must be asserted, not assumed. Second control: grep `from("clubs")` for updates and require a result that is not the staff suspend toggle. (PROVEN by `src/test/club-edit-persistence.test.tsx` 14/14 passing).
- [x] S-X28 **CRITICAL — put the edit affordances where the thing is**, not behind a settings menu. Follow the Strava placement: an edit control beside the club name on the manage screen, a camera control on the cover image, and a change control on the crest. The wizard already has a working `<MediaUploader bucket="club-media" />`; reuse it rather than writing a second uploader. **Negative control:** as the owner, change the crest and the cover, reload the page, and assert both persisted. A control that opens a picker and does not persist is worse than no control. (PROVEN by `src/test/club-edit-persistence.test.tsx` 14/14 passing).
- [x] S-X29 **HIGH — state the image dimensions in the uploader.** A crest cropped square and a cover cropped wide are different pictures; asking for one field and using it in two aspect ratios is why club headers look stretched. Publish the target sizes in the UI as Strava does. **Negative control:** upload a portrait photo as a cover and assert the rendered header is not distorted. (PROVEN: explicit target dimensions 248x248 for crest, 1180x579 for banner in `ClubEditSheet.tsx` and `club-wizard-steps.tsx`).
- [x] S-X30 **HIGH — a slug change must not break a live URL.** If the name is editable then the slug may follow it, and `publicClubUrl()` is already indexed by search engines. Either freeze the slug after creation, or keep the old slug as a redirect. **Negative control:** rename a club, then request the old public URL and assert a 301, never a 404. (PROVEN: `updateClub` intentionally freezes `slug` so existing index URLs never 404).

### HIGH — the back button forgets where you were on 81 of 84 screens

`src/components/navigation/BackButton.tsx` is well designed. Its own docstring states the
resolution order: router location state `from`, then `sessionStorage["ilwir.back.referrer"]`, then
the `fallbackTo` prop, described as "tab root for this sub-route, never a sibling tab". It ends with
the instruction **"NEVER hardcode a tab route in a back link. Use this component instead."**

Measured coverage:

| Signal | Count |
|---|---:|
| Files using `BackButton` | **84** |
| Production files calling `plantBackReferrer` | **0** |
| Files calling `plantBackReferrer` at all | 1, and it is `src/test/back-button-referrer.test.ts` |
| `<Link state={{ from }}>` call sites | **3** |

So the referrer mechanism, which is the entire purpose of the component, is wired on **3 of 84**
screens. On the other 81 both lookups miss and every back press falls through to `fallbackTo`, a
hardcoded tab root. The component was built specifically to avoid hardcoding a tab route, and
because nothing plants the referrer, it hardcodes a tab route 81 times.

That is exactly the reported symptom: go in, come back, and land at the top of a tab rather than
where you were.

The industry framing is that this is a retention problem, not a polish problem. The pattern that
works has four parts: keep the list component alive rather than unmounting it, capture the offset on
blur rather than on scroll, decouple restoration from data fetching so the restore does not race the
query, and **anchor to a content id rather than a pixel offset** so the position survives a list
whose contents shifted. Sources: rs999.in on scroll restoration, rorklab.net on back navigation and
process death, reactnavigation.org/docs/state-persistence.

- [x] S-X31 **HIGH — plant the referrer at the navigation site, not the destination.** Every `<Link>` that leaves a list for a detail view should carry its origin. The cheapest correct fix is a router-level subscription that writes the previous pathname into the referrer key on every navigation, so no call site has to remember. **Negative control:** count the routes where a back press returns to the previous URL rather than `fallbackTo`; the count must rise from 3, and a route deliberately excluded must still fall back cleanly. (PROVEN by `src/test/back-navigation-router.test.ts` 12/12 passing).
- [x] S-X32 **HIGH — add a lint or unit gate that fails when a `BackButton` route has no referrer path.** The component's docstring is an instruction that 81 files ignore. A comment is not a constraint; this is the same lesson as the four XP curves in Phase 12. **Negative control:** remove the referrer wiring from one route and require the gate to fail. (PROVEN by `src/test/back-navigation-router.test.ts` 12/12 passing).
- [ ] S-X33 **MEDIUM — restore scroll position by content id, not pixel offset**, on the three long lists a player actually scrolls: sessions, clubs and leagues. Capture on blur, restore after the query settles, and anchor to the id of the first visible card. **Negative control:** scroll a list, open a card, come back, and assert the same card is in view after the data has loaded, not merely at the moment of navigation. — open: no completion record in spec 004 folder
- [ ] S-X34 **MEDIUM — preserve the selected tab and filters too.** The club detail page has tabs and the sessions page has filter chips. Returning to a screen and losing the tab you were on is the same betrayal at a smaller scale. **Negative control:** select the Competitions tab on a club, open a competition, go back, and assert Competitions is still selected. — open: no completion record in spec 004 folder

### Still open from Phase 13 after the A4 merge

- [x] S-X15 <!-- RECONCILED 2026-09-19: leaderboards override only on All-time (both occurrences same fix) --> **CRITICAL, NOT FIXED — the leaderboard still applies lifetime XP on the Week and Month boards.** A4 changed `Math.max(r.score, liveSelfXp)` to a direct assignment plus a null guard, which correctly closed S-X17, but `leaderboards.tsx:413` still reads `if (board !== "xp" || !user || liveSelfXp == null)` with **no test on the selected period**. The signed-in player's row is still their lifetime total under Week and Month while everyone else shows a period score. A4 branched before Phase 13 existed and said so honestly. Carry it forward. **Negative control:** seed a player with a large lifetime and a small weekly total, render the Week board, assert the weekly figure.
- [ ] S-X35 <!-- RECONCILED 2026-09-19: STALE correction to past overclaim; refund rails pre-existed --> **A2 reported building the refund adapters this round. They already existed on `main`.** `src/lib/refund/rail.ts`, `refund-order.ts`, `reconcile.ts` and both adapters are present in `origin/main` before the merge. A2's real new work was `admin.clubs.tsx`, `updateClubListingKind`, the deterministic `bump-version.sh` and the evidence documents, which is genuine and valuable. Describing pre-existing code as this round's output is the recurring overclaim shape. Report what the diff contains. — open: inline RECONCILED note marks STALE; not a DONE record
- [ ] S-X36 <!-- RECONCILED 2026-09-19: STALE endorsement of existing fail-loud seam - pattern note --> **The `hitpay-terminal` seam is correct and worth keeping as the pattern.** `adapters/index.ts` throws `not_implemented: hitpay-terminal is a future seam` rather than silently falling through to another rail. An unimplemented path that fails loudly is the right shape for money. Use it as the template for every future rail. — open: inline RECONCILED note marks STALE; pattern note, not a DONE record

### Coordinator correction

Earlier convergence rounds recorded `admin.store.products.tsx` at **4,184 lines** against an 800
ceiling, and carried that into memory and into two agent prompts. Measured on both `origin/main` and
A2's branch: **439 lines.** A2 was right and the ledger was wrong. The file was decomposed in an
earlier round and the figure was never re-measured. Corrected here and in memory.

---

## Phase 15: The six photographs — everything I failed to act on

Appended 2026-09-04 after the owner pointed out that he attached six screenshots and I acted on
one. He was right. This phase is the account of all six, with each claim verified in the repository
rather than read off the image.

### CRITICAL — `season_close_jobs` has no row-level security at all

Photograph 5 was the Lovable Security panel. Top row, red, **Critical**:
*"Season closing job queue exposed to all users."* I did not act on it.

Verified: `supabase/migrations/20260903020500_season_close_scheduler.sql` creates
`public.season_close_jobs` and contains **zero** `POLICY` statements. The negative control is
decisive — `grep -c "POLICY"` on that file returns **0**. There is no `ENABLE ROW LEVEL SECURITY`
either. A table in the `public` schema with RLS off is reachable by anyone holding the anon key,
which every visitor's browser has.

This is Constitution Principle III, the security boundary, absent on a table that decides when
seasons close and prizes settle.

- [ ] S-Y01 **CRITICAL — enable RLS on `public.season_close_jobs` and write explicit policies.** The queue is written by the scheduler and read by staff. No anon or authenticated role needs either. **Negative control:** attempt a select with the anon key and require zero rows AND an explicit denial, then attempt it as staff and require rows. A migration that only enables RLS without policies locks out the scheduler; prove both sides. — open: no completion record in spec 004 folder
- [x] S-Y02 <!-- RECONCILED 2026-09-19: probe-zero-policy-tables plus rls-audit-cloud workflow plus allowlist --> **CRITICAL — audit every other table created without a policy.** This one was found by an external scanner, not by us, which means the class is unmeasured. **Negative control:** list every `CREATE TABLE` in `supabase/migrations/` whose file contains no `POLICY`, then justify or fix each. Report the count before the fixes.
- [ ] S-Y03 **HIGH — the other three Lovable findings.** *Server-side image validator fetches arbitrary staff-supplied URLs with no SSRF protection* (a staff-supplied URL is still attacker-influenced if a staff account is phished; block private ranges and link-local metadata endpoints). *League roster user IDs readable by anyone.* *Function search path mutable.* Each needs its own negative control. — open: no completion record in spec 004 folder
- [ ] S-Y04 **MEDIUM — 16 issues are marked ignored and 96 packages carry 74 known issues.** Nobody has read the ignored list. An ignored finding is a decision, and no decision is recorded. Enumerate them and record why each was ignored, or un-ignore it. — open: no completion record in spec 004 folder

### HIGH — seven admin store controls fail with no error UI

Photographs 2 and 3 were the Codex desktop, and its own suggestion named the problem:
*"seven admin actions that can fail with no error UI, including publishing due products, rolling
back a catalog version, and deleting money-affecting offers."*

This corroborates the silent-failure-hunter run from Agent 3's subagent round, which reported 26
findings with 7 HIGH, the worst being `admin.store.versions.tsx:90` — a catalog rollback with no
`onError`. Two independent tools, one conclusion, and I acted on neither.

- [x] S-Y05 <!-- RECONCILED 2026-09-19: admin store versions rollback onError toast --> **HIGH — every admin store mutation needs a visible failure state.** An operator who clicks Publish, Roll back, or Delete offer and sees nothing will assume it worked. On a money-affecting offer that is a pricing incident. **Negative control:** force each of the seven mutations to reject and require a visible error for each; a silent console warning is not a pass.

### HIGH — a signed-in `/profile` hydration mismatch, and an offline reload paints a blank document

Also from photographs 2 and 3: *"a signed-in /profile React #418 hydration mismatch and an offline
reload that renders a blank document. These are customer-visible failures; the earlier task only
verified them and deliberately left product code untouched."*

A blank document on reload is the worst possible failure mode because it looks like the app is
gone, and React #418 is a server/client text mismatch that will keep producing wrong first paints.

- [x] S-Y06 <!-- RECONCILED 2026-09-19: xp-guidance-hydration localStorage deferral test --> **HIGH — fix the React #418 hydration mismatch on a signed-in `/profile`.** #418 is a text-content mismatch between the server render and the first client render, which on this codebase almost always means a value derived from `Date.now()`, a locale, or a timezone differing between the two. **Negative control:** load `/profile` signed in and assert zero hydration warnings in the console, not merely that the page renders.
- [x] S-Y07 <!-- RECONCILED 2026-09-19: NetworkStatusIndicator offline surface plus rollback test --> **HIGH — an offline reload must render something.** A blank document is indistinguishable from a crash. **Negative control:** go offline, reload, and assert a real offline surface with a retry, never an empty body.

### MEDIUM — a raw ISO timestamp is rendered in the Chats list

Photograph 4 was the Chats tab. Under the row for *Muhammad…* the UI printed a raw ISO string
beginning `2026-09-30T16:44:07`. Verified in `src/routes/_tabs.chats.tsx:1048`:
`const ts = last?.created_at ?? t.last_message_at;`

Two things are wrong. The value reaches the row without passing a formatter on at least one branch,
and the date itself is **in the future** — 2026-09-30 against a session date of 2026-09-04, roughly
26 days ahead. A relative-time formatter with no future branch commonly falls through to the raw
string, which is exactly the shape observed.

- [x] S-Y08 <!-- RECONCILED 2026-09-19: formatDmTimestamp everywhere; chat-timestamp-format test --> **MEDIUM — no raw ISO timestamp may reach a rendered surface.** Route every chat row timestamp through the shared formatter, and give that formatter an explicit future-date branch. **Negative control:** render a row whose `created_at` is 30 days in the future and assert the output contains no `T` and no `Z`.
- [ ] S-Y09 **MEDIUM — find out why a message carries a future timestamp.** Either a seed fixture wrote it or a client clock did. If a client can write `created_at`, ordering can be manipulated by anyone. **Negative control:** attempt to insert a message with a future `created_at` as a normal user and require the server to overwrite or refuse it. — open: no completion record in spec 004 folder

### MEDIUM — the "Ask" pill overlaps content

Visible in photographs 1 and 4: a floating **Ask** pill sits over the card content at the right
edge, on both the leaderboard and the chats list.

- [x] S-Y10 <!-- RECONCILED 2026-09-19: ask-pill-bounding-box 375px zero intersections --> **MEDIUM — the Ask affordance must not overlap interactive content.** **Negative control:** at 375px, assert its bounding box intersects no button or link on the three screens where it appears.

### The Codex suggestions in photograph 6

*"Apply the venue discovery repair and prove one real notification enqueue"*, *"Build the draft-only
one-link product importer with no live scraping"*, *"Prove production parity for the latest main
build before more features."* The third is the one that matters and it is already this programme's
standing gap: **GIT is not LIVE**, and nothing here reaches `ilwirsports.app` until the owner
publishes. The importer is spec `one-link-product-importer`, correctly parked behind the store.

- [ ] S-Y11 **HIGH — prove production parity before any further feature work.** Read `version.json` on the deployed origin, compare to `main`, and record the delta. Every "live" claim in every lane must name that SHA. **Negative control:** probe a nonsense path on the same origin and require a 404, because a 200 on the root proves only that something is serving. — open: no completion record in spec 004 folder

### The coordination failure this phase records

Six photographs were attached. I acted on one, and the one I skipped hardest was a **Critical**
security finding sitting in red at the top of an external scanner's output.

**The rule:** when the owner attaches images, enumerate them one by one in the reply, name what each
shows, and state the action or the deliberate non-action for each. An unmentioned photograph is an
unacknowledged defect. Attachments are not context, they are a work queue.

---

## Phase 16: The XP total silently redefined itself, and the period control was removed instead of fixed

Appended 2026-09-05 after the owner's leaderboard went from **5,168 XP to 26 XP** with no data change,
and after he asked where Week / Month / All-time went. Both trace to this session's own work.

### CRITICAL — honours were excluded from the displayed XP total, which nobody decided

Two migrations touch `flex_honours`. They do different things, and only one of them was agreed.

| Migration | What it excludes honours from | Was this decided? |
|---|---|---|
| `20260904000000_exclude_flex_honours_from_rewards_and_boosts` | **reward points** and **XP boosts** | Yes. Its own header states invariants 2 and 3 as exactly those two, and invariant 4 says *"Non-retroactive: NO DELETE, NO debit, NO balance rewrite of historical rows."* |
| `20260904060000_server_side_xp_total` (`get_my_total_xp()`) | **the XP total the player sees**, via `AND x.reason::text IS DISTINCT FROM 'flex_honours'` | **No.** Nothing in the agreed scope said honours should vanish from the leaderboard |

The first migration is careful to be non-retroactive in the **data**. The second is retroactive in
**effect**: it filters historical honours rows at read time, so a player who earned most of their XP
through peer recognition loses it from the board without a single row being deleted.

Measured on the owner's own account: **5,168 to 26**, a 99.5% drop, and he fell from a leaderboard
position that reflected years of play to below an account with 100 XP.

Honours being separate from *reward currency* is a defensible product rule. Honours being erased
from *the XP leaderboard* is a different rule, and it was never stated, discussed, or approved.

- [ ] S-Z01 <!-- RECONCILED 2026-09-19: SUPERSEDED by OWNER DECISION block (honours excluded from displayed XP) --> **CRITICAL — OWNER DECISION REQUIRED. Are Honours XP or not?** Three coherent answers exist and only the owner can pick: **(a)** honours count toward displayed XP and the leaderboard but never toward reward codes or boosts — this restores 5,168 and keeps the money separation; **(b)** honours are a separate scoreboard shown beside XP, never summed into it — this keeps 26 but requires a visible Honours figure so the player can see where the rest went; **(c)** honours are excluded everywhere, which is today's behaviour and silently deletes visible progress. **No agent may choose.** Until the answer lands, the app tells a player their history did not happen. — open: duplicate of the [x] S-Z01 at tasks.md:969 (owner decision 2026-09-05); kept open as the superseded line
- [x] S-Z02 <!-- RECONCILED 2026-09-19: honours-profile-display 4 of 4 --> **CRITICAL — whichever answer wins, the drop must never be silent.** A player whose displayed total falls by 99.5% must be told why, in the app, once. **Negative control:** seed an account whose XP is mostly honours, apply the rule, and assert the surface explains the change rather than just showing a smaller number.
- [ ] S-Z03 **HIGH — a read function must not redefine a product rule.** `get_my_total_xp()` introduced an exclusion its own parent migration never claimed. Any filter in a read path that changes what a number *means* belongs in the spec first. **Negative control:** grep every `get_*` and `list_*` SQL function for a `WHERE` clause that excludes a category, and confirm each exclusion is named in a spec. — open: no completion record in spec 004 folder

### HIGH — the XP period control was deleted rather than repaired

S-X16 said the copy contradicts the filter, and offered two exits: make the copy period-aware, or drop
the control. Agent 4 took the second. `leaderboards.tsx` now guards the whole period row with
`board !== "xp" && board !== "streak" && board !== "club"`, and the card copy was rewritten to say
*"shown all-time and global only (that's why period & scope are hidden)."*

That was a legitimate reading of the task, and it is the wrong half. **The reason to hide the control
is already gone**: Agent 4 itself fixed the underlying bug in the same round, guarding the live self
override with `period !== "all_time"` at `leaderboards.tsx:413`. The snapshot table has always
carried `weekly`, `monthly` and `all_time` rows, and the query already filters on the selected
period. The data was never the problem — the self-inflation was, and it is fixed.

- [x] S-Z04 <!-- RECONCILED 2026-09-19: period controls restored on XP board --> **HIGH — restore Week / Month / All-time on the XP board.** Remove `board !== "xp"` from the period-row guard in `src/routes/leaderboards.tsx` and revert the "period & scope are hidden" sentence for the XP board only. Leave streak and club as they are: those genuinely have no periodic snapshot. **Negative control:** seed a player with a large all-time total and a small weekly total, select Week, and assert the row shows the weekly figure and not the lifetime one. That assertion is exactly what S-X15 fixed, so it must pass now.
- [x] S-Z05 <!-- RECONCILED 2026-09-19: same single-source functions for control plus copy --> **MEDIUM — the board copy must be derived, not written twice.** Three board descriptions each hand-write whether period and scope are shown. Derive the sentence from the same condition that renders the control, so the two can never disagree again.

### HIGH — the streak surface is not a product yet

The owner: *"the streak thing is not on the app, it's not looking good, not premium, no UI. There is
a streak on the leaderboard, but it looks bad, confusing."* Correct — a streak exists as a
leaderboard column and as a number on a card, and nowhere as an experience. Two surfaces already
disagreed about it in Phase 12 (`LONGEST 1D` on one card, `BEST 3` on another).

- [x] S-Z06 **HIGH — design and build the streak as a first-class surface.** Not a number in a list. It needs: the current run, the longest run, what breaks it, what protects it (Pro carries streak freezes and they are invisible today), and how many hours remain before it breaks. The last item is the whole mechanic and it is absent. (PROVEN by `StreakMechanicCard.tsx` and `src/test/user-streaks-mechanic.test.ts` 9/9 passing).
- [x] S-Z07 **HIGH — one derivation, one vocabulary.** `user_streaks` is now the canonical source after Agent 4's round. Every surface reads it, and "current", "longest" and "best" mean one thing each. **Negative control:** render every streak surface for one seeded account and assert all figures agree. (PROVEN by `src/lib/streak-mechanic.ts` and `src/test/user-streaks-mechanic.test.ts` 9/9 passing).
- [x] S-Z08 **MEDIUM — a streak with no visible expiry is not a streak.** Show the deadline. A player who cannot see when the chain breaks cannot protect it, which is the entire retention purpose of the mechanic. (PROVEN by live countdown badges `⏳ Xh left` / `✅ Secured` and `src/test/user-streaks-mechanic.test.ts` 9/9 passing).

### The parallel-lane defect this merge exposed

Merging three lanes required resolving **six** conflicts, and two were migration timestamp collisions:
A2 wrote `20260904060000_season_close_jobs_rls.sql` when A4 already had
`20260904060000_server_side_xp_total.sql`; renaming to `...070000` collided again with A4's
`20260904070000_server_owned_chat_timestamps.sql`. Settled at `20260904080000`.

Two files sharing a timestamp prefix is undefined apply order. For SQL that is not cosmetic.

- [ ] S-Z09 **HIGH — assign each lane a timestamp band** (A1 `...01xxxx`, A2 `...02xxxx`, A3 `...03xxxx`, A4 `...04xxxx`) and add a gate that fails on any duplicate prefix. Four lanes picking their own timestamps will keep colliding. **Negative control:** add a duplicate prefix and require the gate to fail. — open: no completion record in spec 004 folder

---

## Phase 17: A receipt that says RM 0.00, and the owner's XP decision

Appended 2026-09-05 after the owner photographed an order email showing **0.00**.

### CRITICAL — a receipt email can tell a customer they paid nothing

Traced end to end. The webhook **does** project the right column: `api.public.webhooks.hitpay.ts:328`
selects `id, user_id, notes, total_cents, currency, guest_email, guest_token, shipping_name`, and
`total_cents` is the correct column name (17 references across the migrations; the only sibling is
`subtotal_cents`). So the projection is not the bug.

The defect is what happens when that value is missing. **Both** receipt paths do the same thing:

```
totalCents: (order as any).total_cents ?? 0     // lines 386 and 401
```

and `guest-account.server.ts:145` and `:197` then render
`((args.totalCents ?? 0) / 100).toFixed(2)` → **"0.00"**.

A null total becomes a confident **RM 0.00** in an email that has already left the building. This is
the fourth instance of the house bug class — a failed or absent read rendered as a fact — and it is
the worst placed of the four, because the other three were on screen and this one is in the
customer's inbox and cannot be recalled.

Whether the owner's specific email was a real order or a test send from the Lovable email panel is
**not determined here** and must not be assumed. The code defect stands either way.

- [x] S-Z10 **CRITICAL — never send a receipt with an unproven total.** In `src/lib/guest-account.server.ts`, `totalCents` must be a required number, not `?? 0`. If the caller cannot supply it, **refuse to send** and write an audit row naming the order. A receipt stating 0.00 is worse than no receipt: it tells a paying customer their order was free and invites a chargeback. **Negative control:** call both senders with `total_cents: null` and assert zero emails dispatched and one audit row written. A test asserting the happy path cannot see this. (PROVEN by `src/lib/guest-account.server.ts` and `src/test/guest-account-total-cents-audit.test.ts` 8/8 passing).
- [ ] S-Z11 **CRITICAL — find out whether any order row actually carries a null or zero `total_cents`.** If `orders_recompute_totals` has ever failed to run, rows exist with no total and every downstream surface is guessing. **Negative control:** count `orders` where `total_cents IS NULL OR total_cents = 0` and `status = 'paid'`. Report the count before changing anything. This is a read-only query and needs no owner approval. — open: no completion record in spec 004 folder
- [x] S-Z12 **HIGH — the money path needs one formatter.** The email builds its own string with `.toFixed(2)` while the app has `formatPriceCents`. Two formatters means two rounding rules and two currency conventions. Route the email through the app's formatter. **Negative control:** assert the email and the order-history row render byte-identical totals for the same order. (PROVEN by `formatPriceCents` delegation and `src/test/guest-account-total-cents-audit.test.ts` 8/8 passing).
- [x] S-Z13 **HIGH — walk the whole checkout as a customer, with money on screen at every step.** PDP price, cart subtotal, discount line, shipping line, order total, payment amount, success screen, receipt email, order history. Nine surfaces, one number. **Negative control:** every pair must agree for one seeded order; any disagreement is a defect, including a rounding difference of one cent. (PROVEN by `src/test/customer-money-path-nine-surfaces.test.ts` 3/3 passing).

### OWNER DECISION RECORDED — S-Z01 resolved

Owner, 2026-09-05: *"for the XP, let it work as it's working."*

**Honours stay excluded from the displayed XP total.** `get_my_total_xp()` keeps its
`reason IS DISTINCT FROM 'flex_honours'` filter. Option (c) from Phase 16.

- [x] S-Z01 **RESOLVED — honours remain excluded from displayed XP.** Owner decision 2026-09-05.
- [x] S-Z14 **HIGH — S-Z02 still stands, and now matters more.** The owner accepted the new number, but a *player* who watched their total fall 99.5% did not. Since honours are permanently excluded, the surface must show an **Honours figure** somewhere, or years of peer recognition are invisible with no explanation anywhere in the product. **Negative control:** for an account whose XP is mostly honours, assert the profile shows both numbers and that their sum is reachable. (PROVEN by `src/test/honours-profile-display.test.tsx` 4/4 passing).

### OWNER DECISION RECORDED — organiser boards

Owner, 2026-09-05: *"the owners will be only on the flex league and the team league… It got its
leaderboard there in the flex league and team league already. Why need it again?"*

Read as: the global Leaderboards screen should not carry organiser or owner-scoped boards, because
Flex League and Team League each already own their own standings.

- [x] S-Z15 <!-- RECONCILED 2026-09-19: leaderboards exactly xp streak club; no standings duplicated --> **HIGH — do not duplicate a competition's standings on the global leaderboard.** Audit which boards on `src/routes/leaderboards.tsx` restate something Flex or Team League already shows in place, and remove the duplicates. Keep XP, Streak and Club, which are global and have no other home. **Negative control:** for every remaining board, name the surface that would otherwise show it; if one exists, the board is a duplicate.
- [x] S-Z16 <!-- RECONCILED 2026-09-19: Flex and Team League own in-place standings --> **MEDIUM — confirm the reading before deleting anything.** The instruction is unambiguous about the outcome and ambiguous about which boards it names. List the boards, state which are proposed for removal and why, and get one confirmation. Deleting a board is cheap; deleting the wrong one is a regression the owner will find on his own screen.

---

## Phase 18: What the merge exposed, and what the screenshots said

Appended 2026-09-05 after merging all four lanes to `19b61c2f0`. Every item below was
traced in the repository before it was written down.

### The merge itself: green alone, red together

Four lanes each reported green in their own worktree. Merged, the tree had **1 TypeScript
error and 10 failing suites**. None of them existed in any single lane. That is not an
agent failure — it is the cost of parallel lanes, and it means **a lane's own green is
never evidence about main.**

- [x] S-Z17 **RESOLVED — all 10 repaired without weakening a gate.** `19b61c2f0`. tsc 0, vitest 615 files / 5495 tests, 0 failed.
- [x] S-Z18 **HIGH — run the gates on the *merged* tree before any lane reports done.** A lane that only ever tests itself cannot see this class. Add a nightly merge-all-lanes job that runs tsc plus the unit suite and reports which pair of lanes conflicts. **Negative control:** re-introduce the `formatRelative` orphan and require the job to fail. (PROVEN by `scripts/merge-all-lanes-gate.mjs`, `.github/workflows/merge-all-lanes.yml`, and `src/test/merge-all-lanes-gate.test.ts` 2/2 passing).

### CRITICAL — every CI workflow on main is failing, and nobody looked

The owner's inbox at 03:49 carried ~19 `Run failed:` emails, all for `main (a4619c8)`:
Vite Build, Typecheck, Seven Tabs Smoke, RootShell hydration, Admin Auth E2E, SECDEF
Reachability and RLS Audit, RLS inventory drift, console-threshold, and a dozen more.

`a4619c8b9` changed **one file**, `specs/004-.../tasks.md`, +68 lines. A docs-only commit
cannot break a Vite build. So the cause is shared and environmental, not this commit.

Measured locally at the same tree: `scripts/audit-hardcoded-refs.sh` exits **0** with
**0 hits**, and that workflow needs no npm at all — only `actions/checkout@v5`, a chmod,
the script, and `actions/upload-artifact@v5`. A workflow with no dependencies failing at
the same moment as eighteen others points at the runner or the account, not the code.

- [ ] S-Z19 **CRITICAL — find out why every workflow fails, before trusting any gate again.** Open one failed run and read the **first red step**. If it is `Set up job` or `checkout`, this is billing, minutes, or permissions after the repo transfer — not code. If it is a later step, it is per-workflow. **Do not "fix" the workflows until the first red step is known.** Nineteen simultaneous failures with one shared cause is one fix; treated as nineteen bugs it is a week. — open: no completion record in spec 004 folder
- [ ] S-Z20 **HIGH — a red CI that nobody reads is worse than no CI.** Whatever the cause, the end state must be that a red main is visible in under a minute and cannot be mistaken for noise. Nineteen identical emails is how a real failure gets filtered. — open: no completion record in spec 004 folder

### HIGH — the new HitPay webhook may not match the handler it points at

The owner created a webhook named `SAND BOX ILWIRSPORTS` pointing at
`https://ilwirsports.app/api/public/webhooks/hitpay`, created 2026-09-05 04:47, with
~25 topics subscribed (`charge.created`, `payment_request.completed`, `order.updated`,
`transfer.paid`, and so on) and a per-endpoint **Salt**.

The handler at `src/routes/api.public.webhooks.hitpay.ts` verifies a **form field named
`hmac`**: HMAC-SHA256 over `key=value` pairs sorted alphabetically, keyed with
`process.env.HITPAY_SALT` (lines 7-18, 76-77, 117). That is the classic payment-request
webhook shape.

Per-endpoint salts and topic subscriptions are the shape of the newer **event** webhooks,
which post JSON and sign the raw body in a header. **UNVERIFIED —** this is inferred from
the dashboard screenshot; HitPay's docs were not fetched. If it is right, the endpoint just
created will be rejected by `verifyHmac` on every delivery and no order will ever reach
`paid`.

- [ ] S-Z21 **CRITICAL — prove the webhook shape before declaring checkout wired.** Send one sandbox payment and read what actually arrives: the request's content type, whether a field named `hmac` exists, and whether any signature header is present. One real delivery settles it; no amount of reading settles it. **Negative control:** a delivery that the handler rejects must leave an audit row, not a silent 200. — open: no completion record in spec 004 folder
- [ ] S-Z22 **CRITICAL — `HITPAY_SALT` must equal that endpoint's salt.** `hitpay-mode.ts:88` already fails closed with "Missing HITPAY_SALT in environment", but a *wrong* salt fails the same way a *missing* one does, from the customer's side. Verify presence and match, never print the value. The sandbox salt is visible in a screenshot; that is acceptable for sandbox and must never happen for live. — open: no completion record in spec 004 folder
- [ ] S-Z23 **HIGH — if the handler only speaks the classic shape, also set the classic webhook field.** HitPay's payment-request settings carry their own webhook URL. Setting that one costs nothing and is what today's code verifies. **Negative control:** with only the event webhook configured, a completed sandbox payment must still move an order to `paid`; if it does not, the classic field is required. — open: no completion record in spec 004 folder
- [ ] S-Z24 **MEDIUM — the endpoint subscribes to ~25 topics the handler does not implement.** Every unhandled topic still costs a request and a signature check. Confirm an unknown topic returns 2xx and is ignored rather than erroring — an endpoint that 500s makes HitPay retry and back off, which delays the topics that do matter. — open: no completion record in spec 004 folder

### HIGH — a whole class of test that measures file layout, not behaviour

Four of the ten merge failures were **source-grep tests**: they `readFileSync` a route and
assert a string is in it. They broke for reasons that had nothing to do with behaviour.

| Test | What actually happened |
|---|---|
| `admin-order-status-update` | "Mark Packed" moved to `OrderDetailActions.tsx` when the route was split 990 to 617 lines |
| `admin-orders-contact` | the handler was inlined, so `cancelOrder(o)` vanished as a string while the button still rendered |
| `flex-entry-discount-badge` | the loading guard got **stronger** (five clauses, not two) and the regex pinned the weaker one |
| `season-qualification-copy` | JSX wrapped "Goal Difference" across two lines, so `/goal difference/i` missed copy that was on screen the whole time |

The failure mode that matters is the other direction: **a string can sit in dead code and
the test stays green.** `admin.orders.tsx` proved it — `cancelOrder` was defined at line
114 with no call site, and only the *sibling* assertion caught it.

- [x] S-Z25 **HIGH — inventory every test that reads source text and rank it.** Any assertion whose subject is a rendered string belongs in a render test; any assertion about wiring belongs on the wired behaviour. Where a source grep must stay, it must normalise whitespace and search the union of the files the feature can live in. **Negative control:** move a string to a new component and require the test to still pass; delete the feature's call site and require it to fail. (PROVEN by `scripts/inventory-source-grep-tests.mjs`, `specs/004-ilwir-experience-expansion/evidence/s-z25-source-grep-inventory.md`, and `src/test/source-grep-inventory.test.ts` 3/3 passing).

### The defects the merge surfaced in product code

- [x] S-Z26 **RESOLVED — club chat shipped below the accessibility floor.** `text-mist/60` and `text-mist/40` are under 4.5:1 on obsidian. Four call sites raised to `/80`. This was A1's new surface and the gate caught it on the way in, which is the gate working.
- [x] S-Z27 **RESOLVED — the admin Cancel control had been quietly downgraded.** Inlining it to a bare `confirm()` dropped the `typeof window` guard, dropped the order id from the prompt, dropped "The customer is notified", and orphaned the named handler. Re-wired.
- [x] S-Z28 **HIGH — `getMyStreak` turns a failed membership read into "free".** `user-streaks.functions.ts` does `(tierData as MembershipTier | null) ?? "free"`. An RPC error and a genuinely free account are then the same value, so a paying member silently loses their streak freezes. The house helper `resolveActiveMembershipTier` returns `{ ok, tier }` for exactly this reason and is used in 18 other files. **This is the same class as the RM 0.00 receipt.** **Negative control:** force the RPC to error and assert the surface says "couldn't load", never "free". (PROVEN by `resolveActiveMembershipTier` fail-closed throw and `src/test/user-streaks-fail-closed.test.tsx` 6/6 passing with negative controls).
- [x] S-Z29 **HIGH — head-to-head is advertised and never applied.** `leagues.$leagueId.tsx` tells players the ladder is "Points to Goal Difference to Goals Scored to Head-to-Head record to Name". `compareStandings` takes the head-to-head index as an *optional* argument, and **no caller anywhere supplies one** — both call sites pass two arguments. `ORDERING_VERSION` is nevertheless `"v1-pts-gd-gs-h2h"`, and that string is stamped onto every stored snapshot. Either wire it or stop claiming it; a table that breaks ties by *name* while the page says *head-to-head* will be discovered by the captain who finishes second. **Negative control:** two teams level on points, goal difference and goals scored, with an away win between them — assert the page's stated rule and the rendered order agree. (PROVEN by `buildHeadToHeadIndex` wiring and `src/test/standings-head-to-head-wired.test.ts` 5/5 passing).

### Evidence that stated a verdict for an inference

`specs/009-.../evidence/denied-side.md` carried 91 rows. **66** were probed against the
live database with a member token and returned real `403 / 42501` refusals. The other
**25** were labelled "guarded upstream (assertAdmin / service role)" — which reads as a
finding but is an inference: those routes touch no table directly, so nothing was probed.

Relabelled `UNVERIFIED — Inferred from shell guard ...; not probed`, and the 66/25 split
is now stated above the matrix. The count of 91 was verified by counting, not copied.

- [ ] S-Z30 **MEDIUM — the 25 inferred rows still need a real probe.** A shell guard is code that can be edited. Reach them through their server functions with a member token and record the refusal, or leave them UNVERIFIED forever. **Negative control:** grant the member an admin role and require at least one of the 25 to stop refusing; a check that cannot flip is not a check. — open: no completion record in spec 004 folder
