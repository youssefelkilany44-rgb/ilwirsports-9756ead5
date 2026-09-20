# PR #1 disposition (T-014-004) — **CLOSED, branch preserved**

**Decided:** 2026-09-20 · **PR:** #1 `chore: tighten importer CI types`
**Branch:** `ci/fix-importer-lint` @ `18bf4065c` · **Class:** SOURCE

## Disposition

**Closed.** The branch and all its commits are preserved on the remote. Nothing was
deleted, and no force push was used.

## Evidence for the decision

| Check | Result |
|---|---|
| PR state before | OPEN, `mergeStateStatus: DIRTY`, `mergeable: CONFLICTING` |
| Created | 2026-09-11T16:42:47Z — **9 days** without movement |
| Base | `b0228b4` |
| Commits behind main | **368** |
| Files touched | 7 |
| Net diff | +148 / −69 |
| Rebase attempt | **content conflicts in 2 files** |
| PR state after | **CLOSED** |
| Branch after close | `18bf4065c` still on remote (verified by `git ls-remote`) |

### The rebase was actually attempted, not assumed

A scratch branch was created from `origin/ci/fix-importer-lint` and rebased onto
current main `735e71c7f`:

```
Auto-merging src/lib/mcp/tools/_import-status.ts
CONFLICT (content): Merge conflict in src/lib/mcp/tools/_import-status.ts
Auto-merging src/lib/mcp/tools/store-import-marketplace-product.ts
Auto-merging src/lib/mcp/tools/store-retry-import.ts
CONFLICT (content): Merge conflict in src/lib/mcp/tools/store-retry-import.ts
```

Five of seven files auto-merged and two conflicted. That partial state is exactly the
shape that silently drops intended changes, so the rebase was **aborted** and the
scratch branch deleted. No resolution was attempted.

### Why closing is correct rather than lazy

T-014-004 states the rule directly:

> *"No force push. If rebasing is not clean, close rather than fight it — the importer
> is P1."*

Spec 014 is the P0 release-closure programme. Spending conflict-resolution effort on a
P1 importer branch would consume the time the launch gates need, for zero launch
benefit.

### The commit is not in main — checked, not assumed

A `patch-id` comparison was run to be sure this PR's work was not already landed:

- PR #1 commit `patch-id`: `09d7fbec0df41ae876a83deaa124d3f180e1ba84`
- Unique patch-ids across the last 400 commits on main: 365
- Result: **NO MATCH** — the changes are genuinely absent from main.

All seven touched files *do* exist on main (so the importer was not lost), but this
commit's specific `unknown`-narrowing edits are not present. Recorded honestly: closing
this PR leaves that refactor undone, which is acceptable because the importer is P1.

## Commits preserved

| Commit | Message |
|---|---|
| `18bf4065c` | chore: tighten importer CI types |
| `b0228b4cc` | Implemented import pipeline |
| `f28e3d2ce` | Changes |

## Successor

The importer's real ownership is the `one-link-product-importer` spec. Per
`SPEC-REGISTRY.md` §D boundary note (2026-09-16), its territory is
`admin.store.import.tsx` plus `import_product_url_as_draft` /
`store_import_marketplace_product` / `store_get_import_status`, and spec 013 does not
implement it.

When that lane resumes, **re-implement the `unknown`-narrowing against current main**
rather than rebasing this branch.

## Note on the PR's own CI claims

The PR body correctly describes the Actions incident: *"no runner, zero executed
steps, and empty log archives"*. That is the same signature independently re-confirmed
in `evidence/ci-health.md` — verdict **RUNNER_DEAD**, **0 successes in the last 200
runs**. The PR's validation numbers (50 tests, ESLint, tsc, build) were local runs;
they are recorded as local, not as CI.

## Effect on the open-PR set

The open set is now PR #10 (Spec 014 Phase-A artifacts) and nothing else that is stale.
PR #1's removal means the open list no longer misreports work in flight.
