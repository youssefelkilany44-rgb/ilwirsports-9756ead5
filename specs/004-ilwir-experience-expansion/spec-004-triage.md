# Spec 004 triage — 48 open tasks, verified against the tree @ 6ba3ff3db (2026-09-04)

Method: no checkbox trusted. Every verdict below names the file/line/command
that backs it. Verdicts: DONE-STALE (work done, box unchecked) · OPEN
(genuinely not done) · NEEDS-VERIFY (could not decide from tree alone) ·
OWNER (needs owner action/answer) · SUPERSEDED · RECURRING (per-wave task,
always "open" by nature).

## Setup (T001–T003)

| Task | Verdict | Evidence |
|---|---|---|
| T001 read plan/data-model/contracts | DONE-STALE | prerequisite of everything shipped since; no action left |
| T002 create src/lib/scoring + src/lib/leagues | DONE-STALE | both dirs + index.ts barrels exist in tree |
| T003 confirm feature.json → 001 | SUPERSEDED | `.specify/feature.json` points at `specs/007-launch-readiness-programme` — correct under the launch-readiness regime; the 001 pointer is obsolete, not missing |

## Club-room honest state (T010–T018)

| Task | Verdict | Evidence |
|---|---|---|
| T010 remove chat composer block (room.tsx:218-239) | DONE-STALE | file is 267 lines; only remaining "composer" mention is a comment ("The previous composer had an unbound input…"); no textarea/Send control renders |
| T011 replace "warming up" block | DONE-STALE | no "warming up" string in `clubs_.$clubId.room.tsx` |
| T012 remove pulsing dot + Live badge (room.tsx:196-204) | DONE-STALE | no Live badge/pulsing dot in file |
| T013 verify announcements + pinned (room.tsx:40-41) | DONE-STALE | `pinned = find(pinned) ?? announcements[0]` present with "Pinned / Latest announcement" labels |
| T014 honest-state strings in 7 locales | DONE-STALE | room renders `t("club.room.chat.unavailableTitle")` + `unavailableBody` (chat shown unavailable, never fake-live) |
| T015 club-room-honest-state test | OPEN | `src/test/club-room-honest-state.test.tsx` does not exist |
| T016 no-unbound-submit-controls test | OPEN | `src/test/no-unbound-submit-controls.test.tsx` does not exist |
| T017 note in 002 spec | DONE-STALE | `specs/002-club-chat/spec.md` carries "Addendum 2026-09-01 - a false front end shipped before this backend" |
| T018 run full verification gate | RECURRING | gate runs are per-wave; the box can never stay checked |

## /teams directory (T091–T099)

| Task | Verdict | Evidence |
|---|---|---|
| T091 /teams index, T092 /teams/:id, T093–T096 roster/registration rules, T097 i18n, T098 identity test | OPEN (all 9) | `src/routes/teams.index.tsx` and `teams.$teamId.tsx` do not exist; `src/test/team-identity.test.ts` does not exist. No partial implementation found — the whole US5 surface is unbuilt |
| T099 verification gate | RECURRING | see T018 |

## Verification & honours (T113–T128)

| Task | Verdict | Evidence |
|---|---|---|
| T113 grant/revoke UI in session settings | OPEN | `sessions_.$sessionId.settings.tsx` exists but contains no grant/revoke/co-host UI (grep "grant" empty) |
| T121 staff-only granting, no self-verify path | OPEN | `verification.functions.ts` exists; absence of a self-verify path not proven anywhere |
| T122 `featured` never read as verification (+test) | OPEN | no dedicated test; honours test files cover scoring/idempotency, not the featured rule |
| T123 verified badge only when column+rules+badge agree | NEEDS-VERIFY | badge render site not located in this pass |
| T125 honours only from verified records | NEEDS-VERIFY (leaning done) | `20260904030000_honours_ledger.sql` exists; the "only verified" enforcement not traced |
| T126 manual stories labelled as club content | NEEDS-VERIFY | label site not located in this pass |
| T127 club-honours-provenance test | OPEN | `src/test/club-honours-provenance.test.ts` does not exist |
| T128 verification gate | RECURRING | see T018 |

## i18n / motion / viewport (T150–T153)

| Task | Verdict | Evidence |
|---|---|---|
| T150 RTL (ar/ur) in a browser on touched surfaces | NEEDS-VERIFY (leaning done) | this lane's T067 pass measured 375px RTL with zero overflow on 7 routes, but not specifically the 004-touched surfaces |
| T151 empty/loading/failed/restricted states translated | NEEDS-VERIFY | state inventory not done in this pass |
| T152 reduced motion + static fallback | NEEDS-VERIFY | motion audit not done in this pass |
| T153 360px no-scroll on /teams, /teams/:id, club room | MOOT + PARTIAL | /teams doesn't exist (see T091); club room covered by the 375px zero-overflow measurement |

## Owner-gated (T154–T157)

| Task | Verdict | Evidence |
|---|---|---|
| T154 owner applies N1–N9 per runbook | OWNER | only the owner can confirm application |
| T155 owner runs T033 reconciliation + publishes before/after | OWNER | same |
| T156 confirm which commit is published | OWNER (answerable now) | production serves `6ba3ff3db` per /version.json this session; owner to confirm intended |
| T157 DID/EVIDENCE/NOT DONE/NEXT report | RECURRING | per-wave by nature |

## Decisions & coverage (T161, T165)

| Task | Verdict | Evidence |
|---|---|---|
| T161 recurrence_rule: generate occurrences or read-only | OPEN (decision) | column exists in schema (20260510…, 20260703… migrations); the decision itself is unrecorded |
| T165 annotate 104 tasks with FR ids | NEEDS-VERIFY (leaning partial) | 12 `FR-E` references found in tasks.md; full 104-task coverage not counted |

## Corrections C1–C6

| Task | Verdict | Evidence |
|---|---|---|
| C1 admin Email Health names wrong domain | NEEDS-OWNER-ANSWER | panel reads `MAIL_DOMAIN` = `updates.ilwirsports.app` (router.ts:18); which domain is correct is DNS/owner knowledge, not tree knowledge |
| C2 season-close cron fails open | NEEDS-VERIFY (leaning guarded) | migration carries prerequisite guards (pg_cron, pg_net, vault `cron_secret`, "refuses to run unless all three hold") — the "fails open" claim needs re-testing against the guard, not the old code |
| C3 contact addresses → unverified domain | NEEDS-OWNER-ANSWER | `legal-versions.ts`: `support@ilwirsports.app`; verified-or-not is DNS state |
| C4 T164 test is a string match | NEEDS-VERIFY | T164/honours-identity test content not reviewed in this pass |
| C5 four migrations unreviewed/unapplied | OWNER (prod state) | the four files exist in tree (20260904030400…04030800); "applied" is a production-database fact only the owner/DB can confirm |
| C6 commit message literal `\n` | CONFIRMED COSMETIC | `git log a35f43931` shows literal `\n` sequences. Fixing = history rewrite on a pushed commit; recommend leaving it (cosmetic, zero functional impact) |

## D09 / E02 media

| Task | Verdict | Evidence |
|---|---|---|
| D09a crop on crest/banner uploads | OPEN | no crop UI in club routes |
| D09b club-drafts/<slug> never moved/cleaned | OPEN | no move/cleanup path found |
| E02 upload never actually run | OPEN | `club-media` bucket + policies exist in migrations (bucket is real); no evidence any upload has ever executed — the gate "cannot trust until an upload runs" stands |

## Totals

- DONE-STALE: 9 (T001, T002, T010, T011, T012, T013, T014, T017 + T003 SUPERSEDED)
- OPEN: 27 (T015, T016, T091–T098, T113, T121, T122, T127, T161, D09a, D09b, E02 + C6 cosmetic)
- NEEDS-VERIFY: 8 (T123, T125, T126, T150, T151, T152, T165, C2, C4)
- OWNER/RECURRING/MOOT: rest (T018, T099, T128, T153, T154, T155, T156, T157, C1, C3, C5)
