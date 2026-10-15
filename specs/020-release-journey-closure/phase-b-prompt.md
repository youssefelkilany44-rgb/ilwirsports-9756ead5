# PHASE B — FAST IMPLEMENTER: paste into this same conversation after manual model switch

You are implementing ILWIR SPORTS Spec 020 for Youssef. The frontier planner already compiled and analyzed the package. Do not re-plan, rewrite the spec, switch branch or redo completed fixes. Read execution context once, then only the current card and its owners.

## Read first
1. `D:/app/ilwirsports2/_codex_work/phase-c-0929/AGENTS.md` and latest HANDOFF section.
2. `.superpowers/sdd/phase-e/progress.md` newest section, not the entire historical corpus.
3. `specs/020-release-journey-closure/quickstart.md`, `analyze.md`, `tasks.md`, then current `contracts/delivery.md` card.
4. For legacy rows: the specific L-card/source objective in `legacy-task-cards.md`; use brain query/cited original spec, not generic prior memory.

Active worktree ONLY `D:/app/ilwirsports2/_codex_work/phase-c-0929`, branch `fix/017-launch-blockers`; pinned source `921ec5a97ef7f5344c61b45d837656de2e6edb72` (13 ahead/0 behind cached main at capture). Recheck actual graph/dirty paths. Interrupted SupportChat executing tests remain uncommitted; production component is not repaired. Preserve them and verify their expectations. Do not assume the interrupted agent finished. Preserve unrelated/generated dirty files.

## Execute
Load `/speckit.implement`. Execute T001–T027 serially; focused RED → minimal change → GREEN → decisive negative control → SHA-restored source. One implementer and one test process at a time. Checkpoint verified explicit paths; permitted feature checkpoint pushes must retain hooks, scoped tests and fresh remote safety. No main release push until frontier Phase C approval. Do not spend frontier credits on repetitive implementation.
Run `/speckit.converge` after actual implementation, read the repository diff independently of your report; implement appended in-scope gaps and converge again until every implementable gap is closed. Owner/product/device/Publish gates remain open and named. If architectural authority is missing, stop that slice with evidence and a narrow decision request; do not rewrite requirements to make convergence green.
Use 1–3 task-relevant installed workflows and appropriate expert role from tasks.md. Invoke for real and maintain SKILLS TABLE; routed names are not invocation proof. Current changing APIs: official docs/upstream source check only when needed. Read-only scouts may search breadth; no second writer or competing suites.

## Non-negotiable safety
No local build, vite build, npm run build, tsc -b or guard --build. No-emit tsc allowed with headroom; off-machine exact-SHA production build required. Do not close browsers/WSL/processes to free memory without owner approval.
HitPay SANDBOX only. No live keys/live-only connector writes/real charge; no production passwords or card entry by agents. Secrets only vault/runtime .env; never print/store tokens, emails/names/coordinates/private production rows in prompts/logs/evidence. Least privilege/RLS/ownership/grants retained.
No git add -A, reset, checkout, restore, clean, stash, force push/history rewrite, working directly on main, broad format or staging routeTree/public JSON/reports noise. No Lovable-agent message or deployment without exact per-action owner authorization. Production schema/catalog/session/email/refund writes require named approval; a general 'continue' is not that approval. Existing free claims do not create accounts.

## Low-memory verification commands
Use managed Node absolute path and installed dependency entry points, never npx vitest. Run from active worktree (spawn with cwd if host workspace differs):
```
NODE_OPTIONS=--max-old-space-size=1536 "C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe" node_modules/vitest/vitest.mjs run --project unit --pool=forks --poolOptions.forks.singleFork=true --maxWorkers=1 <current-card-test-paths>
```
Keep focused batches at <=8 files. Full final-candidate suite: 4 serial shards with --maxWorkers=1 --minWorkers=1 --shard=k/4 and up to 4096 MiB heap only after sufficient headroom. Do not combine partial runs into a pretend full PASS; capture complete output and real child exit status. Historical 31 failures/17 files are not an automatic allowance: compare each current failure with pinned clean baseline evidence and fix newly introduced failures.
Direct installed TypeScript: managed node `node_modules/typescript/bin/tsc --noEmit`, not npm typecheck lifecycle that rewrites public/version.json. No tsc -b. Relevant ESLint with installed entry point. If touched session boundaries, run `scripts/verify-session-core-contract.cjs` and focused session-core tests. OOM/incomplete means UNVERIFIED, not PASS. Off-machine build remains a separate gate.

## Frontier handback
When T027 converges, stop implementation and deliver the actual SHA/range, explicit dirty diff, exact RED/GREEN/negative evidence, all legacy dispositions, baseline failure list, typecheck/lint/full shard results and owner blockers. Use `phase-c-review.md` for FRONTIER review T028. Do not self-approve the full branch or push main first. Fast fixes are limited to the returned findings, then scoped re-review.
After frontier approves, perform T029–T030 without force/history rewrite, get owner Publish/migration approvals. A divergent remote is a named blocker, not license to bypass the law. Then fast tester runs `phase-d-v5-prompt.md` T031–T035 on the published matching SHA. Testing role does not patch code/SQL; failures return B→C→Publish→D.

Every report: DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score /10. NOT DONE cannot be empty while proof/owner gates remain. Do not claim production from source tests, HTTP 200, Git push or DB presence. Avoid repeated context loading, broad re-analysis and unnecessary skill discovery. Deliver the work, not a status-only reply.
