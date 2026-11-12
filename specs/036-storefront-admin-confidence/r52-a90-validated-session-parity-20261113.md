# Spec 036 R52 — A90 public validated-session parity (13 November 2026, MYT)

## Owner requirement
The Home "Sports sessions hosted worldwide" proof tile must NOT count all hosted
or scheduled sessions as validated. Its authoritative number is the number of
public, non-QA, ended, non-cancelled sessions that have **at least one genuinely
joined non-host** with a verified QR check-in or an eligible review-derived
attendance claim. /play should display that **same validated count**, while
retaining a clearly different "Open sessions" metric.

## Phase A — observed (DONE)
- Home currently calls countHostedSessions over all statuses. /play reads an
  open-session snapshot, so the labels, eligibility and counts differ.
- Production read (2026-11-13 MYT): 56 public non-cancelled, 48 public ended,
  **2 genuinely attendance-validated public ended sessions** before QA filter,
  "RSX 9pm to 11 pm" and "Sunday Kickabout"; neither is QA.
- Review attendance claim must be genuinely joined, non-host, member, not
  deleted, pending/visible, and linked to the player's review; guests cannot qualify.
- Never manufacture QR stamps or XP to make the count match an older 48 figure.

## Phase B — isolated implementation
- Shared `getValidatedSessionSnapshot` in public-discovery-stats.server.ts for
  Home and /play, 60s cache and an error state distinct from an actual zero.
- Service-only read-only Postgres RPC counts distinct real public sessions by
  existence of non-host QR or joined-player-review proof. Uses the exact shared
  `SESSION_QA_POSTGRES_PATTERN` passed by server. No customer data emitted.
- Home tile reads `stats.validatedSessions` instead of hostedSessions; raw
  hosted count remains separately available for back-compat/admin reporting.
- /play shows "N Open sessions" and "N Verified sessions" as separate honest chips.
- Guide copy updated in 7 maintained UI locales. Regression test and SQL
  permission verification included.
- [x] 40 original targeted unit tests green; re-run after fixture support.
- [ ] full pre-push gate / TypeScript / reviewed diff.

## Phase C — protected release
- [ ] additive SQL dry-run with rollback and 8s lock timeout, review of GRANT
  and REVOKE. Apply migration only after approval of identical source revision.
- [ ] non-force fast-forward push to GitHub main and confirm its exact remote SHA.
- [ ] Lovable imports same SHA, deploy returns more than "pending"; confirm live
  custom-domain Home and /play render identical verified count.
- [ ] never interpret `/version.json` build=unknown as a matching SHA.

## Phase D — acceptance
- [ ] signed-in and anonymous 390px/853px/1280px Home and /play probes:
  verified numeric parity, open count separately labelled, no horizontal overflow,
  accessible failure state and translated guide text.
- [ ] negative case: no session validated from host-only activity, a guest
  review, a mere join, waitlist, future session or cancelled/QA session.
- [ ] moderation revocation should remove invalid review-claim session from
  verified count without rewriting attendance or XP, respecting QR proof.
- [ ] A91 MVP cross-page parity and older A01–A89, A92–A95 acceptance items
  retain their own status; A90 completion alone does not close all annotations.
