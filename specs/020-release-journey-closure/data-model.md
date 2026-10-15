# Data and evidence contracts

No new production table, enum or API payload is authorized by default. Verify existing migration/type/live catalog truth before any schema-dependent repair. Do not invent columns such as orders.payment_status, email_outbox or order_items.product_id.

## Existing application records
- Product capability input: product_kind, fulfillment_type, inventory_policy, delivery_method, billing_model, payment_policy, preorder. Existing resolver and real schema define enum values; do not add guessed atoms. Valid overrides and malformed/refused combinations are distinct.
- Commerce quote: authoritative immutable snapshot; new projections may correct future quote inputs, not reprice stored orders or refund basis.
- Support message: sender_id, sender_role, thread_id and body at the existing boundary. Attribution uses identity, not role equality. Profile display names are resolved in ADMIN view only, not a profiles embed in the shared message query. No widening grants.
- Email send log: existing status and error_message; bounded allow-listed suppression code, no suppression-list mutation or exposed address. Provider return types must be inspected before alteration.
- Worker context: request-local runtime object only, never persisted, client-visible or stored in a global last-context slot.

## Planning record schemas
### Frozen legacy inventory
`open-ledger.json`: capturedAt, sourceHead, total, counts, rows.
Each row has key `L001`–`L204`, spec, source, line, objective, original, initial disposition and evidence. Preserve source provenance when source line numbers move. This is the frozen capture, not a claim of completion.

### Reconciliation result (Phase B produces legacy-dispositions.json)
Each captured row appears exactly once as `{key, source, originalLine, status, canonicalRequirement, owningFiles, evidenceRefs, requiredProofClass, blocker, decisionOwner}`.
Allowed status: VERIFIED_COMPLETE, DUPLICATE, SUPERSEDED, SOURCE_GAP, RUNTIME_GAP, OWNER_BLOCKED, PRODUCT_DECISION, FUTURE_NON_LAUNCH. No null/blank evidence for a completion; no duplicate without its canonical row/evidence. FUTURE_NON_LAUNCH records original authority and owner-confirmed scope, not convenience. Proven gaps link to a complete execution card and remain open until required proof is obtained. Historical limitations on read-only tools are rechecked, not repeated as timeless facts.

### Supplemental and missing-ledger obligation registers
`legacy-dispositions.json` root: `{frozenTotal:204, rows:[L001..L204], supplementalTotal, supplementalRows:[]}`. Exactly 204 frozen rows remain under rows; supplemental objectives never replace/renumber them. New owner obligations have stable `O001...` keys and fields `{key, source, originalLineOrSection, objective, canonicalRequirement, owningFiles, status, evidenceRefs, requiredProofClass, blocker, decisionOwner}`. Use the same allowed disposition statuses above. If an O row duplicates an L/another O/D row, name that canonical key and evidence. Supplemental total is reported separately; no null evidence for completion.
`missing-ledger-dispositions.json` root: `{documentTotal:7, obligationTotal, rows:[]}`. Every original FR/OI/normative requirement from the seven cited documents gets a stable key `D/<folder>/<original-id>` or `D/<folder>/<section-slug>-<original-line>` if no ID exists, with the same obligation fields and allowed dispositions. Preserve originals and count document coverage plus obligation totals separately. T021 supplemental sources may add O rows, not mutate the frozen or seven-document denominator. Every SOURCE_GAP from any register links to an approved exact-source execution card; every owner/product/future gate is counted and remains visible.

### Execution card
`{id, requirementRefs, objective, currentReproduction, owningFiles, dependencies, minimalChange, positiveTests, negativeTests, securityBoundary, runtimeProof, expertRole, skillRouting, doneWhen, blockerPolicy}`. A file unknown during reconciliation must be discovered before coding; do not fabricate one. This discovery is scoped implementation triage, not re-planning the umbrella.

### Phase D evidence row
`{caseId, sourceCaseRefs, buildSha, timestamp, roleAlias, viewport, environment, expected, actual, status, evidenceClass, artifactRefs, mutationApprovalRef, blocker, mandatoryFor, applicability, exclusionAuthority}`. mandatoryFor is an array of claim scopes (e.g. sandbox-web-release, native-android-release, live-payments-readiness); applicability/exclusionAuthority are recorded before execution. An approval/tool/profile/device absence is BLOCKED for an applicable mandatory case, not NOT_APPLICABLE. OWNER_GATED/EXCLUDED are metadata labels only, never status enum values.
Allowed status: PASS, FAIL, BLOCKED, NOT_RUN, NOT_APPLICABLE. PASS requires case-specific evidence; NOT_APPLICABLE requires applicability rationale, not a missing account/tool. Unknown/stale build cannot prove changed journeys. Coverage denominator includes every planned child case and imported V4/V5 case.
Role aliases are synthetic labels only. Do not include tokens, credentials, raw emails/names, exact coordinates, message bodies, banking data or production row IDs in shared evidence. Only synthetic fixture aliases appear in prompts/reports. Resolve actual private fixture locators through an approved private runtime mapping or the owner's already signed-in screen; never transfer them into handoff prompts, shared logs or artifacts. Missing private mapping/access is a named blocker.

### Release record
`{reviewedSha, remoteSha, publishedSha, guardResult, typecheckResult, fullSuiteShards, baselineComparison, offMachineBuild, securityProof, journeyVerdicts, residualRisks, ownerGates}`.
Separate SOURCE_READY, LOCAL_TESTED, LOCAL_RUNTIME_PROVEN, LIVE_DB_PROVEN, PROVIDER_PROVEN, DEPLOYED_BROWSER_PROVEN. A planned check, HTTP 200, DB presence, filtered suite or push is not proof of a customer journey.
