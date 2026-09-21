# Orphan-branch / worktree audit

**Method:** patch-equivalence (`git cherry`), not commit counts. A branch that
Git reports as diverged is not automatically a branch with missing work.

**Audited against:** `implement/014-final-public-release-closure` @ `191fd64f2`
→ plus this session's uncommitted work.

## Classification

| Branch | Head | `git cherry` vs HEAD | Class |
|---|---|---|---|
| `hotfix/membership-ledger-service-role-grants-2026-09-20` | `9f7047bb4` | all 4 commits `-` (equivalent already upstream) | **ALREADY_EQUIVALENT** |
| `program/membership-issue5-2026-09-19` | `e6bcdab6c` | `+` by SHA, but content verified present | **ALREADY_EQUIVALENT** |
| `release/final-store-hitpay-2026-09-20` | `463b2f9de` | `ahead=0` — nothing in it that HEAD lacks | **ALREADY_EQUIVALENT** |
| `implement/spec-kit-phase-b-2026-09-16` | `95f4d24ac` | `ahead=0` — nothing in it that HEAD lacks | **ALREADY_EQUIVALENT** |
| `speckit/014-final-public-release-closure` (PR #10) | `3eb93d6ae` | 5 commits ahead, all `spec(014)`/`skill` docs | **PLANNING_ONLY** |
| `hotfix/membership-backfill-active-index-2026-09-20` | — | not present locally or on origin | **ABSENT** |

**ACTUALLY_MISSING: none.**

## Evidence per branch

### `hotfix/membership-ledger-service-role-grants-2026-09-20`

`git cherry HEAD <branch>` reports every commit as `-`, meaning an equivalent
patch is already in HEAD. The four commits are `f25389e00` (Phase-A artifacts +
task-debt census), `0ff9e1a6e` (Wave 0 proof infrastructure), `c09c42e9c` (PDP
gallery P0 gaps), `9f7047bb4` (capability atoms T-014-030 + media skill
matrix). These were cherry-picked into this branch earlier in the phase —
reconciliation recorded in `evidence/reconciliation-2026-09-21.md`.

Independently confirmed for the membership files: the code under test is
byte-identical between this branch and `origin/hotfix/...` @ `910e13a2`:

```
$ git diff --stat HEAD origin/hotfix/membership-ledger-service-role-grants-2026-09-20 \
    -- src/test/membership- src/lib/membership-billing.functions.ts
(empty)
```

### `program/membership-issue5-2026-09-19` — `e6bcdab6c`

`git cherry` marks this `+`, which looks like missing work. It is not. The
commit is the PDP gallery / GA4 funnel / share path tip; its **equivalent landed
as `d025b8def`** ("fix(store): PDP gallery P0 gaps…", same subject lineage),
which `git merge-base --is-ancestor d025b8def HEAD` confirms **is** in HEAD.
All of its files exist in HEAD: `src/components/store/ProductGallery.tsx`,
`src/test/pdp-gallery.test.tsx`, `src/test/pdp-gallery-p0-gaps.test.tsx`,
`e2e/pdp-gallery.spec.ts`.

This is exactly the case the brief warns about: a `+` from `git cherry` is a
SHA mismatch, not a content gap. Verified by content, not by the marker.

### `release/final-store-hitpay-2026-09-20` — `463b2f9de`

`git log HEAD..release/final-store-hitpay-2026-09-20` is **empty**: the branch
is fully contained in HEAD's history (`behind=57`).

### `implement/spec-kit-phase-b-2026-09-16` — `95f4d24ac`

Same: `git log HEAD..implement/spec-kit-phase-b-2026-09-16` is **empty**.

### `speckit/014-final-public-release-closure` (PR #10) — `3eb93d6ae`

Five commits ahead of HEAD, all documentation:

```
3eb93d6ae skill(product-media): extend with §9 founder acceptance matrix
ab8e51991 spec(014): evidence index
5f1d4cdad spec(014): analyze - read-only findings table
6f3f65406 spec(014): contract - normalized import adapter
641b0d098 spec(014): contract - support chat fan-out
```

A raw `git diff HEAD <branch>` shows `+366 / -26,087` — which reads alarming
and is misleading: the deletions are PR #10's **older base** missing this
branch's work (migrations `20260921090000`/`20260921093000`, `t072` test,
Agent Brain skills). The `+366` is confined to
`skills/ilwir-product-media-standard/SKILL.md` and `HANDOFF.md`.

**Decision: do not merge.** Per the standing directive, PR #10 is planning-only
and must not be merged separately. The one substantive artifact it carries —
the product-media skill §9 founder acceptance matrix — is documentation, and
the media standard is append-only with a fixed 7-skill-dir rule already
satisfied on this branch.

## Worktrees

14 worktrees exist (`git worktree list --porcelain`). 12 belong to other
sessions/workstreams and were **not touched**:

| Worktree | Branch | Note |
|---|---|---|
| `workspace-move-recovery` | `integration/root-glm-canonical-0909` | another agent's active tree |
| `convergence-0917` | `program/membership-issue5-2026-09-19` | audited above |
| `hitpay-cas-patch` | `implement/spec-kit-phase-b-2026-09-16` | audited above |
| `release-final-2026-09-20` | `hotfix/membership-ledger-…` | audited above |
| `release-main-merge` | `main` | |
| `release-notifications-0915` | detached | |
| `release-refunds-0915` | detached | |
| `_workbuddy/*` (6) | various | separate workstream |
| `impl-014-closure` | `implement/014-final-public-release-closure` | **this branch** |

No branch or worktree was deleted, per the directive.

## Reproduce

```bash
git worktree list --porcelain
git branch -avv
git log --graph --decorate --oneline --all -100
for c in 9f7047bb4 c09c42e9c 0ff9e1a6e f25389e00; do git cherry HEAD $c; done
git merge-base --is-ancestor d025b8def HEAD && echo "PDP gallery IS in HEAD"
git log --oneline HEAD..release/final-store-hitpay-2026-09-20    # empty
git log --oneline HEAD..implement/spec-kit-phase-b-2026-09-16    # empty
```
