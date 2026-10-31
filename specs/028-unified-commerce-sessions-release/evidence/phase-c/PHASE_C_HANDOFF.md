# Spec 028 repair handoff — 2026-11-01 MYT

DID: Implemented and root-reviewed R028-01 through R028-07 on codex/028-repair-integrate. Verified code commit: 63815cc46. The original work/028-lz worktree was preserved. Source scope is locally converged; release is NO-GO.

EVIDENCE:
- Root combined run: 16 files, 124 passed / 5 skipped, exit 0. The skipped Docker suite is explicitly not concurrency proof.
- Final order snapshot control: 5/5 pass. Its test source matched the worker SHA256 230C0A44E74794F5841D861132CF3E10671247BF04A2B93236AF87C338404DAD.
- node scripts/verify-session-core-contract.cjs: 39 assertions pass, disposable PGlite only.
- node --max-old-space-size=8192 ./node_modules/typescript/bin/tsc --noEmit: FINAL_REPAIR_TSC_EXIT:0 under the shared compiler lock.
- ESLint exit 0 for the two new production modules. Their final formatting had identical emitted JS ASTs to the tested source. No unrelated legacy lint cleanup.
- review-diff.cjs --base 750d3af9d: 0 blocking / 0 non-blocking; full git diff --check origin/main clean; verify-repo-info passed. Generated repo-info is local compile support, not release identity proof.

Test command: set NODE_OPTIONS to --experimental-loader=file:///<checkout>/src/test/fixtures/028-repair/pinned-runner-loader.mjs; run node ./node_modules/vitest/vitest.mjs run --workspace src/test/fixtures/028-repair/vitest.workspace.ts src/test/028-repair-rails.test.ts src/test/028-repair-fulfilment.pglite.test.ts src/test/028-repair-whatsapp.test.tsx src/test/028-repair-product-rails.test.tsx src/test/028-repair-recovery.test.tsx src/test/fixtures/028-repair src/test/hitpay-webhook-crash-recovery.test.ts src/test/027-payment-integrity.test.ts src/test/hitpay-fulfilment-never-silent.test.ts src/test/hitpay-webhook-idempotency-sandbox.test.ts src/test/022-c2-hitpay-webhook-salts.test.ts src/test/session-core-contract.test.ts --maxWorkers=1 --reporter=dot. The pinned loader addresses an existing shared node_modules runner-version mismatch, without adding a dependency.

API changes:
- getOrderCheckoutRails({order_id, guest_token?}) returns only {rails,limited_by,free}, after owner/valid guest authorization and persisted quote verification. Public product discovery remains separate.
- retryOrderCompetitionFulfilment({order_id,reason,confirm_token?}) previews eligibility/token or confirms the actor-bound recovery. Existing admin_payments_action adds retry_fulfilment using the same authority.
- submitWhatsAppOrderClaim retains ok/payment_id/whatsapp_number and adds created; the transaction is idempotent and chat is never settlement evidence.

Forward-only migration source order:
1. 20261101095500_payment_provider_whatsapp.sql — additive enum; commit this transaction before using its label.
2. 20261101100000_atomic_competition_fulfilment.sql — service-only atomic effect + binding transition and constrained Flex guard.
3. 20261101101000_whatsapp_order_claim.sql — service-only authorized locked claim + commerce audit.
Reconcile earlier Spec 028 prerequisites and live definitions first. Never apply unsafe excluded p2 migrations merely because an old inventory listed them. Missing tracking rows do not prove missing schema objects. Recheck grants, locks, definitions and tracking columns, dry-run safely and read back only after exact owner SQL authorization.

FAILED: Baseline behavioral tests reproduced the intended bugs, including null authorization and old claim-before-effect loss. All final scoped runs above passed; five Docker-only tests were skipped, not passed.
BLOCKED: Production SQL needs APPLY PRODUCTION SQL. Main release needs MERGE MAIN and project guards; owner controls Publish. Source p2 carry-over concerns remain in carryover-review.md. Target database, separate PostgreSQL connections, provider and deployed browser evidence are outstanding.
NOT DONE: No production SQL writes, push, publish, deployment, local production build, live payments, email deletion or Lovable agent invocation. Existing notifications use stable dedupe but device delivery is not guaranteed by source/local tests.
NEXT: Repair/disposition unsafe carry-over requirements, finish migration preflight and owner gates, then execute PHASE_D_PROMPT.md and TEST_MATRIX.md on the exact approved deployed SHA. Do not rerun the eight completed lane implementations. Failed journeys reopen only their affected B -> C -> D repair scope.

Skills table:
| Skill | Actual use | Effect |
|---|---|---|
| spec-implement | Loaded SKILL.md; explicit Spec 028 prerequisites/checklist and scoped tasks | Executed approved repair slices; no feature rewrite. |
| security-review / database-migrations | Worker-loaded workflows; root source/schema review | Service-only grants, fail-closed null checks, real audit constraints, transactional recovery. |
| code-review / receiving-code-review | Root verified proposed findings and actual diffs | Rejected a pre-existing moderator issue; repaired confirmed faults and stale test ownership. |
| speckit-converge | Worker loaded skill and performed read-only task/source audit | Identified and reproduced the final quoted-delivery defect before source acceptance. |
| verification-before-completion | Root loaded workflow and ran gates independently | Kept local, target DB, provider and deployment claims separate. |

Self-score: 8/10 for scoped implementation/local verification; release evidence remains incomplete.
Implementation/convergence hooks: .specify/extensions.yml exists=False; no registered extension hooks were dispatched. Explicit SPECIFY_FEATURE_DIRECTORY with SPECIFY_FEATURE_NO_PERSIST=1 resolved Spec 028 correctly. Source/checklist history preserved. Fresh origin/main fetch after the code commit remained9a387626e. Current source tree is on the local repair branch; no push or deployment proof.
