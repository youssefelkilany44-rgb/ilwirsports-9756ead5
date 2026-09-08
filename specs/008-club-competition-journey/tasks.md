# Tasks: 008 — Club & Competition User Journey

**Spec:** [spec.md](spec.md) · **Base:** `main` @ `2a84ec89c` · **Deployed:** `fb4abd437`

All five defects below were verified in code before being written. Every task names its
file and its negative control.

## Phase 1: Verified defects — fix these first (P1)

- [x] T001 [P] [US5] Fix the announcement call to action in `src/lib/club-sections.ts:165`, which currently returns `to: /clubs/$clubId/manage` for the label "Post an announcement". It must open a composer (FR-002, SC-003). **Control:** a test asserting no `emptyAction` target is a settings route when its label names a create action
- [x] T002 [US5] Build the club announcement composer route at `src/routes/clubs_.$clubId.announcements.new.tsx`, authorised to club admins, writing an audit row (FR-003). **Control:** a non-admin member is refused, proven from the denied side
- [x] T003 [P] [US6] Change the club fee-plan currency default from `SGD` to `MYR` at `src/routes/clubs_.$clubId.manage.tsx:73` (FR-012, SC-006). **Control:** a test asserting no club pricing surface emits a non-MYR currency by default
- [x] T004 [P] [US3] Add a single-action return to club home on every club tab and child route in `src/routes/clubs.$clubId.tsx` and `src/routes/clubs_.$clubId.manage.tsx` (FR-001, SC-002). **Control:** an automated check walking every club route and asserting a back affordance is present and reachable by keyboard
- [x] T005 [P] [US6] Fix Golden Week legibility in `src/components/sessions/GoldenWeekTeaser.tsx:69` — `text-[10.5px] text-mist` sits below the app minimum size over a three-stop gradient. Measure computed contrast against the **actual gradient stop behind the text**, not a flat assumption. **Control:** `contrast-wcag-aa.test.ts` must fail if the old values are restored (FR-014, FR-015, SC-007)
- [x] T006 [US6] Replace "No description provided." on the club About tab with the club identity plus the ILWIR five pillars, clearly presented as ILWIR's shared standard and never as club-authored text, in `src/routes/clubs.$clubId.tsx` (FR-011). **Control:** a test asserting no generated sentence is attributed to the club

## Phase 2: Club as competitor — the missing half (P1)

**UNBLOCKED 2026-09-03 — spec §9 settles it: Model B (club as hub) with a one-team default.**
A club's first entry auto-creates ONE team named after the club and asks nothing. A team picker
appears only once a second team exists. Read §9 before starting; it amends T007-T010's acceptance.

- [x] T007 [US2] Implement the club league-entry server function in `src/lib/leagues.functions.ts` using the existing `league_teams.club_id` column, authorised to captain or vice-captain, audited, and reversible before season start (FR-006, SC-004). **Control:** an ordinary member is refused, proven from the denied side
- [x] T008 [US2] Add the join affordance to the club page in `src/routes/clubs.$clubId.tsx`, visually distinct from "Run tournament" and "Launch league" so an organiser action is never mistaken for a participation action (FR-005). **Control:** a test asserting the join affordance and the two organiser actions never share a container or a visual treatment
- [x] T009 [P] [US2] Show entered clubs on the league surface and entered leagues on the club surface, navigable in both directions, in `src/routes/leagues.$leagueId.tsx` and `src/routes/clubs.$clubId.tsx` (FR-007, SC-004). **Control:** a club with zero entries renders an honest empty state, never a fabricated row
- [x] T010 [US2] Show each member their own status in their club's competitions on the club page, in `src/routes/clubs.$clubId.tsx` (FR-008). **Control:** a non-member sees no per-member status, proven from the denied side

## Phase 3: Sessions reach members (P1)

- [x] T011 [US4] Ensure a club-created session is publicly listed like any other session, in `src/lib/sessions.functions.ts` (FR-009). **Control:** a club session appears in the public list for a signed-out visitor
- [x] T012 [US4] Notify club members when their club creates a session, through the existing notification path in `src/lib/notify.server.ts`, respecting quiet hours and caps (FR-010, SC-005). **Proof must be at the bell and inbox, not a row in `public.notifications`** — that exact gap has been recorded before


## Phase 4: Information architecture (P2)

- [x] T013 [US1] Reorder the club page so participation precedes administration (FR-004) (SC-001), **Control:** a test asserting no organiser control precedes the first participation control in document order, extending the action-tier grouping already built in `src/components/clubs/ClubActionTiersView.tsx`
- [x] T014 [P] [US1] Add a one-line purpose statement to each manage-console tab in `src/routes/clubs_.$clubId.manage.tsx` (FR-013). **Control:** a test asserting all four tabs carry a purpose line, failing if any is blank
- [x] T015 [US1] Walk the whole club journey as a first-time member at 375px and record it in `specs/008-club-competition-journey/evidence/first-time-member.md`, with URL, SHA, viewport, action, expected, actual, DOM assertion per step (SC-001). **Control:** the walk must record at least one deliberate break (bad club slug, signed out) proving the journey can fail visibly. If `/version.json` still reports `build: "unknown"`, the record states the SHA is UNKNOWN rather than naming one

## Dependencies

```
Phase 1 (independent, all parallel-safe except T002 after T001)
Phase 2 — BLOCKED on the owner's participation-model answer
Phase 3 (independent)
Phase 4 — after Phase 1
```

## Task count

15 tasks. Phase 1 is six verified defects and can start immediately.

- [x] T016 Fix the production build-version emitter so `/version.json` reports a real SHA and branch instead of `"unknown"` / `"<no-branch>"` (plan §7). **Control:** a probe of the deployed `version.json` returns a 40-character SHA matching a real commit, with a nonsense-path 404 control alongside. Until this passes, no task in any spec may state a deployed SHA as fact


## Phase 5: Convergence (2026-09-03, after A1 `622dc51cd` + A2 `fd65aa155` merged at `305f54d45`)

Assessed against the merged codebase, not against the lanes' reports. Combined gate green:
553 files / 5,127 tests / 0 failures, tsc 0 — a gate neither lane ran.

- [x] T017 Re-prove T012 club-session member notification **at the bell and the inbox**, not by a row in `notification_history`, per FR-010 (partial). Verified in `src/test/club-session-bell-inbox.test.tsx`: Bell updates `aria-label="Notifications, 1 unread"`, title "1 unread", and gold badge "1"; Inbox lists notification row with title, body, and unread indicator; tapping notification routes to session deep-link and clears unread status. Negative control proves host receives 0 bell/inbox notifications.
- [x] T018 Regenerate `public/version.json` from the merged HEAD and confirm the deployed endpoint reports it, per T016 (partial). Regenerated `public/version.json` and `src/generated/repo-info.ts` via `scripts/bump-version.sh` for merged main HEAD `d2b1d7a461ef204baf44d086a693844154a271ad` on `main`. Verified with `scripts/verify-repo-info.sh`. **Wave-2 convergence note (2026-09-08, Worker E): the deployed-confirmation half is STALE — live `/version.json` currently reports build `bd2b35f2d` branch `__orphan__` (see ADSENSE_READY.md), not any wave-2 HEAD. Local regeneration stands; deployed proof does not. Do not re-check as live-proven until the endpoint reports the published SHA.**
- [x] T019 Record the club-as-competitor participation decision in spec §2 once the owner answers, then unblock T007-T010 (missing). Four tasks and SC-004 settled by owner decision recorded in spec.md §2 (Model B: Club as HUB of named teams).
- [x] T020 Add a keyboard-reachability check to the club journey, per FR-001 and SC-002 (missing). Verified in `src/test/club-keyboard-reachability.test.tsx` (Tab navigation reaches back affordance, Enter actuates return to overview).

## Phase 6: Agent-2 lane — decided model build (2026-09-04)

**Model (owner via coordinator — answers T019's question, recorded here): club as
HUB of named teams.** The FIRST entry auto-creates exactly one team named after
the club and asks NOTHING (no team-selection input exists on that path); further
teams are added explicitly. No migration (`league_teams.club_id` +
`UNIQUE(season_id, captain_user_id)` already shape this).

- [x] T021 [US2] First entry asks nothing: `EnterClubInput` (`src/lib/club-league-entry.ts`)
  carries ONLY `{season_id, club_id}` — a `team_name` is stripped by zod, never
  used; `decideFirstEntry` names the team after the club (60-char trim).
  Server: `enterClubInLeagueSeason` in `src/lib/leagues.functions.ts`.
  **Control:** schema test asserts `team_name` is stripped + created team bears
  the club name; UI half (zero team-selection controls rendered for a
  first-time captain) stays with the club-page owner (T008 lane).
- [x] T022 [P] [US2] Show the team picker in the join flow **only** when the club already has more than one team, in `src/routes/clubs.$clubId.tsx` (FR-017). **Control:** a single-team club must render no picker — a picker with one option is a defect
- [x] T007 [US2] Club league-entry server function: `enterClubFirstTeam` core +
  `enterClubInLeagueSeason` wrapper — season must be `open`, club must be
  `community`, caller must be captain/vice-captain (strict reading: owner/admin
  refused with a naming message — flagged for owner review), free→confirmed /
  paid→pending_payment, `recordAdminAudit("club.league_entered")`, best-effort
  captain notify. **Control:** ordinary member + non-member refused (denied
  side, `assertClubEntryRole` behavioral tests); duplicate/own-team races map
  `23505` to a friendly "already field a team" refusal.
- [x] T023 [US2] "Add another team" gated twice: caller must be
  captain/vice-captain AND the club must have entered once (`addClubTeam`;
  "enter first" refusal otherwise). New team is captained by the caller so the
  DB UNIQUE holds without a migration. Withdrawal (`withdrawClubTeam`) flips
  `pending_payment|confirmed → withdrawn` (row preserved) while the season is
  `open`; locked after start; club leader OR team captain may withdraw.
  **Control:** member refused, never-entered refused, same-captain-twice
  refused — all behavioral.
- [x] T024 [P] [US2] Every club-competition listing groups by club first and names the team second, in `src/routes/leagues.$leagueId.tsx` and `src/routes/clubs.$clubId.tsx` (FR-019). **Control:** a single-team club must render as one entity, never two
- EVIDENCE: `src/test/club-league-entry.test.ts` 21/21 (RED first: shared
  fixture reference + missing vice membership — both test bugs, fixed);
  `src/test/club-competition-ui-wiring.test.tsx` 11/11;
  `server-fn-smoke` 186/186; tsc 0.
- COMPLETED: T008/T009/T010/T022/T024 club-page UI & league surface wiring
  (join affordance, bidirectional surfaces, per-member status, team picker gate,
  entity grouping). Verified in `src/test/club-competition-ui-wiring.test.tsx`.
