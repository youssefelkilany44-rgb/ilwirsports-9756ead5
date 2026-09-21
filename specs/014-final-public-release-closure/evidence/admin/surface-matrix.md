Task:            T-014-050 (24-surface admin audit matrix)
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        a15fd54ea + this packet
Evidence class:  SOURCE (static, mechanical) — see the DEPLOYED_BROWSER gap below
Verdict:         MATRIX COMPLETE · BROWSER HALF NOT DONE

# Method, and why it is a script

24 surfaces x (what it reads, what its controls do, class, verdict) is roughly 200
hand-observations. At that volume, hand-observation is how invented verdicts get
recorded, so every number below comes from `scripts/admin-surface-facts.mjs`
(read-only; reads route files and their local imports, prints facts, writes
nothing). Re-run it to reproduce this table exactly.

Existence is decided by `fs.statSync`, never by grepping a navigation array —
the task's own negative control, "open the route file, do not trust the nav".

## Two corrections the script caught in itself

**1. Fifteen false absences.** The first version scanned only the route file and
reported `tables(0): none` for 15 surfaces. That looked like a finding and was an
artifact: most admin routes do not call `.from()` directly, they go
`useServerFn(getX) -> @/lib/x.functions.ts -> .from()`. A grep returning zero is
usually a naming mismatch, not an absence — the same trap that nearly recorded a
false "customer order notifications do not exist". Fixed by following imports.

**2. One hop was still not enough.** `preview.cart -> Cart.tsx -> cart.functions.ts`
is two hops, so `preview.cart` still read as "nothing" after the first fix. Now
two hops.

**3. A merged table count flatters every surface.** 14 surfaces reported
`tables=14` — they share one `admin.functions.ts`. DIRECT and HELPER counts are
kept apart below, because a merged number makes a thin surface look like it reads
a dozen tables.

# Existence check — 28 of 28 present, 0 missing

The task says "24 surfaces" and names 28 paths. All 28 exist. The count
difference is that `admin.store.products.tsx` and the `admin.store.products/`
component directory are two entries for one surface, and the four
`admin.store.preview.*` routes plus `admin.store.preview.tsx` are five entries.
Recorded as 28, not forced to 24.

# The matrix

`direct` = read in the route file itself. `helper` = reached through its imports.

| # | Route | lines | direct tables | helper tables | empty state | writes | class | verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | `admin.store.tsx` | 692 | 0 | 14 | yes | delete, upsert | A | Shell with real reads via helpers |
| 2 | `admin.store.products.tsx` | 540 | 0 | 39 | yes | delete, insert, update, upsert | A | The real product surface |
| 3 | `admin.store.products/` | 3961 | 0 | 35 | yes | delete, insert, update, upsert | A | 11 component files, dialogs, audit modal |
| 4 | `admin.store.preview.tsx` | 261 | 0 | 20 | yes | delete, upsert | A | Preview index |
| 5 | `admin.store.preview.product.$slug.tsx` | 13 | 0 | 30 | yes | inherited | A | Thin wrapper — renders the real PDP component |
| 6 | `admin.store.preview.cart.tsx` | 7 | 0 | 41 | yes | inherited | A | Thin wrapper — renders the real Cart |
| 7 | `admin.store.preview.checkout.tsx` | 11 | 0 | 23 | yes | inherited | A | Thin wrapper — renders the real Checkout |
| 8 | `admin.store.preview.order.$id.tsx` | 105 | 0 | 12 | yes | inherited | A | Real reads, renders an order |
| 9 | `admin.store.collections.tsx` | 287 | 0 | 34 | yes | delete, upsert | A | |
| 10 | `admin.store.offers.tsx` | 79 | 0 | 9 | yes | inherited | A | Thin |
| 11 | `admin.store.boosts.tsx` | 621 | 0 | 3 | **no** | none | A | Read-mostly; no empty-state marker found |
| 12 | `admin.store.homepage.tsx` | 613 | 0 | 14 | yes | delete, upsert | A | |
| 13 | `admin.store.settings.tsx` | 753 | 1 | 2 | yes | update, upsert | A | |
| 14 | `admin.store.versions.tsx` | 213 | 0 | 14 | yes | delete, upsert | A | |
| 15 | `admin.store.import.tsx` | 358 | 0 | 1 | yes | none | A | Reads via 1 helper |
| 16 | `admin.store.audit.tsx` | 549 | 0 | 14 | yes | delete, upsert | A | |
| 17 | `admin.store.audit-trail.tsx` | 181 | 0 | 3 | yes | delete, insert | A | |
| 18 | `admin.store.audit-events.$productId.tsx` | 158 | 0 | 3 | yes | delete, insert | A | |
| 19 | `admin.store.health.tsx` | 132 | 0 | 14 | yes | delete, upsert | A | |
| 20 | `admin.store.pdp-check.tsx` | 172 | **0** | **0** | **no** | none | **C** | **Reads nothing** — pure client-side |
| 21 | `admin.store.jsonld-check.tsx` | 159 | **0** | **0** | **no** | none | **C** | **Reads no tables** — only `has_role` |
| 22 | `admin.store.feed-diff.tsx` | 297 | 0 | 1 | **no** | none | C | Interactive diff utility |
| 23 | `admin.store.analytics.tsx` | 476 | 0 | 14 | yes | delete, upsert | A | |
| 24 | `admin.store.automation.tsx` | 145 | 0 | 14 | yes | delete, upsert | A | |
| 25 | `admin.store.brain.tsx` | 655 | 0 | 5 | yes | none | A | Read-only insights |
| 26 | `admin.store.mcp-audit.tsx` | 168 | 1 | 0 | yes | none | A | |
| 27 | `admin.store.mcp-control.tsx` | 234 | 1 | 0 | yes | none | A | |
| 28 | `admin.store.wishlist.tsx` | 245 | 0 | 4 | **no** | none | A | Read-only stats |

**Class D: zero surfaces.** No `class-d-demo-banner`, `data-demo=`, `DEMO_MODE`,
`mockData` or `MOCK_` marker was found in any of the 28. This is the honest
answer to the task's "zero unclassified surfaces" criterion: nothing is Class D
because nothing is demo telemetry, not because the marker was not searched for.

**Class B: zero.** No surface was found carrying a documented projection.

## The three surfaces that genuinely read no tables

Confirmed by opening each file, not by trusting the script's zero:

- **`pdp-check.tsx`** — imports only `createFileRoute`, `react` and `lucide-react`.
  No query, no server fn, no fetch. It is a purely client-side checker.
- **`jsonld-check.tsx`** — calls `validateProductJsonLdFn`, whose only database
  interaction is `supabase.rpc("has_role")` for the admin gate. Validation itself
  runs in-process. Real behaviour, just no table read.
- **`feed-diff.tsx`** — one helper table; the diff is computed in-process.

# How the three feed builders switch on product kind

`src/lib/store-feed-kind.ts` is the single switch:

```ts
export const MERCHANT_FEED_ELIGIBLE_KINDS = ["physical"] as const;

export function isMerchantFeedEligibleKind(kind: unknown): boolean {
  if (kind == null) return true;                       // legacy row = physical
  if (typeof kind !== "string") return false;          // reject, never guess
  return (MERCHANT_FEED_ELIGIBLE_KINDS as readonly string[]).includes(kind);
}
```

The three builders are `toGoogleXml`, `toMetaCsv`, `toTikTokCsv` in
`src/lib/store-feed.server.ts`. `power_up` (an account-bound digital XP
entitlement with no shipping, condition, size or GTIN) is **excluded** from all
three — exporting it into a physical shopping feed would be a channel-policy and
data-correctness defect. The domain is fixed at the database level by
`products_product_kind_check CHECK (product_kind IN ('physical','power_up'))`, so
only `physical` is eligible today. A null kind defaults to eligible so legacy
rows keep the historical shippable behaviour; that never widens to `power_up`,
which is an explicit non-null string.

# How `validate_product_jsonld` / `feed_preview_diff` are invoked today

- **`validate_product_jsonld`** — an MCP tool at
  `src/lib/mcp/tools/validate-product-jsonld.ts`. The admin route
  `admin.store.jsonld-check.tsx` calls the **same rules** through
  `src/lib/product-jsonld-validate.functions.ts`, described in its own header as
  "same rules, same shape, called from the admin route". Errors are hard-blocking;
  warnings are not.
- **`feed_preview_diff`** — an MCP tool at `src/lib/mcp/tools/feed-preview-diff.ts`.
  The pre-publish diff is triggered from
  `admin.store.products/-product-dialog.tsx:1369`, whose comment states it mirrors
  the MCP `feed_preview_diff`. So the admin path **reimplements** the MCP tool's
  behaviour rather than calling the tool.

# NOT DONE — and this is the larger half

- **`DEPLOYED_BROWSER` verdicts are NOT DONE.** The task's browser/runtime proof
  asks for verdicts observed on the deployed build. Everything above is static
  source analysis. It is *evidence*, and it is mechanically reproducible, but it
  is not a browser observation and is not claimed as one.
- **"What its controls do" is therefore only partially answered.** The script
  counts writes and buttons; it does not open a dialog and watch what happens.
  Per-surface control behaviour needs the deployed walkthrough.
- **Blocked on the same gate as everything else:** the deployed build predates
  Wave 2/3 work (`GIT != LIVE`), so a browser pass today would verify the old
  build, not this branch.
- **013 T102 remains open** until the browser half exists.
