# Release State

## Spec 015 — Phase B complete (2026-10-04)

**In main vs live.** Branch `feat/015-omni-store` (worktree `_codex_work/phase-c-0929`) is
**22 commits ahead of `origin/main` `e4fab9988`, 0 behind** — fast-forwardable. It is **not
merged to main and not deployed**. Deployed SHA, Lovable Publish, HitPay sandbox host and the
custom production domain remain `NOT_PROVEN`.

**Migrations: authored, NOT APPLIED (owner gate).** Eleven `20261003*` migrations exist and are
unapplied. Apply order + sha256 + per-file preconditions/verification/rollback + the 5 pg_cron
jobs are in `supabase/migrations/OWNER-APPLY-RUNBOOK-015.md`. Do not `supabase db push` from an
implementation workspace.

**Review.** `specs/015-omni-store-competition-hardening/evidence/015/review.md` — two P1s found
and fixed (duplicate migration version `20261003108000`; Flex raw issuer coordinates vs FR-G02);
four findings accepted with file:line rationale; **three owner decisions open** before Phase C
apply (Flex geo retention, free-claim holder idempotency, splash scope).

**Local gates at last commit:** `tsc --noEmit` 0, 24/24 PGlite harnesses, focused suites green,
`git diff --check` clean. Full vitest + production build run in T094.

**Not done / unproven:** Phase C SQL application, Lovable publish, live acceptance (0 live
journeys), HitPay sandbox paid flow. `REAL_SALES_READY=NO`.

## Current Repair Pointer - 2026-09-26

Read repository `HANDOFF.md` first. PR15 source `7090feb6c3f24575502d8031718e4f323f465347`
is remote-verified on `repair/runtime-0924`, not main or deployed. The active checklist is
`specs/014-final-public-release-closure/evidence/release-progress.md`. Four September26
migrations remain NOT APPLIED; Store candidate acceptance remains0/22. Earlier sections below are historical.
Latest public-sports cache:72/72 across13 focused files, typecheck0,16 validation hashes match; no candidate deployment.
Private preference isolation remains preserved. PERF optional batching/production metrics, target/browser cache proof and T-014-331 onboarding partial-save recovery remain open.

## CURRENT MAIN CONVERGENCE

Read [`RELEASE_POINTER.md`](RELEASE_POINTER.md) first. The reviewed feature
source is `821a1432067171baf566177a45e9c04d44fd6fd6`; remote main was
`8bc6043f6b22ed98c66a5696a962b3d1aa5736cf` before integration. After the
fast-forward, prove canonical main by matching `git rev-parse HEAD` with
`git ls-remote origin refs/heads/main`.

**Superseded (Wave 2/3):** the "three new SQL gates remain `NOT_APPLIED`" line
below this point is stale and was the only doc still asserting it. Live truth,
per `docs/ai/FINAL_CONVERGENCE_LEDGER.md`: `signed_action_consumptions` is
**APPLIED**, the outcomes draft is **SUPERSEDED**, and the kicked-rejoin
migration is **ALREADY_APPLIED in effect / STALE as a file — do not replay**.

Deployed SHA, Lovable Publish, HitPay, device FCM, and TestSprite remain
`NOT_PROVEN`.

Date: 2026-09-10. Candidate branch: `codex/commerce-kernel-convergence-0910`.

## Candidate

- Baseline/local pre-push remote feature SHA: `ea6d75d9d2bfdbec2fdf7fc29fe1c5820606df46`.
- Remote `main` pre-push SHA: `8bc6043f6b22ed98c66a5696a962b3d1aa5736cf`.
- Scope: payment/membership/HitPay boundary hardening, signed-action outcomes, tests, and
  portability documentation.
- Feature-only run: no merge to `main`, Lovable Publish, production SQL, live provider request, or
  customer payment.

## Local evidence

- Focused convergence after the final review fixes: 126 tests passed across 11 files.
- Full unit project: 717 files passed, 19 skipped, 1 live Supabase control failed because the
  environment returned `fetch() ... EACCES` before PostgREST could answer.
- TypeScript no-emit: passed.
- Direct Vite build with 8 GB Node heap: passed.
- Owner SQL static guard: passed for 516 migrations.
- Disposable commerce migration precheck: 35 behavior cases passed after replay; one PGlite
  connection does not prove multi-session concurrency or production RLS.

## Final review fixes

- Membership initial activation now uses one idempotency key across the authenticated return page
  and the initial active webhook; manual approval and renewal events retain distinct identities.
- Payment status writes now compare-and-set against the status read from the ledger, preventing a
  late failure/pending delivery from overwriting a concurrently committed success.

## External state

Remote feature SHA after the approved feature-only push is
`c090a7d081ee73b8ee677d1ddf78eabea37fbb33`. Remote `main` was read as
`8bc6043f6b22ed98c66a5696a962b3d1aa5736cf` and will not be changed by this run. Deployed SHA,
production DB schema, HitPay sandbox paid flow, authenticated browser, Lovable editor/Publish,
and final-SHA TestSprite remain separate checks and are unverified until directly observed.

## 2026-09-11 — Monetization proof wave

Repository HEAD and remote `main` are both `51660ab39f9583677cb025975cdda76f5e63d489`.
Deployed production build is `adf15f8289b68dc13a17b3dc0a9ae01e56f43cc4` — production
is NOT on canonical main; Publish of canonical main is an owner action.

Refund rail moved from "implemented" to "repaired but unproven": the live refund
ledger table was missing, the admin idempotency key was per-click, and the rail read
columns that do not exist on the live `payments` table. All three are fixed and
covered by passing focused tests. A sandbox refund against HitPay has still not been
executed. See `FINAL_CONVERGENCE_LEDGER.md` for the full record.

Flex League and Team League have zero live players, teams, and fixtures. Their
end-to-end journeys remain unproven.
