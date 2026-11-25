# Product-launch approval rejection integration

Parent candidate: a81b5a0752894310ba9eb6ecd92fce067518f23b. This narrow adapter correction connects the reviewed producer candidate's product-source and admission-cap checks to the existing canonical approval backend and dialog.

The backend preserves only these five exact SQL rejection codes: mcp_product_launch_cap_reached, mcp_product_launch_cap_unavailable, mcp_product_launch_source_changed, mcp_product_launch_source_invalid, mcp_product_launch_draft_immutable. Other RPC messages remain sanitized, including a private message beginning with a known code. No prefix matching, private SQL detail, alternate approval path, token signing or audience behavior was added.

The dialog explains each definite product rejection and retires that preview/token. The administrator must close the review and inspect the current campaign/product before a fresh preview or launch draft. It does not label a rolled-back policy rejection as an unresolved approval or offer an automatic retry. Unknown transport/receipt failures retain the existing explicit same-token reconciliation flow, which reads the existing nonce before a new mutation. Neither flow implies provider acceptance or device delivery.

## Verification

Windows PID38096, test start 2026-11-25 09:35:04 MYT, exit0:40/40 tests in3 suites. Six new actual backend cases verify the exact allowlist, unchanged confirmation/nonce behavior and private-message sanitization. Five new actual rendered-dialog cases verify actionable text, no extra calls, no fabricated approval receipt and retirement of confirmation/reconciliation buttons after definite rejection. The existing unknown-response same-token reconciliation and actual campaign-center adapter tests still pass.

```text
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/038-push-campaign-approval.test.ts src/test/038-push-approval-review.test.tsx src/test/038-campaign-center-approval.test.tsx
```

Node heap512MB; existing frozen dependency and happy-dom environment retained. No local production build. Formatting-only differences reported by the repository ESLint formatter in one test were fixed; no behavior changed after the functional run. Final exact rule/message/severity comparison against parent: backend31->0 findings, dialog44->1 existing hook dependency warning, backend test70->3 existing any findings, dialog test38->0; zero new lint findings. No lint rule or test assertion was suppressed. PID46276 exit0 also ran required `node scripts/review-diff.cjs` (306 files vs origin/main; zero blocking/nonblocking findings) and `git diff --check` exit0. Focused and lint receipts are in evidence/r10-mcp-producers/approval-errors-*.json.

No SQL, database flag, production write, provider send, schedule, push or deployment is changed by this adapter package. Independent review of the exact committed adapter delta, full serialized repository guard and Agent05 integrated release/live acceptance are still required.
