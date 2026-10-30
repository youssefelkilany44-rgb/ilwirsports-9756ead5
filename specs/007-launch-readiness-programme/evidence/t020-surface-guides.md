# T020 — Surface guides for the inventory-named surfaces (FR-006)

## What was written

The T005 inventory (`registry-inventory.md`) named **71** admin surfaces lacking a
full guide: 66 `not_started`, 1 `compact_only`, 4 `intentionally_excluded`.

T020 covers the 66 `not_started` surfaces, and only those:

- **65 received a `full_guide`.** Each carries all seven C2 clauses — source,
  freshness, action chain, audit trail, empty meaning, warning meaning, next action.
- **1 was recorded as an exclusion** — `notifications` (`/admin/notifications`).
  It is the layout parent of every `/admin/notifications/*` child *and* a retired
  index that redirects to `/campaigns`. It renders only `<Outlet/>`, so a guide
  would have had to invent a source, freshness model and audit trail. Recorded as
  `classification: "redirect"` + `guideStatus: "intentionally_excluded"` with a
  note, following the `audit-legacy` precedent. Its three children
  (`notifications-campaigns`, `notifications-campaign-detail`,
  `notifications-deep-link`, `notifications-monitoring`) each carry their own guide.

The 1 `compact_only` (`funnel`) and the 4 pre-existing `intentionally_excluded`
entries were **not touched** — C4 forbids treating an exclusion as `not_started`,
and the inventory did not name `funnel` for a full guide.

## Where the content came from

Every clause is derived from the route file and the server module it calls, never
from the surface title:

- `exactInputSources` names tables and RPCs the module actually reads. Extracted
  mechanically per module (`scripts/_scan-facts.mjs` and a table/RPC scanner over
  each `*.functions.ts`).
- `emptyMeaning` and `warningMeaning` quote or paraphrase copy that exists in the
  route (e.g. "No enabled links — /play grid would be empty", "The current value is
  unknown, so saving is disabled to avoid overwriting it", "Sandbox — not the live
  store").
- `freshnessModel` follows the route's real `refetchInterval` where present
  (`mvp` 60 s, `webhook-logs` 20 s, `store-audit` 15 s, `store-analytics` 30 s,
  `notifications-campaigns` 20 s, `notifications-monitoring` 15/30/60 s,
  `invite-tokens` 60 s, `deep-link` 10 s, `sandbox-checklist` 4 s, `store` 60 s)
  and `manual` where the surface has no polling.

## Delivery mechanism

The guides live in one `SURFACE_GUIDES` map (split into four `SURFACE_GUIDES_BATCH_*`
consts for readability) and are applied by the `entry()` factory before `...rest`.
This mirrors the existing `PCC_SHEET_COPY` pattern and keeps the entry skeletons
readable. An explicit field on an entry still wins, so nothing already written was
overwritten.

`evidenceStatus` is `source_read_only` on every new guide. **A full guide is not a
claim that the surface was exercised in production** — no live ILWIR MCP session was
available, so no guide claims `verified`.

## Verification

| Gate | Result |
|---|---|
| `src/test/admin-guide-clauses.test.ts` | **103/103 pass** — 100 full guides × 7 clauses, no verbatim reuse of `emptyMeaning` or `firstFounderAction` between surfaces, default-filled negative control still fails |
| `src/test/admin-registry-inventory.test.ts` | **5/5 pass** — inventory lists every non-full-guide admin entry exactly once; summary table agrees with `buildCoverageReport` |
| `src/test/admin-resolver-contextual.test.ts` + `admin-resolver-fallback.test.ts` | **6/6 pass** — resolution unchanged |
| `src/test/admin-globe-and-funnel-guards.test.ts` | **21/21 pass** |
| `tsc --noEmit` | exit 0 |

Runner: `node ./node_modules/vitest/vitest.mjs` (vitest 3.2.7). `npx vitest`
resolves 2.1.9 from the repo root and does not register the jest-dom matchers.

## Coverage after T020

| Scope | Total | Full Guide | Compact Only | Not Started | Excluded |
|---|---|---|---|---|---|
| Admin Operations | 106 | 100 | 1 | 0 | 5 |
| Host Operations | 10 | 0 | 10 | 0 | 0 |
| **Combined** | **116** | **100** | **11** | **0** | **5** |

Host operations remain `compact_only`: their 10 entries were downgraded earlier in
this programme because their guides did not survive the freshness-clause check.

## Test change, stated plainly

`admin-registry-inventory.test.ts` previously asserted **"at least 30 surfaces lack a
full guide"**. That floor encoded the pre-T020 state, so finishing T020 would have
failed it while the inventory was correct. The guard was replaced with a
*stronger* one — id-set equality in both directions plus summary-table agreement
with the live coverage report — and two negative controls (truncated inventory,
duplicated row). A guard should fail when the artifact is wrong, not when the work
is done.

## NOT DONE

- **No guide is `verified`.** All 65 new guides are `source_read_only`. Confirming
  any of them against live data needs the ILWIR MCP, which is absent in this
  environment.
- Host operations remain at `compact_only` (10 surfaces).
- `funnel` remains `compact_only` (1 surface).
