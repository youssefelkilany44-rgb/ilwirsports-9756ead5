# Phase C2 — store MCP scenarios

Date: 2026-10-28. Worktree `w-ms-1028`, branch `work/ms-1028`.
Evidence class: **LOCAL_TESTED**. Nothing in this file is LIVE_DB_PROVEN or a
deployed-SHA check.

## C2-06 — a failed audit is surfaced, never silent

`auditProductMutation` (`src/lib/store/product-authority.server.ts`) never
blocks a mutation: the write already happened, and refusing it afterwards would
misreport the state of the store. It returns `{ audit_failed: true, trace_id }`
instead, and the product-authority server functions spread that into their
result. The MCP tools then build a curated payload, so the flag has to be
hoisted explicitly — otherwise an operator whose audit row failed sees a clean
success.

`withAuditOutcome(source, payload)` in
`src/lib/mcp/tools/_safe-store-error.ts` is that hoist: it keeps the curated
payload byte-identical and adds `audit_failed: true` (plus `trace_id` when the
source carries one) only for a literal `true`.

| Tool | Hoisted | Where |
|---|---|---|
| `store-create-product-draft` | yes | success payload after `createProductDraft` |
| `store-create-product-from-json` | yes | success payload after the JSON create |
| `store-attach-digital-asset` | yes | both success returns (draft and live) |
| `store-update-live-product` | **added 2026-10-28** | success payload after `updateProductDraft` |
| `store-update-product-draft` | yes | success payload |
| `store-set-variants` | yes | success payload |
| `store-set-product-active` | yes | success payload |

Note on `store-update-live-product`: the tool already returned a hard error when
its *own* `logAdminMutation` for a price change threw
(`audit_failed_after_write`). The case that was dropped is the one inside
`updateProductDraft`, which returns rather than throws.

Proof: `src/test/022-c2-06-audit-failed-surfacing.test.ts` — 14/14.
- 5 unit cases on `withAuditOutcome` (clean payload untouched, hoist with and
  without a trace id, only literal `true` counts, null/undefined source).
- 7 per-tool source pins, including the new `store-update-live-product` row.
- 2 contract pins: the authority still spreads `...audit` (at least 4 sites),
  and `auditProductMutation` contains no `throw`.

Negative control: replacing `withAuditOutcome(row, {` with `row, {` in
`store-update-live-product.ts` reddens exactly the new pin (1 failed, 13
passed). Restored byte-identically
(md5 `20b57d5268d199e3cfb457e2bac37340`).

## C2-07 — store MCP coverage

The coverage question was "does the store surface actually exist behind MCP?".
It does, and it is now pinned by count rather than by inventory prose.

`src/test/all-mcp-tools-registered.test.ts` — 3 cases, all green:
- 11 helper files (`_`-prefixed) under `src/lib/mcp/tools/`
- 150 tool files, 150 net tool identifiers, 150 registered identifiers

That is the whole registry, so a store tool cannot be silently dropped from the
server without the count moving. It does not prove any individual store
scenario end to end — that is Phase R work against a deployed SHA.

## What is still not proven here

- No MCP call was made. These are source pins and pure-function tests.
- No product was created, edited or published against a live database.
- The audit-failure path was not exercised against a real failing
  `logAdminMutation`; the contract is pinned at source level.
- Deployed-SHA behaviour, including the MCP HTTP surface, is unverified.
