# 015 skills table

| Task | Skill | Invoked how | What it changed |
|---|---|---|---|
| T001 | none (mechanical) | coordinator | evidence scaffold (skills-table/blockers/gates) |
| T002 | `tdd` (via coordinator) | baseline gates + tsc negative control | baseline: tsc 0, 13/13 harnesses, 18 known-failing test files recorded in gates.md |
| T011 | `backend-patterns`, `tdd` (coordinator) | resolver + schema + tests written directly | 4 catalogue kinds with default atom sets, overrides, refusals; 89 tests green |
| T010 | `postgres-patterns`, `database-migrations` | Skill tool loaded at task start; patterns applied directly | migration 20261003100000 (capability columns, kind CHECK widen, store_settings singleton, backfill) + PGlite harness; harness PASS x2 idempotent |
| T060 | `backend-patterns`, `api-design`, `tdd` | Skill tool loaded at task start; registry/runner + tests written directly | typed session feature registry, explicit manifest, fail-open hook runner (2 s timeout, before* veto); 12 tests green |
| T064 | `react-patterns`, `react-testing`, `better-ui` | Skill tool loaded at task start; edits + tests written directly | FR-F05 "Spots open" (no guest 0/0), #418 mounted gates in `_tabs.sessions` + `GoldenWeekTeaser`, single empty state; slug immutability proven; 41 tests green (6 files) |
| T010 | `postgres-patterns`, `database-migrations` | agent | capability columns + kind CHECK widen + store_settings singleton + harness (PASS) |
| T060 | `backend-patterns`, `api-design`, `tdd` | agent | feature registry, explicit manifest, 2 s-bounded hook runner; 12 tests |
| T064 | `react-patterns`, `react-testing`, `better-ui` | agent | "Spots open" instead of 0/0, slug immutability proven, #418 client-only time, single empty state; 41 tests |
| T080 | `react-performance`, `accessibility` | agent + coordinator finish | root+standalone+first-launch splash rule, 1200 ms cap, no second H1; 27 tests |
| T012 | `backend-patterns`, `api-design`, `security-review` | Skill tool loaded at task start; module + readiness + tests written directly | one product authority (6 fns, staff gate → service client → `store_audit_log`), capability-aware `evaluatePublishReadiness` (12 reason codes), free price relaxation; `upsertProduct`/`duplicateProduct` delegate; 15 new tests, 99 green, tsc 0 |
| T050 | `postgres-patterns`, `database-migrations`, `security-review` | Skill tool loaded at task start; migration + PGlite harness written directly | presence/proofs/anomaly/secrets/device tables + `geo_distance_m` + `sessions.geofence_m`; scoring in `consume_attendance_challenge` (+`_scanner_geo`), rotating code, review resolve, legacy QR lockdown; harness PASS x2, session-core 39/39 and join-lifecycle green |
| T020 | `postgres-patterns`, `database-migrations`, `engineering-payments-billing-engineer`, `security-review` | Skill tool loaded at task start; patterns applied directly | migration 20261003101000 (3 tables, private `store-digital` bucket with no object policy, grant/revoke SECURITY DEFINER fns + order-status triggers, owner-select RLS) + PGlite harness; PASS, all 15 `verify-*.cjs` green |
