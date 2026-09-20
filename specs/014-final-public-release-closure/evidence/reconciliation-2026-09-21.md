Task:            T-014-030 (gate closure) + reconciliation
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        248c68fa00b9496063f49ae9a55c6444d7839029
Deployed SHA:    fe319cb6d2fb1fecb79c0934e267e4bca3785fb9 (UNCHANGED — no publish)
Evidence class:  TESTED_LOCAL + SOURCE
Verdict:         VERIFIED (T-014-030) · PARTIAL (reconciliation)

# Reconciliation of c09 with current origin/main

## Remote truth at start

| Ref | SHA |
|---|---|
| `origin/main` | `fe319cb6d2fb1fecb79c0934e267e4bca3785fb9` |
| `c09c42e9c` | `c09c42e9c8aa385a3b6c08e6ad8c295287406386` |
| merge-base | `910e13a245cc7d00f7e50b8b15bec772a1a54d02` (the PR #9 head) |
| `origin/main...c09` | **10 / 3** — matches the directive exactly |

## The 10 newer main commits

`735e71c7f` (PR #9 merge) plus 9 Lovable commits — `a48adbb69` rewards blank state,
`fe319cb6d` travel panel auth crash, and 7 "Changes"/WIP commits.

**Files touched by those 10 commits — only three:**

```
src/components/rewards/EtaAccuracyChart.tsx        | 19 ++++++--
src/components/rewards/RewardsIntelligencePanel.tsx| 40 ++++++++++++----
src/integrations/supabase/types.ts                 | 55 +++++++++++---------
```

## Why the cherry-pick path was chosen

The directive's preferred path is "if `c09` belongs to a clean pushed implementation
branch, merge main INTO that branch". It does **not**: `c09` is the head of
`hotfix/membership-ledger-service-role-grants-2026-09-20`, the branch of the
**already-merged PR #9**. Merging main into a merged hotfix branch would
reopen a closed concern and put unrelated Spec-014 work on a branch named for a
membership ledger hotfix.

The directive's fallback therefore applies: **fresh branch from current
`origin/main`, cherry-pick the coherent commits in order.** Branch:
`implement/014-final-public-release-closure`.

## Reconciliation result

`git rev-list --left-right --count origin/main...HEAD` → **`0  5`** (0 behind, 5 ahead).
Nothing from main was dropped; `git merge-base` is now main itself.

Both workstreams verified present in the working tree:

- Lovable rewards/auth: `EtaAccuracyChart.tsx`, `RewardsIntelligencePanel.tsx` ✓
- Hermes Spec-014: `ProductGallery.tsx`, `pdp-gallery-p0-gaps.test.tsx`, `product-capabilities-atoms.test.ts` ✓

`git diff --check` → clean (no whitespace errors).

**No force push. No `reset --hard`. No blind ours/theirs resolution** — the
cherry-picks applied without a single conflict, which is consistent with the
zero file overlap between the two sides.

---

# T-014-030 — the gate that was left unverified

## What the directive caught, and why it mattered

The previous handoff recorded the combined T-014-030 rerun as *"expected green but
UNVERIFIED"*. The directive refused to inherit that. **It was not green.**

```
Test Files  1 failed | 1 passed (2)
     Tests  8 failed | 28 passed (36)
```

## Root cause — the defect was in the tests, not the resolver

The test file was authored **before** the design decision that legacy rows return
exactly the original four keys. It asserted `refused: false` on legacy rows. But
the resolver deliberately **omits** that key so a legacy row is indistinguishable
from the pre-014 resolver — that absence *is* the task's byte-identity snapshot
requirement. The test was asserting the wrong contract.

## Fix

Legacy rows now assert that `refused`, `refusalReason`, `billingModel` and
`fulfillmentType` are all **`undefined`**. The eleventh FD-3 combination
(`power-up`, a legacy kind) drops its `refused` assertion for the same reason;
that key is pinned by the dedicated legacy snapshot block instead.

## Result — gate closed

```
✓  unit  src/test/product-capabilities.test.ts       (8 tests)
✓  unit  src/test/product-capabilities-atoms.test.ts (28 tests)

Test Files  2 passed (2)
     Tests  36 passed (36)
```

## Why this is recorded as a failure first

An unverified "expected green" is exactly how a programme convinces itself it is
further along than it is. The 8 failures are recorded above rather than quietly
corrected, because the number that matters is the one that was actually measured.

---

# Verification chain run so far

| Gate | Result |
|---|---|
| `git diff --check` | clean |
| focused gallery/PDP suite | **21/21** (3 files) |
| T-014-030 combined | **36/36** (was 8F/28P) |
| typecheck | in progress at time of writing |
| full unit suite | not yet run |
| build | not yet run |

The remaining three are run sequentially (memory-heavy) and reported in the
handoff, never assumed.
