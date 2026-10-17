# PIP 10 — Admin
Pairs with prds-v2/10-admin.md · Version 2.0 · 2026-10-17
Execution-grade handoff, not authorization for this analyst to edit src/migrations/git, grant roles, inspect private accounts or Publish.
Source root: D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. Summary
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Freeze inventory, role and source/timestamp contracts | ADM-FR-01–14 | 021 planning/verification | Current source/catalog/QA evidence separated | ADM-G1/G2/G3/G4 |
| P1 | Canonical SQL/TS/UI authority and recipient parity | ADM-FR-01/02/03 | 021 | Admin/super_admin equivalence, scoped denial, recipient once | ADM-G1/G2/G3/G5 |
| P2 | Exact aggregates and pageable rows | ADM-FR-04/05/10 | 021 | Independent DB truth agrees beyond former caps | ADM-G5/G6 |
| P3 | Honest KPI states and trust accessibility | ADM-FR-06/14 | 021 | No blank/false-zero after auth lapse/error, neutral business timezone | Shared locale owner |
| P4 | Complete admin journey with global cursor | ADM-FR-07/08/09/12 | 021 | All required sources, deterministic exhaustive traversal and safe read audit | ADM-G3/G4/G5 |
| P5 | Owner publish and cross-area acceptance | All admitted FRs | 021 | Exact-SHA source/SQL/browser/audit proof independently stated | ADM-G8 |
| P6 | Broader operating UX/guide audit | ADM-FR-11/13 | next: proposed 025-admin-operations-quality | Each route purpose/action/guide actual or honestly blocked | ADM-G7/G8 |
- No new map visualization/routing/location-service design or production-data deletion is included; existing geographic tab only receives shared role/count/state verification.

## 1. Preconditions & assumptions
- Read R1 §10, contradiction C6 and repeat R1/R2; current source already has partial operational merge and a working deduplicating notifyAdmins helper.
- Keep canonical staff-guard.server.ts authority; avoid another admin-role implementation alongside existing server seam.
- Owner returns live has_role body/signature/security/search_path/grants and grouped role counts for OL L065/L067; source migration text is not runtime proof.
- OL L066 anon EXECUTE decision stays separate; inheritance patch must not silently revoke/grant permissions.
- Confirm admin_audit_log and store_audit_log ownership, trigger/RPC writers and retention before adding access/changed-mutation events.
- Confirm all relevant account classification semantics; orphans must not be deleted or relabeled Test/Internal.
- Confirm current API max-rows setting so cap-negative fixtures actually exceed both explicit and default limits.
- Read each affected server/route before changing it; source declared route and nav presence do not prove a real action works.
- Need approved admin-only, super_admin-only and scoped-role identities; QA_ADMIN labels do not establish exact current roles.
- QA_FREE/QA_FREE2/QA_FREE3 and QA_PLUS are denied-side fixtures, not candidates for unapproved elevation.
- Pro-specific cross-area scenarios remain BLOCKED until owner provides actual identity; admin tier is not a substitute.
- No credential/env-file content in code, reports, screenshots or tools; owner provides authorized signed-in session where needed.
- Journey source timestamps and immutable event keys must be verified, especially current status rows with no actual leave/onboarding timestamp.
- Existing getPlayerActivity allows several staff roles; new full private journey is admin-only and must not accidentally broaden that endpoint's output.
- Proposed test/RPC/new file paths below are future handoff artifacts; this task creates none of them.

## 2. Phases
### Phase P0 — Inventory and contracts
- Goal: reconcile source and owner gates before implementation; ADM-FR-01–14; 021 verification.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 10-00 | Inventory literal checks and actual admin routes | src/lib/staff-guard.server.ts; src/lib/use-is-admin.ts; src/lib/admin-operations-registry.ts; src/routes/admin.tsx | Enumerate capability checks and registered route scope; separate shell staff visibility from admin endpoint policy | src/test/admin-authority-inventory-021.test.ts; `npx vitest run src/test/admin-authority-inventory-021.test.ts` | search-first; security-review |
| 10-01 | Inventory aggregates, list caps and real source timestamps | src/lib/admin.functions.ts; src/lib/admin-truth.functions.ts; src/lib/admin-user-engagement.functions.ts; src/lib/admin-player-command.functions.ts | Record current caps/default-limit exposure, timestamp provenance and missing history without invented absence | src/test/admin-data-contract-inventory-021.test.ts; `npx vitest run src/test/admin-data-contract-inventory-021.test.ts` | postgres-patterns; testing-evidence-collector |
- Data/migration notes: read-only catalog evidence through approved owner procedure; no production SQL mutation.
- Register every affected existing route against canonical registry; Store/membership screen specifics remain PRD 08/09, not duplicated new UI projects.
- Exit: owner-reviewed role/capability matrix, aggregate definitions, journey source/key/time matrix and approved QA actors.
- Exit: source evidence corrections acknowledged: partial merged activity exists, canonical notifyAdmins already dedupes both admin roles.
- Rollback: none; no domain mutation.
- Risk: broad “70 checks broken” estimate drives unnecessary edits; use measured actual call-site inventory and per-path classification.

### Phase P1 — Authority and recipient parity
- Goal: super_admin inherits admin everywhere without scoped escalation; ADM-FR-01/02/03; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 10-02 | Propose minimal has_role admin inheritance | supabase/migrations/<owner-assigned-timestamp>_admin_inheritance_021.sql (proposed); src/lib/staff-guard.server.ts | Preserve signature/security/search_path/grants; broaden only requested admin role; owner applies after catalog precheck | src/test/admin-sql-inheritance-021.test.ts; `npx vitest run src/test/admin-sql-inheritance-021.test.ts` | postgres-patterns; database-migrations |
| 10-03 | Unify server and UI admin capability checks | src/lib/admin-truth.functions.ts; src/lib/admin-user-engagement.functions.ts; src/lib/admin-player-command.functions.ts; src/lib/use-is-admin.ts | Delegate admin-only decisions to canonical meaning; preserve explicit scoped unions and unknown/error role state | src/test/admin-authority-parity-021.test.ts; `npx vitest run src/test/admin-authority-parity-021.test.ts` | security-review; react-testing |
| 10-04 | Repair remaining admin recipient lookups | src/lib/notify-admins.server.ts; src/lib/admin.functions.ts | Preserve canonical helper; replace literal admin-only fan-outs with deduped admin/super_admin recipient seam | src/test/admin-recipient-parity-021.test.ts; `npx vitest run src/test/admin-recipient-parity-021.test.ts` | security-review; testing-api-tester |
- Data notes: migration forward-only/idempotent, lock_timeout ≤8s; owner applies; schema/security/grant before-after equality evidence required.
- Keep OL L066 grant-policy decision out of this patch; no anonymous privilege expansion by convenience.
- Test admin-only and super_admin-only true, both-role once, store_manager/moderator/tournament_manager false for admin capability.
- Test requested non-admin roles retain exact existing behavior; do not accidentally make admin inherit every scoped role or the reverse unless existing policy states it.
- UI failed role read is indeterminate/unavailable, not confident nonstaff; endpoints deny safely without exposing rows.
- Notification test verifies logical recipient dedupe and stable event dedupe, not a claim that queue acceptance reached a device/inbox.
- Exit: 100% inventoried admin-only paths show role parity and denied-side current server proof; scoped domain endpoints retain old permissions.
- Rollback: owner-reviewed forward function correction/source rollback; never solve role failure by adding admin role to every staff account.
- Risk: changing shared has_role semantics impacts RLS silently; exercise policies and RPCs with real Postgres role context, not only mocked booleans.

### Phase P2 — Exact totals, complete lists and classification
- Goal: remove sampled business totals and unreachable rows; ADM-FR-04/05/10; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 10-05 | Replace capped KPI reductions with server aggregates | src/lib/admin.functions.ts; src/lib/admin-truth.functions.ts; src/lib/admin-user-engagement.functions.ts; src/lib/mcp/tools/admin-store-overview.ts | Reuse correct head counts, add indexed SUM/COUNT grouping for wrong reductions; return explicit source/status/scope | src/test/admin-exact-aggregates-021.test.ts; `npx vitest run src/test/admin-exact-aggregates-021.test.ts` | postgres-patterns; engineering-database-optimizer |
| 10-06 | Add stable paging and exact filter totals | src/lib/admin.functions.ts; src/routes/admin.orders.tsx; src/routes/admin.analytics.tsx; src/routes/admin.installs.tsx; src/routes/admin.audit-log.tsx; src/routes/admin.errors.tsx; src/routes/admin.xp-audit.tsx | Typed page/cursor contract; stable tiebreaker; Showing X–Y of Z; every remaining capped list from inventory follows same semantics | src/test/admin-list-pagination-021.test.ts; `npx vitest run src/test/admin-list-pagination-021.test.ts` | api-design; react-testing |
| 10-07 | Preserve real-player account cohort rules | src/lib/admin-truth.functions.ts; src/lib/admin-player-command.functions.ts; src/lib/admin-users.functions.ts | Server eligibility excludes internal/test/orphans as specified, no delete/relabel; classification updates reversible and audited | src/test/admin-account-eligibility-021.test.ts; `npx vitest run src/test/admin-account-eligibility-021.test.ts` | security-review; postgres-patterns |
- Additional affected membership/store lists are inventoried via PRD 08/09; exact-count behavior is not limited to the six named routes.
- Data notes: use DB aggregates/indexes, not fetching all records into Worker memory; forward-only/idempotent owner-applied migrations if required, lock_timeout ≤8s.
- Revenue definition separates sandbox/free/unknown/live and actual financial states; do not invent a revised refund accounting policy.
- List count and rows share authorized filter/timezone/snapshot contract; if count fails, error/unknown rather than page length as total.
- Tests exceed 200, 1000, 2000, 5000 and configured default API cap where relevant; synthetic fixture counts are not production baselines.
- Stable pagination tests include identical timestamps, changed filters, last page and totals beyond first page; all eligible IDs reached exactly once within contract.
- Classification tests distinguish missing auth user from Test/Internal label; includeInternalTest toggle is explicit and does not erase orphan rule.
- Exit: independent DB aggregates match all admitted KPIs; every inventoried row list supports reachable continuation and exact count or explicit blocked state.
- Rollback: preserve truthful unavailable/partial fallback rather than restoring wrong sample totals; no deleting records to bring dataset under cap.
- Risk: REST default limit persists in enrichment queries; aggregate eligibility/joins on server, not a capped client-side ID set.

### Phase P3 — Dashboard state and accessibility truth
- Goal: explicit lapsed/error/empty/loaded/offline KPIs and neutral business labels; ADM-FR-06/14; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 10-08 | Render typed KPI state result | src/routes/admin.index.tsx; src/lib/auth-fallback-log.ts; src/lib/admin.functions.ts | Distinguish auth lapse/error/empty/loaded per response/card; no empty cards[] success after null fallback | src/test/admin-kpi-states-021.test.tsx; `npx vitest run src/test/admin-kpi-states-021.test.tsx` | react-patterns; better-accessibility |
| 10-09 | Preserve neutral timezone and locale-safe controls | src/components/admin/StoreTodayStrip.tsx; src/routes/admin.users.tsx; src/lib/i18n.tsx | Use “MYT”/actual configured business timezone rather than user-city claim; consume shared locale fix and accessible paging/focus | src/test/admin-trust-labels-021.test.tsx; `npx vitest run src/test/admin-trust-labels-021.test.tsx` | engineering-i18n-engineer; testing-accessibility-auditor |
- Data notes: none; UI state fix must not widen profile grants or catch database failures into empty arrays.
- Keep admin shell ssr:false unless a separate proven design authorizes change; public request-scoped locale work remains separate.
- At 375px tables scroll inside containers, page does not overflow; buttons ≥44px and accessible names match visible labels in seven locales.
- Offline shows stale timestamp and read-only controls; never queues sanctions/role changes/refunds/campaign sends.
- Exit: token invalidation shows Session expired with sign-in action; actual empty differs from SQL/network failure; no fake zero.
- Rollback: reviewed UI rollback retaining error distinction; do not use global zero/default fallbacks as expedient recovery.
- Risk: partial KPI response gets global green state; retain per-card source health and safe unknown values.

### Phase P4 — Complete source-aware global journey
- Goal: admin-only chronological retained history without silent caps; ADM-FR-07/08/09/12; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 10-10 | Define safe normalized event adapters | src/lib/admin-player-command.functions.ts; src/lib/admin-user-activity.functions.ts; src/integrations/supabase/types.ts | Reuse partial activity sources but add orders/memberships/onboarding/analytics; stable IDs/kinds and true timestamp/snapshot labels | src/test/admin-journey-provenance-021.test.ts; `npx vitest run src/test/admin-journey-provenance-021.test.ts` | api-design; security-review |
| 10-11 | Implement uncapped global keyset read | src/lib/admin-user-journey.functions.ts (proposed); src/lib/admin-player-command.functions.ts | Authorized UNION ALL read model or correct k-way merge; normalized tuple filter before global limit; opaque scoped versioned cursor | src/test/admin-journey-global-cursor-021.test.ts; `npx vitest run src/test/admin-journey-global-cursor-021.test.ts` | postgres-patterns; engineering-database-optimizer |
| 10-12 | Add durable read access/denial audit | src/lib/admin-user-journey.functions.ts (proposed); src/lib/admin-truth.functions.ts | Admin-only before elevation, minimal access audit; denied attempt distinct, no raw contact/body/props payload | src/test/admin-journey-access-audit-021.test.ts; `npx vitest run src/test/admin-journey-access-audit-021.test.ts` | security-review; database-migrations |
| 10-13 | Mount Journey in existing user sheet/registry | src/routes/admin.users.tsx; src/components/admin/PlayerCommandSheetTabs.tsx; src/lib/admin-operations-registry.ts | Existing sheet new reachable tab/state contract; source badges, owning links, Older action and URL target/scope validation | src/test/admin-journey-sheet-021.test.tsx; `npx vitest run src/test/admin-journey-sheet-021.test.tsx` | react-patterns; accessibility |
- Global order contract: occurred_at DESC, source_rank ASC, source_pk ASC, kind ASC with versioned source registry and stable collation.
- Every event identity includes source+row+kind, so joined/attended events on one row do not collide; timestamp alone is never cursor.
- Cursor binds target, filters, ordering/schema version, traversal as_of/recording watermark and last tuple; reauthorize current actor every page.
- No fixed per-source lifetime cap, no fetching latest N once, no global slice after capped sources, no cursor that advances over unreturned ties.
- A bounded page_size+1 response is valid when all normalized streams participate and every older eligible event can be reached.
- Stable immutable recorded-event watermark excludes new/late-backdated ingestion until Refresh; as_of alone does not freeze mutable records.
- For mutable source order keys, choose immutable event history or detect source-version change and invalidate/restart; do not claim stable snapshot merely from time filter.
- Leave/current-status rows without actual transition timestamp remain labeled snapshots; don't stamp leave at joined_at or onboarding at updated_at.
- Future hosted session start is “Scheduled hosting”, not a past user action; raw analytics events remain telemetry, not payment/attendance proof.
- Source errors name failed stream and retain same cursor for retry; no false exhaustion or silently skipping source events.
- Data notes: prefer minimal indexed projection/RPC; any new function/migration forward-only/idempotent, lock_timeout ≤8s, owner application.
- Preserve has_role signature/search_path/grants per P1; new SECURITY DEFINER design separately reviewed for minimal grants and pinned schema references.
- Audit of sensitive read is an access record, not a mutation-success audit; request retries follow explicit read-audit dedupe policy and never fabricate changed domain state.
- Actual changed staff mutations still require one durable success event; no-op/retry does not add one, per PRD 08 shared authority.
- Test fixture: >2000 events in one source, equal times across all sources, multiple event kinds per row, zero-source, deleted target and sparse history.
- Oracle: concatenation of all cursor pages must equal independently fully normalized/sorted retained fixture with no duplicates or omissions.
- Tests include tampered cursor, filter/target mismatch, role revoked after page one, source failure page two, late insertion, mutable-key invalidation and deleted related record.
- Exit: all required source families included or explicit unavailable provenance gate; no fabricated event history; oldest retained eligible event reachable.
- Exit: QA_ADMIN and approved super_admin see journey; QA_FREE/QA_PLUS/scoped-only staff deny; contact/body/token fields absent from network/UI/audit.
- Rollback: disable new full journey endpoint/tab while preserving existing safe partial activity and durable access logs; never expose partial view as complete.
- Risk: inherited broader staff Activity permissions leak new private sources; full journey authorization must remain admin-only, not STAFF_ALL.

### Phase P5 — Owner publication and current runtime acceptance
- Goal: independent current source/SQL/browser proof; all admitted 021 FRs.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 10-14 | Consolidate serial contract gate | src/test/admin-authority-parity-021.test.ts; src/test/admin-exact-aggregates-021.test.ts; src/test/admin-journey-global-cursor-021.test.ts | Run exact files serially and capture fail/skip/block; owner applies reviewed SQL and Publishes candidate | src/test/admin-release-contract-021.test.ts; `npx vitest run src/test/admin-release-contract-021.test.ts` | verification-loop; testing-reality-checker |
- Read deployed build identity and perform nonsense-path control; C12 unknown stamp is a blocker to claiming exact-SHA result unless corroborated release identity is recorded.
- QA_ADMIN/QA_ADMIN2 independently inspect exact totals and journey source links; owner-approved super_admin-only/scoped roles prove boundaries.
- Live KPI token lapse test, paged last-row fixture, all-source last-five task and full cursor continuation run under approved sessions only.
- Notification fan-out test records recipient set and enqueue result; inbox/device delivery remain separate owner/external proof, not inferred.
- Exit: every ledger row mapped to current VERIFIED/FIXED LOCALLY/UNVERIFIED/BLOCKED/NOT DONE with evidence and next owner.
- Rollback: owner-approved last good candidate/forward SQL correction; preserve audit/history and do not grant broad roles to mask issues.
- Risk: local green source tests substitute for live RLS; require actual SQL role/function catalog and denied-side runtime.

### Phase P6 — Future guide/navigation and operational audit
- Goal: complete broad per-tab usability without expanding 021; ADM-FR-11/13; next proposed 025-admin-operations-quality.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 10-15 | Verify contextual resolver/filter and seven guide clauses | src/lib/admin-operations-registry.ts; src/routes/admin.users.tsx; src/components/admin/AdminSurfaceGuide.tsx | Exact contextual route wins, safe fallback, URL round-trip and domain-specific provenance/action/audit/empty/warning/next | src/test/admin-guide-context-contract.test.ts; `npx vitest run src/test/admin-guide-context-contract.test.ts` | react-testing; better-writing |
| 10-16 | Audit real tabs and dead controls | src/routes/admin.tsx; src/lib/admin-operations-registry.ts | Per registered route, inspect source/real action; repair or honestly remove nonworking controls under own scope | src/test/admin-operational-tab-audit.test.ts; `npx vitest run src/test/admin-operational-tab-audit.test.ts` | dashboard-builder; browser-qa |
- 10-15 test: src/test/admin-guide-context-contract.test.ts; command `npx vitest run src/test/admin-guide-context-contract.test.ts`; recommended skills react-testing and better-writing.
- Data notes: no production deletes, mass campaigns, role changes or new maps; any sensitive workflow gets separate policy/approval and source review.
- Existing geographic-dashboard R1 acceptance is owner-defined next; no map generation, visualization, routing or location-service integration is designed here.
- Exit: every audited tab's guide is specific and actual data/action works or remains explicitly blocked; no generic filler/source-only DONE.
- Rollback: maintain reachable safe previous workflow and honest unavailable status; do not replace broken controls with fake success.
- Risk: a visual polish task mutates policy/permissions; limit work to admitted semantics and owner-reviewed domain requirements.

## 3. Dependency graph
- P0 → P1 → P2/P4; P1 authority is prerequisite for privileged aggregate/journey live data.
- P2 exact data → P3 dashboard success/empty definitions; P3 can develop state UI against typed contract in parallel after contract agreement.
- P4 source timestamp/key contract requires ADM-G4 before complete-journey claim; missing history is not solved with fabricated timestamps.
- P1/P2/P3/P4 → P5 owner release evidence.
- PRD 08 durable mutation authority and PRD 07 order write/history → P4 financial semantics/changed audit; no new provider policy.
- PRD 09 membership event/optional recurring contract → P4 membership events; NULL plan IDs alone do not create an admin blocker.
- P6 independent future usability scope; geometric rendering/location service changes require separate compliance/acceptance before work.

## 4. Verification plan
- Unit: canonical role predicate, unknown-state UI, exact input schemas, source labels, cursor encoding/tie predicates and safe links.
- SQL contract: actual has_role function/security/search_path/grants before/after; admin/super_admin/scoped/nonstaff role matrix with actual RLS behavior.
- Aggregate contract: >former-cap/default-limit fixture, independent SUM/COUNT/grouping oracle, classification/payment-mode/timezone boundaries.
- Journey contract: exhaustive global normalized-sort oracle; >2000 per-source history, equal timestamps, row multi-kinds and sparse streams.
- Mutation/audit fault injection: audit failure, no-op/retry, response lost after commit; one durable changed-action success, no duplicate success logs.
- Read audit/security: successful access attributable; denied current actor sees no events; no phone/email/DOB/address/private chat/provider raw payload/tokens.
- Browser: every PRD inventory route has honest six-state contract at 375px/desktop, seven locales/RTL, AA themes, keyboard/focus and reduced motion.
- Phase D: QA_ADMIN/QA_ADMIN2 actual current roles; QA_FREE/QA_FREE2/QA_FREE3/QA_PLUS denied-side; actual owner-approved super_admin/scoped-only fixtures needed.
- Pro remains BLOCKED; no account elevation or fabricated fixture to mark pass.
- Full journey source/published/DB/browser/access audit are separate claims; provider and notification outcomes not inferred from read-only admin telemetry.
- `node_modules/.bin/tsc --noEmit`; never `npm run typecheck`/`npm run build` due version.json lifecycle mutation; never local `vite build`.
- Tests serial, one file at a time; skipped real-Postgres suite is SKIPPED, not PASS.
- Future coding stages explicit reviewed paths only; never src/routeTree.gen.ts or public/version.json; no git changes in this analyst task.
- Migrations forward-only/idempotent, lock_timeout ≤8s, owner applies; Publish owner-only and separate from git push.

## 5. Owner gates & decisions needed before each phase
- ADM-G1 before P1: live has_role definition/catalog and role counts; C6 cannot be solved with source assumptions.
- ADM-G2 before any grant policy change: decide anon EXECUTE independently; retain current privileges in inheritance patch.
- ADM-G3 before live role/journey tests: approved actual admin/super_admin/scoped/nonstaff sessions and permitted target fixture IDs.
- ADM-G4 before complete chronology claim: timestamp/snapshot/history completeness and immutable traversal semantics per source.
- ADM-G5 before applying aggregate/journey/audit schema: reviewed query budget/index plan and forward migration owner execution.
- ADM-G6 before metric semantics change: real-player/revenue cohorts where genuinely unresolved; never delete/relabel orphans.
- ADM-G7 before future geography work: concrete acceptance and applicable compliance review, not a vague repeat DONE.
- ADM-G8 before P5/P6: exact candidate owner Publish and per-action sensitive approvals; no blanket grants, key swaps or production cleanup.

## 6. Effort & sequencing
- 10-00 M and 10-01 M: measured route/check/cap/source inventory before edits.
- 10-02 M, 10-03 L, 10-04 M: database parity, broad literal-call-site replacement and recipient regression coverage.
- 10-05 L, 10-06 L, 10-07 M: indexed exact aggregates, complete paging and cohort semantics.
- 10-08 M and 10-09 M: typed KPI state/locale/accessibility trust fixes.
- 10-10 L, 10-11 L, 10-12 M, 10-13 M: honest source adapters, global cursor, durable access audit and reachable sheet.
- 10-14 L: independent source/DB/browser/actor acceptance, no source-only closure.
- 10-15 M and 10-16 L: future domain-specific guides and real-tab audit, not part of blanket 021 delivery claim.
- S/M/L are relative complexity; no delivery-time forecast or fabricated operator baseline.
- Future guide audit RICE: Reach UNVERIFIED, Impact proposed 2/3, Confidence 0.8 from repeat R2, Effort L; score deferred until usage measured.
- Future geographic-dashboard acceptance RICE: Reach UNVERIFIED, Impact proposed 1/3, Confidence 0.4 until owner acceptance exists, Effort unknown; no visualization work authorized.
- Future support workflow RICE: Reach UNVERIFIED, Impact proposed 2/3, Confidence 0.6 from fragmented records, Effort L; evaluate after complete journey proof.
- Final report DID / EVIDENCE / NOT DONE / NEXT includes C5/C6/C12/C14/C18, R1/R2/R6/R11/R13 and every unresolved owner/external gate.
