# Spec 038 — shared continuation tasks
Owner master is authoritative; requirements.json and master domain paragraphs specify all detailed scope. Existing historical Spec 036/037 checkboxes are not rewritten.
## Phase 1: Current integration slice
- [x] T001 Recover and preserve original master and index named requirements (FR-01..05); source recovered from Library version 1.
- [x] T002 Merge latest origin/main and Agent01 reviewed source into integration worktree (FR-01), commit ac55863d0; no main release yet.
- [x] T003 Independently test Agent01 registry, MCP transport, guarded auth and existing regression suite; fix stale delayed GET retry (FR-01/SC-02). Evidence: focused 8 suites 57/57, including 7 preview race assertions; not full release.
- [ ] T004 Complete protected review, full TypeScript/guard and non-force main release for independently safe batch (FR-05).
- [ ] T005 Confirm exact Lovable import, deploy and production smoke/authorized MCP checks (SC-03).
## Phase 2: Existing lane packages
- [ ] T006 Agent02 domains 1–4: all product/variant/collection/inventory named capabilities and behavior, canonical transactional services (FR-02).
- [ ] T007 Agent03 domains 5–7: media/theme/pages/navigation/share links including frontend draft and rollback (FR-03).
- [ ] T008 Agent02 domains 8–14: price, promotions, checkout, orders, logistics, digital, CRM and customer scope; native concurrency test before reviewed replay migration (FR-02).
- [ ] T009 Agent04 domains 15–20: imports, Article Brain, analytics, marketing, workflows and operations; reviewed publication event receipts migration (FR-04).
- [ ] T010 Agent01 complete developer and common contracts, actual role-filtered discovery/authorization, per-tool schema/permission tests and OAuth reconnect/revocation; no fake tools (FR-01).
- [ ] T011 Agent05 reconcile individual master behavior obligations, existing 036/037 cross-references, Shopify official operation references and per-tool evidence; no scope deletion (FR-05).
- [ ] T012 Agent05 reviewed migration object reconciliation, isolation/concurrency, recovery and apply/read-back through Lovable (FR-05).
- [ ] T013 Agent05 all master section 13 acceptance and A–H journeys (SC-01..03).

## Phase 3: Evidence-driven convergence follow-up (Round 2)
- [ ] T014 Agent01: extend the authoritative SDK transport and per-handler policies; verify real role-filtered tools/list and anonymous/customer/staff/owner/admin negative cases. Guidance-only filtering is not authorization. Confirm cross-resource OAuth audience, refresh and revocation behavior (FR-01, master sections 4, 7, 8).
- [ ] T015 Agent02: retain the native two-connection PostgreSQL replay/concurrency acceptance evidence for the paired merchant replay migrations, plus inventory adjustment read-back and race tests; do not apply SQL until reviewed (FR-02, SC-02).
- [ ] T016 Agent03: push reviewed theme/media source and provide atomic homepage confirmation and rollback evidence, without exposing draft data or applying SQL (FR-03).
- [ ] T017 Agent04: reconcile product publication event receipts with the canonical event/revision contract, test stale publication/unpublication and republish handling, manual article protection and restart/replay, prove the feature flag path and controlled activation/read-back (FR-04).
- [ ] T018 Agent05: independent native reviewer completion, exclusive full guard slot, protected main push, exact Lovable import/deploy and authenticated live acceptance; do not substitute focused checks for the full release guard (FR-05, SC-03).

## Phase 4: Round 4 convergence and release split
- [x] T019 Merge current Agent01/02/03/04 lane SHAs into integration; regenerate official SDK manifest, D9 table, AST policy evidence and route tree; 200 unique handlers, 17 output schemas, zero orphans. Evidence: integration 5632a1386 plus Round 4 follow-up.
- [x] T020 Run native variant replay, refund, event producer and workflow contention regressions, then actual producer/consumer migration chain in disposable PostgreSQL. Evidence: scripts/test-omnicommerce-integrated-events-native-pg.sh and Round 4 receipt.
- [x] T021 Enforce 760-row structural evidence gate and reject unsupported live claims; seven guard tests pass. No full acceptance inferred.
- [ ] T022 Agent02: generic product RPC confirmation binding, including same-key/different-patch, server-stamp compatibility, native concurrent test; reserved 20261124223400. Complete inventory locations, procurement, promotion and logistics families with explicit requirement IDs.
- [ ] T023 Agent01: review each remaining schema/role contract, resolve genuine OAuth resource/client binding with actual connected clients, reconnect/revoke and verify both aliases; 183 output schemas remain undeclared.
- [ ] T024 Agent03: actual published-product image decode, visual-page/media library frontend and provider storage QA, private paid-file separation, theme/navigation and share rollback.
- [ ] T025 Agent04: causal publication and durable provider/HTTP receipts, article manual-body safety, backfill/republish and controlled workflows; do not enable production flags before release evidence.
- [ ] T026 Agent05: independent verdict and full exact guard for release-A; protected release and deployment, then exact production acceptance; separate integrated full guard and reviewed migration plan. No broad rollout until each gate passes.

## Phase 5: Round 5 convergence
- [x] T027 Preserve original 760 obligations and append R5-01..13 and R5-X1..5; 778 rows and 8 ledger controls; 32ac13daa.
- [x] T028 Integrate latest commerce, media, growth, developer and Round5 diagnostics source; exact 212 tool files/registrations, 29 output schemas, zero orphans; 15fa755e9.
- [x] T029 Independently run native generic product replay 7/7, payment configuration 7/7 and real producer/consumer/CMS fence chain on disposable PostgreSQL. Candidate source only.
- [ ] T030 R5-X1: isolate failed ilwirsports_18 connector, preserve working ilwirsports1212; refresh/expiry/revocation/restart and 24/72h authenticated samples remain open. Automation limit 5/5.
- [ ] T031 Agent02 R5-01/02/04/05/08/10: order classification, free-claim filters, product switches, atomic rewards, stock truth and hierarchy. Agent03 premium reward UI follows real receipt.
- [ ] T032 Agent03 R5-06/11/12/13: backend reward receipt UI, approved authors, artwork inheritance and actual canonical WhatsApp preview; inspect all products and four browser widths.
- [ ] T033 Agent04 R5-03/07/09/X2/X3: paid-only advertising feeds, consent-controlled campaigns, real analytics, skill-driven runtime and public publication receipts.
- [ ] T034 Agent05 R5-X4/X5: complete original scope, approved production migrations, exact full guard, protected main promotion, Lovable deployment, A-H actual acceptance and release identity. Do not treat source mappings as acceptance.

## Phase 6: Owner continuation and evidence-driven convergence (Round 10)

Ownership clarification: T009 includes Agent04's Domains 15–19 and assigned webhook/job/extension items in Domain 20. The immutable master row owners remain authoritative: Agent01 integration diagnostics, Agent03 metadata, Agent04 webhooks/background jobs, Agent05 remaining release/configuration/backup/operational gaps.

- [x] T035 Preserve all 760 master and 18 Round 5 records and append five provenance-linked owner obligations (R10-UI/PERF/ANALYTICS/ARTICLE10/FCM). Replace generic next-task placeholders with per-row existing paths, owners, precise coverage gaps, dependencies and evidence gates. Evidence: 783 rows, 194 existing paths checked, unchanged original stages, 15/15 ledger controls. This is execution planning, not feature completion.
- [x] T036 Agent05: complete protected Release C for shared deployed MCP boolean role guards. Exact main/import 6ccf312f4c266c9e5cbc93baac7f7fc70a70da5f; normal main hook passed; deployment e1d93472-24fa-4cec-b8a7-4ad802609330 matched exact runtime fingerprint on both domains; 29/29 guest smoke, one authenticated admin store_remote_health invocation and 4/4 missing/invalid-token HTTP401 probes. Evidence: r10-release-c-production-receipt.json. Signed-in full journeys, family scopes, Cloudflare diagnostics and real 24/72-hour soak remain separate open obligations.
- [ ] T037 Agent05: integrate and release wishlist settlement validation at 9965f0e4; 30/30 focused and independent source approval exist. Migration 20261124224700 and controlled provider/uncertain-operation live acceptance remain separate dependencies.
- [ ] T038 Agent05/03: corrected minimal Release E8a8fa85455ddde34de979613b6e9658dd9765f4d is independently source-approved and fully validated locally: protected guard/full TypeScript, session/commerce,91/91focused and33/33offline pass. Authored hero settings, bounded public references, UUID normalization, typed public response and SSR/retry retained. Root source integrated at a83b2e3/e6dc440; expected runtime fingerprintfc72d6c0.../2372files. Earlier failed bba/9a receipts preserved. Publication approval, exact deployed identity and real browser acceptance remain open; see r10-release-e-local-validation.json.
- [x] T039 Agent05: complete exact PostgreSQL17.6 native8/8 and observed two-worker contention, independent SQL/envelope review, production rollback dry run, recovery/lock preflight, and ordered application/read-back of visual-page/library/lineage/reference phases223000/223100/223750/224600. Evidence: r10-media-production-receipt.json and catalog; all four original SQL history entries match. Fourteen-source backfill, real media upload acceptance and app/MCP release remain open under T024/T007. Managed/Storage backup was not verified; non-destructive forward recovery is prepared and not executed.
- [ ] T040 Agent01/02: integrate one reviewed order-contract transfer preserving canonical classification/category/payment_mode/offset/status_counts; preserve recovered packages. Keep old publication RPC functional through additive rollout of Agent02 rail/source/media CAS candidate.
- [ ] T041 Agent04/05 (R10-ARTICLE10): deliver source/SQL stage capacities and queue fairness, bind distinct first-publication IDs to successful canonical public receipts, reconcile MYT policy and update existing schedule once after compatible deployment. Observe the full actual day and report quality/capacity/provider shortfalls truthfully.
- [ ] T042 Agent03 (R10-UI/PERF): deliver premium whole-app journeys and measured ten-interaction memory baseline/target/revert retaining-path evidence. Keep route-to-next-frame telemetry separate from actual field LCP/INP/CLS; verify four widths, safe areas and keyboard access.
- [ ] T043 Agent04 (R10-ANALYTICS/FCM): deliver event-time actor/consent isolation and per-currency event/finance reconciliation; independently review atomic registration-version/provider/tracking receipts and approved-recipient journey F before claiming delivery.
- [ ] T044 Agent05: reviewed Domain20 release diagnostics source remains integrated (dcb15929+42472153). Agent01 canonical source at68413d5 now composes the module and registers the real handler once; observed manifest237tools/66outputs with exact D20 policy evidence. Narrow type/registration review excludes the broader ad60 payment/roster/connection/SQL package, and flags D9 output result mislabeled as input (P3). Complete the separately reviewed combined source/manifest integration and full guard, then deployment and actual tool acceptance; audit/configuration/backup authority and recovery remain open.
- [ ] T045 Agent05: after each coherent batch, record exact commit, tests, review, migration, import, deployment, served source and A–H evidence; preserve sports/auth/faith regressions and original ledger stages. Agent01's actual hourly 72-sample connection automation is separate from elapsed 24/72-hour acceptance.
