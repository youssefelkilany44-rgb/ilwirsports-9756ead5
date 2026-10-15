# PHASE C — FRONTIER REVIEW; no broad implementation

## Current scoped review closure (source checkpoint 921ec5a97)
Verdict: REQUEST CHANGES, 0 Critical / 3 Important. This is the source review recovered from the prior turn, not approval of the whole branch or the live app.

| Finding | Owning source | Consequence | Fast-model repair |
|---|---|---|---|
| I1 capability projection mismatch | cart.functions.ts:20–34,77,102–106; commerce-quote.server.ts:115 and gift projection | Quote omits capability atoms cart reads; overrides/preorder can disagree. Tests with fully populated mocks hide it. | T007–T008 / C-I1, real functions and projection-aware fakes |
| I2 stale generated support reference | SupportChat.tsx bootstrap prefill effect | Mounted order/topic changes retain old/missing suggestion; naive reseeding overwrites authored/cleared/sent drafts. | T009–T010 / C-I2, executing React lifecycle |
| I3 realtime colleague names stale | SupportChat.tsx bootstrap staffNames lookup | New colleagues lack attribution until reload; naive shared join leaks staff names to customers. | T011–T012 / C-I3, ADMIN-only changing sender-set lookup/privacy negatives |

Completed six commits after f07532461 (T2 recovery, T4, T5/T6, admin resend and corrections) must not be repeated. Their source existence does not prove current deployment. T3b continuation and email diagnostics remain assigned Phase B, not declared complete by this review.

## Final review instructions (T028)
Read AGENTS.md, constitution, actual final SHA/range, tasks.md and convergence/disposition evidence. Use wb-expert-code-review-expert. Review test changes before implementation and verify source/claims; don't spend tokens on tab/style nits. Read-only reviewer; no application changes, commits, API mutations or competing suites. Ask implementer/controller to run the exact disputed case serially if runtime evidence is missing.

Whole-range base: confirmed merge base versus fresh origin/main, plus all retained uncommitted release changes. Do not only review the most recent fix or trust cached branch labels. Confirm source still carries previewAuthStorage A-B-A, service/client separation, immutable quote and stored payment modes, RLS/ownership, caller-safe profile projections, no cron TRUNCATE and no secrets. Verify that API/table/enum names exist; schema migration filename is not live proof.

Required evidence:
- Current complete focused behavioral tests and negative controls with exact SHA restoration.
- No-emission typecheck, relevant lint, all 4 final-candidate shards, precise baseline comparison, security/data tests; no filtered/partial gate represented as full.
- Every 204 legacy row and missing-ledger requirement has a truthful disposition/evidence class; owner/product gates remain explicit.
- Off-machine exact-SHA build/frozen-lockfile gate and subsequent remote/published proof are separate; no local builds.
- New UI semantics at 375px, failed/empty/restricted/loading/success and profile switching are not inferred from source contracts. Runtime proof may await Publish and is named conditional, never blanket GO.

### PARKED rulings — mandatory review coverage
1. `product-capabilities.ts` refusal may return deliveryMethod shipping while needsShipping false for malformed non-shipping kinds. Historically all published products had no declared delivery_method. Recheck current scope/source; adding valid overrides can alter reachability. If still parked cite current reachability/evidence, original rationale and cost-if-wrong. No migration/live query automatic permission.
2. T3 M4 email kind-only shipping versus page delivery atom. Assess current authority/receipt wiring with malformed and valid overrides; don't treat old ruling as timeless safety proof.
3. T3 M6 duplicate quote read every 6-second poll: quantify before demanding redesign, retain harmless pre-existing cost if supported.
4. T2 indeterminate track with tracking shows Truck under Placed→Paid: assess truthful UI; don't falsely relabel as shipping.
5. Historical baseline failures and missing shards 2/4; a new failure cannot hide inside the aggregate 31.
6. V5 unresolved email/provider, hydration, canonical/hreflang, digital physical-copy/a11y, failed delivery job/refund/cron items: current source/deployment dispositions are required, not rerunning an already-fixed old defect.

### Severity and outcome
One consolidated actionable review: severity, exact file:line, why, minimal suggestion, reproducible evidence and proof class. No drip-fed speculative findings. Praise sound decisions and accepted deviations. Critical/Important new release defects block source/main approval; owner/product/deployment gates block their specific claim, not honest completion of an independently evidenced slice.
Fix loop <=5 rounds; fast implementer fixes, frontier scoped re-review reads real diff. After 5 unsuccessful rounds report blockers, never weaken gate or rewrite spec. Reviewer approval of source is conditional until T029–T035 obtain remote/build/Publish/browser/DB/provider evidence.
Report DID/EVIDENCE/FAILED/BLOCKED/NOT DONE/NEXT/SKILLS TABLE/self-score. A frontend regex test, two early 401 responses, partial suite or screenshot against old SHA cannot prove a later path.
