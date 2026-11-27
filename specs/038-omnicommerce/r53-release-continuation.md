# Spec 038 - R53 continuation (source checkpoint; RELEASE HOLD)

Starts from the verified 42220878d800e9a53cf0f155bce73a74d91d9687 checkpoint. This supplement extends r53-release-scope.md, preserves the canonical task numbering, and does not mark unfinished work accepted. Implementation pin: 9b2299c0d3b832e7e762d63394eae5fd77e03065. Main remains 6b9d4e53d747dba744f0d5a94372b4ee487c28ea.

## Source and contract changes

- 8fd51a62bb296474a0e6397b9824fa79a9d73430: inventory levels, low-stock paging and order operational timeline; exact bounded counts and authorization.
- 42a4abc515bf53794b3774be3f2a1668e5f57202: Store Brain captured merchandise, confirmed refunds and net by currency using the existing V1 atomic authority; not bank payout, profit or unverified retention.
- bb6a8c08b76117849086faf882711a7bd625b9ac: membership receipt-backed currency grouping; V2 authority absent in production so read fails closed; no invented MRR/net.
- b27ac8ea5e5b2f045ad0058352a193924d797807: scoped audit log and executing build/source evidence, redacted existing error tool; no duplicate recent-error alias.
- 9b2299c0d3b832e7e762d63394eae5fd77e03065: integration list/status/validation against existing feed and payment runtime authorities; mapped channel price/availability comparisons and local Google input previews; explicit zero separate-tax policy on authoritative guest quote, suppressing preview-only alert side effects. No provider mutation or legal tax determination.

SDK locked 0.20.0. Actual SDK manifest 186 registrations, 186 unique, 20 output schemas. Manifest SHA256 5af05091bc04977545df01a5b20f6cb162dc2e9770e13c449e7ad644d06dfee5. No manually inflated manifest.

## PR and history disposition

All eight current remote pins verified unchanged; already ancestors of this candidate. No duplicate merge:
- #201 14e622e78094281d9862f9c82c50440f541d2edc (ancestor)
- #202 0ea5159768cd17e016228e1435f4cc048b49f7c5 (ancestor)
- #203 962f785c2613e861e4d48522b0aa881dd73465de (ancestor)
- #204 77b6add76a1d395a6a6522b9a8127965da0a027b (ancestor)
- #205 5dedba2050d06122a0ac1751035938adbe90775e (ancestor)
- #206 ce6150dc2125318d79e6135f573efb8a7d0c99b1 (ancestor)
- #207 344f78b79b3ff27fab091260591fef70bb262538 (ancestor)
- #208 8316ede99986f8440e2ca2c950a5bb72c26b9628 (ancestor)

Incremental source census uses saved R51 and R42 ledgers, not a new whole-repository intake. Scope since 2026-11-22 MYT: 488 local/tracking refs, 424 remote heads/PR refs; 202 recent ref observations. 338 registered worktrees: 317 same-head saved dirty state not rehashed, 11 unavailable paths, 9 clean, 1 dirty review required (candidate cache). Three recent stashes preserved; saved path rows 56/30/7. The saved dirty ledger contains 41468 rows, not 41468 independent changes. Prior b27 census found 17 unavailable objects and 84 ref observations needing review. Exact version triage reclassified at implementation pin:

- Saved 4947 historical rows: {"UNPROVEN_DIFFERENT_VERSION":4031,"EXACT_CANDIDATE":117,"MAIN_VERSION_CHANGED_IN_CANDIDATE":113,"EXACT_MAIN_AND_CANDIDATE":686}.
- Recent 30055 path rows: {"UNPROVEN_DIFFERENT_VERSION":28155,"EXACT_CANDIDATE":1869,"EXACT_MAIN_AND_CANDIDATE":30,"MAIN_VERSION_CHANGED_IN_CANDIDATE":1}.
- SQL ledger 1896 path observations, not distinct deployable migrations. No historical SQL replay or unreviewed mutation.

Unproven rows are not assumed unique, included, or equivalent. The local evidence directory is D:/app/ilwirsports2/_codex_work/.agentic/ilwir/omnicommerce/R53-continuation-census, including receipt-at-9b2299c0.json, historical-at-9b2299c0.jsonl, recent-ref-paths-at-9b2299c0.jsonl, refs-current.jsonl, saved stash/dirty/worktree receipts, sql-paths-current.jsonl and tool-name-dispositions-current.jsonl. Retain those alongside issue #186. No worktree/stash deletion or reset.

## Merchant capability disposition

Largest historical manifest 243 tools; union of names absent from baseline 175 was 74 across available archives, not a target count. Restore real authorized capabilities, not placeholders or duplicates. Current name disposition: {"CAPABILITY_REVIEW_OPEN":28,"SUPERSEDED_BY_EXISTING_NAME":5,"REGISTERED_RECOVERED":41}.

Recovered registrations:
- store_get_audit_log
- store_get_brain_finance
- store_get_integration_status
- store_get_inventory_levels
- store_get_order_timeline
- store_get_release_status
- store_list_integrations
- store_list_low_stock
- store_preview_tax
- store_reconcile_channel_prices
- store_validate_integration

Additional recovered source registrations in draft PR #209 (not deployment evidence):
- store_get_webhook_deliveries
- omni_discover_capabilities
- omni_get_workflow_guide
- omni_get_error_playbook
- get_tool_help
- validate_tool_payload
- get_my_permissions
- get_mcp_health
- learn_ilwir_api
- search_docs_chunks
- fetch_full_docs
- introspect_store_schema
- get_api_version
- get_deprecations
- get_tool_examples
- store_get_brain_insights
- validate_store_schema

Historical thin wrappers inspected at 7e94c695: diagnose_tool_error delegates to the canonical error playbook; list_store_capabilities delegates to discovery with merchant domain; list_tools_by_domain delegates to discovery with selected domain. Use the canonical recovered tools, not duplicate aliases. The historical names are not registered and wire-name compatibility is not claimed.

Existing names retained: store_get_recent_errors is superseded by admin_get_recent_store_errors with improved bounded redaction. store_get_feature_flags is covered by admin_feature_flags action=list with explicit paging, exact-count guard and complete legacy default or explicit error; no legacy alias registration. Existing publication/marketing/other overlaps are not presumed equivalent without evidence.


Recovered visual/media registrations at 998249e5 and 7b2031f69 (source only):
- store_list_pages
- store_get_page
- store_get_visual_page_receipt
- store_visual_page_mutate
- store_list_section_types
- validate_theme
- validate_component_schema
- validate_theme_codeblocks
- store_media_library_list
- store_media_library_jobs
- store_get_media_lineage
- store_get_media_usage
- store_media_reference_backfill

Remaining named capabilities are OPEN; not declared out of scope or silently superseded. Each needs exact capability/authority/contract comparison, source recovery or documented existing replacement and tests. In particular inventory mutations, free rewards, media/page/workflow writes require their actual DB authorities, not stub handlers:
- admin_get_free_product_reward
- admin_resolve_free_product_reward_scope
- admin_set_free_product_reward
- publish_product_with_confirmation
- store_add_order_note
- store_adjust_inventory
- store_get_article_skills
- store_get_free_claim_summary
- store_get_inventory_history
- store_get_product_media_slot_receipt
- store_get_product_media_slots
- store_get_wishlist_alert_health
- store_list_email_campaigns
- store_list_locations
- store_list_workflow_runs
- store_manage_email_campaign
- store_manage_stock_locations
- store_manage_workflow
- store_media_create_derivative
- store_media_import_artwork
- store_media_library_edit
- store_media_library_get
- store_media_upload_create
- store_media_upload_job
- store_preview_social_share
- store_product_media_slot
- store_set_inventory
- validate_workflow

## Explicit deferral and release gates

Retain the previously agreed competition-only Flex League, Team League and Tournament deferral from r53-release-scope.md and issue #186. Shared Store/membership payment rail, replay, actor binding and verified finance remain in scope. No competition-only implementation added.

Staff Health lease 5c51d859-314d-4f8f-b6ea-9320056e9c18 remains RUNNING under Owner-delegated-staff-health-release. Owner authorization to archive/release/transfer has not been received. Available physical memory alone does not convey authority. No qualified alternative runner demonstrated. Full build, tsc, lint, independent/protected review and native PostgreSQL/HitPay sandbox remain open. GitHub Actions/status receipts empty, not pass.

Pending history entries 20261124223400, 20261124223500, 20261124223700 remain absent; 20261124224000 has empty statement history, 20261124224600 has a statement. Member charge V2 table and RPC absent; Store sales V1 present. No SQL has been applied in this continuation. Git sync imports code; migration automation behavior for this project not proven. Direct connector SQL availability is not proof of atomic DDL/history or rollback behavior. Require isolated exact forward rehearsal and approved release order before merge/apply.

Existing Lovable project 30f83fcd-12f5-4c50-9ee3-df47d5332543 only. No main merge, live mutation, deployment/publish, or Dot handoff until exact merged SHA, migration receipts and new served-revision evidence exist.

## Draft release PR #209 continuation

- Single draft PR: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/pull/209 (review/r53-convergence-20261127 -> main). #201-208 already ancestors; no duplicate merges.
- 017c41250942a7f331605cba7bb97ced6223fdf4: recover bounded/redacted HitPay webhook evidence, strict counts and feature flag list paging. Independent review identified default-list compatibility regression; corrected in efdad1ae2b51104e3f339117b5c19f741782c130.
- efdad1ae2b51104e3f339117b5c19f741782c130: recover 14 developer discovery/reference/preflight tools; verified role/host evidence, no claim of provider or deployment verification. Preserve complete default flag list or fail explicitly.
- b0030490eafa37d399ef911e8480854c46b523cd: recover Store Brain operational insights and canonical product schema validation; shared dashboard reader, segregated currency event values, actual variant relation, bounded exact counts and fail-closed finance. Existing V1 capture reconciliation retained, operational events not accounting.
- Actual SDK manifest 203 registrations, 203 unique, 37 typed outputs; SHA256 f5bf1a710bf300610439ec27b72ac15917013c4d2269cae6af9d98034275fd1d. No manifest padding.
- 41 historical capability names remain open; no historical-source or DB-authority completion claim. No repeated census.
- Approval request: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/issues/186#issuecomment-7199965693. Owner/authorized Agent05-root lease transfer or separate qualified runner, isolated staging DB and HitPay sandbox merchant/signed webhook evidence are still required. R34 M01-M28 and R45 exact preimages/ACL/history/recovery remain unexecuted. No live SQL, merge, publish or Dot handoff.


## Continuation from 726139a6 (same draft PR #209)

- 998249e5bd4b64d6e23cda4321b4a474dd9787c3: eight actual visual page/theme tools; public page and collection source routes. Initial focused run 43/43, eight suites.
- 7b2031f692d605948c8661fdc5e9eb729cb11c51: five actual media receipt/list/lineage/usage/reference backfill tools, no upload/video/deletion claim. Also addresses developer independent-review P1/P2 (verified canonical OAuth resource or owner-attested exclusive client before each registered handler, no deferred buyer handoff), visual review feedback (explicit expired-token receipt recovery, verified private caller boundaries, saved/restored document read-back, strict slugs/links). Focused binding tests 39/39; combined media/visual/binding 48/48 in eight suites including PGlite SQL fixture tests. Prior independent reviews completed SOURCE NO-GO, corrected in source; final independent acceptance remains open until re-review.
- Historical migration bodies restored byte-for-byte from 7e94c695, independently matched to production history: 20261124223000 bf2e11e8bed6226ffd53cfff9a6984c8; 20261124223100 9bf88c29436d70e785d2080454aab921; 20261124223750 003a9986f330083715f2326f260c0ec7; 20261124224600 e84960a577191a883ec2e0371a4f65db (MD5). Already applied, DO NOT REPLAY. Embedded test database evidence is not native PostgreSQL/HitPay rehearsal.
- Source manifest: 216 unique registrations, 50 typed output contracts; SHA256 aed3b9b1bd892ca2bd10725d68ff2505207df4e50a9b3453d5403add94aeb2d1. 28 historical capability names still open; 13 recovered from the previous 41, no repeat census.
- Owner decisions on PR #209: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/pull/209#issuecomment-7200492224 (formal Staff Health release/transfer or qualified alternate runner, isolated PostgreSQL and HitPay sandbox); https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/pull/209#issuecomment-7200704821 (verify signed resource/audience or independently attest existing approved OAuth clients exclusive to the canonical resource and provision ILWIR_MCP_EXCLUSIVE_CLIENT_IDS through approved configuration; never paste tokens or guess IDs). Empty allowlist denies broad unbound tokens. Exact signed-in positive and foreign-resource negative release checks required.
- Competition deferral unchanged. No live SQL, main merge, publish or Dot handoff.


## Continuation from 921ad9ac: source recovery and explicit hold

This section supersedes the earlier 28-name open list. Canonical Spec 038 requirements/tasks and existing branch correction dispositions remain the scope; this is not closure of all 795 obligations. No repeated PR merges or fresh historical census. PR #209 remains the single release candidate, with competition-only Flex League, Team League and Tournament work deferred; shared Store and membership dependencies remain in scope.

### Included source and proven replacement

- 9352d3a4fb196904d60cedb5bc275191af710b9f: recover five historical authorities from 72361059872ddd5a068e0691efc29fe273002f76: store_adjust_inventory, store_get_inventory_history, store_get_free_claim_summary, store_list_locations, store_manage_stock_locations. Global variant stock reservation floors and actor-owned atomic receipts; directory metadata is not per-location quantity/procurement. Existing product metadata changes do not write stock on an existing variant. Other historical stock writers still require convergence review. Merchant UI integrated; free-claim reporting is aggregate, not member-charge reconciliation.
- store_set_inventory is SUPERSEDED_BY_EXISTING_NAME by store_adjust_inventory: shared counted-stock preview/confirm/receipt authority; do not claim compatibility of historical tokens or register a redundant alias.
- 59f3ceaae63504236c0da5cf76804c675560dbab: recover store_add_order_note with append-only shared merchant authority, operation ID, private/customer visibility, audit, exact retry and UI. No delivery/notification claim.
- df78f1f5248a3a0398096c24451286041af10649: six recovered media handlers from 7e94c695: store_media_library_get, store_media_library_edit, store_media_upload_create, store_media_upload_job, store_media_create_derivative, store_media_import_artwork. Integrated merchant media route, private actor-bound staging, scoped signed uploads, full MIME/byte/digest validation, bounded raster/video/GIF processing, verified public object, immutable lineage, metadata version CAS. Existing private-paid content and physical deletion excluded from this public artwork flow. MediaBunny 1.66.2 and its pinned type dependencies restored from verified archive integrity; lockfiles reconciled, not a full frozen-install/build receipt. Retained previous stricter catalog authority and all four installed visual/media migration bodies unchanged.
- Independent review on 59f3ceaae identified P2 inventory known-refusal versus unresolved response, expired stock-location recovery, and UI labels. df78f1f52 corrects these; independent re-review confirmed the known rollback/unknown outcome distinction and read-only exact expired-token recovery, but found P1 invalid JSX and P1 thrown public upload retry failure.
- 4b867de11a515c8f94e8d6c129bc6504db7d76ad corrects both P1 findings. Duplicate/ambiguous upload outcomes require exact public size, MIME and SHA-256 read-back before receipt; no overwrite and no receipt on mismatched bytes. Inventory TSX parser passed, media authority suite 8/8 including three new regressions. Independent read-only Codex re-review exited 0 with both defects fixed and no concrete P0-P2 in the changed lines. This is diff-scoped source acceptance, NOT a full independent release review.
- Source manifest: 228 actual unique MCP registrations; 62 typed output contracts; SHA256 17ea5436cfe08d68e5f7531f8aa1a17ab5dba44829a6670edbfe86591cf5672d. Twelve recovered registrations plus one proven replacement out of 28 open historical names. Existing 74-name disposition ledger: 53 REGISTERED_RECOVERED, 6 SUPERSEDED_BY_EXISTING_NAME, 15 CAPABILITY_REVIEW_OPEN. No tool-count target or live registration claim.

### Still open: 15 historical names

- admin_get_free_product_reward
- admin_resolve_free_product_reward_scope
- admin_set_free_product_reward
- publish_product_with_confirmation
- store_get_article_skills
- store_get_product_media_slot_receipt
- store_get_product_media_slots
- store_get_wishlist_alert_health
- store_list_email_campaigns
- store_list_workflow_runs
- store_manage_email_campaign
- store_manage_workflow
- store_preview_social_share
- store_product_media_slot
- validate_workflow

These require genuine domain authority/UI/contract comparison, not aliases or stubs. Remaining unique in-scope branch/PR/saved-patch reconciliation and canonical obligation coverage are incomplete; not all remaining implementation is blocked on owner access.

### Source test evidence and migration status

- 168 focused inventory/location/free-claim tests across seven suites; order notes 16 across four suites; combined disposable PGlite fixtures passed. After media and P2 changes, 213 focused tests across 14 suites plus five media service tests passed. Combined exact df78f1f52 explicit 74 suites, 858/858, exit 0 (bus R53-pr209-df78f1f52-focused.log). That run did not catch invalid inventory TSX: no full build or typecheck claim. An initial suite-list parser selected zero paths, so the mistakenly unfiltered invocation was stopped (only its verified own Node process); corrected list verified 74 unique explicit paths. Follow-up fixes checked with direct TSX parsing, eight media authority tests and independent narrow review (bus R53-media-retry-review-fix.log and R53-review-4b867de11.log).
- Final code SHA 4b867de11a515c8f94e8d6c129bc6504db7d76ad: explicit 74-suite focused rerun completed 861/861 tests, 74/74 suites, exit 0 (bus R53-pr209-4b867de11-focused.log). Full build/typecheck/lint/protected checks and native rehearsal are separate open gates. Subsequent checkpoint commit is ledger-only.
- Pending SQL candidates, not production approvals: 20261124182000_omnicommerce_inventory_adjustment_v1.sql; 20261124223800_omnicommerce_free_claim_report.sql; 20261127100000_omnicommerce_stock_location_directory.sql (includes read-only receipt recovery); 20261127100100_omnicommerce_order_note_authority.sql. Candidate versions checked for conflicts with known history/archive evidence; dependency order and recovery still need native rehearsal. No pending migration applied.
- Preserve previous membership V2 and finance gaps and R34/R45 migration, preimage, ACL, history, recovery rehearsal gates. Never replay installed migration versions 20261124223000, 20261124223100, 20261124223750, 20261124224600 (exact recorded hashes above).
- Lovable Git sync imports code; project-specific automatic SQL behavior and transactional migration-history/recovery capability of direct connector not demonstrated. Do not merge until the approved exact pending SQL order, isolation, history and recovery are demonstrated and automatic SQL execution is controlled/proven. Raw SQL success is not migration-history proof. No production trial DDL or payment charges.

### Exact owner/runner prerequisites and release hold

Staff Health lease 5c51d859-314d-4f8f-b6ea-9320056e9c18 remains RUNNING in coordinator; terminal receipt was FAILED (commanded child runs exit 0 but foreign Node prevented acceptance). Two current coordinator census attempts refused handover: unrelated Chrome/Node or reused process identities and physical/virtual reserve below required 14/16 GiB. Owner's release authorization does not satisfy these safety conditions. No foreign job killed, no lease edited; Agent05/root must complete formal safe terminal archival/transfer after identifying processes and meeting reserves, or provide a qualified independently authorized runner. No full build/tsc/lint/protected-check pass established. Exact isolated PostgreSQL with required schema, disposable payment fixtures and HitPay sandbox merchant/signed webhook access via approved injection remain needed; existing production/draft project is not the isolated environment. Reconnect/refresh requires verified issuer-signed canonical MCP audience/resource or independently attested exclusive client IDs provisioned via ILWIR_MCP_EXCLUSIVE_CLIENT_IDS and positive/foreign-resource/refresh checks. Do not expose credentials or guess clients.

Existing project 30f83fcd-12f5-4c50-9ee3-df47d5332543 was read-only verified ready and published, latest imported commit still 6b9d4e53d747dba744f0d5a94372b4ee487c28ea (main). No new merge, migration apply, deployment or publish, and no new served revision or live MCP count. No Lovable AI/new project or Dot handoff. Release remains NO-GO until implementation, full exact-final-SHA checks, independent release review, authorized native rehearsal, migration order and publication verification pass.
