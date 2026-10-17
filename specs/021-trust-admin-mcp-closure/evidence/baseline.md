# Spec 021 Phase B setup baseline — 2026-10-17T18:10:37.580Z

- Repository: D:/app/ilwirsports2/_codex_work/phase-c-0929
- Branch: fix/017-launch-blockers
- HEAD: `e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe`
- Cached origin/main: `e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe` (no fetch; not a current remote claim)
- HTTP: HTTP/1.1 200 Connection Established; HTTP/1.1 200 OK
- x-deployment-id: psr2.c56f3519-55e0-4795-b183-fdf5f31cfec0.1792865436.huWPutzoCH64K8UjcHlqPKSzqMnAo3MiXvj1AQX1-2c
- Deployment fingerprint is diagnostic only; no exact-SHA binding established.
- User authorized continuing despite 27 unchecked reviewer-owned checklist items; those remain unchanged.
- No production build, push, deployment, migration application, secret access or Lovable-agent invocation.

## Dirty paths before setup evidence capture

```text
M .specify/feature.json
 M HANDOFF.md
 D evidence/store-first/PHASE_D_V5_SPEC020_REPORT.md
 M public/sport-hub-qa-history.json
 M public/sport-hub-qa-report.json
 M public/version.json
 M reports/sport-hub-qa.json
 M specs/020-release-journey-closure/phase-d-v5-prompt.md
 M src/lib/i18n.tsx
 M src/routes/__root.tsx
 M src/test/club-action-tiers.test.tsx
 M src/test/club-actions-grouping.test.tsx
 M src/test/club-room-honest-state.test.tsx
?? .superpowers/sdd/phase-e/task-1-fix1-package.md
?? .superpowers/sdd/phase-e/task-1-package.md
?? .superpowers/sdd/phase-e/task-2-fix1-package.md
?? .superpowers/sdd/phase-e/task-2-package.md
?? .superpowers/sdd/phase-e/task-3-finish-package.md
?? _verify_tmp/
?? "evidence/store-first/PHASE_D_V5_SPEC020_REPORT workbuddy.md"
?? evidence/store-first/PHASE_E_DIGITAL_FLOW_PLAN.md
?? evidence/store-first/SPEC_CENSUS_2026-10-12.md
?? evidence/store-first/phase-d/journey-a/
?? evidence/store-first/phase-d/step0/
?? evidence/store-first/phase-d/wb-20261005/
?? outputs/ILWIR_SPEC020_EXECUTION_PACKAGE.zip
?? outputs/ILWIR_SPEC020_EXECUTION_PACKAGE/
?? outputs/PHASE_C_SESSION_PROBE.txt
?? outputs/PHASE_C_STEP3_GIT.txt
?? outputs/PHASE_C_STEP3_REPAIRS.txt
?? outputs/PHASE_C_STEP6_PRE.txt
?? outputs/PHASE_C_STEP6_PRE2.txt
?? outputs/PHASE_C_STEP6_PRE3.txt
?? outputs/PHASE_C_STEP6_PRE4.txt
?? outputs/PHASE_C_STEP6_PRE5.txt
?? outputs/PHASE_C_STEP6_STAGED.txt
?? outputs/PHASE_C_STEP7_GUARD_PRE.txt
?? outputs/PHASE_D5_LIVE_40_PROBES.json
?? outputs/PHASE_D5_LIVE_DIAGNOSTIC_UPDATE.md
?? outputs/PHASE_D5_PART1_LIVE_RESULTS.md
?? outputs/PHASE_D5_PRE_FF_GENERATED_BACKUP.json
?? outputs/PHASE_D5_REPUBLISH_HANDOFF.md
?? outputs/PHASE_D_REPUBLISH_REQUEST.md
?? outputs/PHASE_D_STEP0_40PROBES.json
?? outputs/PHASE_D_STEP0_IDENTITY_EVIDENCE.txt
?? outputs/PHASE_D_T032_GUEST_RECEIPTS.json
?? outputs/PHASE_D_T032_STORE_PDP.json
?? outputs/PHASE_D_T034_IN_GUEST.json
?? outputs/PHASE_D_T034_RTL.json
?? outputs/PHASE_D_T034_RTL_CONTROLLED.json
?? outputs/SPEC021_CAPTURE_SETUP.cjs
?? scripts/_admin-blank.mjs
?? scripts/_cb-probe.mjs
?? scripts/_gen-routes.mjs
?? scripts/_oauth-probe.mjs
?? scripts/_pdp-prof.mjs
?? scripts/_refund-e2e.mjs
?? scripts/_ssrdiff.mjs
?? scripts/add-qa-images.mjs
?? scripts/probe-page-state.mjs
?? scripts/step0-gate-check.mjs
?? scripts/test-admin-auth-check.mjs
?? scripts/test-seed-session-admin.mjs
?? specs/021-trust-admin-mcp-closure/
?? src/lib/admin-recipients.ts
?? src/lib/locale-resolution.ts
?? src/lib/store/mutation-protocol.ts
?? src/lib/worship-privacy.ts
?? src/test/021-locale-consumers.test.ts
?? src/test/021-locale-provider.test.tsx
?? src/test/021-locale-resolution.test.ts
?? src/test/021-public-count-predicate.test.ts
?? src/test/021-root-locale.test.tsx
?? src/test/026-worship-instrumentation.test.ts
?? src/test/admin-authority-inventory-021.test.ts
?? src/test/admin-data-contract-inventory-021.test.ts
?? src/test/admin-recipient-parity-021.test.ts
?? src/test/admin-sql-inheritance-021.test.ts
?? src/test/mcp-store-confirmation-boundary.test.ts
?? src/test/mcp-store-delete-concurrency.test.ts
?? src/test/support/
?? supabase/migrations/20261017090000_has_role_admin_superset.sql
?? supabase/migrations/20261017092000_store_safe_delete_and_audit.sql
```

## Locale consumer inventory (executable syntax)

| File:line | Kind | Expression |
|---|---|---|
| src/components/settings/LanguageSettings.tsx:5 | locale-import | useLocaleStore |
| src/routes/__root.tsx:36 | locale-import | LocaleStoreProvider |

The prior locale source edits are partial and unverified; their presence is not completion. No new module singleton introduced. Pure translate callers do not own locale state.

## Verification/environment boundary

Direct installed TypeScript invocation failed before diagnostics: outputs/SPEC021_TSC_RESUME_20261018.log contains Fatal process out of memory: Zone. The task runner exposed failure but no numeric exit; numeric exit is NOT inferred. A later Windows probe reported FreeVirtualMemory=744372 KiB, FreePhysicalMemory=9224600 KiB. This supports memory-pressure diagnosis, not a proven sole root cause. No owner processes terminated or system settings changed.

## Incomplete T001 reconciliation

The baseline, dirty paths and locale inventory above are measured. The following cross-area source reconciliation was completed on 2026-10-18; it is not live schema/provider/role proof. T001's source inventory does not imply any story is implemented.

| PIP | Owning boundary and measured source state | Evidence limit |
|---|---|---|
| 01 | i18n.tsx provider-local stores and __root.tsx body wrapper exist as partial dirty edits; LanguageSettings reads context. | Header-only html/body divergence remains RED; genuine client hydration unproven. |
| 02 | home.functions.ts:286 and play-page.functions.ts:34 count sessions without shared public/scheduled-live/asOf predicate. | Real-handler synthetic RED already recorded; no new live totals inferred. |
| 03 S0 | _tabs.sessions.tsx:397–465 distinguishes loading/auth/error; sessions.functions.ts:1275–1437 caps before radius filtering and uses start-time cursor. | Page-local empty is not global absence; unknown distances remain admitted, equal-time completeness unproven. |
| 04 C0 | club-authority.ts:50–71 preserves indeterminate failed reads and owning-record community authority; clubs.functions.ts:550–622 has community/directory slices, 60/200 caps and classification-losing 42703 fallback. Club room missing data shows spinner. | Runtime settlement, 64/113 historical counts and source flags are not current live certification. Original/discovery B6 statuses retained as separate obligations. |
| 05 F0 | FlexLeagueShell.tsx has seven tabs; flex-leagues.functions.ts:945–1009,1350–1386,1542–1572 separates player-confirm RPC, staff/organizer finalization and stale-result processing; lifecycle writes are separate. | Pure journey helpers and Honours SQL artifacts do not prove atomic transitions/duplicate-award behavior. L039/L054/L008/L172 remain separate ledger obligations. |
| 06 T0 | league-sheet-confirm.functions.ts:112–305 has organizer submit, captain confirmation/dispute, organizer/admin stale-sheet path. leagues.functions.ts:1032–1128 manually creates playoffs from caller-visible teams; leagues/season-close.ts:85–145 uses end_date/league_matches. | Source gaps SR1–SR5 remain obligations, not silently repaired in VER. Scheduler existence is not deployment; Futsal 5v5 helper is not 6v6 proof. |
| 07-00/01 | store.functions.ts:55–81 uses public projections with the power-up exception; commerce-order.server.ts:60,93 rejects stale quote and creates pending orders; commerce-quote.server.ts:119–128 refuses unresolved membership. | Current view application/QA exposure unverified. Return-page navigation is not payment/webhook/fulfilment proof. |
| 08-00/01 | Existing product authority writes then best-effort audits; store-update-product-draft writes immediately and has another audit wrapper. Admin delete/restore has history guard but variant enumeration is capped by transport defaults. | T008 requires transaction-owned change/audit, not disconnected pure helper. New migrations remain unapplied. Actual DB audit trigger inventory found log_store_change/audit_products; shared protocol must avoid duplicate trigger audits. |
| 09-00/01 | membership-perks.ts:32–36 defines MYR monthly/yearly 12/120,29/290,59/590; membership-billing.functions.ts:445–463,678–707 supports catalog plan or ad-hoc amount/cycle/currency; use-membership preserves tier:null on failed read. | NULL plan IDs are not alone a blocker. QA aliases prove no current role/tier; no credential or session file accessed. Pro documented blocked; Elite unproved. |
| 10-00 | Existing staff-guard expands admin to super_admin; use-is-admin.ts checks requested literal roles. Exact actor/recipient query inventory in admin-inventory.md. | 11 measured exact queries, not a forced planning count. Unknown role must stay unknown. |
| 11:0.2 | ask-ilwir/registry.ts:603–669 contains nine schema-validated action executors and central confirmation gate; FloatingAskPill invokes registry. ReminderCompanionCard stores personality but computes insight locally. | Snapshot-named types do not prove snapshot consumers. Queue/provider/device receipt are independent. |
| 12:0.1/0.2 | analytics.ts:108–127,195–226 buffers/dispatches/logs/persists worship events; root pixel is consent-only gated; prayer-canonical.ts sends coordinates; Deen writes caller-owned state; leaderboards.functions.ts:313–340 reads cross-user prayer totals. | OD-5 removal explicitly NOT authorized; left untouched. Privacy acceptance withheld. |

Ledger reconciliation remains non-destructive: historical master DONE labels, frozen finding status and current runtime evidence are different proof classes. No ledger rows deleted or silently upgraded. Source-only gaps feed the named Phase B lane or VER/deferred evidence; owner-gated DB/session/provider/Publish actions remain separate.
