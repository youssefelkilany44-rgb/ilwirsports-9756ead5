# Tasks
## Phase 1: Persistent transactional workflow
- [x] T001 FR-001 workflow definitions, version and command receipt.
- [x] T002 FR-002 daily/weekly and publication audit dispatch, local ordered actions, backoff, cancellation, DLQ and step history.
- [x] T003 FR-003 admin server function and UI source, signed MCP command adapter and registration module.
- [x] T004 SC-001 execute PGlite workflow tests.
## Phase 2: Article backfill and receipt
- [x] T005 FR-004 eligible unlinked source selector, existing worker integration and product version fence.
- [x] T006 FR-005 record CMS transition and expose receipts in existing status MCP.
- [x] T007 SC-001 PGlite publication/backfill and existing lifecycle/MCP regressions.
- [ ] T008 SC-002 integrated registry, schema apply and live scheduler/browser/HTTP/index inspection.
## Phase 3: Convergence
- [ ] T009 FR-002 (partial) canonical source event ID/version and transactional producer from Agent02; bridge current provisional audit adapter.
- [ ] T010 FR-002 (partial) durable per-product generation lease/backoff/DLQ and causal event-to-publication receipt, gallery-version parity and published claim repair.
- [ ] T011 FR-003 (partial) workflow job cursor pagination, explicit retry after dead letter, failure alerts, UI E2E, extended typed conditions/actions and canonical service integration.
- [ ] T012 Round2 5–9 (missing) consent-gated external action adapters, Store Brain metric reconciliation and experiments, marketplace adapters, SEO/internal linking, feed and provider diagnostics; no provider success without receipt.
- [ ] T013 SC-002 (partial) independent full-chain Postgres concurrency, production acceptance, exact deploy SHA; no real customer campaigns in testing.

- [x] T014 Convergence: actor-scoped command receipt lookup and same-request UI recovery; receipt SQL tests passed, UI E2E pending.

## Round 3 convergence against Spec038 T009/T017
- [x] Local workflow pagination, acknowledged failures, bounded retry, persistent MYT execution budget and diagnostic action registry.
- [x] Store Brain captured/refund reconciliation, currency-separated comparable cohorts, returning buyers and unavailable-data state.
- [x] Canonical consumer contract implementation, lease and stale-token fencing, duplicate suppression, same-transaction siblings and independent effect retry. Native contention regression passed.
- [x] Fail closed on feed preview/diff source outage.
- [ ] Agent05 allocate canonical producer/consumer migration versions; integrate real producer then consumer and verify committed chain (fixtures alone insufficient).
- [ ] Complete source/media revision fence and causal article generation, public HTTP/sitemap receipts, automatic stale claim repair.
- [ ] Complete remaining workflow actions, consent, external provider integrations, SEO, attribution, experiments and operational coverage; full integrated TypeScript and live browser/deployment acceptance.
