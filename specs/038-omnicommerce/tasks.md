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
