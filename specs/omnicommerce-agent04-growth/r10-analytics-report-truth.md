# R10-ANALYTICS: Admin report currency and mode truth

## Candidate and ownership

Agent04 implementation child `/root/analytics_report_truth`; isolated branch `feat/omnicommerce-04-analytics-followup-r10`, based on `c5430434c9af4acf9e5431e3f6d2199b4847b3fb`. Maintained root and older analytics worktree are untouched. This is a bounded read-only report correction within R10-ANALYTICS / R5-09 / D17. It does not close full app-wide analytics acceptance.

## Implemented behavior

- Shared `isLiveOrder` now accepts only immutable original `payment_mode === "live"`. A capture never supplies missing mode evidence. Free, sandbox and unknown orders remain explicit in cohort coverage.
- New pure `store-analytics-report.ts` reuses existing Store Brain currency and capture/refund reconciliation. Both existing `getStoreAnalytics` and `admin_get_store_analytics` use the same financial projection, item metrics, event classification and ratios. No alternate money writer, capture, refund or reward implementation.
- Exact order reads include original currency and all modes for coverage. Monetary compatibility fields require one verified currency; mixed/empty/unknown sources yield nullable amounts with explicit state. The report retains per-currency rows, including unavailable unknown currency buckets. A selected known currency remains an explicitly scoped subset when other currencies are unavailable.
- Existing selected-currency capture/refund hard failures remain intact, including `analytics_unverified_refunds` in MCP. Missing capture, conflicting captures, unreconciled refunded state and provider-ambiguous refunds cannot become numeric totals. A processing request on a still-paid order does not subtract an unconfirmed refund, preserving the existing authority.
- Browser money signals are excluded from the funnel; only the exact-count server money ledger supplies checkout and payment outcomes. Live, sandbox/preview, free and unknown event modes remain separate. Counts are events, not unique people. Guest/account event cards no longer aggregate unqualified event amounts as revenue.
- Undefined denominator, missing previous period and zero previous baseline return null percentages. Known settled zero remains zero. Missing paid-order line evidence is unavailable, not zero units or empty products.
- Dashboard currency selector, disclosure table and CSV use the same projection. CSV records currency/state and net/refund basis; with no selected scalar, each observed currency gets its own row. Per-version event rows have no inferred revenue. Spreadsheet escaping and object-URL cleanup remain intact. The selector captures its value synchronously before router state evaluation.
- Preview-order reads now use exact-count pagination and explicit currency, with simulated totals labelled separately. MCP low-stock filters now match the existing published/active/physical admin filters; no inventory mutations. Existing admin stock query and its source guard are retained.

## Contract handoff to Agent01 / Agent05

Existing MCP tool name and authorization are unchanged; shared registry/OAuth/transport files are untouched. Agent01 must carry these existing-handler output changes through its typed output schema:

- Optional input `currency`: uppercase three-letter string.
- Top-level `revenue_cents`, `aov_cents`, `paid_orders` and financial/count fields in `metrics` may be null. `currency` is explicit. `metrics.state` and `metrics.item_state` explain unavailable slices.
- `finance`: `{ state: reconciled | unavailable | select_currency | empty, reason: string | null, currency: string | null, currencies: string[], by_currency: BrainFinanceRow[], coverage, basis: order_creation_cohort }`. `by_currency[].currency` also retains invalid/unknown source labels, so do not restrict that evidence field to three-letter codes.
- `coverage` includes current/previous order records, explicit live orders, excluded sandbox/free orders, unknown original modes and unverified currencies across both periods.
- Existing `funnel` and `preview_funnel` remain; new `free_funnel`, `unknown_funnel`, and `guest_vs_authed_by_mode` expose distinct modes. Ratios are nullable; event counts remain integers. Guest/account event `revenue_cents` is null with `revenue_state: unavailable_from_event_source`.
- Top products retain title/units/gross line value and now include currency. Gross lines and active-paid AOV/units are not labelled as net cash flow. Gross/net finance retains verified fully refunded captures, preserving prior definitions.
- The UI server also returns four explicit event/order buckets, currency-aware simulated preview metadata and per-version mode counts. Shared public/ingestion event semantics are unchanged.

No migrations, migration checksums, production SQL or feature flags are required by this package. `orders.currency` and `preview_orders.currency` already exist in the pinned schema. No live-money activation, provider requests, customer sends, campaign activation or Lovable operation occurred.

## Verification

Windows dependency junction reuses the existing maintained-root `node_modules`; no install, lockfile change or local production build. Vitest uses the existing unit/happy-dom environment, one worker, 512 MB Node heap.

Final functional command:

```text
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/omnicommerce-analytics-report-truth.test.ts src/test/omnicommerce-analytics-report-surfaces.test.ts src/test/omnicommerce-analytics-report-ui.test.tsx src/test/store-analytics-revenue.test.ts src/test/omnicommerce-brain-finance.test.ts src/test/037-analytics-stock-eligibility.test.ts src/test/028-r015-store-analytics-copy.test.ts
```

**71/71 tests across seven suites passed, exit 0**, final functional PID 46700. Tests include mixed/unknown currency and original modes, actual UI-server/MCP parity, source failures, authoritative event deduplication, exact-count pagination (including 5,001 orders and capped preview pages), capture/refund reconciliation, undefined ratios, real rendered currency control and actual CSV download button. Existing old028 assertions remain unchanged; synthetic order fixtures now explicitly supply MYR. Stock source assertion remains unchanged.

Strict ESLint is applied to the new report, domain MCP handler, dashboard and three new regression suites. The large shared owner file, money-event reader, revenue helper and legacy test are additionally compared against c543 for newly introduced lint violations, preserving unrelated existing findings. An isolated strict TypeScript program covers the pure report and its local dependencies only; this is not full-app TypeScript or release guard proof. Logs and exact exit receipts are in the Agent04 bus under `R10-AGENT04-ANALYTICS-REPORT-*`.

Initial tests found and corrected a currency-control event-lifetime defect. A pending-refund fixture was corrected to exercise the actual unverified provider state, with a separate positive pending-versus-settled test. Expanded legacy tests enforced restoration of the existing selected-currency reconciliation error contract. No test assertions were disabled or release protections weakened.

## Review and remaining acceptance

Independent review of the pinned commit is required and is coordinated by parent Agent04. The lightweight `review-diff.cjs` result is a separate scanner, never an independent reviewer. Parent/Agent05 must run the serialized full TypeScript / pre-push guard and required remote/off-machine checks after integration. This child does not push or publish.

After the exact reviewed release is deployed by Agent05, use an approved signed-in admin to verify `/admin/store/analytics` at mobile and desktop widths: select a known currency, compare gross/refund/net against the authoritative order-creation cohort, export CSV, inspect unknown/free/sandbox counters, verify zero-denominator N/A and capture-error UI, and invoke the existing MCP tool for the same range/currency. Verify source import, deployment ID, served SHA and live journeys separately. No signed-in production acceptance is claimed here.

## Skills actually loaded

| Skill | Invoked how | Effect |
|---|---|---|
| wb-workbuddy | Read installed SKILL.md | Selected the actual WorkBuddy tracking specialist; respected tooling and source boundaries. |
| wb-expert-ad-tracking-technical-expert | Read installed specialist SKILL.md | Applied source-of-truth reconciliation, event deduplication, explicit currency and privacy-safe aggregate reporting. |

The existing Spec038 canonical requirement and lane instructions were read. No new feature or replacement Spec Kit workflow was created. Native DB contention tests are not applicable to this read-only package; target database and live browser evidence remain separate release work.

### Final local gate receipts

Owned-file strict ESLint exit 0. Baseline-preserving comparison against c543: shared store-admin 164 existing errors -> 128, money-event reader 1 -> 1, revenue helper 0 -> 0, legacy 028 fixture 10 -> 10; zero newly introduced violations. Isolated pure-report strict type check: zero diagnostics, exit 0. `node scripts/review-diff.cjs --base c5430434c9af4acf9e5431e3f6d2199b4847b3fb`: 12 files, zero blocking/nonblocking findings, exit 0. `git diff --check` exit 0. Final local-gate PID29608 completed exit 0; no child validation process remains active. The exact-count reads are separate queries, not a claim of a single transactional snapshot across tables. Full-app type checking, pre-push guard, remote build and actual independent review remain parent/Agent05 gates.
