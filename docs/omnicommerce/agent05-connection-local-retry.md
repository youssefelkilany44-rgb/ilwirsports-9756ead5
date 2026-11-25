# Connection status errors remain in the local retry view

## Scope and owning boundary

This Agent05 integration correction starts from the reviewed/pushed Agent01 candidate
`b40c63eb06ecd5aca7862ecc8025a40fe63cc031` on an isolated worktree. The active Agent01
continuation `2c2d2a4dcf751d3745d6cc74ee01770ebe69788d` had no further changes to
`src/routes/ask-ilwir.tsx` or its connection-status UI regression file when compared.

Spec038 FR-01 and the existing T010/T023/T030/T038 connection and recovery work remain
the governing scope. Spec Kit prerequisites were checked with
`SPECIFY_FEATURE_DIRECTORY=specs/038-omnicommerce` and
`SPECIFY_FEATURE_NO_PERSIST=1`; the selected feature directory, spec, plan and tasks
were verified before implementation. No requirement status or canonical ledger changed.

## Reproduced defect and correction

`ConnectionStatusBadge` already renders an unavailable label and retry control.
Its query inherited `createAppQueryClient`'s non-authentication `throwOnError`
policy, so an ordinary rejected status read reached the parent error boundary
before that local recovery view could render.

The production change is one explicit `throwOnError: false` on this query.
The app query-client policy and production `QueryErrorBoundary` remain unchanged.
Actor/revision query keys, result/cache identity checks, request arguments, retry
count, timing, authorization and stale completion guards retain their existing behavior.

## Regression fidelity and actual results

The existing UI suite now constructs the actual `createAppQueryClient` and wraps
the actual Ask ILWIR route component in the production `QueryErrorBoundary`.
Only test scheduling values `retryDelay: 0` and `gcTime: 0` are overridden; the app
error and placeholder policies remain intact. The real boundary still catches an
unrelated unhandled generic query error in an explicit positive control.

Server-function/authentication and telemetry transport are fixture boundaries.
This is a component/runtime regression, not a real provider or deployed-browser test.
The telemetry mock prevents external writes; it does not replace the query client
or error boundary.

| Stage | Result |
| --- | --- |
| Unchanged query with strengthened suite | 21 cases: 13 passed, 8 failed; exit 1 |
| Boundary positive control on unchanged query | Passed; unrelated error reaches actual boundary |
| Target RED observation | Expected local label absent; actual parent fallback visible |
| One-line query correction, identical tests | 21/21 passed; exit 0 |
| Scoped ESLint, complete route and test files | Exit 0; zero errors and zero warnings |
| `git diff --check` | Exit 0 |

The eight original failures covered initial status failure, failed background
refresh, cached status failure, four invalid cache cases, and the other-account
pending/failed Ask read. Existing assertions remain. Added coverage proves visible
retry recovers after an initial failure and a late failed retry belonging to A does
not replace B's result or emit A's completion toast.

The one-worker invocation was:

```text
node node_modules/vitest/vitest.mjs run src/test/omni-mcp-connection-status-ui.test.tsx --project=unit --minWorkers=1 --maxWorkers=1 --reporter=default --reporter=json --outputFile=<stage receipt>
node node_modules/eslint/bin/eslint.js src/routes/ask-ilwir.tsx src/test/omni-mcp-connection-status-ui.test.tsx --format json --output-file=<lint receipt>
```

Shared-bus evidence:
`R11-connection-red-green-validation.json`, `R11-connection-red.json`,
`R11-connection-green.json`, `R11-connection-eslint.json`, and matching stage logs.
Lease `56a177df-30da-43d2-84ca-5b8547c78ece` was acquired after a fresh absent-lease
and no-validator check, then released at `2026-11-25T06:47:58.042Z`.
Remote session5952 completed with exit0. Existing dependencies and happy-dom were
reused through the maintained node_modules junction; no installation or lock edit.

| Pin | SHA256 |
| --- | --- |
| Original route working bytes | `05d16a045275f3cefd5beffad690f6b86932f7247c0ec625eac1ab9adca6301f` |
| Corrected route working bytes | `ee73be2f39b5f654c94ed51b44245c587305f1ee266fbf843ef3eafff3f60f57` |
| Same test bytes in RED and GREEN | `ab99befdae594c4a0dfafad2f76979db47bfd560922ffef3fc0ef2545fde4a15` |
| RED log | `915fb337047df213cec6a8bc82f870f035c69744b563c91a9a877fbe782612e6` |
| GREEN log | `91d29ba0fcfd892aa6e0ffdbb85399e9cc4736dde4905bccc3df82fed59e9c55` |

## Review and delivery boundaries

Independent corrected-delta review is recorded separately against the exact candidate.
Agent05 retains integrated full-guard, main promotion, off-machine build, Lovable
publication and live acceptance. This slice ran no full TypeScript, local production
build, database migration, provider request, push or deployment.

Live acceptance after the reviewed integration must verify a signed-in Ask page
keeps its surrounding content and local unavailable/retry control after a failed
status read, recovers on a later successful check, and preserves account-switch
isolation. No existing OAuth/refresh/revocation/24-hour/72-hour requirement is
completed by these 21 component cases.

## Skills used

| Skill | Actual invocation | Applied guidance |
| --- | --- | --- |
| WorkBuddy hub | Read `C:/Users/joo/.claude/skills/wb-workbuddy/SKILL.md` | Selected actual installed specialists |
| Senior Developer | Read `wb-expert-senior-developer/SKILL.md` | Bounded root-cause correction and verify each change |
| Webapp Testing Expert | Read `wb-expert-webapp-testing-expert/SKILL.md` | Independent cases, actual user control, reliable selectors and explicit fixture boundaries |
