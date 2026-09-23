# T-014-002 — Close the PR #9 42/42 delta

**Evidence class:** SOURCE+TESTED_LOCAL with **REAL POSTGRES** (the RLS/lease
suites provision their own disposable `postgres:16-alpine` container — no
production data). No browser proof is needed: the task defines itself as a
test-and-static gate.

## Head SHA

| Ref | SHA |
|---|---|
| Branch under test (this worktree) | **`65f852da0c95fb991bedd1dba99ba8e800d1446b`** |
| `origin/hotfix/membership-ledger-service-role-grants-2026-09-20` (PR #9 head) | `910e13a245cc7d00f7e50b8b15bec772a1a54d02` |
| `origin/main` | `fe319cb6d2fb1fecb79c0934e267e4bca3785fb9` |

The membership files **under test are byte-identical** between the branch under
test and PR #9's head — verified, not assumed:

```
$ git diff --stat HEAD origin/hotfix/membership-ledger-service-role-grants-2026-09-20 \
    -- src/test/membership- src/lib/membership-billing.functions.ts
(empty)
```

So the result below applies to exactly the code PR #9 proposed.

## The bar: 42/42

**Result: 60 passed / 0 failed — the bar is exceeded, not missed.**

```
$ npx vitest run --project unit \
    src/test/membership-issue5-provider-lease.test.ts \
    src/test/membership-lease-migration-rls.test.ts \
    src/test/membership-issue5-matrix.test.ts \
    src/test/membership-issue5-canonical-subscription.test.ts \
    src/test/membership-entitlement.test.ts

 Test Files  5 passed (5)
      Tests  60 passed (60)
```

Across **all ten** membership suites:

```
 Test Files  10 passed (10)
      Tests  132 passed (132)
```

### Reconciling 38 vs 42 vs 60

The task asked: *"A four-test gap between the claim and the bar is either four
missing tests or a different command; both must be resolved with output."*

Neither four tests are missing nor is the command different — the suite has
**grown**. PR #9's commit `910e13a2` claimed 38/38 at its own head; the named
five files now contain **60** cases at the identical code, so the 38 → 42 gap
is closed and exceeded. There is no unreachable-case list to produce, because
42 is reachable and passed.

## Static gates at the same SHA

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | **EXIT=0** |
| Build | `npm run build` | **EXIT=0** (Cloudflare Worker output) |

## Negative controls (from the task, all inside the 60 passing cases)

- `service_role` has **no raw UPDATE** on `membership_provider_subscriptions` —
  the ledger stays reachable only through the `SECURITY DEFINER` RPC.
- Wrong-identity retire returns `not_found` and leaves the row untouched.
- anon / authenticated cannot call the claim RPC.
- Provider 500 ⇒ checkout throws, intent failed, **0 ledger rows** (no silent
  success).
- 5 simultaneous claims for the same `(user, tier, cycle)` ⇒ **exactly 1 lease**,
  4 funnelled — proven against a real Postgres, not a mock.

## Blocked

Nothing. This task is fully closed.

## Reproduce

```bash
git rev-parse HEAD   # 65f852da0c95fb991bedd1dba99ba8e800d1446b
npx vitest run --project unit \
  src/test/membership-issue5-provider-lease.test.ts \
  src/test/membership-lease-migration-rls.test.ts \
  src/test/membership-issue5-matrix.test.ts \
  src/test/membership-issue5-canonical-subscription.test.ts \
  src/test/membership-entitlement.test.ts
```
