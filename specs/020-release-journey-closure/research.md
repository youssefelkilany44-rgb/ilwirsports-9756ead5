# Research and current-state decisions

Verified 2026-10-14. Planning evidence only; no application repair or live acceptance run in this turn.

## R1 — source identity and interrupted work
- Active source: `D:/app/ilwirsports2/_codex_work/phase-c-0929`, `fix/017-launch-blockers`, HEAD `921ec5a97ef7f5344c61b45d837656de2e6edb72`.
- `git rev-list --left-right --count origin/main...HEAD` = `0 13`, against cached remote refs. No fresh remote synchronization claimed.
- Preserve interrupted `src/test/support-chat-attribution.test.tsx`; SupportChat production code remains unchanged. No trustworthy RED/GREEN transcript for that worker is retained.
- Preserve dirty `public/*.json`, `reports/*`, `src/routeTree.gen.ts`, existing untracked evidence/scripts and planning files. No reset/stash/restore/checkout/clean or broad staging.
- October 13 live read recorded `fc74cde16b855ef996cfb65f1156ef6b1442ef59`. This is historical evidence, not an October 14 production check. Phase D must obtain a fresh version.

## R2 — completed code versus remaining review findings
The six commits after `f07532461` already address Task 2 recovery, Task 4, cart kind predicate, flaky UUID assertion and admin free-guest resend. Do not repeat these fixes. The scoped review remains REQUEST CHANGES for I1/I2/I3 in `phase-c-review.md`.
- Actual quote SELECT at `commerce-quote.server.ts:115` omits the capability atoms supplied by cart. The misleading comment that both use full rows is not evidence.
- Cart also hand-projects capability defaults and omits preorder in its nested product query. Use the shared full-row wrapper; executing projection-aware tests decide parity.
- Support generated suggestion and staff-name lookup are bootstrap-only; mounted context changes and new realtime senders lack coverage.
- Existing regex/copy-predicate tests alone do not prove these paths. Recovered React tests must first be run and evaluated for legitimate failures, not assumed correct.

## R3 — Workers continuation design, official sources checked October 14
1. https://developers.cloudflare.com/workers/runtime-apis/context/#waituntil
   - Context is the third fetch handler parameter.
   - `ctx.waitUntil(promise)` lets work continue after a response.
   - HTTP requests share an extension budget of up to 30 seconds after response/disconnect. Unsettled work is canceled. This is NOT durable delivery or automatic retry.
   - Separate waitUntil promises continue independently if another rejects.
   - Work exceeding that budget needs a reliable queue/consumer; this package does not silently introduce one.
2. https://developers.cloudflare.com/workers/runtime-apis/nodejs/asynclocalstorage/
   - `import { AsyncLocalStorage } from "node:async_hooks"` supports `run`, `getStore`, snapshots and bindings.
   - Existing `wrangler.jsonc` has compatibility date `2025-09-24` and `nodejs_compat`. For this older date, that flag is the documented opt-in. Do not change the date merely to make a test green.
   - `enterWith` and `disable` are unsupported; Workers does not implement full async_hooks.
   - Custom thenables are not fully supported for context propagation. Prefer native Promise tasks; where a library thenable crosses scope, explicitly preserve context with the documented snapshot/bind seam and test it.
3. Repository `src/server.ts:226+` already receives `env` and `ctx` and forwards both through first fetch and shell retry. Scope the entire invocation, including retries and error normalization. Never set a process-wide last-request context.

Decision: a small server-only request-local helper, called by the existing Workers wrapper, registers the caught free-receipt promise before its existing 3-second response race. Prove request isolation and actual wrapper integration, preserve current transport/context/retry behavior and clear timeout handles. A bounded best-effort attempt is the accepted outcome; do not promise delivered email. Registration failure or contextless execution gets a fixed safe diagnostic. A durable queue is a separate design delta only if the execution evidence shows the bounded design cannot meet the requirement.
UNVERIFIED — actual Workers bundle compatibility and post-response email outcome until off-machine build and approved deployed runtime/provider tests.

## R4 — suppression diagnostics
- `src/lib/email-templates/send-email.ts` supplies `recipient_suppressed`; `src/lib/email/send.server.ts:190–197` writes suppressed status without that reason.
- Persist an allow-listed bounded reason, not arbitrary provider text/recipient content. Do not claim a bounce versus unsubscribe cause unless authoritative data supplies it. Keep existing return compatibility and QA recipient guard.
- No edits to suppression lists or automatic resends. Historical bounce/suppression counts are not current delivery health.

## R5 — inventory semantics and incomplete ledgers
`open-ledger.json` captures exactly 204 unchecked rows from task files at the pinned source. Code-fenced examples were excluded. Comments saying stale, duplicate or owner-gated are hints, not final disposition proof. Spec 006 has 36 open rows in this capture; older census saying 30 is stale. Ancillary folder counts may also differ from the switch prompt.
Directories without tasks.md require separate document coverage: `017-launch-blockers-and-premium-mcp`, `club-model`, `one-link-product-importer`, `store-completion`, `store-inventory-reservation`, `store-launch-readiness`, `store-system-audit`. A missing ledger does not mean no obligations. Checked rows and owner complaint ledgers also receive targeted safety/journey review.
Original product specifications remain authority. New reveal-code/link/bundle or block-authoring scope is not invented from a testing note; uncertain scope becomes a product-decision gate.

## R6 — tools and skill truth
RTK 0.48.0 and the installed Claude hook are verified by `rtk init -g --show`. The previous turn already ran the requested initializer successfully. Explicit `rtk git` works. UNVERIFIED — automatic WorkBuddy hook invocation and coverage of non-shell tools. No global settings edit is authorized by this package.
Dedicated domain workflows listed in tasks.md are installed under `C:/Users/joo/.workbuddy-ai/skills/`. Those listed for future tasks are routing assignments, NOT claims of invocation in this planning turn. `ilwir-codebase-workflow` and standalone TDD/debugging/verification skill files are not present in that directory; check plugin/ECC paths before declaring machine-wide absence, or use the explicit senior-engineering RED/GREEN/negative-control approach.

## R7 — helper-script limitation and fallback
The PowerShell prerequisites command returned exit 1 without diagnostics in this host. An attempted nested PowerShell invocation was security-blocked; it was not retried or worked around. Canonical `.specify/templates/checklist-template.md` and `tasks-template.md`, constitution and active feature.json were read directly. Artifact consistency checks use the resolved absolute worktree paths. Later final-analysis prerequisite call completed exit 0, but this host returned no JSON payload, so path parsing/helper output contents remain unverified. Canonical direct-file fallback is retained. This is not an application gate.
No `.specify/extensions.yml` or `.yaml` file was found by the exact-name query; no extension hooks are dispatched.

## R8 — release / model cost constraints
Frontier: finish plan and artifact analysis now; later independent Phase C only. Fast: Phase B implementation/convergence and Phase D verification. One code writer, serial tests. Read-only scouts can work in parallel; reviewers do not start tests alongside the controller.
No local production build or `tsc -b`. No-emit typecheck may run when memory allows; unfinished/OOM output is UNVERIFIED. Off-machine CI/Lovable must build the exact reviewed SHA. Main integration waits for Phase C approval, guard OK, fresh remote reconciliation and owner release gates. If feature/main diverge, stop with a precise graph; do not prescribe an impossible ff-only merge or rewrite history automatically.
