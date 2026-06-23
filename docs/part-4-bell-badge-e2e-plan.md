# Part 4 Plan — Bell-Badge E2E (`club_competition_published`)

Verification slice. Lives entirely on the Part 4 side of
`docs/slice-scope-checklist.md`. **No JSX / Tailwind / component edits.**

## Goal

Prove end-to-end that publishing a league or tournament tied to a club
increments the `club_competition_published` bell-badge counter for every
member of that club, in real-time and after refresh.

## Sub-slices (one PR each)

### 4a — Fixture server functions (backend-only)
- New file: `src/lib/e2e-fixtures.functions.ts`
  - `e2eCreateClub({ ownerEmail })` → returns `{ clubId, ownerId }`
  - `e2eAddClubMember({ clubId, memberEmail })` → returns `{ userId }`
  - `e2eCreateLeague({ clubId, name })` → returns `{ leagueId }`
  - `e2eCreateTournament({ clubId, name })` → returns `{ tournamentId }`
  - `e2ePublishLeague({ leagueId })`, `e2ePublishTournament({ tournamentId })`
  - `e2eReadBellCounts({ userId })` → `{ club_competition_published: number, … }`
- Gate: `requireSupabaseAuth` + `has_role(_, 'admin')` check. Refuse unless
  `process.env.E2E_FIXTURES_ENABLED === '1'` (set in CI only).
- No client imports of these functions.

### 4b — Seed migration for stable E2E identities
- Migration creates two profiles via `auth.admin` is NOT allowed in
  migrations — instead, add `e2eEnsureUser({ email, password })` server fn
  using `supabaseAdmin.auth.admin.createUser` (idempotent).
- Stable test emails:
  - `e2e-club-owner@ilwir.test`
  - `e2e-club-member@ilwir.test`
- Passwords pulled from `E2E_FIXTURE_PASSWORD` secret (existing pattern).

### 4c — Playwright spec
- File: `e2e/club-competition-published-bell-badge.spec.ts`
- Steps:
  1. Sign in as member, snapshot bell count (`baseline`).
  2. Via fixtures API, owner creates league under member's club, publishes.
  3. Member: reload `/notifications`, assert bell count === `baseline + 1`
     and the latest notification row reads "New league in <club>".
  4. Repeat for tournament publish → `baseline + 2`.
  5. Realtime path: keep member tab open during the second publish and
     assert the badge increments without reload (5 s timeout).
- Tear-down: fixture fn `e2eResetClub({ clubId })` deletes the test club
  cascade (league, tournament, notifications, memberships).

### 4d — CI workflow
- File: `.github/workflows/bell-badge-e2e.yml`
- Triggers on PRs touching:
  - `src/lib/e2e-fixtures.functions.ts`
  - `src/lib/notifications*.ts`, `src/lib/leagues*.ts`, `src/lib/tournaments*.ts`
  - `supabase/migrations/**` matching `*notification*`, `*club*`,
    `*league*`, `*tournament*`
  - `e2e/club-competition-published-bell-badge.spec.ts`
- Steps: `bun install` → `bunx playwright install chromium` →
  `bunx playwright test e2e/club-competition-published-bell-badge.spec.ts`.
- Required env in CI: `E2E_FIXTURES_ENABLED=1`, `E2E_FIXTURE_PASSWORD`,
  `PLAYWRIGHT_BASE_URL` (preview URL of the PR).

## Risks & mitigations

| Risk | Mitigation |
|---|---|
| Fixture endpoints accidentally callable in prod | `E2E_FIXTURES_ENABLED` env gate + admin role check + 403 fallthrough |
| Bell-badge realtime flake | Spec has reload fallback assertion; realtime branch wrapped in `test.step` with soft expect |
| Cross-PR data collision | `e2eResetClub` runs in `afterEach`; club name suffixed with `Date.now()` |
| Trigger volume on broad CI paths | Workflow uses concurrency group `bell-badge-${{ github.ref }}` with `cancel-in-progress: true` |

## Rollback

Each sub-slice is a single PR; revert that PR. No schema changes outside
the seed-user helper (idempotent — leaving the two test users in place is
harmless).

## Out of scope (defer to later parts)

- Push-notification delivery proof (FCM)
- Email digest counts
- Cross-club fan-out perf benchmarks
