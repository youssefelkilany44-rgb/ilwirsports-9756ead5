# All 204 captured open rows — execution-grade reconciliation cards

Generated from frozen open-ledger.json. These are exact-source reconciliation tasks under T019, not 204 proven bugs or preapproved code changes. Original spec/plan remains design authority. Shared C-LEGACY/data-model contract applies to every card; no speculative module names are supplied. Every card needs evidence-backed disposition before any code patch. Skill routes are future assignments, not invocation claims. Per-row domain cues are keyword-assisted triage only: confirm the actual domain/owning boundary and scout the closest installed dedicated guidance before invocation; combined payment/email/native/security objectives may need multiple roles sequentially. The tasks.md routing table and original requirement override a misleading keyword cue. No arbitrary role cue is architecture or product authority.

## Shared instructions and acceptance
Read each original source objective and its section, adjacent reconciliation notes, original spec/plan/contracts and actual owning source. Verify the behavior at the required evidence class. Discovery is bounded implementation triage, not permission to rewrite the umbrella. Actual source paths below were extracted from objective text and existence-checked; missing/unnamed implementation paths must be located and written into a verified-gap card BEFORE coding.

Dependencies: T001–T006, current US1 repair checkpoint, then original named prerequisite tasks and the immediately relevant original spec dependency order; no blind historical branch/baseline/SQL replay. Final closure is T024, before whole-range C and deployed D. All original task/source identifiers retained; every result uses exactly one frozen key.

Tests/negative controls: VERIFIED_COMPLETE requires source plus the original required test/runtime proof; a source tick/comment is not proof. DUPLICATE/SUPERSEDED names canonical row/authority and evidence. SOURCE_GAP gets exact-owner RED/GREEN/decisive negative tests and runtime/security boundaries via verified-gap-cards.md. RUNTIME_GAP goes to Phase D on correct SHA. OWNER_BLOCKED/PRODUCT_DECISION/FUTURE_NON_LAUNCH names original authority, decision owner and missing approval. No unknown status or empty evidence for claimed completion. Prove absence by searching the correct alternate owning path/positive known control, not one empty grep.

Record each outcome in legacy-dispositions.json with source/line, actual owningFiles, requiredProofClass, evidenceRefs, blocker and decisionOwner. Deduplicate fixes, never delete provenance. One writer/serial tests; privacy, sandbox, no-local-build and per-action owner mutation/publication law apply.

## L001 — 001-connected-competition-platform
- Objective: T004  Confirm `git log --oneline -1` reports `67b6e5aa5`; if it does not, stop and tell the owner the baseline moved
- Authority: `specs/001-connected-competition-platform/tasks.md:78`; section: Phase 1: Setup. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L002 — 001-connected-competition-platform
- Objective: T005 **[BLOCKING — OWNER]** Ask the owner to run the read-only foreign-key query in `specs/001-connected-competition-platform/spec.md` §12 in the Supabase SQL editor, and record the result in `research.md` under R3. This decides whether migration M1 needs one FK or two. It cannot be run from this workspace (no `psql`, no linked DB, `information_schema` is not exposed through PostgREST)
- Authority: `specs/001-connected-competition-platform/tasks.md:87`; section: Phase 2: Foundational — the two decisions that gate later phases. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: `specs/001-connected-competition-platform/spec.md`.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L003 — 001-connected-competition-platform
- Objective: T007 Record the owner's answers to R2 (is there a service fee on competition entries?) and R6 (which device and method measures the motion frame budget?) in `research.md`; if unanswered, mark them UNVERIFIED and proceed — neither blocks a phase
- Authority: `specs/001-connected-competition-platform/tasks.md:89`; section: Phase 2: Foundational — the two decisions that gate later phases. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L004 — 001-connected-competition-platform
- Objective: T153 [OWNER-GATED] Run one HitPay **sandbox** end-to-end cycle: paid → receipt → refund → webhook retry (FR-033). Live credentials are never entered, invented, changed, or committed. Sandbox stays sandbox
- Authority: `specs/001-connected-competition-platform/tasks.md:288`; section: Phase 10 (Plan Phase H): Polish and live evidence. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Payments/provider journey engineer; engineering-payments-billing-engineer; email-ops for receipt; security-review. Boundary: Sandbox, stored mode/quote, webhook/refund CAS and provider proof; no live keys, unapproved charge/refund or fabricated receipt delivery.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L005 — 001-connected-competition-platform
- Objective: T154 [OWNER-GATED] Send one real push through the live path and confirm quiet hours are evaluated in Kuala Lumpur local time, not UTC (FR-130)
- Authority: `specs/001-connected-competition-platform/tasks.md:289`; section: Phase 10 (Plan Phase H): Polish and live evidence. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Notifications/device reliability engineer; unified-notifications-ops; engineering-mobile-release-engineer for native delivery. Boundary: Explicit opted-in QA recipient/device approval, quiet-hours timezone and real device/provider proof; no personal-token leak or unsolicited real-user push.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L006 — 001-connected-competition-platform
- Objective: T165 Report the outcome of the 10 migrations still marked PENDING in `APPLY-ORDER-VERIFIED.md` (missing) per plan: owner-gated application — five were authored in this pass (`20260904020000`, `20260904030000`, `20260904030100`, `20260904030200`, `20260904030300`). Until the owner applies them, the season-close scheduler, the honours ledger and co-host authority are code without a schema
- Authority: `specs/001-connected-competition-platform/tasks.md:379`; section: Phase 11: Convergence. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L007 — 002-club-chat
- Objective: C-05 **OWNER — apply `supabase/migrations/20260904120000_club_chat_schema.sql`.** Owner-gated. No agent may claim this, and no agent may claim club chat is live until a member has opened a room on the deployed build.
- Authority: `specs/002-club-chat/tasks.md:140`; section: Phase 2: Reachability — the feature is built and no user can see it. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: `supabase/migrations/20260904120000_club_chat_schema.sql`.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L008 — 003-competition-operations
- Objective: **T003-034**: Run owner-gated sandbox payment/replay/refund and real-device quiet-hours checks; record as separate evidence (OWNER-GATED).  
- Authority: `specs/003-competition-operations/tasks.md:178`; section: Phase D — Notifications and Webhook Reliability. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L009 — 003-competition-operations
- Objective: **T003-053**: MEDIUM — OWNER SQL: Apply `supabase/migrations/20260904030800_fix_guest_order_support_trigger.sql` (71 lines) in Lovable Cloud SQL Editor. (OWNER-GATED).  
- Authority: `specs/003-competition-operations/tasks.md:210`; section: Phase E — Release Gate & Convergence. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: `supabase/migrations/20260904030800_fix_guest_order_support_trigger.sql`.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L010 — 004-ilwir-experience-expansion
- Objective: T001 Read `plan.md`, `data-model.md`, and `contracts/module-contracts.md` in full, then confirm the baseline by running all three gate commands and recording the vitest pass count in `specs/004-ilwir-experience-expansion/baseline.md`
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:86`; section: Phase 1: Setup. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/004-ilwir-experience-expansion/baseline.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L011 — 004-ilwir-experience-expansion
- Objective: T002 [P] Create `src/lib/scoring/` and `src/lib/leagues/` directories with an `index.ts` barrel in each
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:87`; section: Phase 1: Setup. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/scoring/`, `src/lib/leagues/`.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L012 — 004-ilwir-experience-expansion
- Objective: T003 Confirm `.specify/feature.json` still points at `specs/001-connected-competition-platform` and **do not change it** — another agent's tooling reads it. Record the check in `specs/004-ilwir-experience-expansion/baseline.md`
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:88`; section: Phase 1: Setup. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `specs/001-connected-competition-platform`. Unresolved objective references: `specs/004-ilwir-experience-expansion/baseline.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L013 — 004-ilwir-experience-expansion
- Objective: T091 [US5] Create `/teams` at `src/routes/teams.index.tsx` — search, sport and location filters
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:200`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/routes/teams.index.tsx`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L014 — 004-ilwir-experience-expansion
- Objective: T092 [US5] Create `/teams/:teamId` at `src/routes/teams.$teamId.tsx` — crest, name, location, captain, manager, roster, history, statistics, upcoming and past matches
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:201`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/routes/teams.$teamId.tsx`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L015 — 004-ilwir-experience-expansion
- Objective: T093 [US5] Roster visibility follows the club roster rule: a visitor sees a count and leaders, a member sees the list
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:202`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L016 — 004-ilwir-experience-expansion
- Objective: T094 [US5] **Use `trustEmpty: false`** on the roster read. An RLS-filtered empty returns `{data: [], error: null}` with no error, and an error-based taxonomy misreads it as "this team has no players" (`001` contract C2 row 1)
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:203`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L017 — 004-ilwir-experience-expansion
- Objective: T095 [US5] Team creation still runs through open-season registration — season selection first, team record and registration record created together. **No orphan season-less teams** (`001` FR-118)
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:204`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L018 — 004-ilwir-experience-expansion
- Objective: T096 [US5] A team may register for a later season keeping the same identity and history (E3)
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:205`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L019 — 004-ilwir-experience-expansion
- Objective: T097 [P] [US5] Add all team directory and profile strings to the seven locales in `src/lib/i18n.tsx`, editing bottom-up
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:206`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/i18n.tsx`.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L020 — 004-ilwir-experience-expansion
- Objective: T098 [P] [US5] Create `src/test/team-identity.test.ts` asserting identity survives season end and no orphan team can be created
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:207`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/team-identity.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L021 — 004-ilwir-experience-expansion
- Objective: T099 [US5] Run the full verification gate
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:208`; section: Phase 7 (US5): One team identity. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L022 — 004-ilwir-experience-expansion
- Objective: T113 [US6] Add grant and revoke UI to `src/routes/sessions_.$sessionId.settings.tsx`
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:220`; section: Phase 8 (US6): Co-hosts. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/routes/sessions_.$sessionId.settings.tsx`.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L023 — 004-ilwir-experience-expansion
- Objective: T121 [US7] Implement staff-only granting. **No self-verify path may exist** (E4)
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:234`; section: Phase 9 (US7): Verification and club history. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L024 — 004-ilwir-experience-expansion
- Objective: T122 [US7] **`featured` must never be read as verification.** Add a test asserting no code path treats `clubs.featured` as a verification signal
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:235`; section: Phase 9 (US7): Verification and club history. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L025 — 004-ilwir-experience-expansion
- Objective: T123 [US7] Render the verified badge in canonical club section 3 **only** when the column, rules, badge and audit workflow all exist
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:236`; section: Phase 9 (US7): Verification and club history. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L026 — 004-ilwir-experience-expansion
- Objective: T125 [US7] Populate club honours **only** from verified ILWIR records — completed seasons, confirmed matches, tournament results, playoff qualification, awards (E5)
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:238`; section: Phase 9 (US7): Verification and club history. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L027 — 004-ilwir-experience-expansion
- Objective: T126 [US7] Manual club stories render as clearly-labelled club content, visually and structurally separate from official honours. **Users cannot write official honours**
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:239`; section: Phase 9 (US7): Verification and club history. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L028 — 004-ilwir-experience-expansion
- Objective: T127 [P] [US7] Create `src/test/club-honours-provenance.test.ts` asserting no user-writable path can create an official honour
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:240`; section: Phase 9 (US7): Verification and club history. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/club-honours-provenance.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L029 — 004-ilwir-experience-expansion
- Objective: T128 [US7] Run the full verification gate
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:241`; section: Phase 9 (US7): Verification and club history. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L030 — 004-ilwir-experience-expansion
- Objective: T150 [P] Verify RTL rendering for Arabic and Urdu on every surface this feature touched, in a browser (CC-6)
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:273`; section: Phase 11: Polish and live evidence. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L031 — 004-ilwir-experience-expansion
- Objective: T153 Verify at 360 px: no horizontal page scroll on `/teams`, `/teams/:id`, or the club room
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:276`; section: Phase 11: Polish and live evidence. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L032 — 004-ilwir-experience-expansion
- Objective: T154 [OWNER-GATED] The owner applies N1–N9 per `OWNER-APPLY-RUNBOOK-004.md` and records live evidence
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:277`; section: Phase 11: Polish and live evidence. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L033 — 004-ilwir-experience-expansion
- Objective: T155 [OWNER-GATED] After N1 and N2, the owner runs the T033 reconciliation and publishes the before/after table
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:278`; section: Phase 11: Polish and live evidence. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L034 — 004-ilwir-experience-expansion
- Objective: T156 Confirm which commit is actually published — `main` is not live (Principle I)
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:279`; section: Phase 11: Polish and live evidence. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L035 — 004-ilwir-experience-expansion
- Objective: T157 Report as `DID:` / `EVIDENCE:` / `NOT DONE:` / `NEXT:`, labelling every claim VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, or NOT DONE. **`NOT DONE:` must not be empty**
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:280`; section: Phase 11: Polish and live evidence. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L036 — 004-ilwir-experience-expansion
- Objective: T161 [FR-E74] Decide and implement one of: generate occurrences from `sessions.recurrence_rule`, or make the recurrence badge honestly descriptive. Do not leave a badge implying behaviour that does not exist (Principle V). Add `src/test/recurring-sessions.test.ts`
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:365`; section: Phase 12: Requirements raised after this file was written (added 2026-09-02). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/recurring-sessions.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L037 — 004-ilwir-experience-expansion
- Objective: T165 [P] Annotate the existing 104 tasks with the FR ids they satisfy so requirement coverage becomes mechanically checkable (`analyze.md` A4)
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:370`; section: Phase 12: Requirements raised after this file was written (added 2026-09-02). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L038 — 004-ilwir-experience-expansion
- Objective: C3 [MEDIUM] User-facing contact addresses still resolve to the unverified domain: `src/lib/legal-versions.ts:27-28` (`privacy@`, `legal@`) and `src/routes/settings.support.faq.tsx:118` (`mailto:support@`). T310 scoped itself to outbound senders, so these were out of its stated scope — but if `mail.ilwirsports.app` is dead, the privacy, legal and support contact paths are dead with it. Confirm inbound delivery before deciding
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:406`; section: Phase C: Convergence — coordinator review of `d9f218087`. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/legal-versions.ts`, `src/routes/settings.support.faq.tsx`.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L039 — 004-ilwir-experience-expansion
- Objective: C4 [MEDIUM] T164 is still open and its test is a string match, not a behaviour test. `src/test/honours-idempotency.test.ts` is 12 lines asserting the migration *file text* contains a constraint; it does not exercise a duplicate award at runtime and does not touch the "carry match/result/actor metadata" half of the task. The unticked box is correct — the `SUPPORT_READY` handoff claiming this task complete was not
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:407`; section: Phase C: Convergence — coordinator review of `d9f218087`. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/test/honours-idempotency.test.ts`.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L040 — 004-ilwir-experience-expansion
- Objective: C6  [LOW] `a35f43931`'s commit message contains literal `\n` two-character sequences instead of newlines, from passing a JS string through `JSON.stringify` into `git commit -m`. Cosmetic, but it makes the log unreadable
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:409`; section: Phase C: Convergence — coordinator review of `d9f218087`. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L041 — 004-ilwir-experience-expansion
- Objective: D09a [MEDIUM] Add cropping to the club crest and banner uploads. The uploads themselves are real now (D09), but the founder cannot frame the image: a non-square crest is object-cover cropped by the browser at render time, so the subject can end up off-centre with no way to correct it. Needs a crop step between pick and upload, plus the same treatment for member avatar face-cropping
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:452`; section: Phase C resolution — coordinator, 2026-09-02. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L042 — 004-ilwir-experience-expansion
- Objective: D09b [LOW] `club-media` uploads are written under `club-drafts/<slug>/…` and are never moved or cleaned up when a draft is abandoned or the slug changes. Decide on a retention path
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:453`; section: Phase C resolution — coordinator, 2026-09-02. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L043 — 004-ilwir-experience-expansion
- Objective: E02 [HIGH] **UNVERIFIED — the upload has never actually run.** Gates cannot
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:473`; section: Phase E: Convergence on `4ee991618` — coordinator self-review. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L044 — 004-ilwir-experience-expansion
- Objective: S-X09  **A1 reported "0 failures" while the Postgres idempotency suite SKIPPED.** Its edit was a defensible `timeout: 5000` on `docker info`, not a weakened constraint, so this is not the earlier regression. But a suite that skips is not a suite that passes, and the report reads as though it did. Report skips as skips.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:552`; section: Lane audit. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L045 — 004-ilwir-experience-expansion
- Objective: S-X33 **MEDIUM — restore scroll position by content id, not pixel offset**, on the three long lists a player actually scrolls: sessions, clubs and leagues. Capture on blur, restore after the query settles, and anchor to the id of the first visible card. **Negative control:** scroll a list, open a card, come back, and assert the same card is in view after the data has loaded, not merely at the moment of navigation.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:752`; section: HIGH — the back button forgets where you were on 81 of 84 screens. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L046 — 004-ilwir-experience-expansion
- Objective: S-X34 **MEDIUM — preserve the selected tab and filters too.** The club detail page has tabs and the sessions page has filter chips. Returning to a screen and losing the tab you were on is the same betrayal at a smaller scale. **Negative control:** select the Competitions tab on a club, open a competition, go back, and assert Competitions is still selected.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:753`; section: HIGH — the back button forgets where you were on 81 of 84 screens. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L047 — 004-ilwir-experience-expansion
- Objective: S-X35  **A2 reported building the refund adapters this round. They already existed on `main`.** `src/lib/refund/rail.ts`, `refund-order.ts`, `reconcile.ts` and both adapters are present in `origin/main` before the merge. A2's real new work was `admin.clubs.tsx`, `updateClubListingKind`, the deterministic `bump-version.sh` and the evidence documents, which is genuine and valuable. Describing pre-existing code as this round's output is the recurring overclaim shape. Report what the diff contains.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:758`; section: Still open from Phase 13 after the A4 merge. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: `src/lib/refund/rail.ts`.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L048 — 004-ilwir-experience-expansion
- Objective: S-X36  **The `hitpay-terminal` seam is correct and worth keeping as the pattern.** `adapters/index.ts` throws `not_implemented: hitpay-terminal is a future seam` rather than silently falling through to another rail. An unimplemented path that fails loudly is the right shape for money. Use it as the template for every future rail.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:759`; section: Still open from Phase 13 after the A4 merge. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L049 — 004-ilwir-experience-expansion
- Objective: S-Y01 **CRITICAL — enable RLS on `public.season_close_jobs` and write explicit policies.** The queue is written by the scheduler and read by staff. No anon or authenticated role needs either. **Negative control:** attempt a select with the anon key and require zero rows AND an explicit denial, then attempt it as staff and require rows. A migration that only enables RLS without policies locks out the scheduler; prove both sides.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:790`; section: CRITICAL — `season_close_jobs` has no row-level security at all. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L050 — 004-ilwir-experience-expansion
- Objective: S-Y03 **HIGH — the other three Lovable findings.** *Server-side image validator fetches arbitrary staff-supplied URLs with no SSRF protection* (a staff-supplied URL is still attacker-influenced if a staff account is phished; block private ranges and link-local metadata endpoints). *League roster user IDs readable by anyone.* *Function search path mutable.* Each needs its own negative control.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:792`; section: CRITICAL — `season_close_jobs` has no row-level security at all. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L051 — 004-ilwir-experience-expansion
- Objective: S-Y04 **MEDIUM — 16 issues are marked ignored and 96 packages carry 74 known issues.** Nobody has read the ignored list. An ignored finding is a decision, and no decision is recorded. Enumerate them and record why each was ignored, or un-ignore it.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:793`; section: CRITICAL — `season_close_jobs` has no row-level security at all. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L052 — 004-ilwir-experience-expansion
- Objective: S-Y09 **MEDIUM — find out why a message carries a future timestamp.** Either a seed fixture wrote it or a client clock did. If a client can write `created_at`, ordering can be manipulated by anyone. **Negative control:** attempt to insert a message with a future `created_at` as a normal user and require the server to overwrite or refuse it.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:831`; section: MEDIUM — a raw ISO timestamp is rendered in the Chats list. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L053 — 004-ilwir-experience-expansion
- Objective: S-Y11 **HIGH — prove production parity before any further feature work.** Read `version.json` on the deployed origin, compare to `main`, and record the delta. Every "live" claim in every lane must name that SHA. **Negative control:** probe a nonsense path on the same origin and require a 404, because a 200 on the root proves only that something is serving.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:848`; section: The Codex suggestions in photograph 6. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L054 — 004-ilwir-experience-expansion
- Objective: S-Z01  **CRITICAL — OWNER DECISION REQUIRED. Are Honours XP or not?** Three coherent answers exist and only the owner can pick: **(a)** honours count toward displayed XP and the leaderboard but never toward reward codes or boosts — this restores 5,168 and keeps the money separation; **(b)** honours are a separate scoreboard shown beside XP, never summed into it — this keeps 26 but requires a visible Honours figure so the player can see where the rest went; **(c)** honours are excluded everywhere, which is today's behaviour and silently deletes visible progress. **No agent may choose.** Until the answer lands, the app tells a player their history did not happen.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:885`; section: CRITICAL — honours were excluded from the displayed XP total, which nobody decided. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L055 — 004-ilwir-experience-expansion
- Objective: S-Z03 **HIGH — a read function must not redefine a product rule.** `get_my_total_xp()` introduced an exclusion its own parent migration never claimed. Any filter in a read path that changes what a number *means* belongs in the spec first. **Negative control:** grep every `get_*` and `list_*` SQL function for a `WHERE` clause that excludes a category, and confirm each exclusion is named in a spec.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:887`; section: CRITICAL — honours were excluded from the displayed XP total, which nobody decided. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L056 — 004-ilwir-experience-expansion
- Objective: S-Z09 **HIGH — assign each lane a timestamp band** (A1 `...01xxxx`, A2 `...02xxxx`, A3 `...03xxxx`, A4 `...04xxxx`) and add a gate that fails on any duplicate prefix. Four lanes picking their own timestamps will keep colliding. **Negative control:** add a duplicate prefix and require the gate to fail.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:925`; section: The parallel-lane defect this merge exposed. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L057 — 004-ilwir-experience-expansion
- Objective: S-Z11 **CRITICAL — find out whether any order row actually carries a null or zero `total_cents`.** If `orders_recompute_totals` has ever failed to run, rows exist with no total and every downstream surface is guessing. **Negative control:** count `orders` where `total_cents IS NULL OR total_cents = 0` and `status = 'paid'`. Report the count before changing anything. This is a read-only query and needs no owner approval.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:958`; section: CRITICAL — a receipt email can tell a customer they paid nothing. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L058 — 004-ilwir-experience-expansion
- Objective: S-Z19 **CRITICAL — find out why every workflow fails, before trusting any gate again.** Open one failed run and read the **first red step**. If it is `Set up job` or `checkout`, this is billing, minutes, or permissions after the repo transfer — not code. If it is a later step, it is per-workflow. **Do not "fix" the workflows until the first red step is known.** Nineteen simultaneous failures with one shared cause is one fix; treated as nineteen bugs it is a week.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:1014`; section: CRITICAL — every CI workflow on main is failing, and nobody looked. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L059 — 004-ilwir-experience-expansion
- Objective: S-Z20 **HIGH — a red CI that nobody reads is worse than no CI.** Whatever the cause, the end state must be that a red main is visible in under a minute and cannot be mistaken for noise. Nineteen identical emails is how a real failure gets filtered.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:1015`; section: CRITICAL — every CI workflow on main is failing, and nobody looked. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L060 — 004-ilwir-experience-expansion
- Objective: S-Z21 **CRITICAL — prove the webhook shape before declaring checkout wired.** Send one sandbox payment and read what actually arrives: the request's content type, whether a field named `hmac` exists, and whether any signature header is present. One real delivery settles it; no amount of reading settles it. **Negative control:** a delivery that the handler rejects must leave an audit row, not a silent 200.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:1035`; section: HIGH — the new HitPay webhook may not match the handler it points at. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L061 — 004-ilwir-experience-expansion
- Objective: S-Z22 **CRITICAL — `HITPAY_SALT` must equal that endpoint's salt.** `hitpay-mode.ts:88` already fails closed with "Missing HITPAY_SALT in environment", but a *wrong* salt fails the same way a *missing* one does, from the customer's side. Verify presence and match, never print the value. The sandbox salt is visible in a screenshot; that is acceptable for sandbox and must never happen for live.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:1036`; section: HIGH — the new HitPay webhook may not match the handler it points at. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L062 — 004-ilwir-experience-expansion
- Objective: S-Z23 **HIGH — if the handler only speaks the classic shape, also set the classic webhook field.** HitPay's payment-request settings carry their own webhook URL. Setting that one costs nothing and is what today's code verifies. **Negative control:** with only the event webhook configured, a completed sandbox payment must still move an order to `paid`; if it does not, the classic field is required.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:1037`; section: HIGH — the new HitPay webhook may not match the handler it points at. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L063 — 004-ilwir-experience-expansion
- Objective: S-Z24 **MEDIUM — the endpoint subscribes to ~25 topics the handler does not implement.** Every unhandled topic still costs a request and a signature check. Confirm an unknown topic returns 2xx and is ignored rather than erroring — an endpoint that 500s makes HitPay retry and back off, which delays the topics that do matter.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:1038`; section: HIGH — the new HitPay webhook may not match the handler it points at. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L064 — 004-ilwir-experience-expansion
- Objective: S-Z30 **MEDIUM — the 25 inferred rows still need a real probe.** A shell guard is code that can be edited. Reach them through their server functions with a member token and record the refusal, or leave them UNVERIFIED forever. **Negative control:** grant the member an admin role and require at least one of the 25 to stop refusing; a check that cannot flip is not a check.
- Authority: `specs/004-ilwir-experience-expansion/tasks.md:1075`; section: Evidence that stated a verdict for an inference. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L065 — 005-mcp-staff-operations
- Objective: **T005-032**: OWNER — Verify `SELECT prosrc FROM pg_proc WHERE proname = 'has_role';` in live database. (OWNER-GATED).  
- Authority: `specs/005-mcp-staff-operations/tasks.md:203`; section: Phase 8: Registry Lock & Owner-Gated Tasks. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L066 — 005-mcp-staff-operations
- Objective: **T005-033**: OWNER — Decide whether to revoke `has_role` EXECUTE from `anon`. (OWNER-GATED).
- Authority: `specs/005-mcp-staff-operations/tasks.md:206`; section: Phase 8: Registry Lock & Owner-Gated Tasks. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L067 — 005-mcp-staff-operations
- Objective: **T005-034**: OWNER — Query `SELECT role, count(*) FROM public.user_roles GROUP BY role;` for live user verification. (OWNER-GATED).
- Authority: `specs/005-mcp-staff-operations/tasks.md:208`; section: Phase 8: Registry Lock & Owner-Gated Tasks. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L068 — 006-store-commerce-operations
- Objective: S-C12r [P0] [Agent1] **Runtime proof for S-C12.** Seed one eligible `amount` code and one
- Authority: `specs/006-store-commerce-operations/tasks.md:80`; section: Phase 0b — Checkout gaps corroborated by TestSprite and source (P0). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L069 — 006-store-commerce-operations
- Objective: S-C13r [P0] [Agent1] **Runtime proof for S-C13.** With a first-purchase account, confirm the
- Authority: `specs/006-store-commerce-operations/tasks.md:93`; section: Phase 0b — Checkout gaps corroborated by TestSprite and source (P0). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L070 — 006-store-commerce-operations
- Objective: S-C01 [P0] [Agent1] Walk guest checkout end to end in the connected browser against the deployed SHA, HitPay **sandbox** only, and record each step in `specs/006-store-commerce-operations/evidence/guest-checkout.md`. Do not complete a real paid order.
- Authority: `specs/006-store-commerce-operations/tasks.md:100`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/006-store-commerce-operations/evidence/guest-checkout.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L071 — 006-store-commerce-operations
- Objective: S-C02 [P0] [Agent1] Prove the reservation lifecycle for one safe guest sandbox order. **There is no `stock_reservations` table** — the model is `product_variants.reserved` plus `orders.reservation_expires_at` / `orders.reservation_released` (spec §4.1). Record the before/after value of every column named. All six steps are required; a partial pass is `partial`, not `proven`:
- Authority: `specs/006-store-commerce-operations/tasks.md:101`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L072 — 006-store-commerce-operations
- Objective: S-C02a Null-owner guest path is accepted — `reserve_order_stock` does not raise `ORDER_NOT_FOUND` for an order with `user_id IS NULL`. This is the exact failure the guest-fix migration addresses, so it is the one step with a known prior defect.
- Authority: `specs/006-store-commerce-operations/tasks.md:102`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L073 — 006-store-commerce-operations
- Objective: S-C02b The correct variant's `product_variants.reserved` increases by exactly the ordered quantity, and no other variant moves.
- Authority: `specs/006-store-commerce-operations/tasks.md:103`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L074 — 006-store-commerce-operations
- Objective: S-C02c `orders.reservation_expires_at` is set to a future timestamp on that order.
- Authority: `specs/006-store-commerce-operations/tasks.md:104`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L075 — 006-store-commerce-operations
- Objective: S-C02d A retry of `reserve_order_stock` for the same order does **not** double-reserve — `reserved` is unchanged after the second call.
- Authority: `specs/006-store-commerce-operations/tasks.md:105`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L076 — 006-store-commerce-operations
- Objective: S-C02e `pending -> paid` consumes the hold: `stock` decreases and `reserved` decreases by the same quantity. HitPay **sandbox** only; no real payment.
- Authority: `specs/006-store-commerce-operations/tasks.md:106`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L077 — 006-store-commerce-operations
- Objective: S-C02f Cancellation, abandonment and TTL expiry each release the hold **exactly once** — `reserved` returns to its starting value and `orders.reservation_released` flips, with no double-release on a repeated trigger.
- Authority: `specs/006-store-commerce-operations/tasks.md:107`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L078 — 006-store-commerce-operations
- Objective: S-C03 [P0] [Agent1] Walk signed-in member checkout the same way; record in `evidence/member-checkout.md`.
- Authority: `specs/006-store-commerce-operations/tasks.md:108`; section: Phase 1 — Customer journeys (Agent 1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/member-checkout.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L079 — 006-store-commerce-operations
- Objective: S-X02 [P1] Webhook proof in sandbox: a duplicate HitPay event must not double-apply, observed against the deployed build, not only in `hitpay-idempotency.test.ts`.
- Authority: `specs/006-store-commerce-operations/tasks.md:148`; section: Phase 4 — Cross-cutting. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L080 — 006-store-commerce-operations
- Objective: S-X03 [P1] Email delivery remains UNVERIFIED. Prove one real send end to end or keep it marked unverified — DNS records are not delivery proof.
- Authority: `specs/006-store-commerce-operations/tasks.md:149`; section: Phase 4 — Cross-cutting. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L081 — 006-store-commerce-operations
- Objective: S-X05 [P0] Build the QA fixtures specified in `qa-fixtures.md` before any further TestSprite spend. Nine of the 38 checks on 2026-09-02 were blocked on missing fixtures, not on product behaviour, so a rerun without them mostly re-measures absent data at credit cost. Owner creates the accounts and promo codes (credential-bearing); agents seed the product and orders additively behind the `qa-` / `QA-` markers, recording every inserted id for teardown. No production catalog data is created, renamed or mutated.
- Authority: `specs/006-store-commerce-operations/tasks.md:151`; section: Phase 4 — Cross-cutting. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L082 — 006-store-commerce-operations
- Objective: S-X04 [P2] Targeted TestSprite reruns only — payment, promo, physical shipping, admin orders — after S-X05 and after a human has walked the journey. Never the broad suite. Record credit spend, and report reproduced defects separately from false positives. The 2026-09-02 baseline was 25 passed / 4 failed / 9 blocked; two failures were real (S-C12, S-C13), the DuitNow one expects an admin-gated optional rail that is off by default, and Web Vitals cannot be measured by this harness at all.
- Authority: `specs/006-store-commerce-operations/tasks.md:152`; section: Phase 4 — Cross-cutting. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L083 — 006-store-commerce-operations
- Objective: S-C11g MEDIUM — Re-measure TTFB against a build that contains the change (contradicts). The lane cited 0.817s and 2.593s from `https://ilwirsports.app`, which serves `4733fd9e8` and does **not** contain the streaming fix. The fix is correct by inspection, but the cited measurement cannot evidence it. Re-measure locally or after deploy, with a before/after pair.
- Authority: `specs/006-store-commerce-operations/tasks.md:194`; section: Phase 6 — Convergence round 2, 2026-09-03. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L084 — 006-store-commerce-operations
- Objective: S-X07 MEDIUM — Require the skills-usage report from the admin lane too (process). Agent 1 returned one; Agent 2's report has none, so there is no way to tell which of its loadout was actually applied.
- Authority: `specs/006-store-commerce-operations/tasks.md:196`; section: Phase 6 — Convergence round 2, 2026-09-03. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L085 — 006-store-commerce-operations
- Objective: S-R10-live (SC-014) [A3] PROVIDER half — one real HitPay SANDBOX refund API call with the four effects observed against the sandbox dashboard. BLOCKED: needs sandbox keys + a paid sandbox order (owner-gated, cutover packet §R).
- Authority: `specs/006-store-commerce-operations/tasks.md:242`; section: Phase 9.3 — US-Refund (P0): an admin refunds a sandbox order (W2). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L086 — 006-store-commerce-operations
- Objective: S-P03  (FR-056) [A1] Every customer store surface renders distinct **empty / loading / restricted / failed / success** states, in `src/routes/cart.tsx`, `checkout.tsx`, `orders.tsx`, `product.$slug.tsx`. **Negative control:** force each read to fail and confirm "couldn't load" renders — never "none yet". A failed read rendered as absence is the exact defect Principle V names.
- Authority: `specs/006-store-commerce-operations/tasks.md:278`; section: Phase 9.7 — US-Premium (P1): the finish (W6-W7). Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: `src/routes/cart.tsx`.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L087 — 006-store-commerce-operations
- Objective: S-P05 (FR-056) [A3] Keyboard and screen-reader pass over the refund control and the new discount surfaces, recorded in `specs/006-store-commerce-operations/evidence/store-a11y.md` with the axe version pinned and its ~50% WCAG coverage limit printed alongside the result. **Negative control:** introduce one known violation and confirm the run reports it.
- Authority: `specs/006-store-commerce-operations/tasks.md:280`; section: Phase 9.7 — US-Premium (P1): the finish (W6-W7). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/006-store-commerce-operations/evidence/store-a11y.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L088 — 006-store-commerce-operations
- Objective: S-G02 **CRITICAL — orders are paid for and never confirmed** per FR-046 / SC-014 and Constitution Principle IV (missing, configuration). A3 walked the real journey: PDP → cart → checkout → **HitPay sandbox iframe proven** (`sandbox.hit-pay.com`, never live) → card submitted → success page "Awaiting payment". Order `22a49f6d` then sat at `status=pending` with no payment columns for **25+ minutes**, and three further probe orders behaved identically. **The webhook route exists** — `src/routes/api.public.webhooks.hitpay.ts` is present and registered — so this is **configuration, not code**. Owner action: HitPay dashboard → set the webhook URL to `https://ilwirsports.app/api/public/webhooks/hitpay`, then re-run `e2e/cuj-6-buy.spec.ts`. **Negative control:** after configuring, submit one sandbox payment and confirm the order reaches `paid`; then replay the same webhook event and confirm it is ignored, proving idempotency end to end rather than only in the (now genuine) unit suite.
- Authority: `specs/006-store-commerce-operations/tasks.md:327`; section: CRITICAL — constitution violations first. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: `src/routes/api.public.webhooks.hitpay.ts`, `e2e/cuj-6-buy.spec.ts`. Unresolved objective references: `public/webhooks/hitpay`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L089 — 006-store-commerce-operations
- Objective: S-G03 **HIGH — the stale-order sweeper appears not to be firing either** (missing, inferred). `src/routes/api.public.hooks.sweep-pending-orders.ts` flips `pending` orders to `abandoned` after **15 minutes**. A3's probe orders were still `pending` at **25+ minutes**. If the sweeper cron were running they would read `abandoned`. **This is an inference from an observation, not a proof** — mark it `UNVERIFIED` until checked. Verify the scheduled hook is registered and firing; a customer whose payment silently fails should see an honest abandoned order, not an eternal "Awaiting payment". **Negative control:** create one pending order, wait past the threshold, and observe the transition — or observe that it does not happen, which confirms the finding.
- Authority: `specs/006-store-commerce-operations/tasks.md:331`; section: HIGH. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/routes/api.public.hooks.sweep-pending-orders.ts`.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L090 — 006-store-commerce-operations
- Objective: S-G05 **HIGH — CUJ-6 has no guest leg and no `paid` leg** per SC-014 (partial). Both are blocked by S-G02 and share its root cause. Re-run the member leg to `paid` and then the guest leg once the webhook is configured. Do not execute further probe orders before then — A3 correctly declined to create a fifth for zero new information.
- Authority: `specs/006-store-commerce-operations/tasks.md:333`; section: HIGH. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L091 — 006-store-commerce-operations
- Objective: S-G06 **HIGH — A1's T038 hydration proof could not run** per 009 T038 (partial). The lane's dev server persistently 404s `/@id/virtual:tanstack-start-client-entry` while `main` serves 200, so hydration never ran locally and A1 honestly refused to claim it. That refusal was correct. Diagnose the lane's Vite entry resolution, or re-measure against a published build under T037's frozen SHA. **Negative control:** confirm `main`'s dev server still serves 200 on the same path, which is what isolates the fault to the lane.
- Authority: `specs/006-store-commerce-operations/tasks.md:334`; section: HIGH. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L092 — 006-store-commerce-operations
- Objective: S-G08 **MEDIUM — four pending sandbox probe orders exist on the QA member account** (unrequested). `22a49f6d`, `9eda081e`, `8898c073`, `55dd22bc`. No real money moved. Void them from the admin console so they do not pollute the first real order metrics. **Negative control:** confirm the order list is clean afterwards, and that voiding wrote an audit row.
- Authority: `specs/006-store-commerce-operations/tasks.md:339`; section: MEDIUM. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L093 — 006-store-commerce-operations
- Objective: S-G09 **MEDIUM — prayer times are one minute late on two of five** per 004 (partial). A3 measured KL against e-Solat: 3/5 exact, **Asr 16:23 vs 16:22** and **Maghrib 19:20 vs 19:19**. No `+1` logic was found in the audited pipeline; truncation is confirmed and the IHTIYATI map is debug-only. Two live hypotheses — a stale cache, or an adjustment applied outside the audited path. This is worship content, so a minute matters more here than anywhere else in the product. **Negative control:** clear the cache and re-measure; if the drift persists, the adjustment is in code that the audit did not reach and the search widens.
- Authority: `specs/006-store-commerce-operations/tasks.md:340`; section: MEDIUM. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Performance/runtime engineer; react-performance; testing-performance-benchmarker. Boundary: Measure exact published build and complete denominator; no guessed speed/conversion gains or local production build.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L094 — 006-store-commerce-operations
- Objective: S-G10 **MEDIUM — CUJ-2 Play cannot run** per SC-014 (missing fixtures). "No sessions in your area yet" near KL. The anon-refusal control passes and A3 fabricated no RSVP. Build the session fixtures named in `qa-fixtures.md` (S-X05) before spending further TestSprite credits — nine of the 38 checks on 2026-09-02 were blocked on missing fixtures, not on defects.
- Authority: `specs/006-store-commerce-operations/tasks.md:341`; section: MEDIUM. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L095 — 006-store-commerce-operations
- Objective: S-G11 **The store is green only when every row below is true**, recorded in `specs/006-store-commerce-operations/evidence/green-light.md` against one frozen published SHA. Do not report the store as ready on a subset. (1) A sandbox order reaches `paid` via a real webhook. (2) A replayed webhook changes nothing. (3) A member order carries the member's real tier and a non-zero discount, and a failed tier read **refuses** rather than defaulting to free. (4) Mark Packed → Shipped → Delivered each write an audit row and notify the buyer. (5) One sandbox refund passes its four independent assertions. (6) Every price renders a valid currency. (7) Zero class-C or class-D rows remain in the 25-route sweep. **Negative control:** assert one row falsely and confirm the gate reports RED — a gate that cannot fail is not a gate.
- Authority: `specs/006-store-commerce-operations/tasks.md:345`; section: Green-light gate. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/006-store-commerce-operations/evidence/green-light.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L096 — 006-store-commerce-operations
- Objective: S-U01 [A1] **CRITICAL — reduce the bottom navigation to at most five primary items at 375px**, in the app shell component that renders the tab bar. Every item must have a minimum 44x44pt hit area **and** non-zero separation from its neighbours. **Negative control:** re-measure all gaps at 320px, 375px and 414px and require every gap greater than zero at all three. A gap of exactly zero passes a "no overflow" check and still produces an ambiguous tap, so overflow is the wrong assertion here.
- Authority: `specs/006-store-commerce-operations/tasks.md:389`; section: CRITICAL — the bottom tab bar overlaps itself at 375px. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L097 — 006-store-commerce-operations
- Objective: S-U07 [A3] **Extend the measurement to every route in the tab bar** and record one row per route in `specs/006-store-commerce-operations/evidence/mobile-shell.md`, naming the SHA measured. **Negative control:** point the harness at a deliberately broken selector and confirm it reports failure rather than an empty pass.
- Authority: `specs/006-store-commerce-operations/tasks.md:427`; section: The instrument this produced. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/006-store-commerce-operations/evidence/mobile-shell.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L098 — 006-store-commerce-operations
- Objective: S-C04  [P1] Discount precedence (decomposed into S-C05..S-C11).
- Authority: `specs/006-store-commerce-operations/tasks.md:430`; section: Parent Tracking Identifiers. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L099 — 006-store-commerce-operations
- Objective: S-A07  [P1] Inventory reservations and stock admin surface (Phase 10).
- Authority: `specs/006-store-commerce-operations/tasks.md:431`; section: Parent Tracking Identifiers. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L100 — 006-store-commerce-operations
- Objective: S-M01  [P1] Store MCP tool audit and safety verification.
- Authority: `specs/006-store-commerce-operations/tasks.md:432`; section: Parent Tracking Identifiers. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L101 — 006-store-commerce-operations
- Objective: S-K06 [P1] Verify physical reservation concurrency, explicit preorder policy, digital exclusions, and paid-order sweeper protection (CK-03, CK-07).
- Authority: `specs/006-store-commerce-operations/tasks.md:444`; section: Phase 12: Commerce Kernel Release (2026-09-06). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L102 — 006-store-commerce-operations
- Objective: S-K09  [P1] Verify admin import draft/validation/approval, feeds, committed domain-event outbox and independent consent-aware notifications (CK-08).
- Authority: `specs/006-store-commerce-operations/tasks.md:448`; section: Phase 12: Commerce Kernel Release (2026-09-06). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L103 — 006-store-commerce-operations
- Objective: S-K12 [P1] Execute the owner-requested journey matrix on one published SHA, correlate a fresh sandbox payment row, then run final full gate and convergence (CK-01, CK-07).
- Authority: `specs/006-store-commerce-operations/tasks.md:451`; section: Phase 12: Commerce Kernel Release (2026-09-06). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L104 — 007-launch-readiness-programme
- Objective: T001  Create the customer worktree with `git worktree add ../ilwir-007-customer -b feat/007-customer` from the repo root, and confirm `git log --oneline -1` reports `8bc19ffc2`
- Authority: `specs/007-launch-readiness-programme/tasks.md:74`; section: Phase 1: Setup. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L105 — 007-launch-readiness-programme
- Objective: T002  Create the admin worktree with `git worktree add ../ilwir-007-admin -b feat/007-admin` from the repo root, and confirm `git log --oneline -1` reports `8bc19ffc2`
- Authority: `specs/007-launch-readiness-programme/tasks.md:75`; section: Phase 1: Setup. Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L106 — 007-launch-readiness-programme
- Objective: T013 [US1] Write the failing resolver test in `src/test/admin-resolver-contextual.test.ts` asserting a contextual URL (`/admin/users?tab=directory&userId=<uuid>&sheet=safety`) resolves to the contextual entry, not its parent. **Control in the same file:** the parent URL alone must NOT resolve to the contextual entry (FR-002)
- Authority: `specs/007-launch-readiness-programme/tasks.md:107`; section: Phase 3: User Story 1 — A founder operates the business without guessing (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/admin-resolver-contextual.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L107 — 007-launch-readiness-programme
- Objective: T015 [P] [US1] Write the failing fallback test in `src/test/admin-resolver-fallback.test.ts` asserting `/admin/users?sheet=overview` (a sheet parameter with no `userId`) falls back to a safe parent and does NOT resolve to a detail guide. **Control:** a nonsense admin path resolves to no entry at all (FR-003)
- Authority: `specs/007-launch-readiness-programme/tasks.md:109`; section: Phase 3: User Story 1 — A founder operates the business without guessing (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/admin-resolver-fallback.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L108 — 007-launch-readiness-programme
- Objective: T018 [US1] Write the URL-state test in `src/test/admin-pcc-url-state.test.ts` asserting each filter round-trips through the URL. **Control:** a filter that survives only because component state is alive must fail this test — assert by constructing a fresh route context, not by re-reading state
- Authority: `specs/007-launch-readiness-programme/tasks.md:112`; section: Phase 3: User Story 1 — A founder operates the business without guessing (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/admin-pcc-url-state.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L109 — 007-launch-readiness-programme
- Objective: T020 [US1] Write guides for the surfaces T005's inventory named — **and only those** — in `src/lib/admin-operations-registry.ts`, each satisfying all seven clauses of `contracts/admin-registry-entry.md` C2: source, freshness, action chain, audit trail, empty meaning, warning meaning, next action (FR-006)
- Authority: `specs/007-launch-readiness-programme/tasks.md:114`; section: Phase 3: User Story 1 — A founder operates the business without guessing (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/admin-operations-registry.ts`.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L110 — 007-launch-readiness-programme
- Objective: T021 [US1] Add the guide-completeness test in `src/test/admin-guide-clauses.test.ts` asserting every entry marked `full_guide` carries all seven clauses and that no clause is generic filler that would read identically on another surface
- Authority: `specs/007-launch-readiness-programme/tasks.md:115`; section: Phase 3: User Story 1 — A founder operates the business without guessing (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/admin-guide-clauses.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L111 — 007-launch-readiness-programme
- Objective: T022 [P] [US1] Re-verify each `progress.txt` §C1 item against current code and record findings in `specs/007-launch-readiness-programme/evidence/c1-reverification.md`: server-side authorization on Play-page sponsor/ad writes in `src/lib/play-page.functions.ts`, Bearer auth on the FCM dispatch cron, authorization on manual campaign send, the legacy notifications route not bypassing the audited campaign system, and VerifiedTick coverage (FR-007)
- Authority: `specs/007-launch-readiness-programme/tasks.md:116`; section: Phase 3: User Story 1 — A founder operates the business without guessing (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/play-page.functions.ts`. Unresolved objective references: `specs/007-launch-readiness-programme/evidence/c1-reverification.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L112 — 007-launch-readiness-programme
- Objective: T023 [US1] Exclude orphan profile rows (no matching auth user) from growth metrics, Player Command Center, Live Pulse, Atlas, showcase and campaigns in `src/lib/admin.functions.ts`. **They are never deleted and never relabelled Test or Internal** (FR-008)
- Authority: `specs/007-launch-readiness-programme/tasks.md:117`; section: Phase 3: User Story 1 — A founder operates the business without guessing (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/admin.functions.ts`.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L113 — 007-launch-readiness-programme
- Objective: T024 [P] [US1] Add the account-classification test in `src/test/account-classification.test.ts` asserting internal and test accounts are excluded from real-player metrics, and that a classification change is audited and reversible (FR-009)
- Authority: `specs/007-launch-readiness-programme/tasks.md:118`; section: Phase 3: User Story 1 — A founder operates the business without guessing (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/account-classification.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L114 — 007-launch-readiness-programme
- Objective: T025 [US2] Write the failing host-roster test in `src/test/session-host-not-participant.test.tsx` asserting the host never appears in the participant roster and appears exactly once as Host. **Control:** a host who is also playing appears once, not twice (FR-010, contract C1)
- Authority: `specs/007-launch-readiness-programme/tasks.md:131`; section: Phase 4: User Story 2 — A host runs a session end to end (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/session-host-not-participant.test.tsx`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L115 — 007-launch-readiness-programme
- Objective: T027 [US2] Write the failing include-host count test in `src/test/session-include-host-count.test.ts`. **Control:** flipping the setting changes the participant count by exactly one (FR-013)
- Authority: `specs/007-launch-readiness-programme/tasks.md:133`; section: Phase 4: User Story 2 — A host runs a session end to end (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/session-include-host-count.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L116 — 007-launch-readiness-programme
- Objective: T031 [US2] Write the action-sheet test in `src/test/participant-action-sheet.test.tsx` proving each action persists and survives a full reload. **Control, mandatory:** the same action is refused for a non-host, proven from the denied side (contract C3)
- Authority: `specs/007-launch-readiness-programme/tasks.md:137`; section: Phase 4: User Story 2 — A host runs a session end to end (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/participant-action-sheet.test.tsx`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L117 — 007-launch-readiness-programme
- Objective: T032 [US2] Write the idempotency test in `src/test/participant-action-idempotent.test.ts` running each action twice and asserting the second is a no-op (contract C5)
- Authority: `specs/007-launch-readiness-programme/tasks.md:138`; section: Phase 4: User Story 2 — A host runs a session end to end (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/participant-action-idempotent.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L118 — 007-launch-readiness-programme
- Objective: T034 [US2] Write the chip test in `src/test/session-chip-states.test.tsx` asserting every chip corresponds to a real record — read the row, then assert the chip; never infer the chip from the chip
- Authority: `specs/007-launch-readiness-programme/tasks.md:140`; section: Phase 4: User Story 2 — A host runs a session end to end (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/session-chip-states.test.tsx`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L119 — 007-launch-readiness-programme
- Objective: T038 [US2] Add the post-session recap surface in `src/components/sessions/` and mount it on Home after a session ends (FR-015)
- Authority: `specs/007-launch-readiness-programme/tasks.md:144`; section: Phase 4: User Story 2 — A host runs a session end to end (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/components/sessions/`.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L120 — 007-launch-readiness-programme
- Objective: T039 [US2] Implement waitlist backfill on `Out` in `src/lib/sessions.functions.ts`, with a T-60 confirmation and an arrival-time prompt. **Escalation stops at messaging — no player-facing calling** (FR-016, owner decision)
- Authority: `specs/007-launch-readiness-programme/tasks.md:145`; section: Phase 4: User Story 2 — A host runs a session end to end (P1). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: `src/lib/sessions.functions.ts`.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L121 — 007-launch-readiness-programme
- Objective: T040 [US2] Write the waitlist test in `src/test/session-waitlist-backfill.test.ts`. **Control:** two concurrent `Out` events must not promote two players into one slot (contract C5)
- Authority: `specs/007-launch-readiness-programme/tasks.md:146`; section: Phase 4: User Story 2 — A host runs a session end to end (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/session-waitlist-backfill.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L122 — 007-launch-readiness-programme
- Objective: T041 [US6] Author the SECURITY DEFINER enumeration SQL at `supabase/verify/security-definer-sweep.sql` listing every such function with owner, `search_path` and grants, plus the expected-state assertions. **The owner runs this; no agent runs it against production** (FR-033)
- Authority: `specs/007-launch-readiness-programme/tasks.md:158`; section: Phase 5: User Story 6 — The platform is safe at scale (P1). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `supabase/verify/security-definer-sweep.sql`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L123 — 007-launch-readiness-programme
- Objective: T042 [US6] Document in `specs/007-launch-readiness-programme/evidence/security-definer.md` the Postgres codes to map rather than guess: `42703` column missing, `42P01` relation missing, `22P02` failed cast, `42501` RLS or grant denial — and mark the task `owner-gated` until the owner returns output
- Authority: `specs/007-launch-readiness-programme/tasks.md:159`; section: Phase 5: User Story 6 — The platform is safe at scale (P1). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/007-launch-readiness-programme/evidence/security-definer.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L124 — 007-launch-readiness-programme
- Objective: T051 [US5] Extract every hardcoded user-facing string on the seven main tabs into locale keys, listing each in `specs/007-launch-readiness-programme/evidence/i18n-gaps.md`. **Include accessible names** — `aria-label` values are user-facing text (FR-036)
- Authority: `specs/007-launch-readiness-programme/tasks.md:195`; section: Phase 8: User Story 5 — A non-English user gets the whole product (P2). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `specs/007-launch-readiness-programme/evidence/i18n-gaps.md`.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L125 — 007-launch-readiness-programme
- Objective: T053 [US5] Verify right-to-left layout route by route at 375px, recording `scrollWidth > clientWidth`, reading order and focus order per route in `specs/007-launch-readiness-programme/evidence/rtl-audit.md` (FR-036)
- Authority: `specs/007-launch-readiness-programme/tasks.md:197`; section: Phase 8: User Story 5 — A non-English user gets the whole product (P2). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/007-launch-readiness-programme/evidence/rtl-audit.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L126 — 007-launch-readiness-programme
- Objective: T056 [P] Audit every XP source displayed in the UI against a real award rule in `src/lib/xp-logger.server.ts` and `src/lib/xp-utils.ts`, removing any source with no rule behind it, and add "how to climb" guidance per leaderboard. **Do not rewrite the XP engine — it is locked** (FR-023)
- Authority: `specs/007-launch-readiness-programme/tasks.md:207`; section: Phase 9: Remaining requirements. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/xp-logger.server.ts`, `src/lib/xp-utils.ts`.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L127 — 007-launch-readiness-programme
- Objective: T057 Make public and self overall-rating views compute from one canonical source, in `src/lib/` profile computation. **Control:** the two views must be asserted equal in a test (FR-024)
- Authority: `specs/007-launch-readiness-programme/tasks.md:208`; section: Phase 9: Remaining requirements. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/`.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L128 — 007-launch-readiness-programme
- Objective: T059 [P] Audit AvatarTier and VerifiedTick coverage across chat, rosters, leaderboards, search and notifications, recording gaps in `specs/007-launch-readiness-programme/evidence/identity-coverage.md` (FR-026)
- Authority: `specs/007-launch-readiness-programme/tasks.md:210`; section: Phase 9: Remaining requirements. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/007-launch-readiness-programme/evidence/identity-coverage.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L129 — 007-launch-readiness-programme
- Objective: T061 [P] Verify the public play route and guest home remain reachable and crawlable without login, extending `src/test/seo-private-routes.test.ts` and recording results in `specs/007-launch-readiness-programme/evidence/public-crawlability.md`. **Control:** probe a nonsense path and confirm it 404s, so the check discriminates (FR-028)
- Authority: `specs/007-launch-readiness-programme/tasks.md:212`; section: Phase 9: Remaining requirements. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/test/seo-private-routes.test.ts`. Unresolved objective references: `specs/007-launch-readiness-programme/evidence/public-crawlability.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L130 — 007-launch-readiness-programme
- Objective: T062 [P] Verify structured data, sitemap and canonical URLs on public routes via `src/lib/seo-public.functions.ts`, recording results in `specs/007-launch-readiness-programme/evidence/seo-audit.md`, and remove any SEO surface asserting a metric it cannot evidence. **Note:** a `curl -I` HEAD request misreports sitemap content-type — use GET (FR-029)
- Authority: `specs/007-launch-readiness-programme/tasks.md:213`; section: Phase 9: Remaining requirements. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/seo-public.functions.ts`. Unresolved objective references: `specs/007-launch-readiness-programme/evidence/seo-audit.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L131 — 007-launch-readiness-programme
- Objective: T064 Record native acceptance criteria — verified push delivery, deep linking, camera/QR on real devices — in `specs/007-launch-readiness-programme/evidence/native-readiness.md` and mark `owner-gated` (FR-031)
- Authority: `specs/007-launch-readiness-programme/tasks.md:215`; section: Phase 9: Remaining requirements. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/007-launch-readiness-programme/evidence/native-readiness.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L132 — 007-launch-readiness-programme
- Objective: T065 Back the AI Companion with `ai_coach_snapshots` in `src/lib/`, replacing the `localStorage` shell in `src/components/profile/ReminderCompanionCard.tsx`. **The table exists in `src/integrations/supabase/types.ts` with no reader or writer today.** Keep tier gates on the existing membership seam, fail-open on reads, and never produce a blank screen
- Authority: `specs/007-launch-readiness-programme/tasks.md:216`; section: Phase 9: Remaining requirements. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/`, `src/components/profile/ReminderCompanionCard.tsx`, `src/integrations/supabase/types.ts`.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L133 — 007-launch-readiness-programme
- Objective: T066 Bring light mode to premium parity on the seven main tabs and the customer Store and club journeys, using the tokens in `src/index.css` and the theme seam in `src/components/settings/ThemeSettings.tsx`, designing every state — empty, loading, restricted, failed, success — not merely making them legible. Record per-route results in `specs/007-launch-readiness-programme/evidence/light-mode.md`. **Deep admin surfaces are explicitly out of scope** (FR-037, owner decision)
- Authority: `specs/007-launch-readiness-programme/tasks.md:224`; section: Phase 10: Polish and cross-cutting. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: `src/components/settings/ThemeSettings.tsx`. Unresolved objective references: `src/index.css`, `specs/007-launch-readiness-programme/evidence/light-mode.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L134 — 007-launch-readiness-programme
- Objective: T070 Write the final report with `DID: / EVIDENCE: / NOT DONE: / NEXT:`, the skills-usage table, and your self-score against the 10/10 rubric with justification
- Authority: `specs/007-launch-readiness-programme/tasks.md:228`; section: Phase 10: Polish and cross-cutting. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L135 — 007-launch-readiness-programme
- Objective: T071 Record the eight CUJs from spec §9.2 as the repository's named journey list at `specs/007-launch-readiness-programme/cuj.md`, one file, each entry carrying its indicator, owning spec, and the routes it traverses (FR-039). **Control:** a test asserting the file names exactly eight journeys and that each names at least one real route that exists in the route tree
- Authority: `specs/007-launch-readiness-programme/tasks.md:299`; section: 11a. Name and record the journeys. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `specs/007-launch-readiness-programme/cuj.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L136 — 007-launch-readiness-programme
- Objective: T072 [P] Map each of the eight CUJs to the task(s) that prove it, across specs 003, 004, 006, 007 and 008, and record any CUJ with no owning task as a gap in `cuj.md` (FR-039)
- Authority: `specs/007-launch-readiness-programme/tasks.md:300`; section: 11a. Name and record the journeys. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L137 — 007-launch-readiness-programme
- Objective: T074 [P] [US4] CUJ-2 Play — find a session, RSVP, confirm it survives reload and appears in the upcoming list, in `evidence/cuj-2-play.md`. **Control:** RSVP as a signed-out visitor must be refused
- Authority: `specs/007-launch-readiness-programme/tasks.md:309`; section: 11b. End-to-end proof, one focused transaction per journey. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/cuj-2-play.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L138 — 007-launch-readiness-programme
- Objective: T075 [US4] CUJ-3 Pay to compete — HitPay **sandbox only**, entry payment reaches `paid`, registration row exists, customer notified, in `evidence/cuj-3-pay-entry.md`. **Control:** an unsigned webhook must not register anyone
- Authority: `specs/007-launch-readiness-programme/tasks.md:310`; section: 11b. End-to-end proof, one focused transaction per journey. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/cuj-3-pay-entry.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L139 — 007-launch-readiness-programme
- Objective: T076 [US4] CUJ-4 Organise — create and publish a competition on one account, then see and enter it from a **second** account, in `evidence/cuj-4-organise.md`. **Control:** an unpublished competition must not be enterable
- Authority: `specs/007-launch-readiness-programme/tasks.md:311`; section: 11b. End-to-end proof, one focused transaction per journey. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/cuj-4-organise.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L140 — 007-launch-readiness-programme
- Objective: T077 [US4] CUJ-5 Belong to a club — depends on spec 008 Phase 2; record the journey as far as it exists today and name the exact step where it stops, in `evidence/cuj-5-club.md`
- Authority: `specs/007-launch-readiness-programme/tasks.md:312`; section: 11b. End-to-end proof, one focused transaction per journey. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/cuj-5-club.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L141 — 007-launch-readiness-programme
- Objective: T078b [US4] CUJ-6 Buy (LIVE half) — order reaches `paid` via webhook, stock reserved, confirmation delivered. BLOCKED: sandbox merchant has no webhook URL configured (evidence/cuj-6-buy.md verdict PARTIAL). Requires HitPay sandbox keys + webhook config (owner-gated). Control: duplicate webhook must not fulfil twice (unit-proven meanwhile: hitpay-webhook-idempotency 10/10).
- Authority: `specs/007-launch-readiness-programme/tasks.md:314`; section: 11b. End-to-end proof, one focused transaction per journey. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/cuj-6-buy.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L142 — 007-launch-readiness-programme
- Objective: T079 [US4] CUJ-7 Fulfil — admin moves one order paid → packed → shipped → delivered, each transition writing `store_audit_log` and notifying the customer, in `evidence/cuj-7-fulfil.md`. **Control:** a non-admin must be refused, proven from the denied side
- Authority: `specs/007-launch-readiness-programme/tasks.md:315`; section: 11b. End-to-end proof, one focused transaction per journey. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/cuj-7-fulfil.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L143 — 007-launch-readiness-programme
- Objective: T080 [P] [US4] CUJ-8 Worship — Deen prayer times match e-Solat for the resolved zone and are reachable without any paywall, in `evidence/cuj-8-deen.md`. **Control:** an unresolvable location must degrade honestly, never silently show another zone's times
- Authority: `specs/007-launch-readiness-programme/tasks.md:316`; section: 11b. End-to-end proof, one focused transaction per journey. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/cuj-8-deen.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L144 — 007-launch-readiness-programme
- Objective: T081 Assert the end-to-end share of the suite stays within 5-10% and that no CUJ test spans more than one journey (FR-040), as a repeatable check in `specs/007-launch-readiness-programme/analyze.mjs`
- Authority: `specs/007-launch-readiness-programme/tasks.md:317`; section: 11b. End-to-end proof, one focused transaction per journey. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `specs/007-launch-readiness-programme/analyze.mjs`.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L145 — 007-launch-readiness-programme
- Objective: T086 Script each of the eight CUJs as a short synthetic transaction and run them after every publish, recording the deployed SHA with each result (FR-042). Dispatch TestSprite tests **individually** — `--all` silently dispatches 0 frontend tests
- Authority: `specs/007-launch-readiness-programme/tasks.md:328`; section: 11d. Synthetic monitoring against production. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L146 — 007-launch-readiness-programme
- Objective: T088 Establish the standing measure for SC-013 — zero CUJ regressions first reported by a user rather than by monitoring — and record where that count lives
- Authority: `specs/007-launch-readiness-programme/tasks.md:330`; section: 11d. Synthetic monitoring against production. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L147 — 008-club-competition-journey
- Objective: T018b Confirm the DEPLOYED endpoint reports the published SHA (DEPLOYED half). STALE since 2026-09-08 — live reports an orphan build, not any wave HEAD. Requires Lovable publish of the cutover candidate (owner-gated).
- Authority: `specs/008-club-competition-journey/tasks.md:63`; section: Phase 5: Convergence (2026-09-03, after A1 `622dc51cd` + A2 `fd65aa155` merged at `305f54d45`). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L148 — 009-admin-operating-surface
- Objective: **T012**: [P] [US1] Replace every fabricated or placeholder value found in Phase 1 with an honest empty state naming what would appear and why it is absent (FR-003).
- Authority: `specs/009-admin-operating-surface/tasks.md:92`; section: Phase 2: Truthfulness (P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L149 — 009-admin-operating-surface
- Objective: **T013**:  [US1] For every class-B tab, fix the read and prove the fix by rendering the tab with real data (FR-004). (Reconciled in T035).
- Authority: `specs/009-admin-operating-surface/tasks.md:93`; section: Phase 2: Truthfulness (P1). Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L150 — 009-admin-operating-surface
- Objective: **T014**:  [US2] For every class-C control found in Phase 1, either make it act or remove it (FR-005, SC-003). (Reconciled in T036).
- Authority: `specs/009-admin-operating-surface/tasks.md:97`; section: Phase 3: Controls that control (P1). Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L151 — 009-admin-operating-surface
- Objective: **T016**:  [US4] Prove every in-scope tab refuses a non-admin at runtime, with a real Postgres `42501` or equivalent HTTP refusal, recorded in `evidence/denied-side.md` (FR-008, SC-004). (Claim honestly narrowed per T023).
- Authority: `specs/009-admin-operating-surface/tasks.md:102`; section: Phase 4: Access proven from the denied side (P1). Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/denied-side.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L152 — 009-admin-operating-surface
- Objective: **T018**: [US3] Prove every in-scope tab is operable at 375px with no horizontal page scroll and wide tables scrolling inside their own container (FR-010, SC-005).
- Authority: `specs/009-admin-operating-surface/tasks.md:107`; section: Phase 5: Presentation (P2). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L153 — 009-admin-operating-surface
- Objective: **T019**: [P] [US3] Bring every in-scope tab to the app's contrast and minimum-size standards (FR-011).
- Authority: `specs/009-admin-operating-surface/tasks.md:108`; section: Phase 5: Presentation (P2). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L154 — 009-admin-operating-surface
- Objective: **T021**: [P] [US5] Give every in-scope tab a one-line purpose statement (FR-013).
- Authority: `specs/009-admin-operating-surface/tasks.md:110`; section: Phase 5: Presentation (P2). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L155 — 009-admin-operating-surface
- Objective: **T031** (T009-031): Re-run production observations against frozen published commit SHA.  
- Authority: `specs/009-admin-operating-surface/tasks.md:161`; section: Phase 7: Convergence & Integrity Hardening. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L156 — 009-admin-operating-surface
- Objective: **T037** (T009-037): Re-stamp W0 rows against single published SHA. (OWNER-GATED).
- Authority: `specs/009-admin-operating-surface/tasks.md:191`; section: Phase 8: Genuine 23505 & Class-B/C/D Resolution. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L157 — 009-admin-operating-surface
- Objective: **T038** (T009-038): [P] Re-probe residual hydration bounces on clean build.
- Authority: `specs/009-admin-operating-surface/tasks.md:193`; section: Phase 8: Genuine 23505 & Class-B/C/D Resolution. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L158 — 011-store-cutover
- Objective: T007 [A3] Record in `evidence/webhook-shape.md` the first order in the database that reaches `paid` through the webhook, by id, with no personal data. Until that row exists, checkout is **not** proven.
- Authority: `specs/011-store-cutover/tasks.md:18`; section: Phase 1: The payment rail must actually fire (US-2, P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/webhook-shape.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L159 — 011-store-cutover
- Objective: T008 [A1] Seed one order and screenshot the total on: PDP, cart, discount line, shipping line, order total, HitPay payment page, success screen, receipt email, order history. Nine images, one number. `evidence/money-path.md`. **Negative control:** any two disagreeing, including by one cent, is a defect and must be listed.
- Authority: `specs/011-store-cutover/tasks.md:23`; section: Phase 2: One number, nine surfaces (US-1, P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `evidence/money-path.md`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L160 — 011-store-cutover
- Objective: T017 [A1] Buy the product created in T013 as a guest, end to end, in sandbox. This is the proof that T013 produced something real.
- Authority: `specs/011-store-cutover/tasks.md:35`; section: Phase 3: A product from nothing to bought (US-3, P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L161 — 011-store-cutover
- Objective: T033 [A3] Execute the runbook end to end **against sandbox**, and record where it was wrong. A runbook that has never been executed is a draft.
- Authority: `specs/011-store-cutover/tasks.md:64`; section: Phase 7: The cutover runbook (US-7, P1). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L162 — 011-store-cutover
- Objective: T035 [OWNER GATED] After all sandbox proof, perform the explicitly authorized live cutover and one controlled purchase with disclosed amount and authorized payment method. No prerequisite may be skipped.
- Authority: `specs/011-store-cutover/tasks.md:66`; section: Phase 7: The cutover runbook (US-7, P1). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L163 — 011-store-cutover
- Objective: T039 [US-3] Exercise src/components/store/Storefront.tsx, ProductDetail.tsx, wishlist/cart and checkout in a real browser with actual DB data; catalogue errors stay errors (FR-029/030).
- Authority: `specs/011-store-cutover/tasks.md:73`; section: Phase 8: Final release execution, 2026-09-14. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/components/store/Storefront.tsx`.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L164 — 011-store-cutover
- Objective: T040 [US-1] Verify src/lib/membership-perks.ts prices, built/unbuilt gates and four test identities without fabrication; prove actual billing lifecycle (FR-031, SC-009).
- Authority: `specs/011-store-cutover/tasks.md:74`; section: Phase 8: Final release execution, 2026-09-14. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/membership-perks.ts`.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L165 — 011-store-cutover
- Objective: T041 [US-2] Execute real sandbox Store quote/payment/webhook/refund and membership sale; persist nonsecret transaction evidence, do not mark paid manually (SC-008/009).
- Authority: `specs/011-store-cutover/tasks.md:75`; section: Phase 8: Final release execution, 2026-09-14. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L166 — 011-store-cutover
- Objective: T043 [US-7] Only after T039-T042, publish exact candidate, compare public/version.json and run conditional live verification/rollback (SC-010).
- Authority: `specs/011-store-cutover/tasks.md:77`; section: Phase 8: Final release execution, 2026-09-14. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `public/version.json`.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L167 — 012-final-release-convergence
- Objective: T005 [P] — Verify deployed build identity
- Authority: `specs/012-final-release-convergence/tasks.md:103`; section: Phase 0 — Baseline truth (strictly first). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L168 — 012-final-release-convergence
- Objective: T010 P0 — Storefront journey probe (guest + member)
- Authority: `specs/012-final-release-convergence/tasks.md:122`; section: Phase 1 — Money truth (FR-001..004). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L169 — 012-final-release-convergence
- Objective: T012 P0 OWNER-GATED (OG-2) — Checkout → HitPay sandbox, screen to screen
- Authority: `specs/012-final-release-convergence/tasks.md:149`; section: Phase 1 — Money truth (FR-001..004). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L170 — 012-final-release-convergence
- Objective: T017 — Membership purchase → entitlement
- Authority: `specs/012-final-release-convergence/tasks.md:212`; section: Phase 1 — Money truth (FR-001..004). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L171 — 012-final-release-convergence
- Objective: T020 P0 OWNER-GATED (OG-1 step 5) — Join migration live application + matrix
- Authority: `specs/012-final-release-convergence/tasks.md:240`; section: Phase 2 — Sessions and attendance truth (FR-005/006). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L172 — 012-final-release-convergence
- Objective: T024 P0 OWNER-GATED (OG-1 steps 2+4) — attended_at boundary + verified XP
- Authority: `specs/012-final-release-convergence/tasks.md:283`; section: Phase 2 — Sessions and attendance truth (FR-005/006). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L173 — 012-final-release-convergence
- Objective: T032 P0 EXTERNAL-GATED (OG-3) — Device push proof
- Authority: `specs/012-final-release-convergence/tasks.md:327`; section: Phase 3 — Communications (FR-007/008). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L174 — 012-final-release-convergence
- Objective: T035  [P] — Transactional email coverage map
- Authority: `specs/012-final-release-convergence/tasks.md:352`; section: Phase 3 — Communications (FR-007/008). Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L175 — 012-final-release-convergence
- Objective: T037  — Notification trigger audit
- Authority: `specs/012-final-release-convergence/tasks.md:364`; section: Phase 3 — Communications (FR-007/008). Initial hint: RECONCILE_STALE_OR_DUPLICATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L176 — 012-final-release-convergence
- Objective: T046 [P] — Decide `20260914163500` on evidence
- Authority: `specs/012-final-release-convergence/tasks.md:413`; section: Phase 4 — Competition journeys (FR-009/010/011). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L177 — 012-final-release-convergence
- Objective: T060 P0 — Screen-by-screen audit matrix
- Authority: `specs/012-final-release-convergence/tasks.md:452`; section: Phase 6 — Experience finishing bar (FR-014). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L178 — 012-final-release-convergence
- Objective: T064 — Native-feeling transitions + Capacitor check
- Authority: `specs/012-final-release-convergence/tasks.md:480`; section: Phase 6 — Experience finishing bar (FR-014). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L179 — 012-final-release-convergence
- Objective: T072 P0 — Browser critical journeys green or explicitly blocked
- Authority: `specs/012-final-release-convergence/tasks.md:500`; section: Phase 7 — Release gates and convergence (FR-015) — strictly last. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L180 — 012-final-release-convergence
- Objective: T073 P0 — Integrate latest main (again) pre-merge
- Authority: `specs/012-final-release-convergence/tasks.md:506`; section: Phase 7 — Release gates and convergence (FR-015) — strictly last. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L181 — 012-final-release-convergence
- Objective: T074 P0 — Push, merge without force, verify SHA equality
- Authority: `specs/012-final-release-convergence/tasks.md:511`; section: Phase 7 — Release gates and convergence (FR-015) — strictly last. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L182 — 012-final-release-convergence
- Objective: T075 — Post-merge verification (separate claims)
- Authority: `specs/012-final-release-convergence/tasks.md:517`; section: Phase 7 — Release gates and convergence (FR-015) — strictly last. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L183 — 012-final-release-convergence
- Objective: T076 P0 — Final report + handoff update
- Authority: `specs/012-final-release-convergence/tasks.md:524`; section: Phase 7 — Release gates and convergence (FR-015) — strictly last. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L184 — 012-final-release-convergence
- Objective: T087  P1 — Six-width browser matrix for the twelve session-detail cases
- Authority: `specs/012-final-release-convergence/tasks.md:671`; section: Phase 8 — Session-detail settled-state reliability (FR-016/017/018) — runs before Phase 7. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L185 — 012-final-release-convergence
- Objective: T089  P0 — Phase 8 honest completion report
- Authority: `specs/012-final-release-convergence/tasks.md:690`; section: Phase 8 — Session-detail settled-state reliability (FR-016/017/018) — runs before Phase 7. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L186 — 018-phase-d-v4-remediation
- Objective: T031 D-338/339/340: canonicals on `/leagues/<id>` and `/sessions/<id>`. Bad ids throw `notFound()` so the response is a real 404. D-341: PDP `og:image:type` taken from the file extension. D-342/343: fix the sitemaps.
- Authority: `specs/018-phase-d-v4-remediation/tasks.md:74`; section: Lane S — SEO/auth/push UX (one agent). Skill: `marketing-seo-specialist`, `accessibility`. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L187 — 018-phase-d-v4-remediation
- Objective: T032 D-055: `LegalConsentGate.tsx:60` skips `/reset-password`, `/forgot-password`, `/auth/callback` and `/login`. D-056: a bare `/auth/callback` short-circuits to `/login` in ≤5s (`src/lib/oauth-callback-session.ts:13`). Keep `auth-callback-never-hangs-1008` green. D-057: signup records agreement versions, idempotently.
- Authority: `specs/018-phase-d-v4-remediation/tasks.md:75`; section: Lane S — SEO/auth/push UX (one agent). Skill: `marketing-seo-specialist`, `accessibility`. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/lib/oauth-callback-session.ts`.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L188 — 018-phase-d-v4-remediation
- Objective: T033 D-198: show the push success toast only after the token row is persisted. D-196: fix the delivered_at stamp guard (no DB default change). D-195: never downgrade `fcm_tokens.platform` to `web`.
- Authority: `specs/018-phase-d-v4-remediation/tasks.md:76`; section: Lane S — SEO/auth/push UX (one agent). Skill: `marketing-seo-specialist`, `accessibility`. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Notifications/email reliability engineer; email-ops; unified-notifications-ops. Boundary: Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L189 — 018-phase-d-v4-remediation
- Objective: T034 D-321: hide the Playbook chip on `/checkout*` and `/cart`. D-158/238/262: fix the hydration mismatches that can be proven (move time/locale reads into effects).
- Authority: `specs/018-phase-d-v4-remediation/tasks.md:77`; section: Lane S — SEO/auth/push UX (one agent). Skill: `marketing-seo-specialist`, `accessibility`. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L190 — 018-phase-d-v4-remediation
- Objective: Test file: `src/test/seo-ux-fixes-1008.test.ts`.
- Authority: `specs/018-phase-d-v4-remediation/tasks.md:78`; section: Lane S — SEO/auth/push UX (one agent). Skill: `marketing-seo-specialist`, `accessibility`. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: `src/test/seo-ux-fixes-1008.test.ts`.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L191 — 019-self-marketing-store-and-hitpay-live
- Objective: T904 Hand off to **Phase C** (review → push gate `--build` → apply migrations 1–5 live with dry-run + lock_timeout → Publish) and **Phase D v5** (quickstart.md).
- Authority: `specs/019-self-marketing-store-and-hitpay-live/tasks.md:161`; section: Final (non-parallel, lead). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Security/Postgres boundary engineer; security-review; postgres-patterns; database-migrations only for a proven schema change. Boundary: Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L192 — club-page-rebuild
- Objective: T058 **OWNER ACTION** — republish so any of this reaches customers; do not publish (Principle VI)
- Authority: `specs/club-page-rebuild/tasks.md:161`; section: Phase 10: Polish & verification. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L193 — supabase-env-hotfix
- Objective: Owner Publish — makes fix live on `ilwirsports.app` (GIT ≠ LIVE)
- Authority: `specs/supabase-env-hotfix/tasks.md:22`; section: Phase 4 — Ship + Handoff. Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L194 — supabase-env-hotfix
- Objective: Post-Publish: verify `/store` loads, re-run TestSprite
- Authority: `specs/supabase-env-hotfix/tasks.md:23`; section: Phase 4 — Ship + Handoff. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L195 — tier-ranker
- Objective: `src/lib/tier-ranker.ts` — `tierPriorityBoost(...)` (hasPerk-gated, fail-closed, spotlight
- Authority: `specs/tier-ranker/tasks.md:4`; section: Phase 1 — pure helper + tests (SAFE, autonomous, no migration). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/lib/tier-ranker.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L196 — tier-ranker
- Objective: `src/test/tier-ranker.test.ts` — gated/fail-closed, tier ordering, spotlight edges, cap+fairness
- Authority: `specs/tier-ranker/tasks.md:6`; section: Phase 1 — pure helper + tests (SAFE, autonomous, no migration). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch. Unresolved objective references: `src/test/tier-ranker.test.ts`; discover, do not guess or silently omit.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L197 — tier-ranker
- Objective: `vitest run --project unit` + `tsc --noEmit` green
- Authority: `specs/tier-ranker/tasks.md:7`; section: Phase 1 — pure helper + tests (SAFE, autonomous, no migration). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L198 — tier-ranker
- Objective: migration: `sessions.host_tier`, `clubs.owner_tier` + trigger on membership change + backfill
- Authority: `specs/tier-ranker/tasks.md:10`; section: Phase 2 — data (OWNER-GATED migration; only if Option B chosen). Initial hint: OWNER_OR_EXTERNAL_GATE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L199 — tier-ranker
- Objective: `discovery-rails.functions.ts` clubs rail (tie-break member_count) + sessions rail (start_at)
- Authority: `specs/tier-ranker/tasks.md:13`; section: Phase 3 — wire ordering (behind Phase 1 helper; live-render verified). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L200 — tier-ranker
- Objective: `sessions.functions.ts` Sessions-tab list
- Authority: `specs/tier-ranker/tasks.md:14`; section: Phase 3 — wire ordering (behind Phase 1 helper; live-render verified). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Sports-domain identity/operations engineer; postgres-patterns; react-testing; security-review. Boundary: Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L201 — tier-ranker
- Objective: live render: Pro/Elite host outranks equal free host
- Authority: `specs/tier-ranker/tasks.md:15`; section: Phase 3 — wire ordering (behind Phase 1 helper; live-render verified). Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L202 — tier-ranker
- Objective: "Featured" chip on boosted cards (brand-guardian checked)
- Authority: `specs/tier-ranker/tasks.md:18`; section: Phase 4 — badge + marketing honesty. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Senior release/reconciliation verifier; wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach. Boundary: Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L203 — tier-ranker
- Objective: remove the 5 keys from `UNBUILT_PERKS`; confirm `membership.tsx` drops "Coming soon"
- Authority: `specs/tier-ranker/tasks.md:19`; section: Phase 4 — badge + marketing honesty. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Commerce/payments engineer; engineering-payments-billing-engineer; security-review. Boundary: Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

## L204 — tier-ranker
- Objective: full unit suite + tsc; commit + push; update `store-launch-readiness` row 13 note
- Authority: `specs/tier-ranker/tasks.md:22`; section: Phase 5 — verify + push. Initial hint: VERIFY_THEN_IMPLEMENT_OR_CLOSE (not a verified outcome).
- Known existing objective paths: none named/existing; bind actual owners through original source/spec before a patch.
- Initial domain cue / proposed guidance: Accessible frontend/UX engineer; react-testing; accessibility or better-accessibility. Boundary: Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics.
- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.

