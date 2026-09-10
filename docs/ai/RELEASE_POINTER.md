# ILWIR SPORTS - FINAL MAIN CONVERGENCE POINTER

Date: 2026-09-10

Read this file first for the release state. Older checkpoint prose in
`AGENT_RESUME_GUIDE.md` and `HANDOFF.md` is historical and does not override
this pointer.

## Git source of truth

- Candidate branch: `codex/commerce-kernel-convergence-0910`
- Remote feature ref: `codex/commerce-kernel-convergence`
- Reviewed feature source before this pointer: `821a1432067171baf566177a45e9c04d44fd6fd6`
- Remote feature SHA observed before this pointer: `821a1432067171baf566177a45e9c04d44fd6fd6`
- Remote main SHA observed before integration: `8bc6043f6b22ed98c66a5696a962b3d1aa5736cf`
- Canonical main SHA: verify after the fast-forward with `git rev-parse HEAD` and
  `git ls-remote origin refs/heads/main`; they must match. This file does not
  self-embed a commit hash.
- Lovable expected SHA: the final candidate SHA returned by the remote feature
  ref and then fast-forwarded to `main`; no Publish or deployment is claimed.
- Deployed SHA: NOT_PROVEN.

The reviewed implementation snapshot `2728d7453` contains the named onboarding,
admin-session, consent, membership-state, signup, mobile PDP/Home, chat,
tournament, FCM, and guest-checkout fixes. The newer commerce boundary commits
`3b070ff2b` and `c090a7d08`, realtime hub `9a3741e89`, Wave-2 `8a92d6b99`,
Wave-3 root `d8b241ee1`, and portability commit `821a14320` are all ancestors
of the candidate. The older worker tips `efabdb2c3`, `d1c7bb753`, `ba199ecd2`,
and `46c7ec8ed` are not ancestors; their named fixes are represented by the
integrated `2728d7453` snapshot and its passing regression tests. Do not
cherry-pick those older tips over the newer candidate.

## SQL gates

No SQL was executed by this convergence. The dated read-only live audit at
`reports/cutover-live-audit-2026-09-09.json` does not probe these three files.
Their explicit owner-only headers and dependency chain therefore remain:

| File | State | Evidence |
|---|---|---|
| `20260909_laneC_signed_action_consumptions_NOT_APPLIED.sql` | NOT_APPLIED | Design artifact header; no live object proof |
| `20260910_signed_action_consumption_outcomes.DRAFT.sql` | NOT_APPLIED | Draft header; depends on the lane-C base table |
| `20260909120000_join_session_no_kicked_reactivation_NOT_APPLIED.sql` | NOT_APPLIED | Explicit NOT-APPLIED header; no live function proof |

Apply order, only after owner preflight and staging review: lane-C base table,
signed-action outcomes draft, then the kicked-rejoin guard after the commerce
prerequisites. Production apply remains owner-gated.

Existing dated live evidence reports commerce steps 1-5 applied, step 6
undetermined, the guest-directory draft applied, the membership-history draft
not applied, and member-billing history applied. That evidence is not a
current proof for the three files above.

## Runtime readiness

- HITPAY_LIVE_CUTOVER_READY: NO - no authorized sandbox paid request/webhook proof.
- ADSENSE_READY: NOT_PROVEN - source/readiness checks exist; account/live proof is absent.
- FCM_DEVICE_PROOF: NOT_PROVEN - urgent-action contract tests pass; no device delivery proof.
- Production DB, PostgREST roles, two-session concurrency, Lovable Publish, and
  deployed browser/TestSprite proof: NOT_PROVEN.

## Spec bookkeeping

Canonical `tasks.md` rows at the candidate tip. Current `/spec-converge` proof
against this candidate tip was not found; older converge markers are historical.

| Spec | Checked | Total | Unchecked | OWNER_GATED rows | Explicit stale/superseded rows |
|---|---:|---:|---:|---:|---:|
| 001 | 143 | 156 | 13 | 9 | 2 |
| 002 | 12 | 18 | 6 | 3 | 0 |
| 003 | 35 | 37 | 2 | 2 | 0 |
| 004 | 109 | 206 | 97 | 12 | 1 |
| 005 | 32 | 35 | 3 | 3 | 0 |
| 006 | 56 | 120 | 64 | 0 | 3 |
| 007 | 10 | 88 | 78 | 3 | 0 |
| 008 | 25 | 25 | 0 | 0 | 1 |
| 009 | 28 | 40 | 12 | 1 | 1 |
| 010 | 17 | 18 | 1 | 1 | 0 |
| 011 | 19 | 35 | 16 | 1 | 0 |
| **Total** | **486** | **778** | **292** | **35** | **8** |

## Verification boundary

The focused release/QA run passed 16 files and 173 tests. TypeScript no-emit
passed with exit 0 and `git diff --check` passed. No full suite, production SQL,
provider request, Lovable Publish, or TestSprite run was performed in this
main-convergence checkpoint.
