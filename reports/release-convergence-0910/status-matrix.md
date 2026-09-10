# Release Convergence 0910 Status Matrix

Evidence timestamp: 2026-09-10T06:40:15Z. Candidate branch
`codex/commerce-kernel-convergence-0910`; reviewed source baseline
`821a1432067171baf566177a45e9c04d44fd6fd6`.

| ID | Status | Layer | Source SHA or artifact | Command/URL | UTC | Role/viewport | Expected | Observed | Negative control | Artifact | Remaining dependency |
|---|---|---|---|---|---|---|---|---|---|---|---|
| PAY-REF | PASS | Git/source | working-tree diff | `src/test/release-payment-boundaries.test.ts` | 2026-09-10T05:07:54Z | executor | provider ref and money are bound | source contract and returned-error regression pass | missing ref routes reconciliation in source | test output | deployed DB/provider |
| PAY-CLAIM | PASS | local-fixture | working-tree diff | `src/test/release-payment-boundaries.test.ts` | 2026-09-10T05:07:54Z | executor | returned release error is visible | `{released:false,error}` observed | no-delete negative control covered by existing test | test output | PostgreSQL concurrency |
| MEM-RPC | PASS | Git/source | working-tree diff | `src/test/release-payment-boundaries.test.ts` | 2026-09-10T05:07:54Z | executor | RPC/update failure cannot acknowledge activation | source assertion pass | failed RPC returns 500 and releases claim | test output | sandbox webhook |
| SIGN-ROUTE | PASS | local-fixture | working-tree diff | `src/test/signed-action-route-runtime.test.ts` | 2026-09-10T05:33Z | executor / Vitest handler runtime | GET read-only; POST absolute no-store redirect | 3 route-handler tests pass | valid token without DB fails closed; invalid token not reflected | test output | local/deployed browser |
| SIGN-DB | PASS | Git/source | SQL SHA256 above | `src/test/release-db-contracts.test.ts` | 2026-09-10T05:07:54Z | executor | explicit RLS/grants/outcomes | 2 contract tests pass | client grants denied in proposal | test output | owner apply |
| SIGN-UNIT | PASS | local-fixture | working-tree diff | `src/test/signed-action.test.ts` | 2026-09-10T05:33Z | executor | claim, mutation, audit, replay | 14 tests pass | replay and authorization controls pass | missing table remains fail-closed | test output | owner apply |
| WEBHOOK-W1 | PASS | local-fixture | working-tree diff | `src/test/wave1-money-webhook-handler.test.ts` plus standalone Wave 1/Wave 2/retry rerun | 2026-09-10T05:38Z | executor | exact evidence fulfils; absent evidence reconciles | 22 Wave 1 tests pass; 34/34 standalone webhook/retry tests pass | missing/malformed/wrong money untouched | provider reference negative path | test output | sandbox provider |
| GUEST | PASS | local-fixture | baseline source | `src/test/guest-checkout-payment-resume.test.tsx` | 2026-09-10T05:33Z | executor | frozen order/quote resumes | existing focused tests pass | no provider call | changed cart remains frozen | test output | provider/deployed |
| FULL-UNIT | PASS with explicit external block; 717 files passed, 19 skipped, 1 failed control | local-fixture | working-tree diff | `npm.cmd exec -- vitest run --project unit` | 2026-09-10T05:27Z | executor | complete unit project executes | 717 passed, 19 skipped; 1 live Supabase control failed with network EACCES before PostgREST denial | live control response was `NetworkError`; source suites passed | terminal output | network access to Supabase required for authoritative denial response |
| TSC | PASS | Git/source | working-tree diff | `node --max-old-space-size=8192 node_modules/typescript/lib/tsc.js --noEmit -p tsconfig.json` | 2026-09-10T05:37Z | executor | no type errors | exit 0 | n/a | terminal output | build |
| VITE-BUILD | PASS | Git/source | `.output` build artifact | `$env:NODE_OPTIONS='--max-old-space-size=8192'; npm.cmd exec -- vite build` | 2026-09-10T05:48Z | executor | production bundle transforms | exit 0, 5863 client, 2088 SSR, 5410 Nitro modules transformed | default-heap retry OOMed during Nitro; 8 GB retry passed | terminal output | package prebuild/Bash |
| PACKAGE-BUILD | BLOCKED_EXTERNAL | Git/source | none | `npm.cmd run build` | 2026-09-10T05:15Z | executor | prebuild then Vite | Bash is unavailable on this Windows shell | `bash` command unavailable | terminal output | Bash runtime |
| OWNER-SQL | PASS | Git/source | migration scan output | `node scripts/verify-owner-apply-sql.mjs` | 2026-09-10T05:37Z | executor | owner SQL syntax guard | 516 migrations pass static guard | static only, no apply proof | terminal output | owner DB apply |
| PGLITE-PRECHECK | PASS (scoped) | local-fixture | disposable PGlite 0.5.8 | `node scripts/verify-commerce-migrations.mjs --release-precheck` | 2026-09-10T06:40Z | root | disposable migration precheck | 35/35 behavior cases pass after replay | one connection; partial schema; no multi-session proof | terminal output | full-schema/PostgREST/two-session owner proof |
| MEM-LIVE | BLOCKED_EXTERNAL | provider/DB | none | focused membership test | 2026-09-10T04:59Z | executor | authoritative permission result | network EACCES in sandbox | no live request permitted | terminal output | owner network/DB |
| HITPAY | BLOCKED_EXTERNAL | provider | none | no provider request | 2026-09-10T05:07Z | executor | sandbox payment/webhook | not run by authorization | real provider call prohibited | none | owner authorization |
| DEPLOY | NOT_PROVEN | deployed-runtime | none | no deployed URL | 2026-09-10T05:07Z | executor | exact served SHA | not claimed | local source is not deploy proof | none | owner deploy |
| LOVABLE | NOT_PROVEN | Lovable | none | no editor/Publish action | 2026-09-10T05:07Z | executor | editor and Publish parity | not claimed | Git sync is not Publish | none | owner decision |

## Root post-review correction

The final Astra review rejected two P1 source defects. Root corrected them and reran the focused
set: 126/126 tests across 11 files. Membership initial activation now shares one event id between
the authenticated return and initial active webhook; payment status updates compare-and-set on
the read status. The disposable migration precheck now passes 35/35 behavior cases after replay.
These are local/source proofs only. Production PostgreSQL concurrency, PostgREST roles, HitPay,
deployment, Lovable, and final-SHA TestSprite remain external or owner-gated.

## Push receipt

Before this pointer commit, feature ref `codex/commerce-kernel-convergence` was
verified remotely at `821a1432067171baf566177a45e9c04d44fd6fd6`. Remote `main`
was `8bc6043f6b22ed98c66a5696a962b3d1aa5736cf`. The focused release/QA run
then passed 16 files and 173 tests; typecheck and `git diff --check` passed.
No production SQL, provider request, Lovable Publish, or TestSprite run
occurred. The final feature SHA and main SHA must be re-verified after the
pointer commit and integration.
