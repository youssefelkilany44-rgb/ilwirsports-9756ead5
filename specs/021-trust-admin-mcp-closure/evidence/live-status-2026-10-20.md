# Live status — 2026-10-20

- Live domain healthy after the owner's Publish: 10 routes 200, no "Internal server error" text (the error in the Lovable
  preview was the editor rebuilding). `/version.json` reports `build: unknown, branch: edit/...` (Lovable-side publish).
- Lovable bot commits a9fcc26c3/363dd9282/c91b48ab6: sessions Mine-tab radius fix (kept), types regen with the 6 new RPCs
  (kept), **A-B-A guard removed a 5th time** → restored in 0027d3050.
- **Live defect found and fixed:** MCP `admin_store_overview` returned `[overview_failed]`; root cause
  `staff_store_overview_totals` cast `''` to the `store_entity_status` enum (22P02). Forward migration
  20261020090000 applied live (dry run, apply, tracking row). Tool now returns 22 products / 114 orders / RM 7,674.
  PGlite fixture corrected to the real enum; a negative control proves the old function fails.
- Production client errors (ilwirsports MCP, read-only): Realtime TIMED_OUT/CHANNEL_ERROR on /store ~420 total (last
  2026-10-19); QUOTE_SIGN_IN_REQUIRED on XP power-ups hit an error boundary (last 2026-10-11);
  QUOTE_ZERO_TOTAL_USE_FREE_CLAIM only on QA fixture qa-free-dua-card; photon wasm 404 (brand images). Carried into
  PHASE_D_PROMPT.md v2.
- Scatter inventory: origin/main is single-rooted, so branch ancestry is meaningless; compared by content. Results are in
  PHASE_D_PROMPT.md §D0. release-notifications-0915 checked: superseded.
