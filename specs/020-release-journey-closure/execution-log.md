# Spec 020 execution log (Phase B, fast implementer)

Worktree: `D:/app/ilwirsports2/_codex_work/phase-c-0929`, branch `fix/017-launch-blockers`.
One writer. All test runs serial, managed Node, local `node_modules/vitest/vitest.mjs` (never npx).
No local production build. No production mutation. Evidence below is SOURCE_READY / LOCAL_TESTED only.

## T001 — measured identity and preserved dirty state
- Measured HEAD `921ec5a97ef7f5344c61b45d837656de2e6edb72`; branch `fix/017-launch-blockers`; `git rev-list --left-right --count origin/main...HEAD` = `0 13` (cached remote refs, no fresh fetch in this turn).
- Matches the pinned source in `plan.md`/`quickstart.md`. No card invalidated; no new umbrella plan needed.
- Pre-existing dirty paths preserved untouched: `public/sport-hub-qa-history.json`, `public/sport-hub-qa-report.json`, `public/version.json`, `reports/sport-hub-qa.json`, `src/routeTree.gen.ts`, `.specify/feature.json`, `HANDOFF.md`, `src/test/support-chat-attribution.test.tsx`, plus untracked `specs/020-*`, `.superpowers/sdd/phase-e/*`, `scripts/_*.mjs`, `evidence/*`, `outputs/*`.
- Writer ownership: this agent is the single writer for the whole Phase B run.

## T002 — actual guidance invocations
Invoked in this run (loaded, not merely named):
- `speckit-implement` — execution contract, serial phase order, RED/GREEN discipline.
- `wb-expert-senior-developer` — senior implementation role for the repair slices.
- `test-driven-development` — RED → minimal change → GREEN → negative control.
- `react-testing` — React Testing Library lifecycle-test guidance for the SupportChat card.
`/speckit.converge` is deferred to T027 (after real implementation). No `.specify/extensions.yml` exists, so no extension hooks are dispatched.

## T003 — recovered control suites and interrupted test diff
- Serial runs, one file each, exit status captured:
  - `whatsapp-chat-launcher.test.ts` — 15 passed / 15.
  - `whatsapp-share-behaviour-pin.test.ts` — 5 passed / 5 (stderr DOMException is the pinned WEBVIEW-denial case exercising the real denial path, not a failure).
  - `whatsapp-share-uses-external-open.test.ts` — 8 passed / 8.
  - `orders-card-digital-actions.test.tsx` — 36 passed / 36.
- Interrupted `src/test/support-chat-attribution.test.tsx` diff inspected: it replaces five source-text assertions with 19 real mounted-component tests (React rerender / input / send / mocked realtime). Production `src/components/support/SupportChat.tsx` was unmodified at that point — the interrupted worker never repaired it.
- Genuine RED recorded for the lifecycle defects (see T009–T012). The file was preserved and extended, never discarded.

## T004 — capability columns and resolver semantics
- `src/lib/product-capabilities.ts` is the single reader of the atom columns; `ProductCapabilityInput` carries `product_kind`, `preorder`, `fulfillment_type`, `billing_model`, `inventory_policy`, `delivery_method`, `payment_policy`.
- `src/integrations/supabase/types.ts` (generated) already declares all five atoms plus `preorder` on `products` (Row/Insert/Update).
- Cited migrations confirm the shape: `20261003100000_omni_store_capabilities.sql` adds the five columns with closed CHECK sets and widens `products_product_kind_check` to the four catalogue kinds; `20260514061054` adds `preorder boolean NOT NULL DEFAULT false`.
- No migration filename is treated as proof of live application. Live catalog metadata was NOT read in this turn (no production read authorized); this is a named residual, not a pass.

## T005 — receipt lifetime design confirmation (pre-code)
- `wrangler.jsonc`: `compatibility_date` `2025-09-24`, `compatibility_flags: ["nodejs_compat"]`, `main: src/server.ts` — the documented opt-in for `node:async_hooks` on this date.
- `src/server.ts` already receives `(request, env, ctx)` and forwards `env`/`ctx` through the first fetch, the client-only-shell re-render, and the error paths. The design is a server-only request-local helper scoped around the whole invocation; no `globalThis.__cfCtx`, no guessed cloudflare import, no new dependency.
- Required test surface captured before coding: two overlapped requests each seeing only their own promise, delayed/rejected send, contextless execution reporting unsupported continuation, timeout-handle cleanup, and a thenable/snapshot seam control.

## T006 — evidence and privacy rules
- Record classes stay separated: SOURCE_READY, LOCAL_TESTED, LOCAL_RUNTIME_PROVEN, LIVE_DB_PROVEN, PROVIDER_PROVEN, DEPLOYED_BROWSER_PROVEN. A green suite is never written as deployed proof.
- No fixture password, email, token, coordinate, message body or production row id is recorded here. Phase D private fixture locators stay as aliases resolved through an owner-approved mapping or the owner's signed-in screen.

## T007–T008 — I1 capability projection parity (RED → GREEN → negative control)
Card: `contracts/delivery.md` C-I1. Owners: `src/lib/cart.functions.ts`, `src/lib/commerce-quote.server.ts`.

Defect measured (not inferred): the authoritative quote projections omitted the capability atoms, so `resolveProductCapabilities(product)` fell back to kind defaults and a valid override was silently lost.
- `commerce-quote.server.ts:115` main variant SELECT — no atom columns.
- `commerce-quote.server.ts:246` gift variant SELECT — no atom columns.
- `cart.functions.ts:77` `getCart` cart_items SELECT — no `preorder`.

RED (real boundary, projection-aware fake that filters nested product fields to exactly the requested SELECT string):
```
commerce-quote-resolver.test.ts  4 failed | 15 passed
cart-digital-preview-no-shipping.test.ts  1 failed | 7 passed
```
- C-I1 quote: expected `delivery_method` `"none"`, received `null`.
- C-I1 malformed atom: expected `"indeterminate"`, received `null`.
- C-I1 gift line: expected `"none"`, received `null`.
- Negative control: expected `"shipping"`, received `null`.
- Cart: `cart_items` projection has no `preorder`.

Minimal change: added `preorder, fulfillment_type, inventory_policy, delivery_method, billing_model, payment_policy` to the quote main SELECT and the gift SELECT, and `preorder` to the `getCart` cart_items SELECT. No resolver rewrite, no schema change, no grant widening, no snapshot reprice.

GREEN: `commerce-quote-resolver.test.ts` 19/19 and `cart-digital-preview-no-shipping.test.ts` 8/8 — 27/27.

Negative control (decisive mutation, exact restoration): the cart harness omits one requested atom at the projection boundary and asserts the override is lost (`shipping` 1000, `all_digital` false), then verifies the test file is byte-identical by SHA-256. The quote harness reproduces the same with `client(overrides, "delivery_method")`.

Neighbors (8 files, serial, one process): 64 passed / 65.
- `015-digital-no-shipping` 9/9, `store-projection-audit` 6/6, `checkout-signup-discount` 6/6, `cart-populated-crash-probe` 2/2, `store-quick-add` 11/11, `pdp-guest-add-to-cart-contract` 6/6, `015-free-claim` 10/10.
- 1 failure: `catalogue-consumers-converted.test.ts` — PRE-EXISTING BASELINE, not introduced here. Its five offenders are `src/lib/ask-ilwir/registry.ts:355,439`, `src/lib/store-order-ops.server.ts:159,473`, `src/lib/store-preview-quote.server.ts:27` — all unmodified by this change. Independently listed in `specs/015-omni-store-competition-hardening/evidence/015/gates.md` under "Documented baseline (14)".

Not claimed: no live pricing/projection proof. DB and deployed-browser parity remain Phase D.

## T009–T012 — I2 draft ownership and I3 realtime attribution (RED → GREEN → negative control)
Card: `contracts/delivery.md` C-I2 / C-I3. Owners: `src/components/support/SupportChat.tsx`, `src/test/support-chat-attribution.test.tsx`.

RED (recovered executing tests, production component unmodified):
```
support-chat-attribution.test.tsx  8 failed | 11 passed (19)
```
I2 (3): newly supplied order context never reached a mounted composer; untouched generated context was never replaced or withdrawn; a customer prefill could seed the admin composer.
I3 (5): only bootstrap senders were named (a colleague arriving over realtime stayed unnamed); overlapping lookups replaced instead of merged; nameless/failed senders were retried per message; no bounded PII-free diagnostic on failure.

Minimal change (no redesign, no new query shape):
- I2: removed the one-shot prefill from the bootstrap effect and added a dedicated context effect that runs only for the user view, only after bootstrap, only when the thread is non-empty, and only while `authoredRef` is false. `authoredRef` is set by any keystroke, quick action, clear or send, so an authored draft is never overwritten — including retyping the generated text verbatim. An empty thread keeps the existing first-message prefix contract.
- I3: replaced the bootstrap-only lookup with an effect over the current sender set. Scope key `role|viewer|thread`; on a scope change the requested/failed sets and a generation counter reset and privileged names are cleared. Each distinct sender is requested at most once per scope; failed/nameless senders are never retried. Resolutions merge (`{...prev, ...names}`) so an overlapping in-flight lookup cannot drop names. A stale generation or an unmount makes a settling lookup silent. Failure logs the fixed string `Support staff names could not be loaded.` — no id, address or body.
- Privacy boundary retained: the shared messages query is still a bare `support_messages` select, the profiles lookup is admin-only, and the customer path performs zero profile queries.

GREEN: `support-chat-attribution.test.tsx` 19/19.

Negative controls covered by the same suite: customer view asserts zero profile calls AND no privileged name even when a stale promise settles; stale-response cases across thread/role/identity switch assert the stale private name never renders; the unmount case asserts no warn.

Neighbors (5 files, serial): 40 passed / 41.
- `support-cta-reversal`, `support-send-recovery`, `support-quick-actions`, `support-redaction` all pass.
- 1 failure: `def04-anonymous-support-surface.test.ts` — PRE-EXISTING BASELINE. It asserts `src/routes/_tabs.chats.tsx` matches `/currentUserId|getClientUserId/`; that file is unmodified by this change, and the failure is recorded verbatim in `specs/015-omni-store-competition-hardening/evidence/015/gates.md` (line 22 and the "Documented baseline (14)" list).

## T013–T015 — C-RECEIPT request-local continuation
Card: `contracts/delivery.md` C-RECEIPT. Owners: `src/server.ts`, new `src/lib/worker-request-context.server.ts`, `src/lib/store/free-claim.functions.ts`.

Defect measured: the free-claim rail created the receipt send, caught it, and raced it against the 3-second timeout — but never handed it to the request's own `ctx.waitUntil`, so a caught promise was cancelled with the response. The shopper kept the claim and no receipt was ever delivered, with no error recorded.

RED: `src/test/worker-request-context.test.ts` (new) could not load — the helper did not exist (`Test Files 1 failed (1)`, `Tests no tests`). The defect was a missing capability, not a wrong assertion.

Minimal change:
- New `src/lib/worker-request-context.server.ts`: `runWithRequestContext(waitUntil, fn)` binds the receiver in an `AsyncLocalStorage` scope; `continueAfterResponse(promise)` returns `"registered"` or `"unsupported"`. No `globalThis.__cfCtx`, no `enterWith`/`disable`, no new dependency, no durable queue.
- `src/server.ts`: the default `fetch` now delegates to `handleRequest` inside `runWithRequestContext(ctx.waitUntil, …)`, so the whole invocation — first fetch, client-only-shell re-render, retry and error paths — shares the request's own context.
- `src/lib/store/free-claim.functions.ts`: the already-caught `send` promise is registered with `continueAfterResponse` before the 3-second race; when the runtime reports `unsupported`, a fixed diagnostic is logged instead of implying durability.

GREEN:
- `worker-request-context.test.ts` 8/8 — includes the REAL `src/server.ts` wrapper driven with a mocked server entry, two overlapped requests each receiving only their own promise, nested-scope isolation, rejecting-task safety, and the context-less control.
- `free-claim-receipt-email.test.ts` 17/17 (was 13; +4 new) — one already-caught promise registered before the race, registration while the mailer hangs, honest `unsupported` reporting, and no registration for a claim that never committed.

T015 verification (do not redo): the admin free-guest resend from `17753a8c1` is source-ready. Executing proof passes: `order-receipt-guest-account-copy.test.tsx`, `personalized-order-receipt.test.tsx`, `guest-receipt-fulfilment-lines.test.ts`, `receipt-breakdown-wiring.test.ts`, `receipt-items-carry-variant-id.test.ts`, `email-receipt-and-cart-abandonment.test.ts` — 20/20. No executing rendering proved a contradiction in the no-link guest headline, so no template change was made.

Not claimed: bounded best-effort continuation only. This is NOT durable delivery and NOT an automatic retry; the ~30-second platform budget is documented, not simulated as success. Off-machine Workers build and a deployed receipt outcome remain open gates.

## T016–T017 — C-MAIL suppression reason
Card: `contracts/delivery.md` C-MAIL. Owner: `src/lib/email/send.server.ts`.

Defect measured: `sendTemplateEmail` already returned `{sent:false, reason:'recipient_suppressed'}`, and the dispatcher wrote `status='suppressed'` with **no** reason — a suppressed recipient was indistinguishable from any other non-send in the operator log.

RED: `src/test/email-suppression-reason.test.ts` (new, executes the real dispatcher with a fake provider and a fake log insert) — 2 failed / 5 passed; `row.error_message` was `undefined`.

Minimal change: an allow-listed map (`recipient_suppressed` → `recipient_suppressed`) and a fixed fallback code `recipient_suppressed_unspecified` for anything unrecognised, persisted to `email_send_log.error_message`. The external return contract `{sent:false, reason:"suppressed"}` is unchanged. No suppression-list mutation, no automatic resend, no recipient lookup.

GREEN: `email-suppression-reason.test.ts` 7/7. One test assertion was corrected during the loop — it originally scanned the whole log row, which legitimately stores `recipient_email` by existing contract; the assertion now scopes PII checks to the reason field and every non-recipient field.

Neighbors (8 files, serial): 75 passed / 75 — `email-qa-guard-reaper`, `email-single-domain-guard`, `notify-admin-email-fallback`, `w3-clubs-email-fail-closed`, `cart-recovery-email`, `email-receipt-and-cart-abandonment`, `free-claim-receipt-email`, `email-suppression-reason`.

## T018 — negative controls and restoration
- Projection parity: negative control mutates the projection boundary (one atom omitted) → RED, then the harness verifies its own source file is byte-identical by SHA-256. The quote harness reproduces it independently via `client(overrides, "delivery_method")`.
- SupportChat: the customer view is the decisive privacy negative control — zero profile queries and no privileged name even when a stale promise settles; stale thread/role/identity switches assert the stale name never renders.
- Receipt: the negative control is a claim that never committed — no registration and no send.
- Mail: the negative control is an unrecognised provider reason — it becomes a fixed code, and no address/body/provider text reaches the reason field.
- No prohibited git restoration command was used at any point.

## T019–T024 — frozen-ledger and missing-ledger reconciliation
Deliverables: `legacy-dispositions.json`, `missing-ledger-dispositions.json`, `verified-gap-cards.md`, plus `scripts/reconcile-ledger.cjs`, `scripts/reconcile-missing-ledger.cjs`, `scripts/reconcile-supplemental.cjs`, `scripts/validate-dispositions.cjs`.

Frozen denominator — all 204 keys L001..L204, one disposition each, in frozen order:
| Status | Rows |
|---|---|
| SUPERSEDED | 17 |
| OWNER_BLOCKED | 25 |
| RUNTIME_GAP | 162 |
| SOURCE_GAP | 0 |

Supplemental (separate total, never renumbering the frozen 204): **51** rows — 49 from `OWNER_REQUEST_LEDGER.md` (mapped to `O001`–`O049`) plus 2 PARKED rulings from the Phase E package. `specs/SPEC-REGISTRY.md` (26 table rows) and `specs/ALL-SPECS-COORDINATION.md` (14 table rows) were read and recorded as spec indexes rather than new obligations.

Missing-ledger denominator — **7 documents**, all present, **77 obligation units** inventoried with stable `D/<folder>/<id>` keys.

Three classification defects were found and corrected during this card — all the SPEC KIT LAW naming-mismatch failure mode, and all three would have produced false defect claims:
1. The first pass resolved the repo root one level too high, so every path looked absent (137 false `SOURCE_GAP`s).
2. The second pass still called `src/routes/teams.index.tsx` and `src/test/team-identity.test.ts` missing. A positive-control search proved the behaviour exists under different names — `src/routes/clubs_.$clubId.teams.new.tsx`, `src/routes/leagues_.$leagueId.team.$teamId.tsx`, and six team test suites. The resolver now searches the tree for related artifacts before any absence claim.
3. The one remaining "missing" artifact, `evidence/cuj-4-organise.md` (L139/T076), is a CUJ EVIDENCE document that only exists if the journey is actually executed with two accounts. Writing it without that evidence would be fabrication, so the classifier now treats a missing non-code artifact as a runtime obligation. **No proven source gap remains in the frozen ledger.**

Honesty rules enforced by the scripts: no rule may assign `VERIFIED_COMPLETE`; `RUNTIME_GAP` means "closure needs evidence not yet obtained" and is explicitly NOT a claim of a source defect; every completion requires evidence; every owner/product/future gate names a decision owner; every `SOURCE_GAP` would require a card (there are none).

Validation (`validate-dispositions.cjs`) — exit 0:
```
frozenRows 204 | SUPERSEDED 17 | OWNER_BLOCKED 25 | RUNTIME_GAP 162 | SOURCE_GAP 0
supplementalRows 51 | documents 7 | obligations 77 | gapCards 0 | failures []
DISPOSITION VALIDATION: PASS
```

Not claimed: this is triage classification bound to named-artifact existence checks and the cited original lines. It is NOT per-row behavioural proof. The 162 `RUNTIME_GAP` rows are the honest statement that their closure evidence has not been obtained — they are not 162 defects, exactly as the package warns. **A schema observation for the frontier:** `data-model.md` has no status for "not yet assessed", so a row that is neither provably closed nor a proven gap can only be recorded as `RUNTIME_GAP`; a distinct `UNASSESSED_PENDING` status would be a Phase C decision, not a fast-model rewrite.

## T025–T026 — local gates: UNVERIFIED (memory), not PASS
Deliberately recorded as UNVERIFIED. Neither gate produced a complete result, and an incomplete run is never a pass.

**T025 — lint and TypeScript.**
- ESLint (installed entry point, changed files only): no correctness or `react-hooks` errors. The only rules raised are the repo-wide pre-existing `prettier/prettier` (537) and `@typescript-eslint/no-explicit-any` (56) patterns; both are present throughout the untouched repo, and mass-formatting is prohibited by the owner law. My three NEW files (`worker-request-context.server.ts`, `worker-request-context.test.ts`, `email-suppression-reason.test.ts`) lint clean (0 problems).
- `tsc --noEmit` (direct installed binary, never the npm lifecycle): **UNVERIFIED — out of memory.** Three attempts died before emitting a single type error:
  - `NODE_OPTIONS=--max-old-space-size=3072` → exit 134, `FATAL ERROR: NewSpace::EnsureCurrentCapacity Allocation failed - JavaScript heap out of memory` at ~1.35 GB.
  - `--max-old-space-size=4096` → exit 3, `Fatal process out of memory: Zone`.
  - `--max-old-space-size=6144` → exit 134, heap exhaustion at ~2.0 GB.
  Free physical memory measured 8.77 GiB, so the cap is the process commit limit, not the V8 flag. No processes were closed to free memory (owner approval required).
- Confirmed the direct-tsc path did NOT rewrite `public/version.json`: its diff is still the pre-existing dirty state (`build: bbf8843810e7…`, branch `fix/017-launch-blockers`), never `build: "unknown"`.

**T026 — four serial unit shards: UNVERIFIED — not run to completion.**
- 1086 unit test files exist. A direct shard 1/4 run passed 90 files with **no failure** before the 15-minute command cap killed it (output truncated by the cap, no file-level summary).
- The relaunched four-shard serial run died on shard 1 with a native `memory allocation of 2730748 bytes failed` (exit 127) — process memory exhaustion, not a test failure. Shards 2–4 did not complete.
- Partial shard-1 output showed four failing test names, all in the documented pre-existing baseline class: `Wave 1 Store HitPay webhook evidence gate` (×2), a quote-benefit persistence test, and `T208 / T209 — Server-side roster enforcement (FR-050)`. Their owning files (`hitpay-preflight-certification`, `release-payment-boundaries`, `server-roster-enforcement`) are named in the "Documented baseline (14)" list in `specs/015-omni-store-competition-hardening/evidence/015/gates.md`. **No new failure class was observed** — but a truncated run cannot certify that, so the honest status is UNVERIFIED.
- Owner action needed: free memory (close heavy applications), then re-run T025/T026. The agent must not close owner processes.

## T027 — convergence
`/speckit.converge` read the real repository diff and the artifact set, not the implementer's report. Result recorded in `convergence.md`:

| ID | Gap type | Severity | Source | Remaining work |
|---|---|---|---|---|
| F1 | partial | MEDIUM | FR-008 / SC-002 | Re-run T025/T026 once memory is freed — UNVERIFIED, not new code work |
| F2 | missing | HIGH (gate) | FR-005 / SC-003 / SC-006 / US3 | Phase D T031–T035 after owner Publish |
| F3 | missing | HIGH (gate) | FR-011 / C-PHASES | Frontier Phase C T028 |
| F4 | missing | HIGH (gate) | plan Quality Gates | Off-machine exact-SHA build T030 |

No new actionable, implementable Phase B source gap was found, so **no Convergence phase was appended to `tasks.md`** — the append-only contract was respected and no existing task was renumbered or rewritten. Outcome: **converged for the implementable Phase B scope**, with F2–F4 remaining as named owner/frontier gates.

`tasks.md` checkbox state: T001–T024 and T027 marked complete; **T025, T026 deliberately left open** (unverified), and T028–T036 remain open as frontier/owner/Phase D gates.

## 2026-10-15 — D5 preflight intercepted; bounded source repair under current owner exception

- Fresh fetch: main advanced `8cd0eec92` -> `acbce9d8d` via five bot commits. Reviewed commits and all affected diffs; integrated fast-forward only, preserving generated local bytes in `outputs/PHASE_D5_PRE_FF_GENERATED_BACKUP.json`.
- Incoming `08c60e854` removed preview-auth A-B-A revision tracking. Existing auth-ordering tests reproduced RED: 3 fail / 2 pass, exit 1 (`outputs/PHASE_D5_ABA_RED.log`). Restored the exact prior good source logic; auth and worker-context tests GREEN: 14/14, 2 files, exit 0 (`outputs/PHASE_D5_GUARDS_GREEN.log`). Server/AsyncLocalStorage/bound-receiver guards retained unchanged; normalized source equality to `8cd0eec92` confirmed.
- Full pre-push-main-guard without --build PASS, exit 0: remote containment, guards, 57 migrations, diff review, lockfile, direct no-emit tsc and guard tests. No production build, full suite, parallel agent or bypass. This fresh TypeScript success supersedes the historical OOM result for this repaired working candidate only, not other unfinished gates.
- curl live version read: HTTP 200, build unknown, timestamp 1792064367; source/published match cannot be proven. `outputs/PHASE_D5_PREFLIGHT.json` records identity and guard hashes. No behaviour claim substituted for owner's exact-SHA gate.
- Report and T036 partial handoff: `evidence/store-first/PHASE_D_V5_SPEC020_REPORT.md`, root HANDOFF and Phase E progress. Exact repair SHA/push readback follows in `outputs/PHASE_D5_REPUBLISH_HANDOFF.md`. No legacy-disposition JSON rewrites.
- T031 partial/blocked; T032–T035 not executed; T036 remains open. 0/40 route probes; no live-smoke, case import, 375px/payment/DB/email journeys. HitPay LIVE NO-GO; sandbox-web acceptance BLOCKED. Current owner rule requires stop after repair/push and request republish.
- Actual skill invocations: requested test-results analyst (full persona read), webapp-testing, wb-plugin-superpowers-chrome, browser-use; recommend-connectors guidance; systematic-debugging; verification-before-completion. No browser controls or external connector actions needed for this stop branch. Full SKILLS TABLE in report.

## 2026-10-29 — T025 (spec 022 T354): lint, no-emit tsc and focused gates

Run in worktree `w-ms-1028`, branch `work/ms-1028`, at `0cd61129f` (fast-forwardable onto `origin/main`).

- `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit` → **exit 0**, no output. The heap flag is required; the default heap OOMs on this repo. `public/version.json` was not rewritten (direct `tsc`, not `npm run typecheck`).
- `npx eslint` on every file this window authored or materially changed — `src/lib/email/marketing-send.ts`, `marketing-send.functions.ts`, `src/lib/i18n/domains/marketing.ts`, `src/components/ask-ilwir/AskVoicePicker.tsx`, `src/lib/ask-ilwir/voice-locale.ts` → **0 problems**. `src/routes/admin.email-health.tsx` still reports its pre-existing `no-explicit-any`/`no-restricted-syntax` findings at lines 79–243 and 419/490; **none between 444 and 480**, which is the block added here.
- `node scripts/review-diff.cjs` → **0 blocking, 0 non-blocking** across 21 files. It caught one real Major first (`R2-server-import-in-client`: a route importing `*.server`), fixed by moving the server function to `*.functions.ts` rather than by suppressing the rule.
- `node scripts/pre-push-main-guard.cjs` → `PRE-PUSH GUARD: OK — safe to push main (fast-forward only)`; nine checks green including `tsc --noEmit` and the guard tests.
- Session boundary: `node scripts/verify-session-core-contract.cjs` → PASS, 39 assertions (not live DB proof). `src/test/session-core-contract.test.ts` → 9/9.
- Focused suites for the changed boundaries: `023-marketing-send` 20/20, `023-marketing-email` 13/13, `023-marketing-optin` 8/8, `023-marketing-unsubscribe-get` 2/2, `026-ask-voice-picker` 16/16, `026-ask-i18n-parity` 5/5, `i18n-domain-files-structure` green.

**Not done in this entry:** no production build (owner rule: no local builds), no full suite, no live probe, no push. A green `tsc` and a green unit run are not a screen and not a deploy.
