# Spec036 A160 — playing host appears as an ordinary MVP nominee
**Owner report:** 15 November 2026 MYT. Screenshot of ended 11v11 Sunday football session /session/sunday-fun-in-the-sun-15th-nov-11vs11-social-football-sabr-lions-shukr-warriors/review showed player MVP cards but excluded the host although the host played. Joined non-host players must be able to nominate the host, just like any other joined teammate. The host still casts exactly one vote and cannot vote for themselves.

## Reconciling evidence
- Production **read-only** SELECT for exact requested session slug: host has one session_participants row with status joined/attended (host_on_joined_roster=1), total joined/attended 14, scheduled session row with ended end_at 2026-11-15 08:00 UTC, vote closes 2026-11-17 08:00 UTC. No ballots, participant names, contact data or identities were inspected, inserted or modified.
- Previous TypeScript mvp-eligibility.ts explicitly skipped member.user_id === hostId; service-role-only settle_session_mvp_atomic SQL explicitly rejected _winner_user_id = s.host_id. Thus UI-only fix would silently fail at final settlement.
- Other session-specific status transition and XP/attendance rules are intentionally out of this patch.

## Required behavior and evidence gates
- [x] A: Preserve owner annotation without changing A159 or counting old annotations twice.
- [x] B: Nomination roster includes host **only if** session_participants status is joined or attended; only role-host and joined members may vote; no self-vote; one ballot/session unique index, 48h deadline, system-only settlement retained.
- [x] B: Server and UI share existing candidate cards, avatars, privacy masks and name eligibility; no special host promotion. Existing host/participant invitation copy updated for factual symmetry. Host notification remains separate and nonduplicated.
- [x] B: Forward-only SQL restores host eligibility in atomic service-role settlement only if the exact session's joined/attended row exists; excludes nonplaying organizer and outsiders, preserves all legacy awards and grants, race/rollback checks.
- [x] B: Local Vitest 3 suites/19 tests PASS incl PGlite joined host win, outsider-only host rejection, authenticated denial, 48h closure, idempotent settlement and old non-host win.
- [ ] C: Protected TypeScript and pre-push guard, reviewed branch PR, merge ancestry and Lovable source/deploy exact SHA.
- [ ] C/DB: Safe rollback-only SQL dry run, lock/idle transaction observation, apply forward migration with <=8s lock timeout and verify new function truth in live target.
- [ ] D: Authenticated real non-host browser 375/505 and host screenshot on exact game, host candidate displayed and clickable; refrain from casting real customer vote. Actual cast/award only via explicitly authorized test fixture or allowed real participant vote; no synthetic ballots.
- [ ] D: 320/375/505/desktop cross-account visual/no-overflow error checks and final 48h award cron evidence.

## Safety
No fake host proof, no profile exposure to outsiders, no self-vote, no direct MVP overrides, no changes to payment, review XP, trust/anti-fraud, or existing ballots. A joined host nominee is not automatic attendance XP proof.
