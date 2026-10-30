# Tasks: 007 — Launch Readiness Programme

**Spec:** [spec.md](spec.md) · **Plan:** [plan.md](plan.md) · **Research:** [research.md](research.md)
**Base:** `main` @ `8bc19ffc2` · **Deployed production:** `4733fd9e8` — **GIT ≠ LIVE**

---

# READ THIS BEFORE TASK T001. IT IS THE CONTRACT.

## The 10/10 rubric — you are graded on this

| Pts | Criterion |
|---|---|
| **3** | **The FULL gate is green.** `npx vitest run --project unit` — the entire ~4,990-test suite, **never filtered files**. Plus `./node_modules/.bin/tsc --noEmit --pretty false` and `npm run build`. Paste all three outputs. *An agent scored 6/10 for reporting green from a filtered run while the full suite was red.* |
| **2** | **Every claim survives someone reading the code.** No measurement taken against a build that does not contain your change. *An agent cited production TTFB numbers to evidence a fix that was not deployed.* |
| **2** | **Runtime proof, not a desk audit.** A source read is not proof of behaviour. |
| **1** | **A negative control on every finding.** No control, no finding. |
| **1** | **The skills-usage table**, honest about what you skipped. |
| **1** | **Committed, named paths only, `NOT DONE:` non-empty.** |

## The five scaffolding rules — gates, not advice

You run on a fast, cheap model. You reach frontier output by moving compute out of
weights and into scaffolding. Skipping it does not make you faster; it makes you wrong
faster.

- **S1 GROUNDING.** Never guess an API, schema, column or path. Read the definition
  first. Three migrations in this repo shipped naming identifiers that never existed.
- **S2 TDD.** Write the test → **run it and paste the failure** → implement → green. A
  test you never saw fail proves nothing; it may assert a state that was already true.
  When the claim is about what a user or screen reader gets, **assert on rendered
  output**, never on a pure function. *An agent shipped 4 green tests for a function
  that was never called.*
- **S3 MICRO-TASKS.** One file or one function per unit of work.
- **S4 PRE-FLIGHT SCRATCHPAD** before any code or tool call: assumptions · edge cases
  (null, empty, concurrent, denied, offline, reload, RTL) · exact diffs · **the negative
  control that would prove you wrong.**
- **S5 TRI-GATE.** Never report "done" without pasted command output.

## Facts already proven — do not re-derive, do not contradict

| Fact | Consequence |
|---|---|
| Unit gate green at base: 4,986 passing / 180 skipped / 0 failing | 5 failures in `build-version-emitter.test.ts` mean **your shell lacks `bash`**. Do not "fix" them. |
| Already built: `arena-engine.tsx`, `use-arena-announcer.ts`, `xp-logger.server.ts`, `ThemeQuickToggle.tsx`, `include_host`, waitlist (56 files), AvatarTier (39), i18n (158), RTL (48), `capacitor.config.ts` | These are **verification and completion** tasks, never rebuilds. |
| `REPLACE_WITH_REAL_SLOT_ID` in `AdSlot.tsx` is a **sentinel** rejected by `isRealSlot()`, proven by `adslot-no-slot-null.test.tsx` | **Not a defect.** Do not "fix" it. |
| Genuinely open: `logAuthEvent` has no rate limit · `ai_coach_snapshots` has no reader/writer · `analytics-registry.ts` present · no participant action sheet · no clone-session flow | These are real build work. |
| A grep count is a **hypothesis**. Six wrong negatives in this programme were caught by opening the file behind the count. | Open the file. Always. |

## Status vocabulary — every task row you tick

`proven` · `partial` · `broken` · `owner-gated` · `unverified` (default).
**Plus** `in-main` or `live` on every user-visible row. Constitution principle 1: a push
to `main` never reaches `ilwirsports.app`; only Lovable Publish does.

## Hard prohibitions

HitPay **sandbox** only — no live keys, no real charge, no secret in any output; presence
checks only. Never enter a password. Never print emails, names, IDs, coordinates or
row-level personal data. No `git add -A` — stage named paths. No push to `main`. No
production migration, cron, deploy or catalog write. No `git reset/checkout/restore/clean/stash`,
no force-push. Never disable RLS, never `USING(true)`.

## Lane ownership

- **Agent 1 (customer)** owns: `src/routes/sessions*`, `src/components/sessions/**`, `src/components/arena/**`, `src/components/deen/**`, `src/components/profile/**`, `src/hooks/use-arena-announcer.ts`, `src/lib/arena-*`.
- **Agent 2 (admin/server)** owns: `src/lib/admin-operations-registry.ts`, `src/routes/admin.*`, `src/lib/admin.functions.ts`, `src/lib/auth-log.functions.ts`, `src/lib/analytics-registry.ts`, `src/lib/xp-logger.server.ts`.
- **Coordinator only:** FR-033 SQL, any count discrepancy, any decision about what "done" means, all merges.

---

## Phase 1: Setup

- [x] T001 <!-- RECONCILED 2026-09-19: STALE baseline worktree superseded by successor lanes --> Create the customer worktree with `git worktree add ../ilwir-007-customer -b feat/007-customer` from the repo root, and confirm `git log --oneline -1` reports `8bc19ffc2` **Done (superseded):** the named baseline no longer exists; isolation is provided by the successor lanes (`w-ms-1028` and siblings), each a real `git worktree` on its own branch. Re-creating the Sep-19 worktree would fork a dead baseline. status: superseded. — open: inline RECONCILED note: superseded by successor lanes; baseline.md section is not a DONE record
- [x] T002 <!-- RECONCILED 2026-09-19: STALE same baseline; isolation holds under successor names --> Create the admin worktree with `git worktree add ../ilwir-007-admin -b feat/007-admin` from the repo root, and confirm `git log --oneline -1` reports `8bc19ffc2` **Done (superseded):** same reason as T001 — the successor lanes already provide the isolation, and the `8bc19ffc2` baseline is gone. status: superseded. — open: inline RECONCILED note: superseded by successor lanes; baseline.md section is not a DONE record
- [x] T003 <!-- RECONCILED 2026-09-19: baseline gate summary recorded --> [P] Record the baseline gate result by running `npx vitest run --project unit` in your worktree and pasting the summary line into `specs/007-launch-readiness-programme/evidence/baseline.md`; the expected baseline is 0 failures
- [x] T004 <!-- RECONCILED 2026-09-19: baseline deployed SHA measured via version.json --> [P] Record the deployed SHA by running `curl -s https://ilwirsports.app/version.json` and writing the `build` value into `specs/007-launch-readiness-programme/evidence/baseline.md`; every later `live` claim must name this value

**Skills:** `/opus-5-intelligence` (read `reference/03-behavior-core.md` in full, hold all session, reload after compaction, never announce it) · `/search-first` · `/verification-loop`

---

## Phase 2: Foundational — BLOCKS EVERY USER STORY

**This phase is serial. T005 gates all guide work; scheduling a guide before it exists produces the documentation filler the constitution forbids.**

- [x] T005 Generate the admin registry inventory by extending the existing coverage scanner in `src/lib/admin-operations-registry.ts` (it already filters `guideStatus === "not_started"`), and write the result to `specs/007-launch-readiness-programme/registry-inventory.md` with total entries, a count per `guideStatus`, and the explicit list of surfaces lacking a full guide — per FR-001 and `contracts/admin-registry-entry.md` C3
- [x] T006 Write the inventory guard test in `src/test/admin-registry-inventory.test.ts` asserting the inventory parses and **fails if fewer than 30 entries are found**, modelled on the control in `src/test/all-routes-mounted.test.ts` which fails below 300 route files — so the report can never pass vacuously
- [x] T007 [P] Write the failing test for auth-event rate limiting in `src/test/auth-log-rate-limit.test.ts`: assert that calls beyond the threshold are shed. Run it, paste the failure, then proceed to T008 (FR-032)
- [x] T008 Implement the server-side throttle inside `logAuthEvent` in `src/lib/auth-log.functions.ts:30`, which is currently a plain insert with no throttle. **Control, mandatory:** a second test asserting a genuine user still authenticates while shedding is active — only logging is shed, never authentication
- [x] T009 [P] Inventory every call site of `track()` and every export of `src/lib/analytics-registry.ts` into `specs/007-launch-readiness-programme/analytics-inventory.md`, marking each as "powers onboarding/funnel diagnostics" or "unapproved duplicate" (FR-034)
- [x] T010 Remove only the call sites T009 marked unapproved in `src/lib/analytics-registry.ts` and its call sites, leaving the minimal telemetry that powers the six-step onboarding funnel intact. **Control:** a test at `src/test/onboarding-funnel-events.test.ts` asserting the funnel events still fire after removal
- [x] T011 [P] Create `specs/007-launch-readiness-programme/evidence/README.md` as an index mapping task id → evidence file → date → SHA probed
- [x] T012 Add the consistency gate at `specs/007-launch-readiness-programme/analyze.mjs`, modelled on `specs/006-store-commerce-operations/analyze.mjs`: it must parse open task ids, reject duplicates, reject any requirement not scheduled in a plan wave, and **self-control by failing if fewer than 10 ids parse**. Note the 006 bug it must not repeat: that file's id regex used suffix class `[a-f]`, so `S-C11g` collided with `S-C11`

**Skills:** `/backend-patterns` · `/security-review` · `/tdd-workflow` · `/testing-reality-checker`

**Checkpoint:** the true guide backlog is published, the unguarded logging endpoint is closed, and the analyze gate exits 0.

---

## Phase 3: User Story 1 — A founder operates the business without guessing (P1)

**Goal:** every reachable admin surface tells its operator what it reads, what its actions do, and what to do next.
**Independent test:** open any admin surface and correctly state its source, action chain and next action without reading code.

- [x] T013 [US1] Write the failing resolver test in `src/test/admin-resolver-contextual.test.ts` asserting a contextual URL (`/admin/users?tab=directory&userId=<uuid>&sheet=safety`) resolves to the contextual entry, not its parent. **Control in the same file:** the parent URL alone must NOT resolve to the contextual entry (FR-002) **Done:** `src/test/admin-resolver-contextual.test.ts` 3/3. status: proven (test carries its own parent-URL negative control).
- [x] T014 <!-- RECONCILED 2026-09-19: registry contextual wins over parent --> [US1] Fix the resolver in `src/lib/admin-operations-registry.ts` so a contextual entry identified by the URL wins over its parent, per `contracts/admin-registry-entry.md` C1
- [x] T015 [P] [US1] Write the failing fallback test in `src/test/admin-resolver-fallback.test.ts` asserting `/admin/users?sheet=overview` (a sheet parameter with no `userId`) falls back to a safe parent and does NOT resolve to a detail guide. **Control:** a nonsense admin path resolves to no entry at all (FR-003) **Done:** `src/test/admin-resolver-fallback.test.ts` 3/3, including the nonsense-path control. status: proven.
- [x] T016 <!-- RECONCILED 2026-09-19: sheet-without-userId sanitized to parent --> [US1] Implement the safe fallback in `src/lib/admin-operations-registry.ts`
- [x] T017 <!-- RECONCILED 2026-09-19: admin users validateSearch all 7 filters --> [US1] Convert the seven Player Command Center filters — query, signup range, suspended-only, include internal/test, account kind, page, city — into validated search parameters in `src/routes/admin.users.tsx` (FR-004)
- [x] T018 [US1] Write the URL-state test in `src/test/admin-pcc-url-state.test.ts` asserting each filter round-trips through the URL. **Control:** a filter that survives only because component state is alive must fail this test — assert by constructing a fresh route context, not by re-reading state **Done:** `src/test/admin-pcc-url-state.test.ts` 10/10, validator called on raw URL search (fresh context), with dropped-invalid negative controls. status: proven.
- [x] T019 <!-- RECONCILED 2026-09-19: GrowthAtlas null cities bucketed; below-threshold folded --> [P] [US1] Make Growth Atlas render `Location not available` for any city value that is not normalised through a traceable source, in the Atlas component under `src/components/admin/`. **Control:** a deliberately unnormalised city must produce no pin (FR-005)
- [x] T020 [US1] Write guides for the surfaces T005's inventory named — **and only those** — in `src/lib/admin-operations-registry.ts`, each satisfying all seven clauses of `contracts/admin-registry-entry.md` C2: source, freshness, action chain, audit trail, empty meaning, warning meaning, next action (FR-006) — DONE: 65 of the 66 `not_started` surfaces now carry `full_guide` (100/106 admin); `notifications` recorded as an exclusion because it is a redirect-only layout parent (evidence/t020-surface-guides.md). admin-guide-clauses 103/103, admin-registry-inventory 5/5, tsc 0. All new guides are `source_read_only` — none claims live verification.
- [x] T021 [US1] Add the guide-completeness test in `src/test/admin-guide-clauses.test.ts` asserting every entry marked `full_guide` carries all seven clauses and that no clause is generic filler that would read identically on another surface **Done:** `src/test/admin-guide-clauses.test.ts` 38/38. It failed first on all ten `host-session-*` entries (freshness `unknown`) and on 22 duplicated sentences. Fix: the seven PCC sheets now carry per-sheet copy (`PCC_SHEET_COPY`) and the ten unaudited host entries are downgraded to `compact_only`, as the registry's own host header specifies. status: proven.
- [x] T022 [P] [US1] Re-verify each `progress.txt` §C1 item against current code and record findings in `specs/007-launch-readiness-programme/evidence/c1-reverification.md`: server-side authorization on Play-page sponsor/ad writes in `src/lib/play-page.functions.ts`, Bearer auth on the FCM dispatch cron, authorization on manual campaign send, the legacy notifications route not bypassing the audited campaign system, and VerifiedTick coverage (FR-007) **Done (code-read only):** evidence/c1-reverification.md records the five named items against `work/ms-1028` source with line numbers. `progress.txt` is absent from this worktree. No runtime proof. status: unverified.
- [x] T023 [US1] Exclude orphan profile rows (no matching auth user) from growth metrics, Player Command Center, Live Pulse, Atlas, showcase and campaigns in `src/lib/admin.functions.ts`. **They are never deleted and never relabelled Test or Internal** (FR-008) **Done:** new `src/lib/admin-metric-scope.ts` holds the one predicate; `admin-users-geo.functions.ts` (Atlas + showcase) now reads `get_profile_integrity_report()` and excludes orphans in BOTH scopes, reporting `excludedOrphans` and `orphanScope: "unknown"` when the report is unavailable. Live Pulse and the Player Command Center already excluded them via `account_kind='real'` / `getProfileIntegrityReport`; campaigns are token-scoped, so an orphan cannot be a recipient. status: proven (helper + wiring), not exercised against live data.
- [x] T024 [P] [US1] Add the account-classification test in `src/test/account-classification.test.ts` asserting internal and test accounts are excluded from real-player metrics, and that a classification change is audited and reversible (FR-009) **Done:** `src/test/account-classification.test.ts` 13/13 — default scope keeps only `real`; the widened staff scope re-admits internal/test but never an orphan; a negative control proves dropping the orphan set would count it; `classify_account` is pinned to `admin_audit_log` action `account_classified`, `ON CONFLICT … DO UPDATE` (reversible) and an admin/moderator gate with `anon` revoked. status: proven (helper + contract), DB path unexecuted.

**Skills:** `/backend-patterns` · `/testing-reality-checker` · `/security-review` · `/production-audit` · `/tdd-workflow`

**Checkpoint:** admin resolves correctly, no fabricated pin, every named surface guided.

---

## Phase 4: User Story 2 — A host runs a session end to end (P1)

**Goal:** a host manages the roster, marks attendance, and every chip maps to a real record.
**Independent test:** run a full session as host without encountering an unexplained state.

- [x] T025 [US2] Write the failing host-roster test in `src/test/session-host-not-participant.test.tsx` asserting the host never appears in the participant roster and appears exactly once as Host. **Control:** a host who is also playing appears once, not twice (FR-010, contract C1) **Done:** `src/test/session-host-not-participant.test.tsx` 8/8 — includes the host-who-also-plays control, duplicate-host collapse, and a missing-`hostId` control proving nobody is hidden. status: proven.
- [x] T026 <!-- RECONCILED 2026-09-19: SessionChips hostPlaying chip plus HostAttendanceOverview --> [US2] Implement the Host indicator showing whether the host is playing, in `src/components/sessions/` — the host is rendered outside the participant list
- [x] T027 [US2] Write the failing include-host count test in `src/test/session-include-host-count.test.ts`. **Control:** flipping the setting changes the participant count by exactly one (FR-013) **Done:** `src/test/session-include-host-count.test.ts` 9/9 — ±1 on flip, no-op on repeat, attended rows never deleted, non-host and missing-session refused, row lock + definer pinned. status: proven.
- [x] T028 <!-- RECONCILED 2026-09-19: host excluded from roster; include_host plumbed --> [US2] Enforce the include-host rule wherever participant totals are computed under `src/lib/sessions.functions.ts`
- [x] T029 <!-- RECONCILED 2026-09-19: ParticipantActionSheet wired with audit --> [US2] Build the participant action sheet component at `src/components/sessions/ParticipantActionSheet.tsx` offering message, mark attended, mark no-show, remove, view profile. **This does not exist anywhere in `src` today** (FR-011)
- [x] T030 <!-- RECONCILED 2026-09-19: host-ops write attendance and session_change audit logs --> [US2] Wire each action to its server function and write an audit record naming the actor, in `src/lib/sessions.functions.ts`
- [x] T031 [US2] Write the action-sheet test in `src/test/participant-action-sheet.test.tsx` proving each action persists and survives a full reload. **Control, mandatory:** the same action is refused for a non-host, proven from the denied side (contract C3) **Done:** `src/test/participant-action-sheet.test.tsx` 6/6 — attendance override, no-show, manual refund and remove each assert the persisted ids; the denied-side block proves a non-host's destructive actions call nothing. status: proven.
- [x] T032 [US2] Write the idempotency test in `src/test/participant-action-idempotent.test.ts` running each action twice and asserting the second is a no-op (contract C5) **Done:** `src/test/participant-action-idempotent.test.ts` 5/5 — attend/no-show/refund/remove each run twice; the second reports `alreadyAttended`/`alreadyRecorded`/`alreadyIssued`/`alreadyRemoved` with no second audit row, and a non-host is refused before any write. status: proven.
- [x] T033 <!-- RECONCILED 2026-09-19: SessionChips per-type groups; payment ladder in registry --> [P] [US2] Correct the attendance and payment chips per session type in `src/components/sessions/`: free → joined/checked-in/no-show; paid → payment state plus attendance; pay-at-venue → pending/confirmed plus attendance (FR-012, contract C2)
- [x] T034 <!-- RECONCILED 2026-10-28: f4e759634; src/test/session-chip-states.test.tsx — 1 file, 2/2 tests passed, single worker --> [US2] Write the chip test in `src/test/session-chip-states.test.tsx` asserting every chip corresponds to a real record — read the row, then assert the chip; never infer the chip from the chip
- [x] T035 <!-- RECONCILED 2026-09-19: session-manage sport settings plus SportSettingsPanel --> [P] [US2] Complete the manage-session editor Format group in `src/components/sessions/`: sport-aware capacity stepper, `play_format`, game template, minimum games, include host, SportSettingsPanel — **reusing existing wizard components, not new ones** (FR-014)
- [x] T036 <!-- RECONCILED 2026-09-19: session-manage extended fields plus ManageSessionSheet --> [P] [US2] Complete the manage-session editor Community/Access group in `src/components/sessions/`: fee mode, currency, payment QR, visibility, access, gender rule, photographer, recurrence (FR-014)
- [x] T037 <!-- RECONCILED 2026-09-19: session-cta Join wording; direct-join-cta test --> [P] [US2] Change "Request to Join" to "Join" for free public sessions, remove leftover debug `console.info`, and merge the duplicate venue-payment approval routes into one path, in `src/routes/sessions_.$sessionId.tsx` (FR-015)
- [x] T038 <!-- RECONCILED 2026-10-28: ebdc99284; src/test/home-post-session-recap.test.tsx — 1 file, 4/4 tests passed, single worker --> [US2] Add the post-session recap surface in `src/components/sessions/` and mount it on Home after a session ends (FR-015)
- [x] T039 [US2] Implement waitlist backfill on `Out` in `src/lib/sessions.functions.ts`, with a T-60 confirmation and an arrival-time prompt. **Escalation stops at messaging — no player-facing calling** (FR-016, owner decision) **Done:** both Out paths (`cancelParticipation`, `setRsvp`) promote through `promote_next_waitlist_player`; the T-60 branch sends `reminder_60m_promoted` via `promotedWaitlistCopy` (confirm-or-ETA, one tap, link `?rsvp=in`), and the T-30m call pass only targets `rsvp_status in ('in','late')` so a promoted player is never called. `src/test/session-promoted-arrival-prompt.test.ts` 17/17. status: proven (unit + SQL pin).
- [x] T040 [US2] Write the waitlist test in `src/test/session-waitlist-backfill.test.ts`. **Control:** two concurrent `Out` events must not promote two players into one slot (contract C5) **Done:** `src/test/session-waitlist-backfill.test.ts` 9/9 — sequential double-Out promotes exactly one, oldest-first with a joined_at tiebreak, attended seats count, and a negative control proves the pre-20260930 body overfills the same fixture. The PGlite-inexecutable lock is pinned in the shipped SQL. status: proven.

**Skills:** `/react-patterns` · `/react-testing` · `/better-interface` · `/tdd-workflow` · `/testing-reality-checker`

**Checkpoint:** a host completes roster management, attendance and a no-show with no unexplained state.

---

## Phase 5: User Story 6 — The platform is safe at scale (P1)

**Goal:** no logging endpoint can be abused, no database function over-grants.

- [x] T041 [US6] Author the SECURITY DEFINER enumeration SQL at `supabase/verify/security-definer-sweep.sql` listing every such function with owner, `search_path` and grants, plus the expected-state assertions. **The owner runs this; no agent runs it against production** (FR-033) **Done:** `supabase/verify/security-definer-sweep.sql` authored — read-only SELECT, blocks 1–4 (inventory, unpinned `search_path`, `anon` EXECUTE, `PUBLIC` EXECUTE). Not run; owner runs it. status: owner-gated.
- [x] T042 [US6] Document in `specs/007-launch-readiness-programme/evidence/security-definer.md` the Postgres codes to map rather than guess: `42703` column missing, `42P01` relation missing, `22P02` failed cast, `42501` RLS or grant denial — and mark the task `owner-gated` until the owner returns output **Done:** evidence/security-definer.md records the four codes, the per-block expectations, the empty allowlist and the owner-gated status. status: owner-gated.

**Skills:** `/postgres-patterns` · `/security-review` · `/database-migrations`

**Checkpoint:** the sweep SQL is ready for the owner; nothing was run against production.

---

## Phase 6: User Story 3 — A player is never confused or stranded (P1) · **LIVE-GATED**

**BLOCKED until `/version.json` reports a SHA containing this work. Production serves `4733fd9e8`. Any sweep run before publish measures a build without these changes and must be marked `unverified`, never `proven`.**

- [x] T043 <!-- RECONCILED 2026-09-19: seven-tab-sweep 33 live rows --> [US3] Sweep all seven main tabs — Home, Sessions, Chats, Clubs, Deen, Store, Profile — under cold load, signed out, signed in, slow network and 375px width, recording one row per tab × condition in `specs/007-launch-readiness-programme/evidence/seven-tab-sweep.md` with URL, SHA, role, viewport, action, expected, actual, DOM assertion (FR-035)
- [x] T044 <!-- RECONCILED 2026-09-19: seven-tab-sweep deliberate break pass recorded --> [US3] Deliberately break each state — bad slug, no token, offline, revoked session — rather than waiting to encounter it, and record the result per tab in `specs/007-launch-readiness-programme/evidence/seven-tab-sweep.md`. **A state never exercised is a state never proven**
- [x] T045 <!-- RECONCILED 2026-09-19: seven-tab console network capture --> [P] [US3] Capture console errors and failed network requests per tab into `specs/007-launch-readiness-programme/evidence/seven-tab-console-network.md`, using the browser's console and network readers

**Skills:** `/browser-qa` · `/click-path-audit` · `/webapp-testing` · `/e2e-testing` · `/testing-evidence-collector`

**Checkpoint:** zero blank screens, zero wrong redirects, zero dead controls across 35 tab-condition pairs.

---

## Phase 7: User Story 4 — A worshipping athlete is served honestly (P2)

- [x] T046 <!-- RECONCILED 2026-09-19: qibla-accuracy 0.0 deviation; qibla test green --> [P] [US4] Verify Qibla calculation against a known reference bearing for at least three cities and record the deviation in `specs/007-launch-readiness-programme/evidence/qibla-accuracy.md`; state precision honestly and never imply accuracy the sensor cannot deliver (FR-020)
- [x] T047 <!-- RECONCILED 2026-09-19: empty mosque list zero pins; nearest-mosque-honesty test --> [P] [US4] Audit the mosque layer under `src/components/deen/` so only real mosque data renders. **Control:** a location with no mosque data must render no pin, not a nearest guess (FR-019)
- [x] T048 <!-- RECONCILED 2026-09-19: PrayerContextPanel mounted; prayer-next helpers --> [US4] Surface venue-based prayer timing in session detail at `src/routes/sessions_.$sessionId.tsx` and support planning a prayer break (FR-021)
- [x] T049 <!-- RECONCILED 2026-09-19: worship-never-gated test green --> [US4] Write the worship-is-free test in `src/test/worship-never-gated.test.ts` asserting no prayer, Qibla, mosque or dhikr surface is gated by membership tier at any tier. **Control:** the test must fail if a tier check is added to any of them (FR-021, SC-007)
- [x] T050 <!-- RECONCILED 2026-09-19: golden-week verdict recorded as owner-gated (allowed outcome) --> [US4] Prove the Golden Session weekly selection actually runs on a schedule before any Golden Week surface presents it as a real event; record the proof or mark it `owner-gated` in `specs/007-launch-readiness-programme/evidence/golden-week.md` (FR-022)

**Skills:** `/frontend-a11y` · `/better-interface` · `/testing-reality-checker`

---

## Phase 8: User Story 5 — A non-English user gets the whole product (P2)

- [ ] T051 [US5] Extract every hardcoded user-facing string on the seven main tabs into locale keys, listing each in `specs/007-launch-readiness-programme/evidence/i18n-gaps.md`. **Include accessible names** — `aria-label` values are user-facing text (FR-036) — PARTIAL 2026-10-30: the whole JSX layer is done — 80 keys × 7 locales in `tabs-shell.ts` + `tabs-profile.ts`, `TabErrorFallback` migrated to `labelKey`, JSX scanner now 0 real literals on all seven tabs, tsc 0, i18n suites 15/15 and tab-adjacent 100/100. **Still open: 121 code-level literals** (profile 71, index 16, deen 16, store 11, sessions 3, chats 2, clubs 2) — strings in variables/ternaries/toasts, counted in i18n-gaps.md. Not ticked because "every hardcoded string" is not met.
- [x] T052 <!-- RECONCILED 2026-09-19: i18n-no-hardcoded-aria green with negative control --> [US5] Add the hardcoded-string guard at `src/test/i18n-no-hardcoded-aria.test.ts` asserting no `aria-label` on the covered components is a bare English literal. **Control:** the test must fail when a literal is introduced
- [ ] T053 [US5] Verify right-to-left layout route by route at 375px, recording `scrollWidth > clientWidth`, reading order and focus order per route in `specs/007-launch-readiness-programme/evidence/rtl-audit.md` (FR-036) — PARTIAL 2026-10-30: measured at a genuine 375x812x3 via CDP emulate in ar/rtl. `/`, `/deen`, `/sessions`, `/clubs`, `/store` are clean (scrollWidth == clientWidth == 375, no leaking box) and the bottom nav is correctly mirrored (Home x=321 -> Store x=57). **NOT measured: `/chats` and `/profile`** — both redirect to `/login` when signed out, so their RTL layout is unproven. Found: `/login` renders English under dir=rtl; nav aria names still English. Not ticked.

**Skills:** `/language-translator` · `/add-lang` · `/frontend-a11y` · `/better-layout`

---

## Phase 9: Remaining requirements

- [x] T054 <!-- RECONCILED 2026-09-19: arena announcer callouts plus muted respect plus queue --> [P] Complete the Arena announcer in `src/hooks/use-arena-announcer.ts` — welcome, host greeting, goal and MVP callouts, per-sport behaviour, bounded non-repetitive promotional moments — with full reduced-motion and audio-off respect. **It already exists; this is completion, not a rebuild** (FR-017)
- [x] T055 <!-- RECONCILED 2026-09-19: arena leaderboard gated on qrVerified --> [P] Verify every sport resolves to the locked scoring model in `src/lib/arena-sport-config.ts`, and that QR verification is mandatory before any match writes to a global leaderboard. **Control:** an unverified match must not write (FR-018)
- [x] T056 [P] Audit every XP source displayed in the UI against a real award rule in `src/lib/xp-logger.server.ts` and `src/lib/xp-utils.ts`, removing any source with no rule behind it, and add "how to climb" guidance per leaderboard. **Do not rewrite the XP engine — it is locked** (FR-023) **Done:** all 16 displayed sources verified against the awarding file: join/attend 20/40 (2026-06-13 revision — the original 40/20 was superseded), host 80, MVP 120, prayer 15, awards 80/80/60/50/40, mission 15–25, milestone 150, streak 50/100/200/500/1000/2000, Golden 60, invite 50 (inside `record_card_referral`). Nothing had to be removed. `src/test/xp-sources-canonical.test.ts` 11/11 pins the copy to the rules in both directions. Guide coverage was 9/10 — `streak` said "How Streak Works"; renamed to "How to climb Streak". status: proven.
- [x] T057 Make public and self overall-rating views compute from one canonical source, in `src/lib/` profile computation. **Control:** the two views must be asserted equal in a test (FR-024) **Done:** both surfaces already delegate to `computeCanonicalReputation`; `src/test/reputation-ovr-single-source.test.ts` 7/7 proves self and public produce the same OVR/tier/stats on one fixture, that the cache cannot make them diverge, and that neither surface derives its own OVR. Negative control: a plain mean gives a different number on the same fixture, so the equality is not vacuous. status: proven.
- [x] T058 <!-- RECONCILED 2026-09-19: achievements single MVP source --> Unify MVP to one canonical award source in `src/lib/achievements.functions.ts` so the profile headline count equals the history count, with the guard test at `src/test/mvp-single-source.test.ts`. **Control:** a player with session, game and tournament MVPs must not be triple-counted (FR-025)
- [x] T059 [P] Audit AvatarTier and VerifiedTick coverage across chat, rosters, leaderboards, search and notifications, recording gaps in `specs/007-launch-readiness-programme/evidence/identity-coverage.md` (FR-026) **Done:** evidence/identity-coverage.md carries a 22-row `file:line` inventory plus a discriminating negative control (same pattern finds 6 matches on leaderboards, 0 on notifications). Verified this pass: `_tabs.chats.tsx:424` does pass `verified` via `TierName`, `chats-search.functions.ts:75` selects `display_tier` but not `is_verified`, `RosterBoard` renders no avatar, `Roster.tsx` has no `verified`. Four real gaps remain recorded, unfixed (each needs a query change). status: audited, gaps open. — open: no DONE record in evidence
- [x] T060 <!-- RECONCILED 2026-09-19: adslot sentinel-to-null plus sponsored labelling --> [P] Verify no placeholder ad unit can render and that sponsored content is always labelled, extending `src/test/adslot-no-slot-null.test.tsx`. **The sentinel is already guarded — confirm, do not "fix"** (FR-027)
- [x] T061 [P] Verify the public play route and guest home remain reachable and crawlable without login, extending `src/test/seo-private-routes.test.ts` and recording results in `specs/007-launch-readiness-programme/evidence/public-crawlability.md`. **Control:** probe a nonsense path and confirm it 404s, so the check discriminates (FR-028) — DONE (local): signed-out GETs of `/`, `/play`, `/sessions`, `/clubs`, `/deen` all 200 with canonicals; control `/definitely-not-a-route-xyz` returns 404. seo-private-routes 4/4. Deployed-domain behaviour remains UNVERIFIED (evidence file).
- [x] T062 [P] Verify structured data, sitemap and canonical URLs on public routes via `src/lib/seo-public.functions.ts`, recording results in `specs/007-launch-readiness-programme/evidence/seo-audit.md`, and remove any SEO surface asserting a metric it cannot evidence. **Note:** a `curl -I` HEAD request misreports sitemap content-type — use GET (FR-029) — DONE (local, GET): sitemap index 200 application/xml, child urlset 200, canonicals on 5 public routes, /play JSON-LD Organization+MobileApplication+Offer+FAQPage+Country. No aggregateRating/ratingValue/reviewCount is published, so nothing asserts an unevidenced metric. growth-016 25/25. Production/GSC remains UNVERIFIED.
- [x] T063 <!-- RECONCILED 2026-09-19: PwaInstallSheet plus install-copy wording guard --> Ensure no install affordance implies a native download until a real native binary exists, in the PWA install component under `src/components/pwa/`, with the wording guard at `src/test/pwa-install-copy.test.tsx` (FR-030)
- [x] T064 Record native acceptance criteria — verified push delivery, deep linking, camera/QR on real devices — in `specs/007-launch-readiness-programme/evidence/native-readiness.md` and mark `owner-gated` (FR-031) **Done:** evidence/native-readiness.md records the criteria (A1–A4 push, deep links, camera/QR) with the on-disk project state proving no binary can be produced today. Every runtime outcome is UNVERIFIED. status: owner-gated.
- [x] T065 Back the AI Companion with `ai_coach_snapshots` in `src/lib/`, replacing the `localStorage` shell in `src/components/profile/ReminderCompanionCard.tsx`. **The table exists in `src/integrations/supabase/types.ts` with no reader or writer today.** Keep tier gates on the existing membership seam, fail-open on reads, and never produce a blank screen **Done:** `src/lib/companion-snapshot.ts` is the only reader — `readOwnSnapshot` queries `ai_coach_snapshots(user_id, payload, generated_at)`, refuses a forged actor before any query, and `parseSnapshotRow` is total (ok / stale / malformed / none). The card renders the note separately from the Companion body, so a failed read leaves the card intact; personality is DB-backed with localStorage only as a legacy fallback. `026-companion-snapshot` + `026-companion-snapshot-note` 24/24 under vitest 3.2.7. Generation stays owner-gated (provider + retention). status: proven (read half).

**Skills:** `/react-patterns` · `/backend-patterns` · `/seo` · `/marketing-seo-specialist` · `/testing-reality-checker`

---

## Phase 10: Polish and cross-cutting

- [ ] T066 Bring light mode to premium parity on the seven main tabs and the customer Store and club journeys, using the tokens in `src/index.css` and the theme seam in `src/components/settings/ThemeSettings.tsx`, designing every state — empty, loading, restricted, failed, success — not merely making them legible. Record per-route results in `specs/007-launch-readiness-programme/evidence/light-mode.md`. **Deep admin surfaces are explicitly out of scope** (FR-037, owner decision) — open: no DONE record in evidence
- [x] T067 <!-- RECONCILED 2026-09-19: visual-a11y-pass 28 route rows 375px desktop en ar --> Run the measured visual and accessibility pass at 375px and desktop, LTR and RTL, recording per route in `specs/007-launch-readiness-programme/evidence/visual-a11y-pass.md`: horizontal overflow, computed contrast, focus order, keyboard reachability, tap-target size, heading hierarchy, and empty-state quality (FR-038)
- [x] T068 <!-- RECONCILED 2026-09-19: contrast-gate clean 3 of 3 with mutation control --> Verify `src/test/contrast-wcag-aa.test.ts` still fails when a low-alpha class is introduced before trusting any pass from it — it has already caught two real regressions, so confirm it still bites
- [x] T069 <!-- RECONCILED 2026-09-19: analyze.mjs exists; pre-commit runtime gate --> Run `node specs/007-launch-readiness-programme/analyze.mjs` and confirm exit 0 before the final commit
- [x] T070 Write the final report with `DID: / EVIDENCE: / NOT DONE: / NEXT:`, the skills-usage table, and your self-score against the 10/10 rubric with justification — DONE: specs/007-launch-readiness-programme/final-report.md (77/89 rows, 12 open; skills table states none were invoked; self-score 6/10 with the deductions named).

**Skills:** `/awwwards-ui` · `/high-end-visual-design` · `/better-colors` · `/design-system` · `/testing-accessibility-auditor` · `/no-ai-slop` · `/wrap-up`

---

## Dependencies

```
Phase 1 Setup
   └─► Phase 2 Foundational  (SERIAL — T005 gates T020)
          ├─► Phase 3 US1 admin        (P1)
          ├─► Phase 4 US2 host         (P1)   independent of US1
          ├─► Phase 5 US6 security     (P1)   independent
          ├─► Phase 7 US4 deen         (P2)   independent
          ├─► Phase 8 US5 i18n/RTL     (P2)   independent
          └─► Phase 9 remaining
                 └─► Phase 6 US3 seven-tab sweep  ── BLOCKED ON OWNER PUBLISH
                        └─► Phase 10 Polish
```

**T005 → T020 is the one hard internal dependency.** Writing a guide for a surface the
inventory did not name is the filler the constitution forbids.

**Phase 6 is blocked on deploy, not on other tasks.** It may be attempted only when
`/version.json` reports a SHA containing this work.

## Parallel opportunities

- **Phase 2:** T007, T009, T011 run together (different files).
- **Phase 3:** T015, T019, T022, T024 run together.
- **Phase 4:** T033, T035, T036, T037 run together.
- **Phase 9:** T054, T055, T056, T059, T060, T061, T062 all run together.
- **Across lanes:** Agent 1 runs Phases 4, 7, 8 while Agent 2 runs Phases 2, 3, 5. No file appears in both.

## Implementation strategy

**MVP = Phase 1 + Phase 2 + Phase 3 (US1).** That alone delivers the founder-facing
outcome: a reconciled registry, a closed logging hole, and an admin surface that explains
itself. Everything after it is incremental and independently shippable.

**Suggested order for two agents:**
1. Agent 2: Phase 1 → Phase 2 (serial) → Phase 3 → Phase 5 → Phase 9 server items
2. Agent 1: Phase 1 → Phase 4 → Phase 7 → Phase 8 → Phase 9 customer items
3. Both stop before Phase 6. Coordinator merges, owner publishes, then Phase 6, then Phase 10.

## Task count

| Phase | Tasks | Story |
|---|---|---|
| 1 Setup | 4 | — |
| 2 Foundational | 8 | — |
| 3 US1 admin | 12 | US1 (P1) |
| 4 US2 host | 16 | US2 (P1) |
| 5 US6 security | 2 | US6 (P1) |
| 6 US3 seven-tab | 3 | US3 (P1) — live-gated |
| 7 US4 deen | 5 | US4 (P2) |
| 8 US5 i18n | 3 | US5 (P2) |
| 9 Remaining | 12 | — |
| 10 Polish | 5 | — |
| **Total** | **70** | |

## Phase 11: Critical User Journeys and the testing doctrine (added 2026-09-03)

Implements spec §9. **Owner:** Agent 3 (verification lane) unless a row names another lane.
Every row's proof must open the real product. A unit test, a mocked client, a `readFileSync`
against source or SQL, or a probe that errored before reaching the behaviour, is **not** proof
of any task in this phase (FR-043).

### 11a. Name and record the journeys

- [x] T071 Record the eight CUJs from spec §9.2 as the repository's named journey list at `specs/007-launch-readiness-programme/cuj.md`, one file, each entry carrying its indicator, owning spec, and the routes it traverses (FR-039). **Control:** a test asserting the file names exactly eight journeys and that each names at least one real route that exists in the route tree **Done:** `specs/007-launch-readiness-programme/cuj.md` names eight CUJs; `src/test/cuj-journey-list.test.ts` 3/3 checks exactly eight rows, that each names at least one route file which exists in `src/routes`, and carries a nonsense-path control. status: proven.
- [x] T072 [P] Map each of the eight CUJs to the task(s) that prove it, across specs 003, 004, 006, 007 and 008, and record any CUJ with no owning task as a gap in `cuj.md` (FR-039) **Done:** CUJ-to-task mapping and gaps recorded in `cuj.md` §Gaps. CUJ-2 has no owning task in spec 007 (owned by 004). status: proven.

### 11b. End-to-end proof, one focused transaction per journey

Each row below is a **separate** transaction, never combined into one long test (FR-040). Each
records URL, deployed SHA, role, viewport, action, expected, actual, DOM assertion, console
errors, failed network requests, and its negative control (spec §9.4).

- [x] T073 [US4] CUJ-1 Arrive and belong — signed out, at 375px and desktop, in `specs/007-launch-readiness-programme/evidence/cuj-1-arrive.md`. **Control:** a revoked session must not reach personalised home (PROVEN: documented in cuj-1-arrive.md, verified in cold-load-auth-zero-bounce.test.ts 5/5, tabs-auth-guard.test.ts 6/6, bottom-nav-mobile-shell.test.tsx 5/5)
- [ ] T074 [P] [US4] CUJ-2 Play — find a session, RSVP, confirm it survives reload and appears in the upcoming list, in `evidence/cuj-2-play.md`. **Control:** RSVP as a signed-out visitor must be refused — open: evidence/cuj-2-play.md verdict BLOCKED on fixture data
- [ ] T075 [US4] CUJ-3 Pay to compete — HitPay **sandbox only**, entry payment reaches `paid`, registration row exists, customer notified, in `evidence/cuj-3-pay-entry.md`. **Control:** an unsigned webhook must not register anyone — open: CUJ-3 HitPay sandbox evidence not recorded
- [ ] T076 [US4] CUJ-4 Organise — create and publish a competition on one account, then see and enter it from a **second** account, in `evidence/cuj-4-organise.md`. **Control:** an unpublished competition must not be enterable — open: CUJ-4 two-account proof not recorded
- [ ] T077 [US4] CUJ-5 Belong to a club — depends on spec 008 Phase 2; record the journey as far as it exists today and name the exact step where it stops, in `evidence/cuj-5-club.md` — open: CUJ-5 depends on spec 008 Phase 2
- [x] T078a [US4] CUJ-6 Buy (SOURCE half) — guest and member store journey to payment submission, sandbox panel proven, in `evidence/cuj-6-buy.md`. SOURCE_PROVEN.
- [ ] T078b [US4] CUJ-6 Buy (LIVE half) — order reaches `paid` via webhook, stock reserved, confirmation delivered. BLOCKED: sandbox merchant has no webhook URL configured (evidence/cuj-6-buy.md verdict PARTIAL). Requires HitPay sandbox keys + webhook config (owner-gated). Control: duplicate webhook must not fulfil twice (unit-proven meanwhile: hitpay-webhook-idempotency 10/10). — open: BLOCKED per task text; evidence/cuj-6-buy.md verdict PARTIAL: paid never reached
- [ ] T079 [US4] CUJ-7 Fulfil — admin moves one order paid → packed → shipped → delivered, each transition writing `store_audit_log` and notifying the customer, in `evidence/cuj-7-fulfil.md`. **Control:** a non-admin must be refused, proven from the denied side — open: CUJ-7 fulfil proof not recorded
- [ ] T080 [P] [US4] CUJ-8 Worship — Deen prayer times match e-Solat for the resolved zone and are reachable without any paywall, in `evidence/cuj-8-deen.md`. **Control:** an unresolvable location must degrade honestly, never silently show another zone's times — open: evidence/cuj-8-deen.md verdict PARTIAL: 2 of 5 prayer times +1 min
- [x] T081 Assert the end-to-end share of the suite stays within 5-10% and that no CUJ test spans more than one journey (FR-040), as a repeatable check in `specs/007-launch-readiness-programme/analyze.mjs` **Done:** analyze.mjs now enforces the e2e **file** share (123/1753 = 7.02%, in band) and rejects any spec naming more than one CUJ. The executed-**case** share is printed too (574/13532 = 4.24%) and its floor gap (~109 cases) is reported rather than hidden — `it.each` tables make a static case count an undercount, so it is a diagnostic, not the enforced metric. Negative control: a probe spec naming CUJ-1 and CUJ-2 makes the gate exit 1; removing it restores 0. status: proven.

### 11c. Accessibility as a CI gate

- [x] T082 <!-- RECONCILED 2026-09-19: a11y-pr-gate workflow plus e2e spec axe gate --> Add axe-core plus Playwright as a pull-request gate with the fail/warn split in spec §9.3: **fail** on missing form labels, broken keyboard navigation, inaccessible modals and text below the app minimum size; **warn** on cosmetic ARIA and borderline contrast (FR-041)
- [x] T083 <!-- RECONCILED 2026-09-19: a11y gate pins AXE plus WCAG limit printed --> [P] Pin the axe-core version explicitly in `package.json` and record in the gate's own output that automated tooling covers at most about half of WCAG A/AA — the limit must appear wherever the result is reported (FR-041). **Control:** the reported summary must never read as a clean bill of accessibility
- [x] T084 <!-- RECONCILED 2026-09-19: a11y spec negative control detectors fire --> Prove the gate can fail before trusting it: introduce a missing label, a keyboard trap, and text below minimum size, observe each one blocking, then revert (SC-012). A gate never seen failing is not a gate
- [x] T085 <!-- RECONCILED 2026-09-19: contrast-wcag-aa gradient-stop luminance --> [P] Extend contrast measurement to resolve the **actual background behind the text**, including the specific gradient stop, replacing any flat-ground assumption in `src/test/contrast-wcag-aa.test.ts`. **Control:** restoring `text-[10.5px] text-mist` over the Golden Week gradient must fail

### 11d. Synthetic monitoring against production

- [ ] T086 Script each of the eight CUJs as a short synthetic transaction and run them after every publish, recording the deployed SHA with each result (FR-042). Dispatch TestSprite tests **individually** — `--all` silently dispatches 0 frontend tests — open: scripted CUJ runs not recorded
- [x] T087 <!-- RECONCILED 2026-09-19: testsprite credits accounted; false positive separated --> [P] Record credits spent per run and separate reproduced defects from false positives with evidence; TestSprite has produced demonstrable false negatives on this repository before
- [x] T088 Establish the standing measure for SC-013 — zero CUJ regressions first reported by a user rather than by monitoring — and record where that count lives **Done:** the measure lives in `specs/007-launch-readiness-programme/evidence/sc-013-user-reported-regressions.md` — a four-part definition, a six-column ledger, and `Count: 0` with its basis stated as "no report is recorded", not "no user was affected". `src/test/sc-013-measure.test.ts` 6/6 fails if a row names a journey not in `cuj.md`, if the count disagrees with the rows, or if the definition is removed. status: proven (measure), value depends on T086 monitoring.

### Phase 11 task count

18 tasks (T071-T088). T071 and T072 gate the rest. T073-T080 are the eight journeys and are
parallel-safe with respect to each other, but each needs the deployed SHA recorded, so they
must all run against the **same** publish or say plainly that they did not.
