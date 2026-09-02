# Contract — Admin registry entry and its guide

The contract FR-001, FR-002, FR-003 and FR-006 are measured against. A surface either
satisfies every clause or it does not qualify for `guideStatus: "full_guide"`.

## C1 — Resolution

| # | Clause | Negative control that must also pass |
|---|---|---|
| 1 | Every reachable admin route resolves to exactly one entry | A nonsense admin path resolves to **no** entry, not to a nearest match |
| 2 | A contextual entry identified by the URL wins over its parent | The parent URL alone must **not** resolve to the contextual entry |
| 3 | A sheet parameter without its required identifier falls back to a safe parent | It must **not** resolve to a detail guide |

Resolution is proven by probing the URL and asserting the resolved entry id — never by
reading the registry definition. A route can look correct in source and resolve wrongly
at runtime; this programme has already shipped a handler that compiled and returned 404.

## C2 — Guide completeness

`full_guide` requires all seven clauses present and specific to the surface:

1. **source** — the named table or function the surface reads
2. **freshness** — how current the data is and how the reader can tell
3. **action chain** — what each control does, end to end
4. **audit trail** — what is written when an action runs, and where to read it
5. **empty meaning** — distinguishes "no data yet" from "filtered out" from "you lack permission"
6. **warning meaning** — what each warning indicates, and its severity
7. **next action** — what the operator should do next

**Filler is a failure, not a partial pass.** A clause restating the surface's title, or
generic text that would read identically on another surface, fails the clause. This is
`progress.txt` §N ("no generic documentation filler") and constitution principle 2.

## C3 — Counting

The registry's own coverage scanner is the only authority on counts. A text scan of the
file is not — three scanning methods disagreed during planning (see research.md R1).

The inventory FR-001 produces must carry a **control**: it fails if fewer than a floor
number of entries parse, so the report can never pass vacuously by matching nothing. This
mirrors `src/test/all-routes-mounted.test.ts`, which fails if fewer than 300 route files
parse.

## C4 — What this contract does not permit

- Marking a guide complete from metadata alone.
- Counting a surface as guided because its parent is.
- Writing a guide for a surface FR-001's inventory did not name.
- Treating `intentionally_excluded` as equivalent to `not_started` — it is a recorded decision.
