# Lane SM: status (only this lane writes here)

status: in progress (T161 complete; T160/T162 partial; T163 partial with MCP requests; T164 dry-run-only with archive blocker; T165 audit pending)
tasks: 1/6 fully verified (T161)
last_commit: 396e7ec51
focused_tests: PASS — 6 SM files / 41 tests: T160 14 (9 matrix + 5 retry), T161 3, T162 12, T163 11, T164 client deadline 1.
  Red/green evidence: T163's seven new handler cases failed before sanitizers; package collision returned
  `conflict` before the exact-constraint fix; and the stalled T164 body reached a 100ms watchdog before the
  body deadline fix. The new real-verifier/real-authority retry characterization passed without an authority
  source change; stale, expired, wrong-product, and denied-staff controls also pass. All corresponding tests pass,
  including the unrelated-23505 negative control.
  Last full TSC session `58811` exited 0 for committed HEAD `396e7ec51`; it predates the new retry test, which is
  awaiting its own gate slot. Earlier test-only `never` inference errors were fixed with a structural wrapped-handler
  type without weakening behavior assertions.

## Implemented (task acceptance remains scoped below)

| Task | What changed | Commit |
|---|---|---|
| T160 | Partial: handler tests cover all four canonical catalogue kinds for price edit plus draft creation, confirmed publish token forwarding, exact package-slot collision mapping and digital-asset attach. `store_manage_product_packages` requires SQLSTATE 23505 plus the exact preserved constraint; unrelated unique violations stay generic. Audit ownership is covered for draft creation, confirmed publish and digital asset attach. `022-sm-publish-confirm-retry.test.ts` exercises the real verifier and actual `publishProduct` authority through a stateful store fake: same-token retry performs one publish RPC, one audit and one publish effect; stale, expired, wrong-product and denied-staff controls refuse before authority writes. The new characterization is uncommitted and awaits TSC. The full FR-079 action × product capability × projection matrix remains open. | `be2060ca3` + characterization pending |
| T161 | Cache/feed prerequisite `209e730a4`; test `3116b1acd`. Exercises actual Google feed route body/ETag after price edit, next-mounted cached PDP read, cart quote resolution and JSON-LD regeneration. Local mocked state only; mounted-page realtime notification and deployed CDN behavior are not claimed. | `209e730a4`, `3116b1acd` |
| T162 | Handler matrix covers paid QR read-back, edits, lock/reopen, message retry, paid removal/refund prompt, payment approval, check-in code, cancellation, host seating, public/private share links and never-used delete eligibility. Paid creation refuses links unless the persisted QR is verified. Full page/discovery/map/share-preview/ICS/SEO/recap projections remain untested; task stays open. TSC typing repair `6ba298f98`; behavior `b7602feb9`. | `b7602feb9`, `6ba298f98` |
| T163 | `3a5c4935d` adds SQLSTATE-based safe messages to owned handler errors; 11 cases prove seven real owned handlers, three SQLSTATE classifications, and the existing promo-code wrapper do not expose raw DB detail. This does not cover every store tool: MCP `_telemetry.ts` already-prefixed normalization and MCP `_import-status.ts` SQLSTATE retention remain requested, so T163 stays partial. | `3a5c4935d` |
| T164 | `396e7ec51` adds dry-run-first store/session runners plus a shared MCP client whose timeout remains active through response-body parsing. Session runner cancels and uses only existing guarded delete after fresh ownership/future/roster/never-used checks. Literal session archive remains unresolved; no live runner was executed. | `396e7ec51` |

## REQUESTS to other lanes
- **T163 core normalization** — MCP owns `src/lib/mcp/_telemetry.ts` and `wrapTools`; an already-prefixed error currently bypasses central normalization, so handlers that do not locally sanitize can still miss `[code] tool: message — hint`. MCP was notified; T163 stays open until core behavior and its negative/positive matrix are verified.
- **T163 import status** — MCP owns `src/lib/mcp/tools/_import-status.ts`, which currently reduces database failures to generic import-status codes before `store_get_import_status`, `store_retry_import`, and `store_import_marketplace_product` can preserve SQLSTATE. Request MCP to retain the original safe code without returning raw detail; no helper edit is made in SM.
- **T164 session archive** — FR-079/T164 text says fixtures are archived, but the repository exposes no session-archive tool or authority operation. Request SE to resolve the literal requirement: propose existing cancellation, which preserves history, for session cleanup; guarded delete is only for this run's own never-used fixture after fresh reads and server eligibility checks. Do not add a new archive feature without authorization, and never describe cancellation/deletion as archive. The runner reports cancellation + deletion explicitly.
- **T058 article status** — `store-set-article-status.ts` is MCP-owned. A local, uncommitted safe-error diff was sent to root/MCP to integrate; it must not be included in an SM task commit.

## REQUESTS received (done?)
- **from lane S — package-slot collision:** fulfilled in `be2060ca3`; only SQLSTATE `23505` plus the exact preserved package-slot constraint maps to `package_slot_taken`, with an unrelated-unique negative control.
- **from lane S — omitted `package_id` means retain:** adopted parent authority commit `5bc5f5ff7`; focused SM matrix passed after adoption.
- **from lane S — publish confirmation idempotency:** fulfilled in `be2060ca3`; the handler passes `confirm_token` as `idempotencyKey`. The uncommitted real-verifier/authority characterization also proves same-token replay does not repeat the publish RPC, audit or effect.

## TIER PERK IDEAS (owner approves in Phase C)
- **TIER PERK IDEA:** Elite hosts could save a reusable session template (venue, format, capacity, and community settings) for recurring training nights; proposal only, with every new occurrence still going through the normal confirmation, payment, and roster rules.

## Blockers
- Last full TypeScript gate: session `58811` exited 0 for committed source through `396e7ec51`; earlier fixture-type diagnostics are resolved. The uncommitted T160 retry characterization test needs a fresh lane-owned gate before its commit.
- Remote base remains UNVERIFIED: fetch failed because the configured GitHub credential-helper executable is missing.
- T160's current local test is deliberately partial: it covers all four canonical `CATALOGUE_KINDS` for price edits plus create, confirmed publish, package collision, and digital asset attach; the real token/authority retry adds five tests. FR-079's larger type × action × PDP/grid/search/quote/all-feeds/sitemap/JSON-LD/auto-article/admin/audit matrix remains open; bundle, free claim, preorder and personalization are capabilities/overrides, not additional `product_kind` values. Do not tick T160 as complete on these 14 tests.
- The added confirm retry characterization passes with the actual token verifier and `publishProduct` function, but uses a stateful local database seam; it is not a live database proof and does not close the remaining FR-079 matrix.
- T164 runners are local code only. All three scripts passed `node --check`; both dry-runs said `NOT EXECUTED`; both `--run` commands failed before endpoint/token access when `PHASE_D` was absent. Session cleanup re-reads host-scoped session and roster after cancellation, checks future start/host-only roster, then uses the existing fresh never-used delete guard. No live E2E is authorized or claimed.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded at the start of this SM implementation | Required source tracing, focused red/green evidence, and no unsupported verification claims. |
| mcp-server-patterns | Loaded for T160/T163 | Kept MCP retry/error handling at existing tool and authority boundaries. |
| engineering-payments-billing-engineer | Loaded for T160 | Required business-operation idempotency and explicit retry proof. |
| speckit-converge | Loaded for the final scoped gap assessment | Constrain convergence to spec/plan/tasks and append-only task additions; no spec or plan edits. |

## CHECK-OUT 2026-10-22
- DID: T162 closed with a paid-QR read-back guard and a 12-case handler propagation matrix.
- EVIDENCE: red run returned `status: created` for a simulated persisted row with `payment_qr_url: null` and `payment_qr_verified: false`; after the guard, focused test passed 12/12.
- NOT DONE: T160, T161, T163-T165; no live sessions, live payment, production DB, deployed browser, push, or migration application.
- NEXT: integrate parent-owned package/cache fixes, finish store propagation and error mapping, add dry-run Phase D runners, then run the scoped audit and allowed typecheck slot.

## CHECK-IN 2026-10-22
- Owner assigned LG to another agent; SM claimed here in isolated worktree `workspace-move-recovery/phase-b-sm`, branch `phase-e/sm`.
- Existing specification and plan preserved. T160/T161 root; T162 handler matrix, T163 safe errors, T164 dry-run runners executed in disjoint files.
- Requests from S read before implementation: package-slot collision, omitted package retention, publish token identity.
- NOT DONE: T160-T165; no live run, push, production build or migration application.

## CURRENT CHECKPOINT 2026-10-23
- HEAD: `396e7ec51`. Task commits: T160 `be2060ca3`; T161 cache/feed prerequisite `209e730a4` and test `3116b1acd`; T162 behavior `b7602feb9` and type repair `6ba298f98`; T163 `3a5c4935d`; T164 `396e7ec51`.
- Focused SM suite: 6 files / 41 tests pass, including the new actual-verifier/authority publish retry test. An optional combined run also included `015-mcp-store-tools.test.ts`: its five token verifier tests pass, while two source-string checks fail because expected literals `store.product_asset_attach` and `non-patchable fields` are absent; that suite is outside the SM change and was not edited.
- Full gate session `58811` exited 0 with `D:/node/node.exe node_modules/typescript/bin/tsc --noEmit --incremental --tsBuildInfoFile outputs/022-sm-tsc.tsbuildinfo -p tsconfig.json` for HEAD `396e7ec51`. The new retry test and checkpoint edits are still uncommitted; TSC slot requested, no competing gate started.
- Current dirty SM-owned files are the new `src/test/022-sm-publish-confirm-retry.test.ts` plus documentation/checkpoint updates. `src/lib/mcp/tools/store-set-article-status.ts` is MCP-owned T058 and is excluded from SM changes/commits.
- Requests received: S package-collision and confirm-token key wiring are in SM T160; S omitted-package retention is adopted from `5bc5f5ff7`. SE has not resolved T164's literal session archive requirement. MCP core normalization and import-status code retention remain open.
- NOT DONE: T160 complete FR-079 matrix and TSC/commit of retry characterization; T162 full FR-080 projections; T163 MCP core/import-status; T164 literal archive and live Phase D run; T165 self-audit/convergence. No live session/API/DB, deployment, production build, migration, push, or deploy proof.

## FAILED / NOT IN SCOPE
- The additional, non-focused `src/test/015-mcp-store-tools.test.ts` control had 2 failing source-text assertions: “every write delegates to the product authority and is audited” expects `store.product_asset_attach` in the handler source; “applies at most one explicit field patch, allow-listed, before re-checking readiness” expects `non-patchable fields` in the publish handler source. The five confirm-token verifier tests in that file passed. `plan.md` does not assign this test file to SM; it was not changed and its assertions were not weakened. The six focused SM suites remain 41/41 passing.

## CHECK-OUT 2026-10-23 — T160 confirmed-publish retry characterization
- DID: Added `src/test/022-sm-publish-confirm-retry.test.ts` and exercised the real HMAC token verifier, MCP handler, and `publishProduct` authority against a stateful fake store. A same-token retry replays with exactly one publish RPC, one audit row, and one publish effect.
- EVIDENCE: New file 5/5; combined focused SM suites 6 files / 41 tests. Stale state, expiry, wrong-product identity, and denied-staff controls all stop before publish authority writes. `git diff --check` passed. Existing full TSC session `58811` exited 0 for committed HEAD `396e7ec51`, but predates this new test.
- FAILED: The optional `015-mcp-store-tools.test.ts` source assertions above; they are outside SM scope and not part of the focused suite.
- BLOCKED: The fresh SM TSC slot is queued after MCP and AD; do not run a competing compiler.
- NOT DONE: FR-079 full propagation matrix; T160 new-test TSC and task commit; T162 full projection matrix; T163 MCP normalization/import-status requests; T164 literal session archive and live Phase D run; T165 audit/convergence.
- NEXT: Run the queued full SM TSC, commit the retry characterization in a scoped T160 commit, then complete the self-audit/convergence report with remaining gaps open.
- self-score: 8/10 — the retry boundary has direct local evidence, but the broader matrix and fresh type gate remain incomplete.

## CHECK-OUT 2026-10-23 — T160 retry characterization rerun
- DID: Re-ran the retry characterization in the SM lane checkout without changing source.
- EVIDENCE: `$env:CACHE_DIR = Join-Path $env:TEMP 'sm-t160-storybook-cache'; npm test -- --configLoader runner src/test/022-sm-publish-confirm-retry.test.ts` exited 0: 1 file, 5/5 tests. Same-token replay kept the publish RPC, audit row, and publish effect at one each; stale, expired, wrong-product, and denied-staff controls passed. The final command used the installed runner loader and a temporary Storybook cache because the lane's `node_modules` is a junction to a read-only external checkout.
- FAILED: the default bundled-config command and the first runner attempt hit `EPERM` writing Vite/Storybook cache files through that junction; no test case ran in those attempts.
- BLOCKED: fresh incremental TSC waits for root's explicit release after MCP.
- NOT DONE: full FR-079 action × product capability × projection matrix; T160 remains partial and tasks.md remains unchecked for T160. No commit or production/runtime proof.
- NEXT: after release, rerun this focused test and the prescribed incremental TSC, then commit only explicit SM-owned paths.
- self-score: 8/10 — current retry behavior is green locally; typecheck and the broader matrix remain open.

## CHECK-OUT 2026-10-23 — T160 focused retry gate and incremental TSC
- DID: Re-ran the focused retry characterization, then the prescribed incremental TypeScript gate after root released the compiler slot.
- EVIDENCE: focused test command passed 1 file / 5 tests; `D:/node/node.exe node_modules/typescript/bin/tsc --noEmit --incremental --tsBuildInfoFile outputs/022-sm-tsc.tsbuildinfo -p tsconfig.json` exited 0 in exec session `64395`; `git diff --check` exited 0.
- FAILED: none in the final gates. The earlier Vite/Storybook cache write failures are recorded above; the runner-loader command with `CACHE_DIR` under temp passed.
- BLOCKED: none for this checkpoint gate.
- NOT DONE: the full FR-079 action × product capability × projection matrix remains open; T160 stays partial and unchecked. No live runtime proof. Commit is pending.
- NEXT: commit only the retry test and SM-owned checkpoint files; keep MCP-owned source excluded.
- self-score: 9/10 — local retry and type gates passed; broad acceptance remains intentionally open.
