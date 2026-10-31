# Spec 028 scoped repair state

updated: 2026-11-01 MYT
coordinator: Codex gpt-6.1-sol
phase: SOURCE_CONVERGED / RELEASE_BLOCKED
branch: codex/028-repair-integrate
baseline: 586c1b18e5b5718688febefc06f6d10e9fb7c5d4
verified_code_commit: 63815cc46cd4263ea609ad49d2451196f9155be1
workers: GPT-6.1 Terra, max effort

| Task | Final source/local acceptance |
|---|---|
| R028-01 | Required order, item, variant, product and configuration failures deny checkout; public discovery/free paths retain focused controls. |
| R028-02 | Atomic paid competition RPC; shared webhook/manual helper; explicit actor-bound admin and MCP recovery; rollback and historical retry controls. |
| R028-03 | Authorized idempotent WhatsApp claim precedes chat; truthful pending/error/fallback; existing HitPay resume remains available only for a definite existing-attempt refusal. |
| R028-04 | Server-resolved product methods, realtime/poll fallback, accessible loading/error/unavailable states. |
| R028-05 | Separate forward enum migration before RPCs; no production application. |
| R028-06 | Checkout uses the owner/valid-guest order resolver, not an empty public discovery request. |
| R028-07 | Verified quote and item identities/prices/delivery semantics drive existing orders; current product switches remain effective. |

Root independently observed: 124 tests passed / 5 skipped across 16 files; skipped Docker-backed tests did not prove concurrency or live behavior. Final snapshot-control file passed 5/5 including its added product-switch assertion. Session disposable SQL contract passed 39 assertions. Final serialized TypeScript exit 0. Narrow ESLint on both new production modules exit 0; other changed legacy files were not globally lint-cleaned. Formatting-only final copies had identical emitted JavaScript ASTs (ignoring parentheses). Static review 0 blocking / 0 non-blocking; full origin/main diff whitespace clean; repo-info verifier passed. No local production build.

Read-only convergence audit found the delivery-classification defect, reproduced it, and verified the repair. No further scoped source defect was observed in that bounded audit. This is not an exhaustive no-bugs guarantee or deployed proof.

Release blockers: production migrations (including three new repair files) unapplied; exact APPLY PRODUCTION SQL absent. MERGE MAIN absent; no push, Publish or deployment. Unsafe/conditional p2 source branches excluded, with concrete dispositions in carryover-review.md. Separate-connection PostgreSQL proof and deployed Phase D remain unrun. Original eight lane merges are preserved, not repeated.

Coordination is file-based/asynchronous. Worker snapshots remain in their isolated worktrees; the committed integration branch is authoritative for these repairs. Source acceptance is 7/7; overall Phase C/D release acceptance remains NO-GO.