# Spec 028 scoped repair state

updated: 2026-11-01 MYT
coordinator: Codex gpt-6.1-sol
phase: B-repair / C-review
branch: codex/028-repair-integrate
baseline: 586c1b18e5b5718688febefc06f6d10e9fb7c5d4
workers: GPT-6.1 Terra, max effort

| Repair | Owner | Status | Evidence / next action |
|---|---|---|---|
| R028-01 fail-closed rails | repair028_server + regressions | LOCAL_TESTED | Root reproduced baseline 5 fail / 4 pass; reviewed fix now 9/9 pass. Full compiler gate still pending. |
| R028-02 atomic recoverable fulfillment | repair028_server + ui + regressions | in progress | Forward-only transaction; shared webhook/manual/recovery; test rollback/retry. |
| R028-03 WhatsApp claim journey | repair028_server + ui + regressions | in progress | Atomic idempotent pending claim before external chat; role/guest tests. |
| R028-04 product-specific rails | repair028_ui + regressions | in progress | Server-resolved product query, realtime and error/loading states. |

Workers edit only assigned isolated worktrees. Coordinator reviews/copies/commits explicit paths. Heavy tests/tsc are serialized; regression worker holds initial RED slot. No live sync claim: this ledger and lane reports are asynchronous.

Integration carry-over: eight original lanes and work/ms-1028 already merged; do not repeat. Six p2 branches await individual review/integration. Full main diff has 14 inherited markdown whitespace defects. Completed base tests are historical until rerun on integrated repairs.

Production SQL requires exact APPLY PRODUCTION SQL. Main release requires exact MERGE MAIN; owner Publishes. Neither authorization is present. No production build, deployment, live payment, mail cleanup or Lovable bot message is authorized here.

NOT DONE: repairs, focused integration gates, p2 integration, migration application, main release and deployed Phase D. Phase D remains NO-GO until exact repaired candidate is deployed and required evidence passes.
Additional confirmed defects (same repair scope): R028-05 live payment_provider enum omits WhatsApp (read-only DB enum query); separate additive migration required. R028-06 createQuotedOrder returns commerce_quote.lines but Checkout read order_items, accidentally sending zero items to the discovery resolver. Both assigned and under repair.
