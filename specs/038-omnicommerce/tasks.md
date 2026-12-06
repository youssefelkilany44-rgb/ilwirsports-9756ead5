# Spec 038 — shared continuation tasks
Owner master is authoritative; requirements.json and master domain paragraphs specify all detailed scope. Existing historical Spec 036/037 checkboxes are not rewritten.
## Phase 1: Current integration slice
- [x] T001 Recover and preserve original master and index named requirements (FR-01..05); source recovered from Library version 1.
- [x] T002 Merge latest origin/main and Agent01 reviewed source into integration worktree (FR-01), commit ac55863d0; no main release yet.
- [x] T003 Independently test Agent01 registry, MCP transport, guarded auth and existing regression suite; fix stale delayed GET retry (FR-01/SC-02). Evidence: focused 8 suites 57/57, including 7 preview race assertions; not full release.
- [x] T004 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> Complete protected review, full TypeScript/guard and non-force main release for independently safe batch (FR-05).
- [x] T005 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> Confirm exact Lovable import, deploy and production smoke/authorized MCP checks (SC-03).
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
- [x] T018 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> Agent05: independent native reviewer completion, exclusive full guard slot, protected main push, exact Lovable import/deploy and authenticated live acceptance; do not substitute focused checks for the full release guard (FR-05, SC-03).

## Phase 4: Round 4 convergence and release split
- [x] T019 Merge current Agent01/02/03/04 lane SHAs into integration; regenerate official SDK manifest, D9 table, AST policy evidence and route tree; 200 unique handlers, 17 output schemas, zero orphans. Evidence: integration 5632a1386 plus Round 4 follow-up.
- [x] T020 Run native variant replay, refund, event producer and workflow contention regressions, then actual producer/consumer migration chain in disposable PostgreSQL. Evidence: scripts/test-omnicommerce-integrated-events-native-pg.sh and Round 4 receipt.
- [x] T021 Enforce 760-row structural evidence gate and reject unsupported live claims; seven guard tests pass. No full acceptance inferred.
- [ ] T022 Agent02: generic product RPC confirmation binding, including same-key/different-patch, server-stamp compatibility, native concurrent test; reserved 20261124223400. Complete inventory locations, procurement, promotion and logistics families with explicit requirement IDs.
- [ ] T023 Agent01: review each remaining schema/role contract, resolve genuine OAuth resource/client binding with actual connected clients, reconnect/revoke and verify both aliases; 183 output schemas remain undeclared.
- [ ] T024 Agent03: actual published-product image decode, visual-page/media library frontend and provider storage QA, private paid-file separation, theme/navigation and share rollback.
- [ ] T025 Agent04: causal publication and durable provider/HTTP receipts, article manual-body safety, backfill/republish and controlled workflows; do not enable production flags before release evidence.
- [x] T026 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> Agent05: independent verdict and full exact guard for release-A; protected release and deployment, then exact production acceptance; separate integrated full guard and reviewed migration plan. No broad rollout until each gate passes.

## Phase 5: Round 5 convergence
- [x] T027 Preserve original 760 obligations and append R5-01..13 and R5-X1..5; 778 rows and 8 ledger controls; 32ac13daa.
- [x] T028 Integrate latest commerce, media, growth, developer and Round5 diagnostics source; exact 212 tool files/registrations, 29 output schemas, zero orphans; 15fa755e9.
- [x] T029 Independently run native generic product replay 7/7, payment configuration 7/7 and real producer/consumer/CMS fence chain on disposable PostgreSQL. Candidate source only.
- [ ] T030 R5-X1: isolate failed ilwirsports_18 connector, preserve working ilwirsports1212; refresh/expiry/revocation/restart and 24/72h authenticated samples remain open. Automation limit 5/5.
- [ ] T031 Agent02 R5-01/02/04/05/08/10: order classification, free-claim filters, product switches, atomic rewards, stock truth and hierarchy. Agent03 premium reward UI follows real receipt.
- [ ] T032 Agent03 R5-06/11/12/13: backend reward receipt UI, approved authors, artwork inheritance and actual canonical WhatsApp preview; inspect all products and four browser widths.
- [ ] T033 Agent04 R5-03/07/09/X2/X3: paid-only advertising feeds, consent-controlled campaigns, real analytics, skill-driven runtime and public publication receipts.
- [x] T034 <!-- SUPERSEDED 2026-12-06: retired per the sandbox acceptance plan; the publish #10 live sandbox chain (order fe70c4c3: RM35 checkout, payment webhooks 07:26/07:36 UTC, RM10 partial refund 23:28 UTC, signature-verified partially_refunded webhook, refund_requests settled) replaces per-revision reproof. --> Agent05 R5-X4/X5: complete original scope, approved production migrations, exact full guard, protected main promotion, Lovable deployment, A-H actual acceptance and release identity. Do not treat source mappings as acceptance.

## Phase 6: Owner continuation and evidence-driven convergence (Round 10)

Ownership clarification: T009 includes Agent04's Domains 15–19 and assigned webhook/job/extension items in Domain 20. The immutable master row owners remain authoritative: Agent01 integration diagnostics, Agent03 metadata, Agent04 webhooks/background jobs, Agent05 remaining release/configuration/backup/operational gaps.

- [x] T035 Preserve all 760 master and 18 Round 5 records and append five provenance-linked owner obligations (R10-UI/PERF/ANALYTICS/ARTICLE10/FCM). Replace generic next-task placeholders with per-row existing paths, owners, precise coverage gaps, dependencies and evidence gates. Evidence: 783 rows, 194 existing paths checked, unchanged original stages, 15/15 ledger controls. This is execution planning, not feature completion.
- [x] T036 Agent05: complete protected Release C for shared deployed MCP boolean role guards. Exact main/import 6ccf312f4c266c9e5cbc93baac7f7fc70a70da5f; normal main hook passed; deployment e1d93472-24fa-4cec-b8a7-4ad802609330 matched exact runtime fingerprint on both domains; 29/29 guest smoke, one authenticated admin store_remote_health invocation and 4/4 missing/invalid-token HTTP401 probes. Evidence: r10-release-c-production-receipt.json. Signed-in full journeys, family scopes, Cloudflare diagnostics and real 24/72-hour soak remain separate open obligations.
- [ ] T037 Agent05: integrate and release wishlist settlement validation at 9965f0e4; 30/30 focused and independent source approval exist. Migration 20261124224700 and controlled provider/uncertain-operation live acceptance remain separate dependencies.
- [ ] T038 Agent05/03: corrected minimal Release E8a8fa85455ddde34de979613b6e9658dd9765f4d is independently source-approved and fully validated locally: protected guard/full TypeScript, session/commerce,91/91focused and33/33offline pass. Authored hero settings, bounded public references, UUID normalization, typed public response and SSR/retry retained. Root source integrated at a83b2e3/e6dc440; expected runtime fingerprintfc72d6c0.../2372files. Earlier failed bba/9a receipts preserved. Trusted owner publication authorization received; normal main hook and PR195 promotion of exact8a8fa85 passed, Lovable imported the exactSHA, and one deployment810e8147-e4e8-455f-8836-f98283332029 is pending served-identity confirmation. Live authored-version acceptance is not exercised because active_version_id is currentlyNULL. Real browser acceptance remains open; see R11 release receipts.
- [x] T039 Agent05: complete exact PostgreSQL17.6 native8/8 and observed two-worker contention, independent SQL/envelope review, production rollback dry run, recovery/lock preflight, and ordered application/read-back of visual-page/library/lineage/reference phases223000/223100/223750/224600. Evidence: r10-media-production-receipt.json and catalog; all four original SQL history entries match. Fourteen-source backfill, real media upload acceptance and app/MCP release remain open under T024/T007. Managed/Storage backup was not verified; non-destructive forward recovery is prepared and not executed.
- [ ] T040 Agent01/02: integrate one reviewed order-contract transfer preserving canonical classification/category/payment_mode/offset/status_counts; preserve recovered packages. Keep old publication RPC functional through additive rollout of Agent02 rail/source/media CAS candidate.
- [ ] T041 Agent04/05 (R10-ARTICLE10): deliver source/SQL stage capacities and queue fairness, bind distinct first-publication IDs to successful canonical public receipts, reconcile MYT policy and update existing schedule once after compatible deployment. Observe the full actual day and report quality/capacity/provider shortfalls truthfully.
- [ ] T042 Agent03 (R10-UI/PERF): deliver premium whole-app journeys and measured ten-interaction memory baseline/target/revert retaining-path evidence. Keep route-to-next-frame telemetry separate from actual field LCP/INP/CLS; verify four widths, safe areas and keyboard access.
- [ ] T043 Agent04 (R10-ANALYTICS/FCM): deliver event-time actor/consent isolation and per-currency event/finance reconciliation; independently review atomic registration-version/provider/tracking receipts and approved-recipient journey F before claiming delivery.
- [ ] T044 Agent05: reviewed Domain20 release diagnostics source remains integrated (dcb15929+42472153). Agent01 canonical source at68413d5 now composes the module and registers the real handler once; observed manifest237tools/66outputs with exact D20 policy evidence. Narrow type/registration review excludes the broader ad60 payment/roster/connection/SQL package, and flags D9 output result mislabeled as input (P3). Complete the separately reviewed combined source/manifest integration and full guard, then deployment and actual tool acceptance; audit/configuration/backup authority and recovery remain open.
- [ ] T045 Agent05: after each coherent batch, record exact commit, tests, review, migration, import, deployment, served source and A–H evidence; preserve sports/auth/faith regressions and original ledger stages. Agent01's actual hourly 72-sample connection automation is separate from elapsed 24/72-hour acceptance.


## Phase 7: Preserved Agent01 follow-ups after reviewed integration

The lane candidate reused task IDs T035–T039 already owned by canonical Round10 tasks. The mapping below preserves all five obligations without changing any master requirement ID: lane T035→canonical T046, T036→T047, T037→T048, T038→T049, T039→T050. None is marked live-complete by this merge.

- [ ] T046 Agent01 CRITICAL: harden requireSessionHost identity/token and atomic release receipt validation before privileged follow-up; reconcile SQL host-only release with advertised admin operation using coordinated reviewed authority changes, and prove malformed/no-op/stale-promotion negatives per FR-01, SC-02 and master section 7 (contradicts). [Source lane alias: T035]
- [ ] T047 Agent01: implement native resources/list/read and prompts/list/get on the locked SDK through a bounded reproducible authenticated extension; verify initialize capabilities, role/ownership denial, safe errors and no cross-request disclosure per FR-01 and master sections 4-5 (missing). [Source lane alias: T036]
- [ ] T048 Agent01: complete the remaining concrete output contracts (175 absent in the 236-tool/61-output source checkpoint), validate real success/error paths, ownership, annotations and receipt semantics without permissive substitutes per FR-01 and T010/T023 (partial). [Source lane alias: T037]
- [ ] T049 Agent01: correlate current connector requests with actual incoming traces, verify refresh/expiry/concurrent refresh/restart/revocation and record only elapsed 24/72-hour observations; preserve the working exposed alias and the authorized diagnostic schedule per FR-01 and T014/T030 (partial). [Source lane alias: T038]
- [ ] T050 Agent01 with Agent03: register reviewed real store_get_product_media_slots, store_product_media_slot and store_get_product_media_slot_receipt exactly once when owner source is available, regenerate SDK discovery/evidence and prove actual role/ownership/confirmation paths per FR-03, master domain5 and plan Batch3 (partial). [Source lane alias: T039]


## Phase 8: Round 12/13 additive Deen requirements and delivery

Prior task IDs and all 783 historical requirement records are retained. Agent03 owns DEEN-01..10; Agent04 owns DEEN-11..12; Agent05 owns integration, reviewed migrations, protected promotion and live acceptance. Agent01 coordinates contracts without exposing private worship data. Do not equate an entry or candidate name with delivery.

- [ ] T051 Agent03: DEEN-01 — Settings. Verify persisted settings with two account states; failed save and reload; accessible toggles and permission states.
- [ ] T052 Agent03: DEEN-02 — Premium experience. Actual Deen journeys, visual and accessibility regression checks at 320/375/476/768/1280 px; preserve signed-out and signed-in functionality.
- [ ] T053 Agent03: DEEN-03 — Barakah. Active/inactive toggles, persistence, keyboard and reduced-motion behavior, and free access in both modes.
- [ ] T054 Agent03: DEEN-04 — Location and prayer times. Canonical five-prayer values with JAKIM zone/source evidence, estimate/stale labels, denied/granted GPS, manual selection, midnight/travel/timezone and sunrise exclusion; actual responsive UI.
- [ ] T055 Agent03: DEEN-05 — Consistency. Authenticated user-only weekly/monthly aggregation; saved vs missing day, local-day boundaries, accessible chart and privacy negatives; no religious-merit score.
- [ ] T056 Agent03: DEEN-06 — Theme and motion. LTR/RTL, keyboard focus, reduced motion, loading/empty/error, safe areas and overlay checks at 320/375/476/768/1280 px.
- [ ] T057 Agent03: DEEN-07 — Weekly Momentum. AiPlanCard truthful generation/loading/error and single countdown; user change/rollover/completion UI; no reward-rule regressions.
- [ ] T058 Agent03: DEEN-08 — Dua experience. Featured Open resolves exact dua ID; multilingual local search, stable selected result, bookmarks/audio/source rendering, no per-keystroke request.
- [ ] T059 Agent03: DEEN-09 — Adhkar and content. Approved authentic morning/evening adhkar and Quran sources; private repetition state, reload/account isolation; preserve Qibla/dhikr/history/bookmarks.
- [ ] T060 Agent03: DEEN-10 — Haptics. Disabled ordinary/forced/milestone never vibrate; enabled native/web/unsupported behavior, shared preference, successful-vs-failed prayer mutation feedback.
- [ ] T061 Agent04: DEEN-11 — Reliable prayer reminders. Five per-prayer schedules/offsets, native permissions, hosted PWA closed-app delivery on supported devices, idempotency, cancel/logout/account/travel, approved QA actual device receipts distinct from provider acceptance.
- [ ] T062 Agent04: DEEN-12 — Weekly Momentum authority. Existing weekly generation/completion and timezone rollover tests, contention/idempotency, actor isolation, approved device FCM receipt, single countdown; preserve rewards.
- [ ] T063 Agent05: independently review the additive ledger and generator changes, preserve all previous requirements and gates, coordinate five-agent batches and record exact guarded migration/deployment/live evidence. No feature completion by inventory alone.


## Phase 9: Convergence - Round 17 checkout QA launch safety

- [ ] T064 Agent05 with Agents02/03: Independently review and integrate the checkout launch interlock for the existing guest/member QA runners; prove exact canonical lease/grant, immutable staging SHA, separate database/auth/storage, synthetic fixture identities, external server/browser egress fences, sandbox-only provider and no duplicate uncertain attempt. Run reviewed native/isolated staging acceptance only in the reserved lane. No production fallback or completion claim from synthetic controls. FR-05, SC-02/03, L458/L534/L550, T013/T045/T063 (partial).


## Phase 10: Convergence - Round 18 exact combined-candidate and authority gaps

- [ ] T065 Agent02 HIGH [A02-SEO-DRAFT-ATOMIC-CAS]: Replace product SEO draft read/publish with typed error-aware read and actor/product/revision-bound exact preview; atomically compare live baseline and draft revision, publish reviewed FAQ/pillars, consume only the exact draft, return durable verified/conflict receipt. Reject concurrent edits, no draft, DB error and changed replay; add isolated native concurrency and real Admin/MCP acceptance. Agent01 T040/T048 and Agent03 T042 consume the single authority after review; do not add a second writer. FR-02/03, SC-02/03, L413/L414/L415/L543/L556 (contradicts).
- [ ] T066 Agent05 HIGH [A05-COMBINED-PREVIEW-RECONCILIATION]: Reconcile the exact combined candidate using the canonical 795-row ledger; validate all actual merge bases, all conflicting/deferred paths and their unique accountable owners in r18-convergence-gap-register.json. Preserve immutable migration history and regenerate exact MCP/route/evidence artifacts only from reviewed combined source. Re-pin all lane commits, run required focused/native/TS/lint/protected checks and repeat Converge on the resulting exact combined candidate. Do not treat diagnostic Git tree, static names, source inventory or focused tests as release acceptance. FR-05, SC-01/02/03, L458/L460/L484/L486/L510/L524 (partial).


## Phase 11: Convergence - Agent03 digital journey authority and remaining actor boundaries

- [ ] T067 Agent02 HIGH [A02-DIGITAL-CHECKOUT-CREATION-RECONCILIATION]: Provide durable actor/guest-bound creation attempt identity, immutable quote and variant binding, authoritative replay/reconciliation and typed refusal/uncertain results for createGuestOrder and createOrderFromCart across reload/device retries. Prove no duplicate orders or payments. Agent03 consumes the one authority; current same-page hold is partial. FR-02/05, SC-02/03, T008/T064.
- [ ] T068 Agent02 HIGH [A02-LIBRARY-TICKET-ORIGIN]: Replace hardcoded production URL in library.functions.ts with trusted canonical deployment origin/environment-bound ticket issuance. Verify isolation, expiration, one-use and authorization; no production fallback or cross-environment URL rewriting. Agent03 frontend now rejects mismatches. FR-05, SC-02/03, T024/T042/T064.
- [ ] T069 Agent02 HIGH [A02-GUEST-DOWNLOAD-READ-EVIDENCE]: Return explicit typed authoritative available/empty/linked/expired/unavailable results; never collapse query/rate-limit/entitlement/product lookup failures into a successful empty list or zero allowance. Agent03 consumes the contract and tests failure/receipt recovery. FR-05, SC-02/03, T024/T042.
- [ ] T070 Agent03 HIGH [A03-ALTERNATE-RAIL-ACTOR-BOUNDARY]: Inspect and fence remaining signed manual-payment and WhatsApp initiation, quote transport, DuitNow upload/proof, and response/callback account lifecycle against authoritative Agent02 contracts. Prove no cross-actor emission or stale delivery and no client-declared terminal payment status. Preserve T064/T066 isolation and native/browser gates. FR-02/05, SC-02/03, T032/T042.


## Phase 12: Convergence - Round 21 weekly reporting authority

Agent04:R21:T067 is a provisional lane alias for canonical T071. Canonical T067 remains durable checkout; T068-T070 and all prior task bytes are preserved. This task is open; source-only review is not native or delivery acceptance.

- [ ] T071 Agent04/05 HIGH [A04-WEEKLY-DIGEST-RECONCILIATION]: T041 / FR-04 / R10-ARTICLE10. Verify weekly digest using seven exact closed MYT reconciliation snapshots, explicit partial/unavailable coverage versus measured zero, per-day deficits, and bounded CMS/run/traffic sample labels. Confirm maintenance-stage and dry-run boundaries, recipient/idempotency protections, native receipt and actual approved delivery acceptance. Local source reviewed; combined/native tests and release gates remain open.


## Phase 13: Convergence - R54 historical capability recovery

- [ ] T072 Agent05 HIGH [A05-SHARE-AND-REMAINING-CAPABILITY-CONVERGENCE]: Complete exact-final independent review and authenticated merchant/public social-share acceptance; reconcile remaining 14 capabilities against actual durable authorities, including shared Store/membership, and resolve targeted PR/branch/patch differences. Preserve 795 requirement records and all gates. FR-03/05, SC-01/02/03, T066. See r54-release-continuation.md.

### R54 source continuation (acceptance remains open)
- [ ] T073: Finish all product-media-slot consumer placements (related/cart/digital library), independent re-review of share fixes and slot authority, exact native PostgreSQL rehearsal with rollback/recovery and live actor/browser evidence; validate 232-tool candidate full gates. See r54-release-continuation.md. No production SQL applied.

### R55 marketing/wishlist source recovery (acceptance remains open)
- [ ] T074: Complete native rehearsal and recovery for pending 20261124224300/20261124224700, independently review exact queue/consent/receipt/claim/settlement and channel fences, prove approved sandbox provider and actor acceptance without production send. Reconcile all remaining historical capability authorities and broader open requirements. See r55-release-continuation.md.

- [ ] T075: Native rollback/recovery and event/workflow runtime acceptance for the four pending R55 event/workflow migrations, independently review real producer/consumer and exact final SDK handlers, and verify authenticated owner and hosted execution with activation gates. See R55 ledger. No production migration or execution acceptance yet.

- [ ] T076: Independently review exact Article Brain source, lease/claim/model policy, CAS and source/public receipts; run native seven-migration rehearsal and hosted authenticated acceptance with explicitly approved provider settings. See R55 ledger. Do not treat focused PGlite or registrations as final acceptance.

- [ ] T077: Independently review final reward/claim/quote/event/receipt implementation and native migration sequence, prove shared Store and membership ledger invariants plus sandbox lifecycle and real OAuth own-account receipt. No reward activation or production writes.

- [ ] T078: Exact-final independent review and native rehearsal of confirmed publication (20261127101000 after accepted R45 payment v2 and media-slot/canonical-event prerequisites); verify signed manual and due scheduled publication, receipt/replay, media validity, payment authority, ACL and rollback, and protected/full/hosted gates. See R56 ledger and 795-row evidence index. Historical names recovered/reconciled at source level only; broader requirement convergence remains open.

### R57 unique successor/native rehearsal continuation (acceptance remains open)
- [ ] T079: Independently review R57 editorial successor delta and reconcile remaining PR/branch authority differences and all open canonical requirement evidence; targeted native reward, Article Brain, marketing and integrated events harnesses passed, but complete target-compatible migration order/recovery, full offline release gates, sandbox HitPay/MCP reconnect and project-specific Git sync still required. Preserve R56 11/11 recovery and Competition-only deferral. See r57-release-continuation.md.

- [ ] T080: R58 three R57 review corrections implemented, native service_role fixture passed and editorial 21/21 passed; #198 share_article scoped successor recovered with 102/102 tests and 242/79 SDK manifest. Complete narrow independent re-review, exact-final full gates and broader remaining acceptance under T072-T079. See r58-release-continuation.md. No migration application or release claim.

- [ ] T081: R59 recovered #198 private admin_select exclusions and corrected actual SDK registration/read-only/atomic-publication audit gates (49/49 privacy/role and 13/13 audit tests); R58 scoped independent review clean. Portable PG17.12 socket-only engine/rollback smoke passed; target schema/history/extensions, R45/issuer, full independent/protected/hosted acceptance and remaining source convergence OPEN. See r59-release-continuation.md.

- [ ] T082: R62 recovered R59 independent NO-GO, scoped order-list and Barakah privacy corrections implemented with 32/32 synthetic source controls; live catalog confirms checkout/membership/payment authorities absent. Exact-final runtime/review, target preimages, approved migration sequence and provider acceptance remain open. See r62-release-continuation.md.

- [ ] T083: R63 PG17 stock location 34 groups, wishlist and free-reward events/receipt 31 groups passed isolated fixtures; preserve evidence and original fixture failure. New post-terminal boot disposition audit passed; independent review and actual archive required. Full target sequence and final validation open. See r63-release-continuation.md.

- [ ] T085: R66 incident mitigation: recover Store Settings with authenticated legacy read and fail-closed write guard; 57 focused controls passed, independent review and live verification required. Finish exact schema/history rehearsal, dependency preflight, full release and Deen/Builder reconciliation; see r66-incident.md.

## Phase 14: Convergence - R72 production payment incident and owner annotation acceptance

- [ ] T086 [R72-PAYMENT-OBSERVABILITY-ACTOR]: Complete exact final review, full guard/build/lint and bounded deployment proof of the restored transaction/telemetry/domain/membership read surfaces with account-revision isolation; no payment writer activation. Preserve R66 freeze until T087/T088 pass. Evidence r72-payment-incident-convergence.md.
- [ ] T087 [R72-PAYMENT-DB-CUTOVER]: T067/T077/T078/T085. Verify native PG17 schema-only target including effective grants, roles, extensions, complete history; rehearse approved forward checkout creation/recovery, membership charge/cancel and payment authority dependencies, partial failure and recovery, atomic history receipt. No review-only SQL or installed migration replay. Keep production secrets and settings untouched.
- [ ] T088 [R72-STORE-MEMBERSHIP-ACCEPTANCE]: Verify sandbox guest/member cart checkout, duplicate/retry and signed webhook, membership signup/renewal/cancel, read-backed configuration and secure Live activation contract. Verify no customer charges in tests, no cross-environment or stale-account data, payment metrics and reconciled MRR. Release only after independently reviewed T087 evidence; no claim of 24/7 from one successful request.
- [ ] T089 [R72-DEEN-BUILDER-MCP-ANNOTATIONS]: Reconcile DEEN-01..12, Spec037 A01..A31, Builder/editor and Shopify-style merchant/customer MCP/UCP/WebMCP against actual source and live behavior; retain historical annotations; verify account isolation, prayer/location accuracy, reminder/device delivery, visual editor CRUD/publish/rollback, authenticated OAuth reconnect/refresh/revocation and real tool handlers. Competition-only work deferred. Do not close by tool count or route availability.
- [ ] T090 [R72-PUBLISH-HEALTH]: Adopt target dependency gate after independent review and verify exact served revision/deployment, fail-closed checkout and membership status, public health probes and alerting without production test charges. No Lovable AI/replacement project. Owner acceptance required for real provider/actor flows.

- [ ] T091 [R80-INITIAL-SANDBOX-SETUP]: Restore original Spec 028 layout with explicit unverified restrictions, atomic initial Sandbox Vault onboarding, global club-fee rail guard, exact target migration/history and authenticated deploy acceptance. Preserve T085-T090 full cutover, live activation and provider gates. See r80-initial-sandbox-setup.md.

- [ ] T092 [R81-PRODUCTION-STORE-REGRESSION]: Resolve nine owner annotations and B1-B5 wider journeys in r81-production-store-regression.md. Containment query isolation source-tested 25/25; full exact guard, verified production deployment, schema reconciliation, payment/wishlist authority, authenticated owner and customer/provider acceptance and post-release error evidence remain OPEN. Do not release unverified payment writes.

- [ ] T093 [R84-SANDBOX-CREDENTIAL-HANDOFF]: Preserve C1-C8 and prior A1-A9/B1-B5. Secure explicit adoption of identical coherent existing Sandbox env pair, nonsecret reason codes, no secret overwrite/activation, discoverable mobile product rail controls, verified free-claim distinction, status polling. Focused 49/49 pass. Full exact release gate, independent review, deploy and actual admin adoption/provider/full authority acceptance OPEN. See r84-sandbox-credential-handoff.md.

- [ ] T094 [R87]: D1-D8 + previous owner annotations; catalog-proven free items, local status errors, product realtime invalidation, and safe setup compatibility through prerequisite migrations. Actual mode/rail/destination/full authority recovery and end-to-end acceptance remain open. See r87-payment-catalog-and-prerequisites.md.

- [ ] T095 [R91]: Preserve payment contact drafts on realtime refresh, reject stale admin saves with revision-bound database RPC, confirm atomic and RLS/ACL behavior, execute full protected gate and independent review; only then version/apply payment authority and merge/publish to Lovable. Component/SQL targeted tests and rollback rehearsal completed; release and end-to-end checkout remain open. See r91-payment-contact-cas.md.

- [ ] T096 [R111-PAYMENT-MODE-QR-OCR-RECOVERY]: Spec028 T136–T138; source-tested local failure recovery across store/guest/competition QR reads, immutable mode hold, owner-only verified QR preview, receipt OCR guidance and settled-proof status. 225/225 selected tests; close only after exact served revision, authenticated two-client Sandbox/Live and full payment matrix, provider/OCR acceptance and previous T088/T090/T094/T095 gates. See r111-payment-mode-ocr-recovery.md. Preserve 795-item requirements ledger.

- [ ] T097 [R112-CHECKOUT-CONTINUITY] Spec028 T139-T141. Source-tested 49/49; companion migration approval, full gate, independent review, deployment and authenticated end-to-end acceptance open. See r112-checkout-mode-continuity.md.

- [ ] T098 [R113-STABLE-CHECKOUT] Spec028 T142-T144, six owner annotations. Source 153/153 selected tests; actual started-attempt recovery and full production acceptance remain open. See Spec028 evidence/r113-stable-checkout-20261128.md.

- [ ] T099 [R114-RECEIPT-BRANDING-REPEAT-PURCHASE] Spec028 T145-T147; 69/69 final focused tests, 11 baseline failures remain. Started payment-group mode continuity, real provider/OCR, membership and production acceptance open. Preserve 795-item canonical ledger.

- [ ] T100 [R115-MERCHANT-AND-CHECKOUT-UX] Spec028 T148-T151, seven annotations: source-tested recovery, scoped store footer, route preloading, merchant work count and order entry, truthful payment states and customer messaging. Full protected release, product/persona matrix, provider/OCR, started cross-mode orchestration, measured conversion/performance, and live realtime acceptance remain open. Preserve canonical 795 requirements.

- [ ] T101 [R116-PAYMENT-AUTHORITY-REGRESSION] Spec028 T152-T153. Source-tested obsolete baseline contract repair, exact-order recovery, 465 passed/7 skipped selected broad and 42/42 final UI. Full protected release and native/provider acceptance open; no payment-group migration implemented. Preserve canonical 795 requirements.

- [ ] T102 [R117-MERCHANT-WORK-COUNT-PARITY] Spec028 T154-T155. Source-tested consistent global live/free work count and local physical count, 40/40. Preserve exact release evidence and all 795 canonical requirements. Full production acceptance remains open.
