# Quickstart: Validating the Club Page Rebuild

Phase 1. How to prove this feature works. Principle IV is the reason this file exists: mocked
tests pass while a real `.select()` omits a field a component reads, so green tests are
necessary and not sufficient.

## Prerequisites

- Repo root `_codex_work/workspace-move-recovery`
- `.env` with Supabase credentials (see `.secrets_vault`, never inline)
- A community club you own, **and** a second one whose `club_members` row for you is absent —
  that second club is the FR-001 case and the one the published build gets wrong

## Automated

```bash
npm run test -- --project unit      # or: npx vitest run --project unit
npx tsc --noEmit
```

Tests this feature adds or extends, by phase:

| Phase | File | Proves |
|---|---|---|
| 1 | `src/test/club-authority.test.ts` | owner via `owner_id` with no membership row; community-only gating; directory seed owner never promoted; `indeterminate` on a failed read |
| 1 | `src/test/club-roster.test.ts` | visitor gets count + captain/vice-captain; member gets the full list; reduced view is not a failure state |
| 2 | `src/test/club-unshipped-migration-reads.test.ts` *(extend)* | `42501` surfaces as `failed` and is **not** swallowed; `42703` on `league_teams.club_id` degrades to `unshipped` |
| 2 | `src/test/club-sections.test.ts` | `empty` ≠ `unavailable`; one failed section leaves the others `ready` |
| 3 | existing club suite | `clubs-authorization`, `club-role-management`, `club-recruiting-gate`, `clubid-safeguard`, `profiles-column-grants` all still green |

## Live evidence — required before calling any of this done

Run against a real database, not fixtures. Each row maps to a success criterion.

| # | Do this | Expect | Proves |
|---|---|---|---|
| 1 | Open the club you own **without** a `club_members` row | `Enter club room` + `Manage club`. Never `Join free` | SC-001, FR-001 |
| 2 | Open a directory hub while signed in as its seeded `owner_id` | No owner control, no dashboard, no price in any tab including About | FR-002, FR-022, SC-007 |
| 3 | Open a community club signed out | Identity, next session, competitions, rankings, announcements, social links; roster shows a count plus captain/vice-captain, no member list | SC-013 |
| 4 | Join that club, stay on the page | Full roster appears; no other section changes | SC-014 |
| 5 | Open a brand-new empty club as its owner | Every section visible, each naming what to create; no blank space | SC-003, SC-004 |
| 6 | Click every action on that empty club | Each lands on a real page | SC-008, FR-017 |
| 7 | Revoke read on one table for `authenticated`, reload | That section says "couldn't load" with a retry; every other section still renders | SC-005, SC-006 |
| 8 | Before applying the Phase 4 migration, open a club with teams | Teams group reads "not available yet" — **not** an empty list | §2.1, R1 |
| 9 | After the migration, same club | Teams appear, each showing its league and season, including teams in leagues the club does not run | SC-011 |
| 10 | Open a club whose logo is null | Header collapses; no reserved empty banner | SC-009 |

Step 7 is the one most likely to be skipped and the one that catches the defect this feature
exists to fix. A revoked grant must look different from an empty club.

## Reporting the result

Per Principle I, state the two states separately and never merge them:

- **In `main`** — the commit, and which of steps 1–10 were verified against it
- **Live for customers** — only after the owner republishes, and for Teams only after the owner
  applies the migration

Anything unproven is prefixed `UNVERIFIED —`. Anything skipped goes under `NOT DONE:`.

## Owner-gated steps

Not the implementer's to run (Principle VI):

1. Applying the `league_teams.club_id` migration and backfill to production
2. Republishing the app so any of this reaches customers
