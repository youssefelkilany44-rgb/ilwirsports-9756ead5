# Lane SM: status (only this lane writes here)

status: in progress (T161 complete; T160 partial; T162 blocked on SE visibility projection; T163 partial with MCP/SE requests; T164 dry-run validated, literal archive unsupported; T165 audit deferred until task dispositions)
tasks: 1/6 fully verified (T161)
last_commit: 22d1f2243 (T162 projection-test checkpoint; T160 tests remain pending)
focused_tests: PASS — T160 store matrix 12/12 with one explicitly expected failure; T162 session matrix 14/14 with one explicitly expected visibility failure; T161 3 tests and T163 11 tests are from the user-confirmed 41/41 prior gate; T164 both syntax checks and dry-runs pass.
  T160 red evidence: with a variant fixture whose `price_cents` is null and product base price is 12900,
  `getProductSeo` returns min/max 0; this is an S-owned projection request, not accepted output. T162 red evidence:
  visibility edit persists as `public` with `changed: 0`, not `private` with `changed: 1`. SM TSC session `8612`
  exited 1 on two test-only TS2532 assertions; these were made type-safe and the focused T162 rerun passed. The
  compiler slot is released to AD; SM awaits the next coordinated slot.

## Implemented (task acceptance remains scoped below)

| Task | What changed | Commit |
|---|---|---|
| T160 | Partial: the matrix covers all four canonical catalogue kinds for price edit; one edited physical product is read through grid/search, PDP/SEO, Meta/TikTok feeds, product sitemap and admin list/detail. Existing T161 tests cover Google feed/ETag, next-mount PDP cache, cart quote and JSON-LD. Auto-article publish/unpublish is checked through public read and article sitemap. The new null-variant-price test is an explicit expected failure: fixture base price 12900 plus variant `price_cents: null` yields SEO min/max 0. S owns `store-public.functions.ts#getProductSeo`; request filed below. FR-079 action × kind coverage, the noindex target and complete audit propagation matrix remain open. | `be2060ca3` + T160 projection tests pending |
| T161 | Cache/feed prerequisite `209e730a4`; test `3116b1acd`. Exercises actual Google feed route body/ETag after price edit, next-mounted cached PDP read, cart quote resolution and JSON-LD regeneration. Local mocked state only; mounted-page realtime notification and deployed CDN behavior are not claimed. | `209e730a4`, `3116b1acd` |
| T162 | 13 assertions pass for host edit history/chat/notices/email, page/detail, discovery/map, share preview, ICS, public SEO/sitemap and recap, alongside existing host-action matrix. The new visibility test is an explicit expected failure: `host_edit_session` omits `visibility`, and the shared SE helper also omits it from `HostEditPatch`, `buildChanges`, and `EDIT_DB_FIELDS`; test observes `changed: 0` and persisted `public`. Exact SE request filed below; no shared-helper edit. | `b7602feb9`, `6ba298f98` + projection test pending |
| T163 | Existing 11-case suite covers seven actual handler paths with 42501 and direct SQLSTATE controls 23505, 22P02, XX000. Static review matched the 55 plan-mapped paths and found SM-owned store tools route DB failures through safe error mappers; unresolved raw-return paths are MCP/SE-owned and requested below. No 55-tool runtime injection matrix; task remains open. | `3a5c4935d` |
| T164 | `396e7ec51` runners pass `node --check` and both `--dry-run` commands. Dry-run output explicitly says no network calls/writes and `NOT EXECUTED`. Repository search found no session archive tool/authority; session runner cancels then guarded-deletes, which does not satisfy literal archive. No `--run` or production action. | `396e7ec51` |
| T165 | Audit deferred until T160/T162/T163/T164 dispositions are final; remains unchecked. | pending |

## REQUESTS to other lanes
- **T160 SEO variant fallback — S:** In `src/lib/store-public.functions.ts#getProductSeo`, fixture has product `price_cents: 12900` and one active variant `price_cents: null`; current `Number(variant.price_cents)` yields SEO `min_price_cents: 0`, `max_price_cents: 0`. Expected inherited-price projection is 12900/12900, consistent with the public product base price. SM pins this with an explicit expected-failure test; please define/fix fallback behavior in S-owned code and return focused evidence. T160 stays open for this projection and the broader action × kind matrix.
- **T162 visibility — SE:** In SM-owned `src/lib/mcp/tools/host-edit-session.ts`, expose the `visibility` patch field; in shared SE-owned `src/lib/session-host-ops.server.ts`, add it to `HostEditPatch`, `buildChanges`, and `EDIT_DB_FIELDS` so the requested `private` value persists. Current red evidence: test sends `{visibility:"private"}`, receives `changed: 0`, and row stays `public`. SM does not edit the shared helper; T162 stays open.
- **T163 core normalization — MCP:** `src/lib/mcp/_telemetry.ts#normalizeIsErrorResult` returns already-prefixed `isError` results unchanged. Since `_admin.ts#errorResult` prefixes messages, raw DB detail from callers can bypass central scrubbing. Normalize structured/content messages even when already prefixed; preserve safe code/tool/hint. Existing coverage is seven handlers plus SQLSTATE controls, not all 55 mapped paths.
- **T163 admin/staff guards — MCP:** `src/lib/mcp/tools/_admin.ts#requireAdmin` and `_staff.ts#requireStaff` interpolate `has_role` RPC `error.message` into `guardError` responses. Map SQLSTATE to a safe code/message/hint and add raw-detail negative controls for both role-check branches.
- **T163 article status — MCP:** `src/lib/mcp/tools/store-set-article-status.ts` returns raw `readErr.message`, update `error.message`, and `auditErr.message` through prefixed `errorResult` results. This MCP-owned path is clean in the SM worktree (no diff, as user directed); sanitize in MCP and add actual-handler tests.
- **T163 import status — MCP:** `_import-status.ts#importStatusFor` stores raw `error.message` while collapsing SQLSTATE to `read_failed`; current SM wrappers turn it into fixed text, so no caller leak was found there, but the safe code contract is lost. Preserve SQLSTATE without returning raw detail.
- **T163 check-in error — SE:** `src/lib/session-host-ops.server.ts#hostGetCheckinCode` returns caught error text as `checkin_code_failed`; an injected database/API message reaches `hostToolResult`. Map to safe operation text and test a raw-detail control.
- **T164 session archive — SE:** Spec T164 says create and archive its own `[QA]` session; the current script cancels then guarded-deletes. Repository search found no archive operation/authority (`archive_session`, `session_archive`, or session `archived_at` writer). Please resolve the contract/owner path; never describe cancel+delete as archive. No live `--run` performed.

## REQUESTS received (done?)
- **from lane S — package-slot collision:** fulfilled in `be2060ca3`; only SQLSTATE `23505` plus the exact preserved package-slot constraint maps to `package_slot_taken`, with an unrelated-unique negative control.
- **from lane S — omitted `package_id` means retain:** adopted parent authority commit `5bc5f5ff7`; focused SM matrix passed after adoption.
- **from lane S — publish confirmation idempotency:** fulfilled in `be2060ca3`; the handler passes `confirm_token` as `idempotencyKey`. The uncommitted real-verifier/authority characterization also proves same-token replay does not repeat the publish RPC, audit or effect.

## TIER PERK IDEAS (owner approves in Phase C)
- **TIER PERK IDEA:** Elite hosts could save a reusable session template (venue, format, capacity, and community settings) for recurring training nights; proposal only, with every new occurrence still going through the normal confirmation, payment, and roster rules.

## Blockers
- Fresh incremental TSC session `8612` exited 1 with test-only TS2532 diagnostics at `src/test/022-sm-session-mcp-matrix.test.ts:372–373` (email `.find()` results possibly undefined). Assertions were repaired with existence checks; the focused session test passes 14/14, including one intentional expected visibility failure. Compiler slot released to AD; SM must wait for the next slot before rerunning TSC.
- Remote base remains UNVERIFIED: fetch failed because the configured GitHub credential-helper executable is missing.
- T160 remains unchecked: store matrix is 12/12 with a deliberate expected failure for the S-owned inherited variant price in SEO (red run: actual min/max 0 vs expected base-price fallback 12900); full FR-079 action × kind coverage and noindex are still open. Bundle/free/preorder/personalization are capability/override cases, not extra `product_kind` enum values.
- T162 remains unchecked: the expected-failure visibility test is a red regression pin only. The schema field and shared session helper's `HostEditPatch`/`buildChanges`/`EDIT_DB_FIELDS` must be completed by their owners before the propagation contract passes.
- T163 remains unchecked: static scan reviewed the 55 plan-mapped paths and found exact MCP/SE leaks in the request list; seven handlers and SQLSTATE controls have tests, but the full mapped-tool runtime matrix is not complete.
- T164 remains unchecked: dry-run/syntax checks pass; session runner cancels and guarded-deletes rather than archives. No live E2E is authorized or claimed.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded at the start of this SM implementation | Required source tracing, focused red/green evidence, and no unsupported verification claims. |
| mcp-server-patterns | Loaded for T160/T163 | Kept MCP retry/error handling at existing tool and authority boundaries. |
| ai-regression-testing | Loaded for this close-lane audit | Preserved red-first evidence and pinned unresolved S/SE-owned regressions without weakening their assertions. |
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
