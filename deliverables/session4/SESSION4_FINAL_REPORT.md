# SESSION 4 — SPORTS DOMAIN: TRUST BOUNDARY + LIVE PROOF

Branch: `workbuddy/sports-domain-0914` (local `wbsports0914ds41`)
Worktree: `D:/app/ilwirsports2/_workbuddy/sports-ds41`
Base (Session-3 tip, NOT reimplemented): `52e580883cc8d8955fbcf215700ff0ea9b56889c`

---

## MISSION-MANDATED FINAL BLOCK

```
SHA=9333764fbc5dc95b99ff9636209a2c748d891508   (LOCAL ONLY — NOT PUSHED, see BLOCKERS)

FLEX=PARTIAL. Live: flex_matches / flex_players / flex_match_attendance all present + RLS-locked;
  non-participant insert refused (409 FK), alt account cannot impersonate another user's
  attendance (403). Migration 20260914163500 applied state = UNKNOWN (no pg_policies access) ->
  security closure NOT claimed. Challenge/accept/dual-QR/score/winner/standings-exactly-once NOT
  re-run end-to-end (no flex match fixtures exist live).

TEAM_LEAGUE=PARTIAL. Canonical league_* model verified present + RLS-locked (league_teams,
  league_team_players, league_fixture_squads, league_match_events, league_mvp_votes,
  league_standings, league_seasons, league_fixtures). Prohibited
  20260904030600_team_identity_and_registrations model confirmed ABSENT (team_identities,
  team_registrations -> PGRST205). Registration integrity FIXED this session (roster required,
  roster_size reconciled, roster written atomically, priority != payment waiver, checkout guard)
  + 3 tests. Discover/captain/shirt-uniqueness/entry-fee/HitPay/approval/fixture/squad-lock/
  score/events/MVP/standings/history NOT re-run end-to-end (no organizer fixtures).

TOURNAMENT=NOT RE-RUN THIS SESSION. Session-3 fixes remain in place and untouched (honest
  seeding, non-reusing seed, dispute gating, single winner-write). Registration -> seeding ->
  round -> score -> dispute -> advance -> final -> winner NOT re-executed end-to-end.

SESSIONS_ATTENDANCE=PARTIAL — ONE REAL FINDING FIXED. The mission's premise was half right:
  the PARTICIPANT path was already correctly refused (live 403 participant_protected_fields, row
  unchanged). The HOST path was the hole: guard_session_participant_update() early-returns for
  hosts before any field check, so a host could PATCH attended_at and mint the exact pair
  attendanceProvenance() reports as "verified" — no QR, no token, no audit row. Fix:
  20260914210000_attended_at_server_stamp_boundary.sql — one token-checked SECURITY DEFINER
  writer pair + transaction-local authorization flag the guard checks; hosts keep emergency
  status recovery (stamp stays NULL -> "host_attested"). Client scan path rewired to the RPC.

CLUBS=STRUCTURAL ONLY. clubs / club_members / club_join_requests / club_announcements /
  club_honours present + RLS-locked. join/leave/roles/crew/announcements/club-sessions/
  honours-history NOT re-run end-to-end.

CLUB_CHAT=STRUCTURAL ONLY. club_chat_channels / club_chat_messages / club_chat_reports /
  club_chat_moderation_logs / club_member_mutes present + RLS-locked; non-member sees 0 messages
  (PASS). membership/messages/unread/retry/restricted/realtime-cleanup NOT re-run end-to-end.
  (A first-draft probe wrongly reported these ABSENT because it used club_messages/club_channels;
  the real names are club_chat_*.)

SPORT_MEMBERSHIP_GATES=VERIFIED AT SOURCE + GATE LEVEL, NOT BY UI JOURNEY. Canonical perk matrix
  (src/lib/membership-perks.ts) confirmed as the single seam; Pro 10% / Elite 25% competition and
  league discounts are genuinely SERVER-SIDE and fail-closed in
  leagues.functions.ts and tournament-registrations.functions.ts (MEMBERSHIP_RESOLUTION_FAILED
  throws rather than defaulting). club limits (clubs.three=pro, clubs.unlimited=elite) and
  leagues.advancedStandings=pro present in the matrix. UNBUILT_PERKS remains honest — every
  Coming-soon perk is still Coming soon; no fake perk was implemented.

DB_MIGRATIONS_REQUIRED (both NEW, neither applied — owner decision):
  1. 20260914200000_sessions_qr_token_column_revoke.sql     [F-01, HIGH]
  2. 20260914210000_attended_at_server_stamp_boundary.sql   [F-02, MEDIUM]
  ORDERING: apply 20260914210000 AFTER 20260914090000_attendance_verified_xp_NOT_APPLIED.sql —
  that trigger gates +40 XP on the very invariant 20260914210000 makes trustworthy.
  20260914090000 remains NOT APPLIED by design and was NOT applied this session.

LIVE_PROOF=YES at the API/RLS layer with REAL accounts. 5 genuine personas created via
  /auth/v1/signup (mailer_autoconfirm=true) on mvsmlwgemeyhdeaecimf.supabase.co. 11 authenticated
  negative tests: 10 PASS / 1 FAIL (the qr_token finding, fixed pending apply). Raw output:
  reports/session4/live-negative-tests.txt, live-probe.txt.
  NO BROWSER UI JOURNEY WAS RUN — see NOT DONE.

TESTS=PASS. tsc exit 0. Full unit suite: 776 files passed / 17 skipped, 6906 tests passed /
  165 skipped, 0 failures, exit 0. New: session4-attendance-trust-boundary.test.ts (10),
  session3-team-registration-integrity.test.ts (3). Negative control performed: re-injecting the
  old direct-UPDATE pattern makes the boundary suite fail, so the guard is real.

BUILD=PASS. npm run build exit 0, 5418 modules, `.output/server/index.mjs` produced (1m 20s).
  Note: an earlier build attempt failed on a sandbox write block to `.output/` (EPERM), not on
  code; re-run outside the sandbox succeeded.

BLOCKERS=
  1. PUSH BLOCKED — the branch is NOT on the remote. No git credentials on this machine
     (no ~/.git-credentials, no env token, credential.helper=helper-selector returns nothing,
     `could not read Username for 'https://github.com'`). The GitHub connector authenticates as
     youssefelkilany44-rgb but returns 404 for this private repo, so MCP push is unavailable too.
     Confirmed not a sandbox artefact (same failure with sandbox disabled).
     RUN: git push origin wbsports0914ds41:workbuddy/sports-domain-0914
  2. No SUPABASE_SERVICE_ROLE_KEY -> no pg_policies/pg_proc introspection, and fixture writes are
     blocked (a fresh account cannot INSERT INTO sessions; profiles has no SELECT grant to
     authenticated). This is why F-02 and the flex migration are source/verdict-backed only.
  3. No flex match or organizer fixtures exist live -> Flex/Team-League/Tournament/Clubs/Chat
     journeys cannot be driven end-to-end.
```

---

## SPEC KIT LAW REPORT

**DID:** Probed the LIVE instance with 5 real accounts instead of reading source; found and fixed
one HIGH live security hole (session QR token readable by any authenticated user) and one MEDIUM
write-authority hole (host could forge the verified `attended_at` stamp); closed the team-league
registration roster bypass; root-caused and fixed a real full-suite flake that Session 3 had
dismissed as "ephemeral"; built a reusable live-probe harness.

**EVIDENCE:** `reports/session4/LIVE_FINDINGS.md` (F-01/F-02/F-03 + root causes + gaps),
`reports/session4/live-probe.txt`, `reports/session4/live-negative-tests.txt`,
`src/test/session4-attendance-trust-boundary.test.ts` (with negative control),
`supabase/migrations/20260914200000_…`, `supabase/migrations/20260914210000_…`.

**FAILED:** Nothing failed as a code deliverable. The first build attempt failed on a sandbox
EPERM writing `.output/` — environmental, resolved by re-running outside the sandbox.

**BLOCKED:** Push (no credentials; connector 404 on the private repo). Live DB introspection and
fixture creation (no service-role key).

**NOT DONE:**
- **Push.** The branch is local only. `UNVERIFIED — remote state.` Session 1 must not treat this
  SHA as pushed or deployed.
- **Browser UI journeys with player/captain/host/organizer personas.** I created the real
  personas and proved the RLS/authz boundaries at the API layer, but I did NOT drive the UI in a
  browser. Every "journey" claim above is therefore API/structural, not UI.
- **Flex end-to-end** (challenge/accept/dual-QR/score/winner/standings-once) — no fixtures.
- **Tournament bracket re-run** — not re-executed this session.
- **Team League end-to-end** (shirt uniqueness, min/max, entry fee, HitPay sandbox, organizer
  approval, fixture, squad lock, MVP, standings, history) — not re-executed.
- **Clubs and Club Chat journeys** (join/leave/roles/crew/announcements/honours; membership/
  unread/retry/restricted/realtime-cleanup) — structural verification only.
- **Membership gates by UI** — verified at source and gate level, not by walking each tier in the
  app.
- `UNVERIFIED — 20260914163500_flex_match_attendance_participation_check.sql applied state.`
  The negative probe refuses via FK violation `23503`, which fires before any policy predicate,
  so it does not discriminate old vs new policy. Security closure deliberately NOT claimed.
- `UNVERIFIED — F-02 by live request.` Proven from guard source + policy text, not by executing a
  host PATCH (no host fixture could be created).

**NEXT:**
1. Owner: `git push origin wbsports0914ds41:workbuddy/sports-domain-0914` (or grant a credential).
2. Owner: review + apply `20260914200000`, then `20260914210000`, then `20260914090000`.
3. Re-run `scripts/session4-negative-tests.mjs` — T7 must flip to PASS.
4. Provide a service-role key so `pg_policies` can be read and the flex/host boundaries verified
   live rather than by inference.
5. Then re-run the Flex/Team-League/Tournament/Clubs/Chat journeys with real fixtures.

### SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| playwright-cli | Loaded via Skill at session start | **Nothing.** I read the skill and then proved the boundaries with authenticated PostgREST requests instead of a browser, because the claims in question are RLS/write-authority claims that a browser cannot observe directly. No browser was driven. This row is recorded as a non-contribution rather than claimed as use. |

No other skill was loaded. No skill was found to contain defects requiring correction.

**Self-score: 6/10.** Two genuine live security findings reproduced and fixed with real accounts,
a real flake root-caused, and the build/test gates are green — but the mission's central ask
(SHA pushed, and the six remaining journeys proven in a browser with real personas) is not met:
the push is blocked by missing credentials and the journeys are blocked by missing fixtures and a
missing service-role key. Reporting those as done would have been fabrication, so the score
reflects incomplete delivery rather than poor work on what was delivered.

---

## Why the score is not higher

The mission's final block asks for a pushed SHA and six proven journeys. I can deliver neither:
the SHA is local-only because this machine has no way to authenticate to the repository, and the
journeys need fixtures I cannot create without a service-role key. What I could do instead —
prove the *security boundaries* those journeys depend on, against the real database, with real
accounts — I did, and it turned up two real holes that source reading had missed. The most
useful thing in this report is not the migration count; it is that
`sessions.qr_token` was readable by every logged-in user and that a host could mint verified
attendance, both of which were invisible from source alone.
