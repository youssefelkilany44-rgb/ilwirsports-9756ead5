# R10 Agent04 — free-product journey admin UI

## Scope and implementation

Requirement slice: R5-07 frontend integration for the existing free-product journey authority. This source package does not close the complete journey or growth program.

- Worktree: D:/app/ilwir-omnicommerce-agent04-journey-ui-r10.
- Branch: feat/omnicommerce-04-journey-ui-r10.
- Base: 734e93ac06ad0a88798a258af7a29b381f0aafdb.
- Sole implementation writer: /root/analytics_report_truth, under the explicit shared-bus R10-AGENT04-JOURNEY-UI-CLAIM.md transfer. Parent coordinates review/integration; Agent05 owns production.
- Earlier analytics9fc6 worktree remains frozen.

The new strict-admin reader `src/lib/free-product-journey-admin-read.functions.ts` exposes an ordered exact-count source page of 50 from `commerce_free_reward_policies`, matching exact-count `products(id,title)` names, and the selected source's validated current policy/revision. Missing counts, truncated pages, duplicate IDs, missing/mismatched names and malformed policies return unavailable. A verified absent policy is separate from a read failure. Each service-role read requires actual boolean admin/super_admin evidence first.

`src/components/admin/FreeProductJourneyPanel.tsx` uses the actual auth hydration hook, actor-scoped query keys and a separate cache scope for each mounted actor session. Auth changes unmount private selections and controls. Session-incarnation checks fence async mutation completions, including A → B → A. Queries disable automatic retries and discard unused data immediately.

Policy editing requires a fresh read, an exact draft preview and a separate save action through the existing authority. It submits the exact `expected_revision`, or null only for a verified new policy. Saving an enabled policy is labeled “Save and pause policy”; every save creates a disabled revision. No activation is exposed. An uncertain save locks the form until a successful current-policy reload. Pending writes are singleflight.

Account receipts use the existing exact-account reader/cancellation authority. The UI rejects another account's receipt. Cancellation requires review then confirmation and an actual readable receipt after uncertainty before another attempt. Provider acceptance is explicitly separate from inbox/device delivery.

The actual route `src/routes/admin.store.automation.tsx` has exactly one import and one render of the panel beneath the existing workflow panel. The route guard is unchanged.

## Verified local evidence

- PID44752 completed exit0. Existing Windows Vitest unit/happy-dom environment, one worker, `NODE_OPTIONS=--max-old-space-size=512`. No dependency installation or environment replacement.
- Command: `node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/038-free-product-journey-admin-read.test.ts src/test/038-free-product-journey-panel.test.tsx`.
- Result: 39/39 tests, two suites: 24 actual reader cases and 15 real-render cases. Vitest duration6.04s, start2026-11-25 09:33:48MYT. Shared-bus log: R10-AGENT04-JOURNEY-UI-focused-01.log.
- Real-render tests use the actual useUserId and QueryClient observers. They cover hydration/sign-out; actor/session cache isolation; A/B/A pending reads and mutation completions; unavailable versus empty; stale/refetch failure hiding; exact reviewed revision/content; enabled-policy pause; invalid duplicate days; uncertain save/cancel receipt recovery; account matching; provider-versus-delivery wording.
- Prettier and strict ESLint `--max-warnings 0` passed for all four new source/test files before the suite in PID44752.
- Route lint compared with exact base: four baseline findings, four candidate findings, zero introduced. PID23064 exited0. Shared-bus JSON: R10-AGENT04-JOURNEY-UI-route-lint.json.
- `git diff --check` passed exit0. An interrupted route-lint attempt had no recorded start, output file or active matching Node process; this was checked before completed PID23064. Passing unchanged tests were not rerun.
- The final static diff-scanner receipt and exact candidate SHA are recorded in shared-bus R10-AGENT04-JOURNEY-UI-STATE.json. The scanner is not an independent review.

## Contracts and migration dependencies

No SQL, migration, worker, write function, journey contract, native fixture, central MCP registration, charge, reward or transport change. No new feature flag.

Dependencies: existing Agent02 free-reward core plus the root-reviewed compatible free-product journey candidate. The base journey SQL explicitly grants service_role SELECT on `omni_free_journey_policies`; its current columns match this getter. Parent separately verified Agent02's reward-policy SELECT grant. Root's later concurrency correction must accompany the compatible journey release; this child did not modify or independently test it.

- Source input: `{page: integer >= 0}`, default0, maximum100000. Output: `{sources:[{id,title}],page,total,has_more}`. Exact source rows and their product names must all be verified.
- Current-policy input: `{source_product_id: UUID}`. Output is `{state:"not_configured",policy:null}` or `{state:"configured",policy:FreeJourneyAdminPolicy}`. The policy carries source ID, enabled, revision, channel, locale, stages, configuring actor and timestamps.
- Existing save/read/cancel contracts are unchanged. Central MCP registration remains Agent01-owned; no new tool was registered.

## Independent review and release acceptance

Ready for actual independent review of the pinned commit. Parent records the reviewer verdict and integrates only the reviewed package. Integrated TypeScript and protected release guards require the shared lease. No full TypeScript, local production build, push, production SQL, customer message, activation or deployment was performed by this child.

Agent05 acceptance after compatible schema and exact release deployment:

1. Use an approved admin QA identity at /admin/store/automation, including cold hydration and account changes. Verify real source/current-policy reads and unavailable-versus-empty behavior.
2. On an approved isolated QA source, preview then save disabled and verify the actual saved revision. Do not pause a customer's active policy as a test. Verify this operation does not activate/send.
3. Read an approved exact QA account's journey. Verify MYT times and provider acceptance versus unverified delivery. Exercise cancellation only in the authorized QA flow and verify its receipt.
4. Verify keyboard/focus behavior and 375px/desktop layouts in the deployed browser. Actual viewport, assistive-technology and measured-performance evidence remains outstanding; happy-dom is not browser acceptance.

## Skills actually loaded

| Skill | Invoked how | Applied guidance |
|---|---|---|
| wb-workbuddy | Read C:/Users/joo/.claude/skills/wb-workbuddy/SKILL.md | Selected installed specialist instructions; implementation remains separate from independent review. |
| engineering-frontend-developer | Read all of C:/Users/joo/.claude/skills/engineering-frontend-developer/SKILL.md | Checked native labeled controls, semantic loading/error states, mobile control sizing and real interaction tests. Browser/performance claims require separate evidence. |

NOT DONE: independent review, integration gates, production schema/release/Lovable receipts and signed-in live acceptance. Next action after pinning: parent review of that exact commit, then coordinated integration. Owner action: none.
