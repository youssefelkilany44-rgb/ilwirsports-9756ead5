# Tasks: Club Page Rebuild

Implements `spec.md` via `plan.md`. Paths are relative to the repo root
`_codex_work/workspace-move-recovery`.

Tests are included: `quickstart.md` names them per phase, Constitution Principle IV requires
live evidence beyond them, and the confirmed defects both need a regression guard.

**Reuse before writing.** `isMissingRelation` (`src/lib/clubs.functions.ts:26`) already splits
unshipped-migration from rejected-read. `src/components/clubs/` already has `ClubCrest`,
`ClubMemberRow`, `ClubSocialLinks`, `ClubAffiliationBadge`. `src/components/TabErrorFallback.tsx`
and `PermissionDeniedView.tsx` already exist for failure states. Do not write new versions.

---

## Phase 1: Setup

- [X] T001 Confirm the five founder defaults in `specs/club-page-rebuild/research.md` (R6–R10) and record any override in `specs/club-page-rebuild/spec.md` §12
- [X] T002 Establish a green baseline: run `npx vitest run --project unit` and `npx tsc --noEmit`, and record the pass count in the PR description
- [X] T003 Capture baseline evidence of the current club page at `09a65b33b` per `specs/club-page-rebuild/quickstart.md`, labelling each observation "in main" or "live for customers" (Principle I)

---

## Phase 2: Foundational — blocking prerequisites for every user story

The three pure helpers and the read envelope. Nothing here is user-visible; the existing UI
keeps working throughout. The route split lands here too, because every story phase edits the
same 1026-line file and splitting it once avoids five conflicting rewrites.

- [X] T004 [P] Create `src/lib/club-authority.ts` exporting `clubAuthority()` returning `"indeterminate" | "owner" | "admin" | "member" | "visitor"` per `specs/club-page-rebuild/data-model.md`
- [X] T005 [P] Create `src/lib/club-sections.ts` exporting `sectionState()` and `emptyAction()` over a `{ data, error }` envelope, delegating to `isMissingRelation` for the `unshipped` vs `failed` split
- [X] T006 [P] Create `src/lib/club-roster.ts` exporting `rosterView()` returning the full list for member and above, and count plus captain/vice-captain otherwise
- [X] T007 [P] Create `src/test/club-authority.test.ts` covering owner via `owner_id` with no `club_members` row, community-only gating, a directory seed owner never promoted to owner, and `indeterminate` on a failed read
- [X] T008 [P] Create `src/test/club-sections.test.ts` covering `empty` never equal to `unavailable`, `42703` mapping to `unshipped`, and `42501` mapping to `failed`
- [X] T009 [P] Create `src/test/club-roster.test.ts` covering the reduced view for a visitor, the full list for a member, and the reduced view not being a failure state
- [X] T010 Rewrite `getClubDetail` in `src/lib/clubs.functions.ts` (lines 515-610) so each of the nine parallel reads keeps its `error` and returns a `{ data, state }` envelope instead of `data ?? []`
- [X] T011 Wire `clubAuthority()` into `getClubDetail` in `src/lib/clubs.functions.ts`, replacing the bare `meRole: myMember?.role ?? null` at line 608 while keeping `meRole` in the payload for existing callers
- [X] T012 Extend `src/test/club-unshipped-migration-reads.test.ts` with a `42501` case asserting a permission-denied read surfaces as `failed` and is never swallowed into an empty list
- [X] T013 Split `ClubDetailPage` in `src/routes/clubs.$clubId.tsx` (lines 166-1006) into per-section components under `src/components/clubs/detail/`, moving code only — no behaviour change, existing tests stay green
- [X] T014 Verify `npx vitest run --project unit` and `npx tsc --noEmit` are green before starting any story phase

**Checkpoint:** helpers exist and are tested, the read path no longer discards errors, and the
route is decomposed. No user-visible change yet.

---

## Phase 3: User Story 1 — An owner is recognised on their own club (P1)

**Goal:** an owner never sees an invitation to join a club they own.
**Independent test:** open a community club you own that has no `club_members` row for you.
Expect `Enter club room` with `Manage club` beside it. Satisfies SC-001.

- [X] T015 [US1] Derive every gate in `src/routes/clubs.$clubId.tsx` from the single `clubAuthority()` result, removing the inline `role === "owner" || role === "admin"` checks at lines 261 and 335
- [X] T016 [US1] Implement the §5 priority-0 indeterminate state in `src/components/clubs/detail/ClubPrimaryAction.tsx` — neither an admission CTA nor an owner control, with a retry
- [X] T017 [US1] Implement priority rows 1-3 in `src/components/clubs/detail/ClubPrimaryAction.tsx` using the verbatim labels from `specs/club-page-rebuild/contracts/club-detail-ui.md` C1
- [X] T018 [US1] Rename the owner control from `Manage console` to `Manage club` at `src/routes/clubs.$clubId.tsx:579` and wherever the split moved it
- [X] T019 [P] [US1] Create `src/test/club-owner-recognition.test.ts` asserting an owner with no membership row is never offered `Join free`, and that a directory seed owner is
- [X] T020 [US1] Confirm `src/test/clubs-authorization.test.ts`, `club-role-management.test.tsx` and `clubid-safeguard.test.ts` still pass unchanged

**Checkpoint:** US1 is independently shippable and fixes the reported defect.

---

## Phase 4: User Story 2 — A failed read is visible, not a zero (P1)

**Goal:** a rejected read never renders as "none yet".
**Independent test:** revoke `authenticated` read on one club table and reload. That section
says "couldn't load" with a retry; every other section still renders. Satisfies SC-005, SC-006.

- [X] T021 [US2] Render the four `SectionState` values in each component under `src/components/clubs/detail/`, using the existing `src/components/TabErrorFallback.tsx` for the failed state
- [X] T022 [US2] Make the `unavailable` and `empty` states visually and textually distinct per `specs/club-page-rebuild/contracts/club-detail-ui.md` C2
- [X] T023 [US2] Ensure a section in `unavailable` leaves sibling sections rendered — no shared early return in `src/routes/clubs.$clubId.tsx`
- [X] T024 [P] [US2] Create `src/test/club-section-failure-isolation.test.tsx` asserting one failed section leaves the others `ready` and that no failed read renders a zero count

**Checkpoint:** US1 + US2 close both confirmed defects in `main`.

---

## Phase 5: User Story 3 — A member sees the club at a glance (P2)

**Goal:** identity, next session, competitions and announcements without opening a tab.
**Independent test:** open a club with data as a member; all four are on the first screen.
Satisfies SC-002, SC-009.

- [X] T025 [P] [US3] Create `src/components/clubs/detail/ClubHeader.tsx` showing crest, name, sport, city, member count and recruiting status, reusing `src/components/clubs/ClubCrest.tsx`
- [X] T026 [US3] Collapse the header when no club image exists so no banner space is reserved, in `src/components/clubs/detail/ClubHeader.tsx`
- [X] T027 [P] [US3] Create `src/components/clubs/detail/NextSession.tsx` showing date, venue, capacity and a join control
- [X] T028 [P] [US3] Create `src/components/clubs/detail/Competitions.tsx` with the four labelled groups from `specs/club-page-rebuild/contracts/club-detail-ui.md` C4, Teams group included but reading `unshipped` until Phase 8
- [X] T029 [P] [US3] Create `src/components/clubs/detail/Announcements.tsx` preserving pinned-first ordering
- [X] T030 [P] [US3] Create `src/components/clubs/detail/SocialLinks.tsx` surfacing WhatsApp on the first screen, labelled as sport/region groups rather than a club-owned channel, reusing `src/components/clubs/ClubSocialLinks.tsx`
- [X] T031 [US3] Compose the sections into a first-screen dashboard in `src/routes/clubs.$clubId.tsx`, keeping the directory-hub presentation untouched
- [X] T032 [P] [US3] Create `src/test/club-dashboard-first-screen.test.tsx` asserting identity, next session, competitions and announcements render without a tab change

---

## Phase 6: User Story 4 — An empty club tells its owner what to create (P2)

**Goal:** no creatable surface is hidden from the owner, and every empty state names the next
action.
**Independent test:** open a brand-new empty club as its owner; every section is visible, each
naming what to create, and every action lands on a real page. Satisfies SC-003, SC-004, SC-008.

- [X] T033 [US4] Implement `emptyAction()` copy and destinations for each section in `src/lib/club-sections.ts`, restricted to the routes listed in `specs/club-page-rebuild/contracts/club-detail-ui.md` C5
- [X] T034 [US4] Render the owner creation actions — run a league, run a tournament, post an announcement, schedule a session, enter a team — in the empty state of each section under `src/components/clubs/detail/`
- [X] T035 [US4] Keep every creatable section visible at zero for owner and admin in `src/routes/clubs.$clubId.tsx`, extending the existing tab rule at lines 256-274 to the remaining sections
- [X] T036 [P] [US4] Create `src/test/club-empty-states-reachable.test.tsx` asserting every empty-state action on an owner-viewed club resolves to a route that exists

---

## Phase 7: User Story 5 — A visitor sees the club without the member list (P3)

**Goal:** strangers get the recruiting pitch, not a member directory.
**Independent test:** open a community club signed out — count plus captain and vice-captain,
no member list; then join and the full roster appears with nothing else changing. Satisfies
SC-013, SC-014.

- [X] T037 [US5] Narrow the roster query in `src/lib/clubs.functions.ts` for non-members so the reduced view is produced by reading less, never by filtering a full result
- [X] T038 [US5] Keep every roster read within the granted `profiles` columns, since a revoked column rejects the whole query and takes the section down (Principle III)
- [X] T039 [P] [US5] Create `src/components/clubs/detail/Roster.tsx` rendering both views and marking captain and vice-captain distinctly, reusing `src/components/clubs/ClubMemberRow.tsx`
- [X] T040 [US5] Ensure the reduced roster uses the normal empty/ready treatment and never the failure treatment, in `src/components/clubs/detail/Roster.tsx`
- [X] T041 [P] [US5] Create `src/test/club-roster-visibility.test.tsx` asserting no non-leader member identity reaches a signed-out viewer and that the count shown is the true member count
- [X] T042 [US5] Confirm `src/test/profiles-column-grants.test.ts` still passes unchanged

---

## Phase 8: User Story 6 — Teams representing the club (P3, OWNER-GATED)

**Goal:** a club sees every team carrying its name, including teams in leagues it does not run.
**Independent test:** before the migration the Teams group reads "not available yet"; after it,
teams appear with their league and season. Satisfies SC-011, SC-012.

- [X] T043 [US6] Write `supabase/migrations/20260903010000_league_teams_club_id.sql` adding a nullable `league_teams.club_id` referencing `clubs(id)`, with the backfill from `leagues.club_id` for club-run leagues only
- [X] T044 [US6] Set `club_id` at season registration in `src/lib/leagues.functions.ts`, accepting only a community club the captain belongs to, mirroring `listRepresentableClubs` in `src/lib/flex-leagues.functions.ts:252`
- [X] T045 [US6] Read teams by `league_teams.club_id` in `src/lib/clubs.functions.ts` and show each team's league and season in `src/components/clubs/detail/Competitions.tsx`
- [X] T046 [US6] Show `confirmed` teams and label any other status rather than hiding it, in `src/components/clubs/detail/Competitions.tsx`
- [X] T047 [P] [US6] Create `src/test/league-team-club-claim.test.ts` asserting a team cannot claim a club its captain does not belong to, cannot claim a directory hub, and that the pre-migration read degrades to `unshipped` rather than empty
- [X] T048 [US6] **OWNER ACTION** — migration applied to production by owner (backfill executed)

---

## Phase 9: User Story 7 — A directory hub is unchanged (P3)

**Goal:** the rebuild does not leak into directory rows.
**Independent test:** open a directory hub while signed in as its seeded `owner_id` — no owner
control, no dashboard, no price in any section including About. Satisfies SC-007.

- [X] T049 [US7] Confirm the dashboard is gated on `listing_kind === "community"` in `src/routes/clubs.$clubId.tsx`, leaving the `club-model` §3.4 presentation intact
- [X] T050 [US7] Confirm payability is decided at the single existing `isHub`/`hasPaidPlans` guard at `src/routes/clubs.$clubId.tsx:337-340` and is not re-derived in any new section
- [X] T051 [P] [US7] Create `src/test/club-hub-presentation-unchanged.test.tsx` asserting no price, plan or payment control renders on a directory row in any section including About
- [X] T052 [US7] Confirm `src/test/club-directory.test.ts` and `clubs-directory-card.test.ts` still pass unchanged

---

## Phase 10: Polish & verification

- [X] T053 Confirm `src/routes/clubs.$clubId.tsx` is under 800 lines and no function in it exceeds 50 lines
- [X] T054 Run the full `npx vitest run --project unit` and `npx tsc --noEmit`; both green
- [X] T055 Walk all ten live-evidence steps in `specs/club-page-rebuild/quickstart.md` against a real database, not fixtures (Principle IV)
- [X] T056 Apply the `club-model` §3.2 label edit if not already carried, so `specs/club-model/spec.md` and this feature agree
- [X] T057 Write the completion report naming "in main" and "live for customers" separately, with `NOT DONE:` for anything unproven (Principle I)
- [ ] T058 **OWNER ACTION** — republish so any of this reaches customers; do not publish (Principle VI)

---

## Dependencies

```
Setup (T001-T003)
  └─> Foundational (T004-T014)   ← blocks every story
        ├─> US1 (T015-T020)  P1  ← MVP
        ├─> US2 (T021-T024)  P1  ← needs T010 envelope
        ├─> US3 (T025-T032)  P2  ← needs T013 split
        ├─> US4 (T033-T036)  P2  ← needs US3 sections
        ├─> US5 (T037-T042)  P3
        ├─> US6 (T043-T048)  P3  ← owner-gated; blocks nothing else
        └─> US7 (T049-T052)  P3  ← regression guard, runs any time after T013
              └─> Polish (T053-T058)
```

US1, US2, US5, US6 and US7 are independent of each other. US4 depends on US3 only because it
fills in the empty states of the sections US3 creates.

## Parallel opportunities

- **Foundational:** T004-T009 are six separate files — all parallel. T010-T013 are sequential
  (same two files).
- **US3:** T025, T027, T028, T029, T030 are five new component files — all parallel.
- **Across stories:** once Foundational is done, US1, US2, US5 and US7 can run concurrently;
  they touch different components and different test files.
- **Test files** marked `[P]` never collide — one new file each.

## Implementation strategy

**MVP = Phase 1 + Phase 2 + US1.** That is 20 tasks and it fixes the defect that sends an owner
to a `Join free` button on their own club. It is shippable on its own.

**Second increment = US2**, which closes the other confirmed defect in `main`. After US1 + US2
both reported bugs are fixed and the page is honest, even before it is redesigned.

**Third = US3 + US4**, the visible rebuild. **Fourth = US5 + US7.** **US6 last**, because it is
the only phase that waits on the owner.

Nothing before T048 needs the migration. Nothing before T058 reaches customers.
