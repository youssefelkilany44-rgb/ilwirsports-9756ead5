# Plan: Club Page Rebuild

Implements `spec.md`. Ordered so each phase is independently shippable and testable. The two
confirmed defects land first, behind pure helpers, because they are the ones costing users
today. The migration is isolated in its own owner-gated phase and blocks one section only.

## Architecture

**Three pure helpers plus one read rewrite. No new framework, no new route.**

```
club-authority.ts (NEW, pure, no I/O)
  clubAuthority({ club, meRole, membershipRead }): Authority
    - "indeterminate" if the club or membership read failed        // FR-003, §5 priority 0
    - "owner" if club.listing_kind === "community"
             && club.owner_id === viewerId                          // FR-001, FR-002
    - else derived from meRole ("admin" | "member" | null)          // enrichment only
    - a directory row NEVER yields owner from seed owner_id         // club-model §1.1

club-sections.ts (NEW, pure, no I/O)
  sectionState(result): "ready" | "empty" | "unavailable" | "loading"
    - one three-way state per section, from a captured { data, error }
    - empty and unavailable are different states                    // FR-019, FR-021
  emptyAction(section, authority): { label, to } | null             // FR-015, FR-016

club-roster.ts (NEW, pure, no I/O)
  rosterView({ members, count, authority }): RosterView
    - authority >= member  -> full list
    - otherwise            -> count + captain/vice-captain only     // FR-011a
```

The read path stops discarding errors and returns a per-section envelope instead of a bare
array. **`isMissingRelation` already exists** (`clubs.functions.ts:26`, tested by
`club-unshipped-migration-reads.test.ts`) and already draws the exact line this feature needs:
`42P01`/`42703` = a migration has not been applied → degrade; `42501` = permission denied →
do not swallow. The read layer reuses it rather than inventing a second error taxonomy.

```
getClubDetail  (REWRITE of clubs.functions.ts:515-610)
  every one of the nine parallel reads keeps its error         // FR-018
  returns { data, state } per section, not `data ?? []`        // FR-019, FR-020
  isMissingRelation(error) -> "unavailable (not yet shipped)"
  any other error          -> "unavailable (failed)"
  club read + membership read failure -> authority indeterminate
```

## The file is the other half of the problem

`src/routes/clubs.$clubId.tsx` is **1026 lines**, of which `ClubDetailPage()` is a single
**840-line function** (166–1006). The spec adds a dashboard, a Teams group, three roster
states and a per-section failure state to it. Adding that to one 840-line function is how the
current screen got confusing in the first place, and it breaks the house limits (files <800,
functions <50).

Decomposition is therefore part of the work, not a follow-up: one component per section
(`ClubHeader`, `NextSession`, `Competitions`, `Roster`, `Announcements`, `SocialLinks`,
`Rankings`), each taking a section envelope and rendering its own ready/empty/unavailable
state. That is what makes FR-020 — one failed section not blanking the others — structural
rather than something each section has to remember.

## Data: `league_teams.club_id`

One migration (spec §2.1). Add the column, backfill from `leagues.club_id` where the league is
club-run, leave the rest unclaimed (FR-010c), and set it at registration from the captain's
club membership (FR-010b), mirroring `flex_players.club_id` exactly.

**Everything else ships without it.** Before the migration is applied the Teams group reads a
column the live database does not have, `isMissingRelation` returns true, and the group renders
"not available yet" — never an empty list that implies the club fields no teams. This is the
same window `club-unshipped-migration-reads.test.ts` was written for.

## Phases

- **Phase 1 — authority + roster helpers (pure, no I/O, no migration; SAFE now).**
  `src/lib/club-authority.ts`, `src/lib/club-roster.ts` and their tests. Covers: owner via
  `owner_id`, community-only gating, indeterminate on failed read, directory seed owner never
  promoted, roster reduction for non-members. Unused until Phase 3 — zero user-visible risk.
- **Phase 2 — read path keeps its errors (fixes the silent zero).**
  Rewrite `getClubDetail` to capture every error and return per-section envelopes; add
  `src/lib/club-sections.ts`. Reuse `isMissingRelation`. Extend
  `club-unshipped-migration-reads.test.ts` with a `42501` case asserting an RLS rejection
  surfaces rather than degrading. Ships behind the existing UI, which reads `.data` as before.
- **Phase 3 — decompose the route and wire the dashboard (the visible change).**
  Split `ClubDetailPage` into per-section components; wire Phase 1–2 helpers; compact header
  (FR-005–007); first-screen dashboard (FR-008–013); empty states that name the next action
  and link to a route verified in FR-017. Rename `Manage console` → `Manage club`
  (`clubs.$clubId.tsx:579`). Live-render verified per Principle IV.
- **Phase 4 — migration (OWNER-GATED, Principle VI).**
  `league_teams.club_id` + backfill + the registration write. Teams group goes from
  "not available yet" to live. The owner applies it; the implementer does not.
- **Phase 5 — verify.** `vitest run --project unit` + `tsc --noEmit`, then live evidence:
  an owner with no `club_members` row seeing `Enter club room` and `Manage club`; a signed-out
  viewer seeing counts but no member list; a deliberately rejected read showing "couldn't load"
  beside sections that still render.

## Risks / mitigations

- **Rewriting an 840-line function in one pass.** Phases 1–2 are additive and unused; Phase 3
  moves code without changing behaviour first, then adds sections. Existing club tests
  (`clubs-authorization`, `club-role-management`, `club-recruiting-gate`, `clubid-safeguard`)
  are the regression net and must stay green throughout.
- **Widening a read to a revoked `profiles` column** would reject the whole roster query and
  take the section down (Principle III). FR-011b forbids fetch-then-hide, so the reduced roster
  must select *less*, not filter in the client. `profiles-column-grants.test.ts` guards this.
- **Over-reporting failure.** If every degraded read rendered "couldn't load", a brand-new club
  would look broken. `isMissingRelation` keeps unshipped-migration and genuine-rejection apart,
  and FR-011c keeps the reduced roster out of the failure treatment entirely.
- **Green tests, wrong shape.** Principle IV: the envelope change alters what components read,
  and mocked tests will not catch a projection that omits a field. Phase 5 requires a live
  render before any of this is called done.
- **The published build lags `main`** (Principle I). Two of the reported symptoms are already
  fixed in `09a65b33b`. Verification must state "in main" vs "live for customers" separately.

## Rollout

Phases 1–3 are autonomously buildable and contain no owner-gated action. Phase 4 is the
owner's: the migration, then a republish. Nothing in Phases 1–3 depends on Phase 4 landing —
the Teams group simply says so until it does.

## Decisions needed from the founder

Spec §12 left five details undecided with a default each. Planning confirms the defaults below
unless the founder says otherwise; none blocks Phase 1–2.

1. **Private clubs** (`is_public = false`) — default: no restriction beyond RLS.
2. **Team statuses shown** — default: show `confirmed`, label anything else with its status.
3. **Team club-claim mutability** — default: set at registration, immutable for that season; a
   club may field more than one team.
4. **List lengths** — default: mirror the limits the existing reads already use (20 rows, 10
   sessions).
5. **Loading state** — default: per-section, matching the per-section failure handling.
