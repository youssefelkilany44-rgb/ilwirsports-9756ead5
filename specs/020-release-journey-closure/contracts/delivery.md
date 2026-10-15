# Execution and review contracts

Scope: existing ILWIR architecture. Every card inherits one writer, serial tests, sandbox, no secrets/PII, no local build, no production mutation without per-action approval. Tests run the real owning function/component with boundary mocks; copying the production predicate into a test is not proof. Before a repair, obtain RED for the precise old-code failure. After GREEN, alter one decisive behavior via exact edits, observe RED, restore byte-identical source and verify SHA-256. No prohibited git restoration commands.

## C-I1 — capability projection parity (T007–T008)
Objective: cart preview and new authoritative quote see the same real capability inputs, including preorder and valid overrides.
Owners: `src/lib/cart.functions.ts`, `src/lib/commerce-quote.server.ts`, `src/lib/product-capabilities.ts` (existing authority; do not rewrite it casually).
Tests: existing cart-digital-preview-no-shipping and commerce-quote-resolver suites. Boundary fake must filter nested product fields according to actual SELECT string. Exercise exported `getCart` and `resolveCommerceQuote`; if server-function middleware is mocked, keep the handler real. Main variant query and gift query both need coverage.
Cases: default physical charges current rate; default digital ships free; valid physical non-shipping override; missing legacy fields; preorder; mixed cart; gift with overridden capability; refused/malformed atom; unavailable product; stock gate; shipping read error; guest power-up denial; original stored quote unchanged. For refused atoms assert the actual authority's refusal semantics, not an invented no-shipping fallback. Verify all five atom fields and preorder are projected where needed. A cart preview remains a preview; do not make it reprice snapshots.
Acceptance: GREEN real-boundary parity tests; mutation omitting a needed selected field or replacing full resolver produces RED; relevant quote/security neighbors pass. No granted-column widening or client-controlled price/capability override. LOCAL_TESTED, not live pricing proof. DB/projection and browser parity need Phase D.

## C-I2 — generated support draft ownership (T009–T010)
Objective: a mounted contact conversation uses the current order/topic suggestion without replacing authored drafts or reintroducing a sent/cleared suggestion.
Owners: `src/components/support/SupportChat.tsx`, recovered `src/test/support-chat-attribution.test.tsx`; contact search is the input boundary, no unrelated route redesign.
Cases: existing thread mount; same-thread suggestion A→B; suggestion removal; empty suggestion→nonempty; user types then context changes; user edits and types identical original text (still authored); manual clear; send success; failed send restores recovery draft; realtime event after send; thread/account/role change; fresh-thread first message prefix exactly once; async bootstrap completes after props change.
Acceptance: bootstrap and suggestion lifecycle separated, explicit authored/generated ownership, no bootstrap requery on every keystroke/context change, no cross-identity draft leakage. Tests execute React rerender/input/send lifecycle, not only source assertions. Mutation making effect ignore current suggestion or removing authored ownership is RED. No invented auto-refund action or hidden support message send.

## C-I3 — realtime colleague attribution (T011–T012)
Objective: admin sees actual colleagues as they arrive, customers see ILWIR Support without staff personal details.
Owners/tests: same SupportChat component and attribution suite after C-I2.
Cases: initial self/user/colleague messages; second and third colleagues arrive via mocked realtime subscription; distinct ID batching; duplicate message/events; missing/null display name; lookup error; stale response across role/thread/account switch; repeated renders cause no query storm; logout clears privileged state.
Acceptance: sender_id determines alignment. Profiles read is ADMIN-only separate batch, no shared query embed, no grant widening. Customer negative control asserts zero profile queries AND no privileged names even if stale promises settle. Failure produces a fixed PII-free diagnostic and safe generic label; retry policy is bounded. Mutating admin-only guard causes customer-negative RED. Source-level privacy tests supplement, not replace lifecycle tests.

## C-RECEIPT — request-local continuation (T013–T015)
Objective: claim returns within the existing 3-second email budget and a caught email promise is registered on its own Workers request context; no promise crosses requests.
Owners: `src/server.ts`, new minimal `src/lib/worker-request-context.server.ts`, `src/lib/store/free-claim.functions.ts`; existing free receipt/template/admin boundaries. Existing `ctx` is available; use official AsyncLocalStorage run/getStore/native Promise behavior from research.md, not globalThis.__cfCtx or unsupported enterWith/disable.
Tests: new worker-request-context suite plus executing free-claim-receipt-email suite. Real wrapper must call the helper: a standalone helper-only test is insufficient. Mock server-entry boundary, then run two overlapped requests, delayed awaits, shell retry and failure normalization. Prove each waitUntil receiver gets only its own promise; context outside a request is absent. Exercise custom thenable boundaries or documented snapshot seam where needed. Registration is before the timeout race, receiver binding is preserved, no extra receipt attempt is started. Clear any timeout handle after settlement.
Cases: immediate send; send delayed beyond 3 seconds; rejection before/after response; registration throws; contextless local runtime; guest/auth/replayed claim; recipient guard; idempotency; existing free-guest admin resend; paid-guest rendered snapshot unchanged; no-link guest rendering.
Acceptance: no unhandled rejection, no promise falsely described as durable/delivered, safe diagnostic when unsupported, source/test proof of integration. Off-machine Workers build and deployed receipt outcome still required. Thirty-second platform cancellation is documented, not simulated as successful delivery. If supported context propagation fails in the installed stack, stop this slice with concrete evidence and a narrow design delta for Phase C; do not add an unapproved job schema/framework.

## C-MAIL — suppression reason without bypass (T016–T017)
Objective: operator send log explains a suppressed outcome with an existing safe code.
Owners: `src/lib/email/send.server.ts`; verified `src/lib/email-templates/send-email.ts` result shape; no public admin view expansion unless a proven requirement demands it.
Tests: new email-suppression-reason suite plus actual neighboring sender suites discovered on disk. Execute sender with fake provider and log insert, not a source text match.
Cases: recipient_suppressed writes suppressed + safe reason; success writes sent and no suppression reason; provider failure remains failed; documented 409 retry still one bounded retry; QA guard still denies unintended recipient; no raw address/body/token/custom error copied into a suppression reason; logging failure not disguised as delivered.
Acceptance: allow-listed reason persisted, existing external return contract retained or all consumers tested, suppression remains effective. Do not clear bounced recipients, change consent defaults, retry suppressed sends or diagnose bounce/unsubscribe from the generic code alone.

## C-LEGACY — unknown-source obligations (T019–T024)
Every L-card is an execution-grade RECONCILIATION task, not a preapproved speculative code patch. Read its exact objective and cited original spec/plan/context, then inspect exact owning code and required current evidence. Closure status schema is data-model.md. If incomplete, bind a new card to actual discovered paths and reproduce before implementing. Existing original specifications provide design authority; missing product decisions remain gates. No card becomes complete merely because its requirement already has an old checkbox/comment.

## C-PHASES — delivery ownership
- A: frontier plan/analyze only; analyze clean means this artifact package is coherent, NOT that app/release passes.
- B: user manually switches in the same conversation; `/speckit.implement`, focused tests, explicit commits, permitted feature checkpoints, `/speckit.converge` until no unresolved implementable gap. No main push before C approval; no automatic deploy/publication. No broad replanning.
- C: frontier independent whole-range review including current three findings and all PARKED rulings. Fast model handles every fix. Reviewer checks repository, not agent claims.
- Ship: fresh remote graph, review approval, guard OK, exact-SHA off-machine build and remote readback; owner-controlled migrations and Publish. Divergence is an explicit integration blocker.
- D: fast QA, test only, build-bound V5 matrix; any source defect returns B→C→Publish→D. Signed-in owner profiles and named production QA permissions are prerequisites, not invitations to type passwords, create accounts or send real-user messages.

## Mandatory done/proof reporting
DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score. Proof classes: SOURCE_READY, LOCAL_TESTED, LOCAL_RUNTIME_PROVEN, LIVE_DB_PROVEN, PROVIDER_PROVEN, DEPLOYED_BROWSER_PROVEN. Keep denominator and skipped/blocked cases. Baseline failures need same-case current comparison; guard OK does not imply full suite/build/browser PASS.
