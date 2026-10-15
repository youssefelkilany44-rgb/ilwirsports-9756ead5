# Feature Specification: Release Journey Closure

**Feature Branch**: `fix/017-launch-blockers` (existing branch; do not switch)
**Created**: 2026-10-13
**Status**: Phase A specification; implementation not started by this package
**Input**: Owner requests two-model delivery: frontier plans/reviews; fast model implements and tests the whole app; preserve completed work, minimize repeated context and usage.

## Clarifications

### Session 2026-10-13
- Owner-directed resolution: frontier work stops at plan/analyze and returns for independent Phase C; the fast model performs Phase B and Phase D. No broad implementation in this turn.
- Owner-directed resolution: preserve no-local-build law; production build is an off-machine release gate, not an instruction to crash this PC.
- Owner-directed resolution: all unchecked historical rows are inventoried and verified before implementation; unresolved product/production decisions remain owner-gated.
- No new questions were required. Coverage of scope, actors, identity, lifecycle, UX, privacy, reliability, dependencies, negative cases and completion signals is explicit; current API details belong to research/tasks.

## User Scenarios & Testing

### User Story 1 - Trust the purchase and support journey (Priority: P1)
A shopper sees consistent delivery expectations from bag to checkout, can reach their download, and can contact support about the correct order. Staff can distinguish their own replies from colleagues without exposing personal staff names to customers.
**Independent Test**: Buy/claim representative physical, digital and free products and revisit the same support conversation with a different order reference.
**Acceptance Scenarios**:
1. Given a downloadable or explicitly non-shipping item, when the shopper checks the bag and checkout, then both show the same shipping requirement and fulfilment promise.
2. Given a returning customer with an untouched suggested message, when a different order/refund context opens in the same conversation, then the suggested reference changes; manually edited text is preserved.
3. Given a new colleague replies while staff are viewing a conversation, then the reply is attributed correctly without reload; customers see only ILWIR Support identity.
4. Given a free claim completes, when its receipt takes longer than the response budget, then claim success remains available and the receipt attempt has an explicit bounded continuation or durable delivery mechanism; failures are recorded honestly.
5. Given a send is suppressed, then an authorized operator can see a safe reason without bypassing suppression or exposing recipient data publicly.

### User Story 2 - Complete all existing obligations without redoing them (Priority: P1)
The owner receives a reconciled status for every still-open requirement, including duplicate trackers, owner decisions, verified completions and genuine remaining work.
**Independent Test**: Compare the inventory to all source task ledgers and require every row to have an execution disposition and evidence reference.
**Acceptance Scenarios**:
1. Every captured unchecked row remains traceable to its original file, line and objective; no row is silently dropped.
2. A stale baseline pin, superseded requirement or duplicate is reconciled with evidence instead of blindly implemented.
3. A verified incomplete requirement is implemented and tested within its original architecture and privacy boundaries; a decision or external dependency is explicitly blocked, never guessed.

### User Story 3 - Know which app journeys actually work (Priority: P1)
The owner receives current, build-bound evidence for authentication, sessions, Flex, Team League, clubs, chats, home, profile/settings, membership and every store scenario.
**Independent Test**: Execute the Phase D V5 acceptance matrix against one verified published release and compare planned versus executed cases.
**Acceptance Scenarios**:
1. A journey depending on unpublished code is marked BLOCKED-ON-PUBLISH, not passed against an older build.
2. Missing signed-in profiles, devices, owner-controlled payment steps or mutation approval produce named blockers rather than fabricated results.
3. Core journeys include positive and denied-side/duplicate/expired/error controls; no production credentials or real user data are printed.
4. At narrow mobile and desktop widths, controls have accessible names, layout is usable, and loading/empty/restricted/error/success states remain honest.

### User Story 4 - Ship only reviewed, evidenced slices (Priority: P2)
The owner can switch models once with a complete execution package, receive independent review, approve publication and understand residual risks.
**Independent Test**: Follow the phase handoff contracts without re-planning, skipped gates or unapproved outward actions.
**Acceptance Scenarios**:
1. Frontier Phase A ends after clean artifact analysis; fast Phase B follows tasks and convergence; frontier Phase C reviews the final diff; fast Phase D verifies the published app.
2. Checkpoint pushes never bypass review/protection or implicitly publish; main release waits for Phase C approval and the guard.
3. Compile/full-test/security/journey/build evidence is reported separately. A production build runs off-machine, preserving the owner's no-local-build rule unless a later explicit per-build authorization changes it.

### Edge Cases
- Interrupted worker left uncommitted tests but unchanged production code; preserve and verify them.
- Valid capability override versus malformed/rejected atom; distinguish both from a legacy missing field.
- Support reference changes while typing, sending, clearing, switching thread/identity/role or receiving realtime replies.
- Receipt continuation expires at the platform limit, send rejects, registration fails or module is unsupported in tests.
- Suppressed/bounced/unsubscribed recipient stays suppressed; diagnostics are not permission to resend.
- Memory exhaustion, partial test shard, lost output and historical passes are not current evidence.
- Bot commit moves main, live differs from main, or generated dirty files are present.

## Requirements

### Functional Requirements
- **FR-001**: Preserve completed Phase E slices and the existing application architecture; repair only verified gaps, with purchase/delivery parity and privacy-safe support behavior.
- **FR-002**: Provide bounded receipt continuation and safe suppression reasons without weakening identity, idempotency, recipient or consent safeguards.
- **FR-003**: Inventory and disposition every existing unchecked task across numbered specs and ancillary ledgers; reconcile before changing already-delivered behavior.
- **FR-004**: Specify execution cards with objective, actual owning files, dependency order, tests/negative cases, security/data boundary and proof class for each newly verified repair.
- **FR-005**: Validate the complete app journey matrix on the correct published build; preserve previous case identifiers and their unresolved findings.
- **FR-006**: Enforce premium restrained mobile-first UX, accessible interaction, transparent prices/delivery, RTL and truthful states; never invent scarcity, reviews, metrics, records or paid entitlements.
- **FR-007**: Separate source, local tests, runtime, live database, provider and deployed browser evidence; never substitute one for another.
- **FR-008**: Maintain one writer and serial memory-sensitive test runs; preserve unrelated/generated edits and checkpoint verified slices.
- **FR-009**: Preserve sandbox payments, least privilege, private data and owner-controlled production/credential/publication actions.
- **FR-010**: Select relevant installed expert/skill guidance per task; record actual invocations, verify changing external APIs from current official references and avoid blanket skill loading.
- **FR-011**: Deliver complete Phase B/C/D handoffs and artifact analysis; do not claim all-app or release readiness while required proof is missing.

### Key Entities
- Requirement inventory row: original task identity, objective, status, owner boundary and evidence.
- Execution card: reproducible behavior, owning surface, dependencies and acceptance proof.
- Review finding: severity, location, correction scope and disposition.
- Journey evidence row: case, build, role, environment, expected/actual and redacted artifact.
- Release checkpoint: source identity, review/gate results, remote identity and published identity.

## Success Criteria

### Measurable Outcomes
- **SC-001**: 100% of captured open ledger rows have an explicit disposition; zero silent omissions or repeated completed fixes.
- **SC-002**: Purchase/support regression scenarios have zero new failures and no privacy leakage across customer/staff views.
- **SC-003**: 100% of planned acceptance cases are marked PASS, FAIL, BLOCKED, NOT_RUN or NOT_APPLICABLE with rationale; no missing denominator or unevidenced PASS.
- **SC-004**: Required narrow/desktop critical screens have no page overflow or unusable controls; exceptions are recorded as defects.
- **SC-005**: No unresolved Critical/Important new release finding reaches main; current baseline failures remain explicitly accounted for and cannot mask new failures.
- **SC-006**: Published identity matches the reviewed release; post-Publish four-route checks each pass ten probes under five seconds and whole-app smoke evidence is retained.

## Assumptions
- The October 13 switch prompt controls active source; current HEAD and ledgers supersede its stale completion assertions.
- Latest owner direction is plan-only for this frontier turn. Interrupted support tests belong to Phase B recovery, not a finished repair.
- 'All remaining tasks' includes reconciliation, implementation, proof and owner-gated items, not rewriting every unchecked historical row blindly.
- The generic production-build gate is fulfilled by off-machine CI/Lovable build; no local build is authorized by a copied general gate list.
- Publish and production mutations require explicit per-action owner approval. No free-claim account creation; previously exposed passwords should be rotated by the owner and stored only in the vault.
- Existing V4/V5 cases are preserved; later source fixes are reverified rather than inferred from older reports.
