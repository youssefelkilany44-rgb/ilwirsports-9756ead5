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
- [x] C: TypeScript/pre-push guard, 19/19 MVP/PGlite, 23/23 additional reviews, 39 session-core assertions, PR #78 merged main d85025618c959a08cc67fc42770e1622fe1afdf7, Lovable imported exact SHA and production deployment 5cef3632-85cc-4f22-af75-0df82c161d86 verified.
- [x] C/DB: Rollback-only live preflight, paused on 2 idle transaction sessions then applied only at 0 idle/0 lock waiters, <=8s lock timeout; forward migration 20261115173000 verified function/service-only grants, no session/vote/XP data edits.
- [x] D public/runtime: 27/27 production public smoke and 12 signed-in browser reads at 375/505 without JS exceptions, site 5xx or overflow; read-only roster had 14 joined/attended including host.
- [ ] D joined non-host: The tested six QA accounts did NOT have a joined voting slot in this exact session, so none displayed a candidate grid. Real participant seeing host card, eligible vote submission and 48h award/notification proof remain open and may not be simulated by writing votes for real users.
- [ ] D full physical/desktop: 320 and desktop visual, actual host/player vote, final 48h cron/XP outcome and physical-device touch remain separate.

## Safety
No fake host proof, no profile exposure to outsiders, no self-vote, no direct MVP overrides, no changes to payment, review XP, trust/anti-fraud, or existing ballots. A joined host nominee is not automatic attendance XP proof.
