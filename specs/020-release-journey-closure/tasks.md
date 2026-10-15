# Tasks: Release Journey Closure (Spec 020)

Input: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/delivery.md`.
Execution root: `D:/app/ilwirsports2/_codex_work/phase-c-0929`; branch `fix/017-launch-blockers`. All paths below are relative to that root. One writer; all tests serial. No application implementation until the owner manually selects the fast model. No blanket skill loading.

## Phase 1 — Setup and source recovery
- [x] T001 Record actual HEAD, branch, dirty-path fingerprints and writer ownership in `specs/020-release-journey-closure/execution-log.md`; compare pinned 921ec5a97 source, preserve interrupted tests and generated noise. If new commits invalidate a card, report the exact delta, not a new umbrella plan.
- [x] T002 Scout and invoke relevant installed guidance from the routing table below; record actual invocations in `specs/020-release-journey-closure/execution-log.md`, then load `/speckit.implement` and the current card only. Do not claim planned skills were loaded.
- [x] T003 Run the recovered four WhatsApp/order controls suites serially (`src/test/whatsapp-chat-launcher.test.ts`, `whatsapp-share-behaviour-pin.test.ts`, `whatsapp-share-uses-external-open.test.ts`, `orders-card-digital-actions.test.tsx`); inspect recovered `src/test/support-chat-attribution.test.tsx` diff and record genuine RED evidence for lifecycle defects. Do not change production code merely to satisfy a flawed test.

## Phase 2 — Foundations and proof boundaries
- [x] T004 Verify existing capability columns and resolver semantics in `src/lib/product-capabilities.ts`, `src/integrations/supabase/types.ts` and cited migrations; verify live catalog metadata read-only if authorized/available. Record evidence, never infer application from migration filenames.
- [x] T005 Confirm the receipt lifetime integration design against `src/server.ts`, `wrangler.jsonc` and official sources in `research.md`; use server-only native Promise request-local context, existing nodejs_compat, no global __cfCtx or guessed cloudflare import. Capture thenable propagation/SSR retry test requirements before coding.
- [x] T006 Define execution evidence and privacy-safe artifacts using `data-model.md`; preserve source/local/DB/provider/browser separation in `specs/020-release-journey-closure/execution-log.md`. No fixture passwords, emails, tokens or private row IDs in reports.

## Phase 3 — US1: purchase, support and receipt truth (P1; MVP repair batch)
Independent proof: executing cart/quote projection parity, mounted support lifecycle/privacy, actual request-wrapper continuation and suppression-log behavior. See exact acceptance/negative controls in `contracts/delivery.md` cards C-I1..C-MAIL.

- [x] T007 [US1] Extend executing `src/test/cart-digital-preview-no-shipping.test.ts` and `src/test/commerce-quote-resolver.test.ts` with projection-aware DB fakes; RED must show missing atoms/preorder in the real `getCart`/`resolveCommerceQuote` path, including main and gift queries, not a copied local predicate.
- [x] T008 [US1] Repair `src/lib/cart.functions.ts` and `src/lib/commerce-quote.server.ts` projections and delegate full-row interpretation to `resolveProductCapabilities`; preserve stock, visibility, preorder, guest power-up restrictions and immutable snapshots. GREEN all C-I1 cases; add no schema without verified need.
- [x] T009 [US1] Recover/add executing React lifecycle regressions in `src/test/support-chat-attribution.test.tsx` for same-thread prefill updates/removal, user edit ownership, clear/send/failure, role/account/thread switching and realtime events. Retain relevant source privacy guards but do not count them as lifecycle proof.
- [x] T010 [US1] Repair generated-draft lifecycle in `src/components/support/SupportChat.tsx` per C-I2; untouched generated text follows context, authored/cleared/sent drafts do not silently reseed, failed sends preserve draft/recovery intent and cross-identity state cannot leak.
- [x] T011 [US1] Add executing admin realtime attribution and customer-negative tests in `src/test/support-chat-attribution.test.tsx`; prove multiple new colleagues, lookup rejection/null data, stale response on identity/role/thread change and no repeated lookup loop.
- [x] T012 [US1] Repair admin-only sender-name lookup in `src/components/support/SupportChat.tsx` per C-I3; batch unknown distinct colleagues, bound cache/failure retry, cancel stale responses, retain safe fallback, no shared profile joins/grant widening/customer names.
- [x] T013 [US1] Add `src/test/worker-request-context.test.ts` and extend `src/test/free-claim-receipt-email.test.ts` with request-wrapper isolation, delayed/rejected send, registration failure, contextless execution, timeout cleanup and thenable-crossing controls; RED before actual context integration.
- [x] T014 [US1] Add minimal `src/lib/worker-request-context.server.ts`, wrap existing `src/server.ts` invocation without changing retry/error semantics and register the existing caught promise in `src/lib/store/free-claim.functions.ts` before the 3-second race. Preserve recipient/idempotency/token gates; report bounded best-effort continuation, not durable delivery.
- [x] T015 [US1] Verify existing `17753a8c1` admin resend in `src/lib/admin.functions.ts` and `src/test/free-claim-receipt-email.test.ts`/receipt template tests; repair no-link guest headline only if executing rendering proves contradiction. Free guests get no created-account/library promise; paid-guest snapshots remain byte-identical.
- [x] T016 [US1] Add `src/test/email-suppression-reason.test.ts` executing the existing sender and log boundary; RED on discarded recipient_suppressed, plus sent/failed/provider-409 retry/QA recipient guard and PII-safe negative tests.
- [x] T017 [US1] Persist allow-listed suppression reason in `src/lib/email/send.server.ts` per C-MAIL without return/API drift, bypassing suppression, unrequested recipient lookup or resend. GREEN T016 and neighboring sender suites.
- [x] T018 [US1] Prove each repaired predicate/lifecycle with one behavioral negative control and byte-identical restoration (SHA-256) in `specs/020-release-journey-closure/execution-log.md`; run focused neighboring suites serially. Checkpoint explicit paths only; no broad stage or main push.

## Phase 4 — US2: all obligations, no repeated fixes (P1)
Independent proof: all 204 frozen rows have one evidence-backed disposition, missing-ledger documents and checked safety-critical promises have coverage, genuine gaps get bounded execution cards before code. Unknown owner/product decisions remain named blockers.

- [x] T019 [US2] Reconcile L001–L204 from `open-ledger.json` using per-row `legacy-task-cards.md`; write `legacy-dispositions.json` with schema from `data-model.md`. Begin with safety/payment/privacy/session/competition cases; stale baseline pins never rewind the branch.
- [x] T020 [US2] Inventory every requirement/open item in documents listed by `missing-ledger-inventory.md`, including spec 017 FR/OI rows; record disposition/proof class in `missing-ledger-dispositions.json`. Checked rows are claims, not automatic completion; retain newer evidence rather than old source statuses.
- [x] T021 [US2] Inspect `OWNER_REQUEST_LEDGER.md`, `specs/SPEC-REGISTRY.md`, `specs/ALL-SPECS-COORDINATION.md` where present and the Phase E ledger; add omitted owner obligations with cited provenance in `legacy-dispositions.json`. Do not invent a KKKL entity, paid entitlement, new delivery kind or speculative pricing policy.
- [x] T022 [US2] For every proven SOURCE_GAP, append an execution card in `specs/020-release-journey-closure/verified-gap-cards.md` using the mandatory schema in `data-model.md`; exact owning files/test reproduction/security/negative cases required BEFORE code. A change to scope/architecture/product authority returns to Phase C, not fast-model re-specification.
- [x] T023 [US2] Implement approved bounded cards in `verified-gap-cards.md` serially, focused RED/GREEN/negative controls and explicit commits after each verified slice; reuse one canonical fix/evidence for duplicate rows. RUNTIME_GAP goes to Phase D, not guessed source patches.
- [x] T024 [US2] Validate the 204-key denominator and new-source ledger drift in `legacy-dispositions.json`; every SOURCE_GAP closed only with required evidence, every duplicate names canonical evidence, every owner/product/future gate has original authority and decision owner. Reconcile original ledgers without deleting their provenance.

## Phase 5 — US4: review, gates and safe release (P2; before deployed US3)
Independent proof: convergence, whole-range independent review, completed source/security tests, off-machine exact-SHA build and remote identity. Source-ready may remain conditional on owner Publish/browser access; never call conditional release-ready.

- [ ] T025 [US4] Run relevant lint, direct no-emit TypeScript and focused security/data tests for changed boundaries; record complete output/exit/SHA in `execution-log.md`. Use direct installed tsc to avoid npm pretypecheck rewriting public/version.json. Session changes require `scripts/verify-session-core-contract.cjs` and `src/test/session-core-contract.test.ts`.
- [ ] T026 [US4] Run all four unit shards serially on the FINAL candidate with memory headroom and no competing tests; record every failed test and baseline comparison in `execution-log.md`. Historical shard1/3 and missing shard2/4 cannot clear a changed candidate. OOM/partial/filter is NOT_RUN/UNVERIFIED; ask owner to free memory, never close apps without approval.
- [x] T027 [US4] Run `/speckit.converge` against actual committed/uncommitted implementation, `tasks.md` and all dispositions; record `convergence.md`, implement appended bounded gaps then converge again. Unknown product/owner gates remain visible, not checked complete. No rewriting spec to fit failures.
- [ ] T028 [US4] Hand the complete pinned branch diff and PARKED lines to an independent FRONTIER reviewer using `phase-c-review.md`; write final `review-verdict.md`. All Critical/Important findings require fast-model fixes then scoped re-review (max five rounds); read-only reviewers do not run competing suites.
- [ ] T029 [US4] After Phase C approval, perform fresh remote reconciliation and required `scripts/pre-push-main-guard.cjs` without --build, preserve previewAuthStorage A-B-A and bot migrations, explicit-path commits and approved fast-forward main integration; record remote SHA in `release-checkpoint.md`. If main diverges, stop with graph/evidence; no force/rebase/reset/stash/branch switch or guard weakening to make it pass.
- [ ] T030 [US4] Obtain exact-SHA off-machine production build/frozen-lockfile evidence and owner-specific migration/Publish approvals; document before/after ordering and resulting SHA in `release-checkpoint.md`. Checkpoint branch pushes do not authorize production/main publication. No local build, live keys, automatic deploy or Lovable-agent messages.

## Phase 6 — US3: fast-model Phase D V5 whole-app acceptance (P1)
Independent proof: every imported and new child case has build-bound PASS/FAIL/BLOCKED/NOT_RUN/NOT_APPLICABLE, positive and denied/retry controls, artifact and separate DB/provider proofs when needed. Run after owner Publish; existing fixture mutations only with named approval.

- [ ] T031 [US3] Execute Step 0 and import the exact V4/V5 case denominator from `phase-d-v5-prompt.md`; write `evidence/store-first/phase-d-v5-020/cases.json`. Unknown/mismatched SHA blocks changed-case PASS; already signed-in owner profiles only, no password/card entry by agents.
- [ ] T032 [US3] Execute A/B/C/H cases from `phase-d-v5-prompt.md` plus S1–S13/H1–H2 using approved QA fixtures: auth/roles/MCP, every physical/digital/free/guest/refund/support/publish case. H3 live flip is outside the sandbox-web release scope: status NOT_APPLICABLE with owner-gated exclusion metadata and scope authority, not permission to enable it or a PASS for live payments.
- [ ] T033 [US3] Execute D/E/F/G/P cases from `phase-d-v5-prompt.md`: memberships, sessions/check-in/host tools, Flex singles/doubles/dispute/void, Team League roster/results/public projection, clubs/chats/home/profile/private fields/settings; record forbidden-side and in-app navigation cases.
- [ ] T034 [US3] Execute I/N cases from `phase-d-v5-prompt.md`: responsive/RTL/a11y/performance/SSR, receipts/suppression/push/cron/launch consent, Android/native external-open paths when available. Device absence is BLOCKED; desktop emulation is not native/device proof.
- [ ] T035 [US3] Re-test owner paid/free PDF journeys using private owner order aliases, not shared raw IDs; test member/guest and 375px. Write `evidence/store-first/PHASE_D_V5_SPEC020_REPORT.md` with complete denominator, scoped GO/NO-GO, observations and redacted evidence. Failures return to B → scoped C → Publish → rerun affected D, not in-place tester repair.

## Final — cross-cutting handoff
- [ ] T036 Update `HANDOFF.md`, `.superpowers/sdd/phase-e/progress.md`, execution/disposition records and agent bus; present final files and report DID/EVIDENCE/FAILED/BLOCKED/NOT DONE/NEXT/SKILLS TABLE/self-score. Advise owner to rotate previously exposed passwords, retain them only in the vault; never rotate/read/print them autonomously.

## Expert / dedicated skill routing (future execution assignments, not invocation claims)
Each task uses the Senior Developer expert for implementation; independent Kim/Code Review Expert for Phase C. One writer only, not a simultaneous team of implementers. At most 1–3 relevant domain workflows per slice; read installed SKILL.md before use. Verify external API behavior with current official docs only when the slice depends on it.

| Tasks | Role | Dedicated guidance |
|---|---|---|
| T001–T006, T018, T027 | Engineering practice / senior controller | wb-expert-engineering-practice-expert; spec-kit; speckit-implement/converge as appropriate |
| T007–T008 | Commerce/payment engineer | engineering-payments-billing-engineer; postgres-patterns; security-review |
| T009–T012 | React lifecycle / privacy engineer | react-patterns; react-testing; security-review |
| T013–T015 | Workers/server + transactional email engineer | email-ops; unified-notifications-ops; senior request-isolation/TDD approach |
| T016–T017 | Email reliability engineer | email-ops; security-review |
| T019–T024 | Dedicated role per original objective | routing on every legacy card; database-migrations only for proven schema gaps, no blind migration replay |
| T025–T030 | Security/release verifier / independent reviewer | security-review; wb-expert-code-review-expert; verification approach; database-migrations for approved DDL |
| T031–T035 | QA roles scoped to each lane | e2e-testing; webapp-testing; payment/React/email guidance only as applicable |
| T034 UI/accessibility | UI/a11y/performance specialist | accessibility or better-accessibility; testing-accessibility-auditor; react-performance or testing-performance-benchmarker |
| T034 native | Mobile release engineer | engineering-mobile-app-builder; engineering-mobile-release-engineer; android-clean-architecture or apple-design according to actual platform |

Unavailable in the WorkBuddy user-skill directory at capture: ilwir-codebase-workflow and standalone test-driven-development/systematic-debugging/verification-before-completion. Plugin/ECC copies may exist: scout before machine-wide absence claims. If not callable, explicitly use senior-engineering reproduction → RED → minimal fix → GREEN → negative control → runtime proof; never fabricate a skill invocation or install unapproved skills.

## Dependencies and parallel policy
T001–T006 → US1 T007–T018 → US2 T019–T024 → US4 T025–T030 → US3 T031–T035 → T036.
Within US1: test precedes paired implementation; I2 before I3 in the shared component; T3b before deploy gates. No [P] writing/test tasks: one index and memory budget. Read-only scout may inspect ledger rows while implementer owns one scoped slice; pinned-source reviewer may read disjoint scope but never launch suites. All US3 test lanes and processes remain serial. Any future exception requires separate explicit owner authorization to change this rule; profile/resource approval alone is not that authorization.
MVP = US1 reviewed source repair, NOT permission to publish half the phase or declare all-app readiness. Requirements FR-001–011 and SC-001–006 map to the coverage table in analyze.md.
