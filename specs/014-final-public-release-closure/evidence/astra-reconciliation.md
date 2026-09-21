# ASTRA lossless-convergence reconciliation

**Date:** 2026-09-22
**Scope:** the four ASTRA findings raised before FINAL_PR_SAFE. Method is
patch-equivalence and byte comparison — never commit counts, never assumption.

---

## 1. Historical commit `9cfa0939` — `LOW_STOCK_THRESHOLD` mock additions

**Verdict: ACTUALLY_REQUIRED — patch brought forward.**

`9cfa0939` is not an ancestor of HEAD and `git cherry HEAD 9cfa0939` returns
`+`, so the patch is genuinely unmerged. But "unmerged" is not "required", so
the dependence was measured rather than assumed.

The commit adds `LOW_STOCK_THRESHOLD: 10` to the `vi.mock("@/lib/store-badges")`
blocks in test files. The real export lives at `src/lib/store-badges.ts:15`.
`src/components/store/ProductDetail.tsx:1307` **reads that symbol from the
mocked module**, so any test that (a) mocks `store-badges` without the key and
(b) renders `ProductDetail` runs the low-stock branch against `undefined`
instead of `10`.

Enumerating every file that mocks `store-badges` against the export list:

| File | Mocked the key? | Renders ProductDetail? | Verdict |
|---|---|---|---|
| `pdp-restock-notify.test.tsx` | **no** | yes | **FIXED** |
| `store-quick-add.test.tsx` | **no** | no (imports the add-to-cart path only) | **FIXED** (parity) |
| `lane-e-p2-mobile-fixes.test.tsx` | yes | — | already correct |
| `store-pdp-buy-now.test.tsx` | yes | — | already correct |
| `store-resilience.test.tsx` | yes | — | already correct |
| `store-shipping.test.tsx` | yes | — | already correct |

`commerce-events.test.ts` — also touched by `9cfa0939`, but its hunk there is a
**consent seed** (`window.localStorage.setItem("ilwir.ads_consent", "granted")`
in `beforeEach`), not a store-badges mock. That line is **already present** in
HEAD; no patch needed.

**Applied (smallest correct patch, value matching the real export):**

```
  BADGE_LABEL: {},
+ LOW_STOCK_THRESHOLD: 10,
  topBadge: () => null,
```

in `pdp-restock-notify.test.tsx` and `store-quick-add.test.tsx` only. No
production file touched. Not a cherry-pick — the commit's other hunks were
individually verified as already present.

**Affected suites re-run: 7 files / 83 tests — all pass.**

---

## 2. Historical commit `ba9abce7` — attendance registry description

**Verdict: DOCUMENTATION STALE — description updated, behaviour untouched.**

The current implementation consumes a one-time challenge:

- `src/lib/attendance.functions.ts:348` calls `consume_attendance_challenge`
  (mode `host_scan`).
- The stamp happens **inside** the SECURITY DEFINER RPC body
  (`supabase/migrations/20260918090000_attendance_qr_challenge_authority.sql`),
  which re-verifies host authority, binding, expiry, single-use, the unlock
  gate, and session liveness under row locks.
- `stamp_verified_attendance_by_host` — the older token-only stamp RPC — does
  not appear in `src/` or `supabase/` any more. `ba9abce7`'s own answer is
  itself stale relative to the challenge RPC.

The registry entry **QR Scan (Host)** in `src/lib/admin-operations-registry.ts`
still described the obsolete direct PostgREST write
(`attendance.functions.ts:229`) as the canonical attendance write.

**Changed — `auditDestination` and `notes` of that one entry, text only:**

- Canonical write is now described as stamped inside `consume_attendance_challenge`
  called from `attendance.functions.ts:348`, with the RPC's guarantees named.
- Explicitly records that `runScan` performs **no** direct PostgREST UPDATE of
  `attended_at`, and that the pre-challenge direct write and
  `stamp_verified_attendance_by_host` are both **retired** from this path.

No RPC, no source file, no test behaviour changed. The description now matches
what the guard suites already pin:

- `attendance-challenge-authority.test.ts` — asserts the RPC is the only writer
  and that direct writes are absent.
- `attendance-verification.test.ts` — asserts the server fn does not stamp.
- `session4-attendance-trust-boundary.test.ts` — asserts the trust boundary.

**Guard suites re-run: 3 files / 35 tests — all pass.**

---

## 3. Worktree audit — every tracked/staged change classified

Method: for each tracked/staged path, compare the worktree blob and the index
blob against the blob at `impl-014-closure` HEAD. Identical → already in the
implementation. Different → resolve the blob against all history
(`git log --all --find-object=<blob>`) to prove it is an older, superseded
revision rather than new work.

| Worktree | tracked-dirty | already-in-impl | superseded | **UNKNOWN** |
|---|---|---|---|---|
| convergence-0917 | 225 | 222 | 3 | **0** |
| release-final-2026-09-20 | 35 | 7 | 28 | **0** |
| release-notifications-0915 | 6 | 6 | 0 | **0** |
| release-refunds-0915 | 3 | 3 | 0 | **0** |
| hitpay-cas-patch | 1 | 0 | 1 | **0** |
| impl-014-closure | 4 | 4 | 0 | **0** |
| release-main-merge | 0 | 0 | 0 | **0** |
| final-money-detached-0914 | 0 | 0 | 0 | **0** |

**`UNKNOWN_NEW = 0`.** No tracked or staged change in any worktree is
unaccounted for.

> **Note on the classifier's buckets.** The mechanical pass emits
> `ALREADY_IN_IMPLEMENTATION` / `HISTORICAL_SUPERSEDED` / `UNKNOWN_NEW`.
> `UNKNOWN_NEW` means *no commit in any ref contains this exact blob* — which is
> also the signature of a **freshly generated** artifact, because a brand-new
> output has no history yet. Each `UNKNOWN_NEW` was therefore resolved by hand
> rather than reported as a risk. All 4 in this repo are generated (below).

### `GENERATED_DISPOSABLE` — the 4 files in `impl-014-closure` itself

These are Codex's build/QA output living in the same worktree, not release work:

| File | Proof it is generated |
|---|---|
| `public/version.json` | Written by `scripts/bump-version.mjs:112` on every `prebuild`. The `build` field is a **pure function of HEAD** — verified: `build == git rev-parse HEAD` exactly (`d1abfaf6d`). Regenerated, never authored. |
| `public/sport-hub-qa-report.json` | Byte-identical to `reports/sport-hub-qa.json`; both written in the same instant (mtime `03:41:52.667769` on both), same 38 rows. Same generator, mirrored output. |
| `reports/sport-hub-qa.json` | As above. |
| `public/sport-hub-qa-history.json` | Bounded **rolling window of 90 entries**. Worktree vs HEAD: 9 dropped, 9 added. The dropped 9 are the **oldest** (`2026-08-24T08:49`–`12:01`); the added 9 are the **newest** (`2026-09-20T19:59`–`2026-09-21T19:41`). Proved ordered: every dropped entry predates every added entry. Retention window, not lost work. |

None of these four are release work. None are staged. Nothing was discarded —
they are left exactly as found.

### What the non-trivial ones actually are

**release-notifications-0915** (6 files, 148 insertions) and
**release-refunds-0915** (3 files, 192 insertions) are the two that looked like
real unmerged work. All nine files are **byte-identical** to files already in
this branch (`diff` exit 0 on every one, including the hub, both hooks, and all
three test files; and both refund libs plus their test). The realtime-hub storm
fix reached this branch as `9a3741e89`; the refund concurrency work is present
in `src/lib/refund/`. Classified **ALREADY_IN_IMPLEMENTATION**.

**release-final-2026-09-20** stages 11 files that *reduce* code
(−675 lines, −112 insertions). It reverts `ProductGallery.tsx` back to the
pre-fix markup and deletes `product-capabilities-atoms.test.ts` and
`pdp-gallery-p0-gaps.test.tsx` — i.e. it undoes T-014-023/T-014-030 from an
older base. Every one of its **22 staged deletions** was checked individually
against `impl-014-closure` HEAD: all 22 still exist there. Classified
**HISTORICAL_INTENTIONALLY_SUPERSEDED**. Nothing was brought forward.

**convergence-0917** — 222 of 225 files are `test-results/` and the three
`sport-hub-qa*` artifacts (regenerated QA output). The 3 superseded are QA
JSON blobs from an older run.

**hitpay-cas-patch** — the single tracked change is `public/version.json`, a
build stamp naming an older branch/SHA. Disposable.

### Cleanup

**No worktree was cleaned, reset, stashed, or deleted.** All 8 remain as found.

---

## 4. Final PR safety

| Gate | Result |
|---|---|
| `LOST_PATCHES` | **none** — `UNKNOWN_NEW=0`; all 22 release-final staged deletions still exist in impl HEAD; the 4 generated blobs proved to be regeneration |
| `DIRTY_UNACCOUNTED_WORKTREES` | **none** — 8/8 worktrees fully classified |

**FINAL_PR_SAFE: YES** (for the source-close PR as a review artifact).
Merge and publish remain owner-gated — see the PR body and OG-203/OG-204.

---

## What this document cannot prove

- It cannot prove that a *future* write to one of these worktrees will not
  introduce new work. The classification is a snapshot of this audit.
- `HISTORICAL_SUPERSEDED` is proven by blob identity against history, not by
  reading the author's intent. In the release-final case the revert direction is
  unambiguous (it deletes tests and restores older markup), but the label
  describes *what the content is*, not *why* it was staged.
- The two `LOW_STOCK_THRESHOLD` fixes are `SOURCE+TESTED_LOCAL`. They are test
  fixtures, so there is no deployed-behaviour half to prove.
