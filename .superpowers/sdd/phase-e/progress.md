# SDD ledger — plan: evidence/store-first/PHASE_E_DIGITAL_FLOW_PLAN.md

## 2026-10-15 — Spec 020 D5 preflight repair/republish stop (current)
- Fresh fetch brought five bot commits through `acbce9d8d`; integrated --ff-only after preserving generated local bytes. `08c60e854` stripped preview-auth revision guards; existing race tests reproduced 3 failures out of 5.
- Restored known-good A-B-A guard only; auth + request-context tests 14/14 PASS. C-RECEIPT AsyncLocalStorage/bound receiver files unchanged. Full pre-push guard without --build PASS, exit 0; hook remains enabled.
- Published version is HTTP 200 / `build: unknown`: exact-SHA gate BLOCKED. Stop after repair/push per current owner instruction; no 40 probes, live-smoke, 375px/provider/DB/email journeys or case import in this attempt. T031–T035 not complete; T036 partial handoff only.
- Report `evidence/store-first/PHASE_D_V5_SPEC020_REPORT.md`; final repair SHA/push readback `outputs/PHASE_D5_REPUBLISH_HANDOFF.md`. HitPay LIVE NO-GO, not enabled. Owner republish exact repaired main, require matching version/build evidence, then rerun D5 serially. Existing 629-row disposition inventory accepted unchanged.

## Pre-flight conflict scan
| Pair | Shared surface | Produced vs consumed | Finding |
|---|---|---|---|
| T1 ↔ T2 | src/lib/store/order-fulfilment.ts | T1 creates, T2 consumes | OK if T2 runs after T1 |
| T1 ↔ T3 | src/routes/checkout.success.tsx | T1 adds Download CTA, T3 adds suggestions rail | Same file — strict sequential required |
| T2 ↔ T4 | WhatsApp link builder | T2 creates, T4 reuses | OK if T4 runs after T2 |
| T1 ↔ T3 | order-receipt email props | T1 adds needsShipping, T3 calls it | OK if T3 after T1 |
| T2 ↔ T3 | none | — | clean |
| T1 self | tests vs code | new module + 2 consumers, all named | consistent |
| T2 self | adds commerce_quote to getMyOrders | must verify column exists, instructed | consistent |
| T3 self | enqueue shape copied from guest-account.server.ts:307 | named | consistent |
| T4 self | SupportChat mine-by-sender_id | consistent |

Ruling: strict sequential T1 → T2 → T3 → T4. Cost if wrong: none (slower only).
Ruling: briefs = the plan file itself, each subagent told which task section is
theirs. The plan is ~165 lines; splitting into brief files costs more than it
saves. Cost if wrong: a subagent reads ~100 lines it did not need.
Ruling: no customer-triggered refund mutation (T2) — no such server fn exists
and inventing one touches money paths. "Request a refund" opens support with
the order prefilled. Cost if wrong: owner wants a one-click refund and we add
it later behind the existing admin refund fn.

BASE at plan start: fc74cde16

Task 1: implemented (commits 9212f6a69..1204ef5d1, branch fix/017-launch-blockers)
Task 1: concerns raised — (a) 32nd suite failure = flaky pdp-guest-add-to-cart-contract (UUID contains "07" 9.27% of runs), not caused by T1; (b) full suite OOMs without NODE_OPTIONS=--max-old-space-size=6144 --maxWorkers=2; (c) fixed in passing: resendOrderReceiptAdmin selected a non-existent order_items.product_id; (d) adjacent defect deferred -> new Task 5: cart.functions.ts allDigital uses product_kind==="power_up" so a digital-only bag previews shipping (preview-only, quote is correct).
Ruling: accept both T1 deviations (unrecognised delivery_method falls to legacy; 3-way email sentence so an account-unlock-only order is not told "your download is ready"). Both are strictly more truthful than the plan text. Cost if wrong: email copy differs from plan wording for Power-Up-only orders.
Ruling: run T1 review concurrently with T2 implementation — disjoint files, reviewer reads a pinned SHA range. Cost if wrong: an interleaved fix diff, recoverable.

Task 1: review clean-ish — spec OK, Task quality APPROVED. 2 Important (guest receipt still promises shipping for a PDF; orderNeedsShippingById has no executing test), 2 Minor. Both T1 deviations judged SOUND by the reviewer.
Task 1: fix round 1/5 dispatched (4 findings).
Task 2: implemented (commit 15dc26e67). DONE_WITH_CONCERNS — full suite never completed under the subagent, so "zero new failures" is UNPROVEN at suite level; controller is running it centrally.
Ruling: accept T2's wa.me -> whatsapp://send deviation. The repo has a regression test (whatsapp-no-inapp-rendering-regression) that FAILS any tracked src/ file mentioning wa.me, because wa.me 302s to a host that refuses framing and dies in the Lovable preview iframe. The plan text was wrong; the repo is right. Cost if wrong: desktop users without the WhatsApp app installed get a dead scheme — mitigated by external-open.ts, which already owns this.
Ruling: accept T2 going beyond plan with an `unlock` status track + `failed`/`refund_requested` terminal chips. Showing an XP boost a parcel journey is the same lie Task 1 fixed. Cost if wrong: two extra UI branches to maintain.

CONTROLLER SUITE RUN after T1+T2 (NODE_OPTIONS=4096, --maxWorkers=1): Tests 31 failed | 9413 passed | 165 skipped. Test Files 17 failed.
=> Exactly the 31-failure baseline. ZERO new failures from Tasks 1+2. T2 concern 1 (unproven baseline) is RESOLVED.
=> attendance-challenge-p1-postgres.test.ts failed at session start and passes now (flaky, not caused here).

LIVE EVIDENCE gathered by controller (read-only, 2026-10-12):
- hitpay_webhook_events: the paid PDF order produced BOTH `completed` and `succeeded` events. The HitPay sandbox webhook path works end to end.
- email_send_log: exactly ONE `order-receipt / sent` (the paid order). The FREE order a099bd6d was created ~20:08 UTC, AFTER the last receipt at 19:56 UTC, and produced no row at all => Task 3's "free claim sends no email" is CONFIRMED on live data, not just by grep.
- 67 emails `suppressed` in 7 days (incl. 2 order-receipts) with error_message NULL. Cause found: `suppressed_emails` holds 18 addresses, every one with reason `bounce`. Correct behaviour, but 18 real users now receive nothing and the send log records no reason, so it reads as silent failure. NOT a code defect -> owner-facing note + possible admin surface, not a Phase E task.

Task 2: review done — spec ✅, Task quality APPROVED. All 6 declared deviations judged sound (one "necessity overstated", Minor).
Task 2 findings for fix round 1:
  IMPORTANT A — OrderActions.tsx:62-71 WhatsApp is a raw <a target="_blank"> with a custom scheme, bypassing openExternal. whatsapp-share-uses-external-open.test.ts states the project rule but only enforces a 4-path allowlist, so no gate caught it. Desktop/preview with no WhatsApp app = blank tab, no fallback = dead control. Task 4 would inherit it.
  IMPORTANT B — OrderActions.tsx:74,88 three support controls are plain <a href>, so inside the Capacitor webview each cold-boots the SPA. Route now has validateSearch, so <Link ... search={{order, topic}}> is typed and available.
  MINOR C — orders.tsx:69-78 WhatsApp number query resolves after cards paint -> button pops into an already-measured virtualized row.
  MINOR D — orders.functions.ts:373 full commerce_quote jsonb per order on an unpaginated list.
  Reviewer note: tsc --noEmit OOMs on this machine (2.1 GB Zone alloc) — the implementer's clean tsc is corroborated-weakly, not re-proven.
Ruling: implementers stay strictly sequential even on disjoint files — they share ONE git index in ONE worktree, and that is the actual conflict risk, not the file set. Cost if wrong: slower wall clock only.

Task 1: fix round 1/5 (4 addressed, 0 open; commit 491c5b016). Mutation-tested finding 2 (inverted the boolean, new file went 6 failed while 3 neighbouring suites stayed green -> proves the coverage gap was real). Finding 4 DELEGATED to resolveCapabilities rather than documented, so receipt and money quote now agree by construction, guarded by a 9-case it.each.
Ruling: accept the finding-4 delegation and its consequence (LineDelivery gains "indeterminate"; a declared-but-rejected atom keeps it instead of collapsing to a default, which invalidated one round-1 assertion that was itself wrong). A receipt promising carriage the quote refuses to charge is the receipt contradicting its own money rows. Cost if wrong: an unknown-but-declared delivery atom renders no shipping promise instead of a cautious one.
NOTE for all remaining rounds: use --pool=forks --poolOptions.forks.singleFork=true --maxWorkers=1; the default pool OOMs this machine.

Task 1: complete (commits 9212f6a69..491c5b016, re-review clean — all 4 findings ADDRESSED, no new breakage).
Task 1: parked — residual authority gap, PRE-EXISTING, not introduced: a DECLARED `shipping` atom on a kind that cannot ship ({power_up, delivery_method:"shipping"}, or null kind + "shipping") returns deliveryMethod "shipping" from refusal() while needsShipping is false => receipt would promise a parcel the quote does not charge. Not covered by the 9-case it.each. Ruling: park. It requires a deliberately malformed catalogue row (no such row exists live — verified: all 6 live products resolve consistently), and closing it means changing refusal() in product-capabilities.ts, which the money quote also depends on. Cost if wrong: one malformed product could promise shipping on a receipt; mitigated because the quote still charges nothing. CARRY THIS INTO THE FINAL REVIEW.
Task 1: minor (deferred): guestQuoteLines recomputes what quoteLines already holds in the guest view (same object).
Task 1: minor (deferred): paidFulfilmentClause would sit more naturally beside mayMentionShipping.
Plan text at Global Constraint 1 updated to match the delegated resolver (was stale after fix round 1).

VERIFICATION of the Task-1 parked ruling (I had asserted it before checking — corrected here):
Live query on published products grouped by (product_kind, metadata->>'delivery_method'):
  digital_download / (absent) x2 active
  external_link   / (absent) x1 inactive
  physical        / (absent) x1 active
  power_up        / (absent) x3 active
=> NO published product declares a delivery_method at all; every one resolves from its kind.
=> The parked malformed-atom case ({power_up, delivery_method:"shipping"}) cannot occur on live today. The park stands, now on evidence rather than assumption.

Task 2: fix round 1/5 (4 addressed + 1 self-found, 0 open; commit 43235723b).
Ruling: accept T2's 5th fix — a line whose declared delivery atom resolveCapabilities REJECTS now gets an `unknown` track (Placed -> Paid) instead of falling through to the parcel journey. Promising a delivery the customer was never billed for is the same lie Phase E exists to kill. Cost if wrong: a legitimately-shipping order with a malformed atom shows a 2-step track instead of 5; the single switch point is orders.tsx's orderTrack ternary.
Ruling: accept T2 declining to convert the commerce_quote select to a PostgREST `->` projection (Minor D). The reduction needs two keys from inside each element of a jsonb ARRAY, which `->` cannot express, and it could not execute against live to verify a guess. That exact file's history includes naming a column Postgres did not have and blanking the orders page. Response size is bounded instead. Cost if wrong: the row is still read server-side; only the wire payload shrank.
Task 2: new client contract — getMyOrders now emits `quote_lines` (pure reducer, src/lib/store/order-quote-lines.ts) and no longer ships `commerce_quote`. Single consumer verified by grep: /orders.

## 2026-10-13 — Task 3 recovery + finish
- Original T3 implementer died on rate limit; no report, no commit. Controller recovered its uncommitted work from the tree and verified it: 3 REDs (success page read only commerce_quote; rail built but never mounted; 015-library count asserted exactly 2 receipt senders).
- Finisher committed `24a2d4e6c` (12 files, +1316/-6). Controller re-ran centrally: 7 files, `Tests 1 failed | 51 passed (52)`; the one failure = whatsapp-no-inapp-rendering-regression, sole offender `src/lib/mcp/index.ts` = baseline (task-1-report.md:252). LF line endings confirmed. routeTree.gen.ts / public/*.json / reports/* correctly left unstaged.
- Ruling: RED 3 test edit accepted — count assertion replaced by "every order-receipt send passes hasDigitalItems" with a >=3 floor; negative control run against mutated source copies.
- Open (finisher-flagged, not yet fixed): receipt reads `getOrderReceiptStatus` / `getOrderByToken` select order_items WITHOUT variant_id, so the post-purchase rail excludes owned items by title only. Sent to review.
- Task 3: committed, awaiting task review.
- Task 3 review (24a2d4e6c): REQUEST CHANGES. I1 controller-verified (guest free-claim email: false "account set up" sentence + unusable /library button). Ruling: no account creation for free claims; template gets an explicit prop; paid-guest copy must stay byte-identical. Fix round 1 = I1, M1, M2, M3, M5, M7, M8. PARKED: M4 (can't occur live; with T1 refusal() item), M6 (perf), nit accepted. Package: task-3-fix1-package.md.
- Full suite at 24a2d4e6c: NOT A RESULT — native OOM ("memory allocation of 1686560 bytes failed") after ~2300 log lines while the reviewer ran tests concurrently; exit 0 was the pipeline's. Rule going forward: full suite only when nothing else runs, sharded (`--shard=k/4`).
- T3 fix round 1 dispatched to the same implementer.
- T3 fix round 1 committed `f07532461` (I1,M1,M2,M3,M5,M7,M8; 14 files). Controller verified stat + accountCreated wiring + variant_id selects.
- Full suite at f07532461, sharded /4: shard1 `4 failed | 263 passed (272)` / `14 failed | 2132 passed` — all baseline (membership-issue5 10, wave1-money 2, promo 1, roster 1). shard3 `3 failed | 265 passed` / `3 failed | 2364 passed` — all baseline (api-error-handling, contrast-wcag-aa, def04). Shards 2 & 4: NOT A RESULT — V8 fatal in worker after 5-6 pglite/postgres files, twice (default pool and singleFork 3 GB). Machine commit charge 45.7/47.2 GB used with NO tests running (browsers, WSL 4 GB, apps). UNVERIFIED — shards 2 & 4 until memory is freed. Not a code finding.
- T3 re-review of f07532461: CLEAN (7/7 addressed; paid-guest snapshots proven pre-change by swapping in the parent template; M7 mutation red then restored by SHA-256; 57/57 on 5 files).
- **Task 3: complete (commits 24a2d4e6c..f07532461, re-review clean).**
- Queued as Task 3b (small follow-up, not blocking T3): (1) M3 residual — on Cloudflare Workers (wrangler.jsonc, src/server.ts) a receipt send still running after the 3 s bound may be dropped; no working waitUntil exists (generate-hero.ts reads an unset globalThis.__cfCtx = dead). Researcher dispatched to verify `cloudflare:workers` waitUntil against current docs before any code. (2) admin resend (admin.functions.ts:~1280-1291) renders the I1 false copy for free guest orders — pass accountCreated:false when payment_mode='free' && user_id null. (3) nit: no-link guest branch headline vs body mismatch.
- T2 fix round 2 dispatched (package task-2-fix2-package.md).
- 2026-10-13 HANDOVER: owner stopped the T2 fix-2 implementer mid-edit and the 3b researcher. UNCOMMITTED T2 work in tree: external-open.ts, order-contact.ts, orders-card-digital-actions.test.tsx, whatsapp-share-uses-external-open.test.ts, NEW whatsapp-chat-launcher.test.ts + whatsapp-share-behaviour-pin.test.ts. OrderActions.tsx NOT yet switched. Do not discard; verify, finish, commit, scoped re-review. Switch prompt: D:\app\ilwirsports2\SWITCH_PROMPT_2026-10-13.md

## 2026-10-13 22:54 +08 — WorkBuddy source reconciliation (supersedes HANDOVER state, not historical evidence)
- Actual HEAD: 921ec5a97, branch fix/017-launch-blockers; cached origin/main comparison 13 ahead / 0 behind (not freshly fetched). Six commits after f07532461 already contain T2 round 2 (96a4bfd52), T4 (18d4aeaed), T5/T6 (271c224a2 and 921ec5a97), admin free-guest resend (17753a8c1), and TS/test-source corrections (4922b8de0). No unfinished T2 tracked source diff remains; generated public/reports/routeTree noise stays untouched. Do NOT redo these commits.
- Fresh Kim/Rex read-only review of f07532461..921ec5a97: REQUEST CHANGES, 0 Critical / 3 Important. I1: cart reads full capability columns but actual commerce quote SELECT omits them; valid overrides can disagree. I2: composerPrefill does not react to order/topic changes on the mounted contact route. I3: colleague names load only at bootstrap, not for new realtime senders. These require executing behavioral regressions; existing copied-predicate/source-regex tests are not runtime proof.
- T3b admin resend is already SOURCE_READY at 17753a8c1; Workers receipt lifetime remains open. Source review is not deployed or provider evidence. Full suite/typecheck/browser evidence of the six commits remains UNVERIFIED.
- Machine measured 3.59 GiB available commit, 7.41 GiB physical; no heavy suite/build will run at this headroom. Focused runs remain serial. Existing 31-failure main baseline and missing shards 2/4 are still open release gates.

## 2026-10-14 (later) — Spec 020 PHASE B executed; T001–T024 + T027 done; T025/T026 UNVERIFIED; frontier C next
- Source untouched: 921ec5a97, fix/017-launch-blockers, 13 ahead/0 behind cached main. No commit, no push, no fetch, no production write. Pre-existing dirty files preserved.
- Repairs proven RED→GREEN with decisive negative controls, all serial: **I1** capability atoms + preorder added to the quote main/gift SELECTs and the `getCart` projection (RED 5 failing → 27/27). **I2/I3** SupportChat composer ownership effect (authoredRef) + scope-generation colleague-name lookup with dedup/no-retry/merge/unmount-safety/PII-free diagnostic (RED 8 failing → 19/19). **C-RECEIPT** new `worker-request-context.server.ts` (AsyncLocalStorage), `server.ts` runs the invocation inside the request's own `ctx.waitUntil`, free-claim registers its caught receipt promise before the 3s race (RED = missing helper → 8/8 + 17/17). **C-MAIL** allow-listed suppression reason persisted with a fixed fallback, return contract unchanged (RED 2 failing → 7/7).
- Reconciliation: 204/204 frozen keys (SUPERSEDED 17, OWNER_BLOCKED 25, RUNTIME_GAP 162, SOURCE_GAP 0) + 51 supplemental (49 owner-request, 2 PARKED) + 7 documents/77 obligation units; `validate-dispositions.cjs` exit 0. Three false-gap classes caught by positive control (repo-root off-by-one; teams/honours/recurring under different names; a CUJ evidence doc that needs an executed journey). No proven source gap remains.
- Baseline accounted for: `catalogue-consumers-converted` and `def04-anonymous-support-surface` are documented pre-existing failures (specs/015 gates.md) in files this work never touched. Partial shard 1 failures are the same baseline class.
- UNVERIFIED gates: T025 `tsc --noEmit` OOM at ~2 GB on three heap settings; T026 four serial shards — 1086 test files, shard 1 passed 90 files with no failure then hit the cap, relaunch died with a native allocation failure (exit 127). ESLint shows no correctness/hooks errors, only repo-wide pre-existing prettier/no-explicit-any. Owner must free memory.
- Converged for the implementable Phase B scope; `convergence.md` records F1 (verification incomplete) and F2–F4 as named gates (Phase D after Publish, frontier Phase C, off-machine build). No Convergence phase appended to tasks.md.
- NEXT: frontier Phase C T028 on the real diff → fast fixes only for returned findings → owner Publish → fast V5 T031–T035 → T036. **NOT RELEASE READY.**

## 2026-10-14 — owner two-model handoff; implementation paused for manual switch
- Phase A only completed at specs/020-release-journey-closure/: 36 execution tasks, I1/I2/I3/receipt/mail contracts, 204 exact-source reconciliation cards and seven missing-ledger document coverage, B/C/D prompts, analysis. Independent requirements review fixed five artifact issues; re-review CLEAN, checklist 18/18; structural/provenance validator PASS. No application tests/gates/live readiness claim.
- Current source still 921ec5a97, cached main 13 ahead/0 behind. Preserve interrupted SupportChat executing test edits, no production repair and no trustworthy prior RED/GREEN result. Existing T2/T4/T5/T6/admin resend commits are not repeated.
- NOT DONE: current 3 Important source findings, T3b bounded Workers continuation, suppression diagnostics, source/legacy disposition work and full candidate gates/whole-range C/Publish/current V5. Previous source review REQUEST CHANGES remains; plan CLEAN is not source APPROVED. All tests serial; no local builds; sandbox/owner approvals remain.
- NEXT: owner switches fast model in same conversation; phase-b-prompt.md T001–T027 → frontier Phase C T028 → guarded/off-machine build/owner Publish → fast V5. No fresh remote/live read performed in this planning completion.
