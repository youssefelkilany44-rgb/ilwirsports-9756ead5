# /speckit-analyze report: Spec 021 v2 (2026-10-17)

**Method**: mechanical analyzer `research/_analyze.cjs`, plus a manual semantic and constitution pass.

- **Mechanical checks**: FR↔task coverage, task format and sequence, every cited source path exists, every 021 PIP item is referenced, PRD FR → spec/deferred mapping, and ledger traceability.
- **Negative controls run**: two defects were injected and both were detected, then restored.
  - Removing the FR-021 mapping produced `COVER-FR: FR-021`.
  - Corrupting one task path produced `PATH: T041 …mediaX.ts`.
  - The first control exposed a masking bug: `FR: all` counted as coverage. It was fixed before the clean run.

## Specification Analysis Report

| ID | Category | Severity | Location | Summary | Resolution |
|---|---|---|---|---|---|
| A1 | Constitution III / correctness | CRITICAL | contracts/mcp-store-tools.md | The safe-delete RPC checked `auth.uid()`. The MCP and admin callers use the service role, where uid is NULL, so the call would always be forbidden. A fix that merely granted `authenticated` would let any signed-in user call it. | **Fixed**: `(p_product_id, p_actor)`, executable by `service_role` only. The TS staff check runs first, the FK violation maps to `has_orders`, and plan §8 and T039 were updated. |
| A2 | Inconsistency | HIGH | spec.md v1 FR-032 vs `membership-billing.functions.ts:9-12` | v1 required plan IDs, but the code supports ad-hoc recurring billing, and every live tier has NULL plan IDs. This would have closed every paid door. | **Fixed**: FR-032 corrected (RecurringRail plan / adhoc / none). |
| A3 | Coverage | CRITICAL | analyzer pass 1 | 12 PRD FRs were unmapped (multi-line FR bullets were not parsed). | **Fixed**: the parser was corrected. 174/174 are now mapped to a spec FR or to the Deferred register. |
| A4 | Coverage | HIGH | analyzer pass 1 | 39 PIP items tagged 021 were referenced by no task. These were reconciliation, read-only inspection and acceptance items. | **Fixed**: folded into T001 (evidence), T023, T017 (OD-5 blocker only), T027 (regression-only) and T059 (Phase D lane cases). 141/141 are referenced. |
| A5 | Underspecification | HIGH | T018 | The QA-product guard said "`qa-` prefix or metadata flag". That is an invented heuristic that could hide real products. | **Fixed**: the guard now uses the public view plus an explicit evidence-backed slug constant (the 2 D5 rows), which is removed after the OD-2 data fix. |
| A6 | Data-model drift | MEDIUM | contracts/admin-user-journey.md | The audit row used invented fields (`target`, `meta`). | **Fixed**: uses the real `admin_audit_log` columns (actor_id, resource_type, resource_id, metadata). |
| A7 | Data-model drift | MEDIUM | data-model.md | `store_audit_log.idempotency_key` was assumed to exist. It is absent in types.ts. | **Fixed**: the migration adds the column and a partial unique index. |
| A8 | Ordering | MEDIUM | tasks.md T019 | The membership h1 depended on T040, which is MCP work, instead of T050 (membership state). | **Fixed**: T050 → T019. |
| A9 | Path | MEDIUM | pips/11, pips/09 | `src/routes/api/public/push-dispatch.ts` does not exist; the real file is `src/routes/api.public.push-dispatch.ts`. `tier-ranker.ts` is not built. | **Fixed** in the PIPs. tier-ranker is marked proposed (spec at `specs/tier-ranker/`). |
| A10 | Locale model | LOW | data-model.md | Cited `src/lib/locales.ts` for the 7 UI locales, but that file holds SEO market codes. | **Fixed**: the UI locales are `src/lib/i18n.tsx:19-20` (en, ms, ar, id, tr, ur, fr). |
| A11 | Constitution VI | MEDIUM | `.env` tracked in git | v1 FR-034 implied ".env git-ignored", but it is tracked (publishable-only), and untracking could break Lovable builds. | Recorded as **OD-10** with a safe default (keep tracked; the CI scan is the control). |
| A12 | Numbering | LOW | PRDs 01–12 inline "next 023/024/025/026" | The same follow-up numbers are reused by different PRDs. | The Deferred register uses names. Numbers are assigned at the next `/speckit-specify`. |
| A13 | Privacy gap (accepted) | HIGH | `src/lib/leaderboards.functions.ts:313-340` | A cross-user prayer-log aggregate exists. This is a worship observation. | Out of 021 by **OD-5**. T017 records it as a blocker, and privacy PASS is withheld. This was not silently dropped. |

## Coverage summary

| Metric | Value |
|---|---|
| Spec FRs | 47 (FR-001..047). FR-037..039 are delivered in Phase A as documents. |
| Spec FRs with ≥1 task | 44/44 buildable (100%) |
| PRD FRs | 174: 113 in 021 (62 build, 42 verify, 9 regression) and 61 deferred with a named follow-up |
| PRD FRs mapped (spec or deferred) | 174/174 |
| PIP work items | 201: 141 in 021, all referenced by tasks; 60 deferred |
| Tasks | 66 (T001–T066). 0 format errors, 0 missing source paths. |
| Ledger IDs: ORL / REQ / OL / PHD5 | 47 / 81 / 204 / 7. Every ID not cited in a PRD has an explicit disposition in `traceability.md`. |
| Ambiguity markers / TODO | 0 / 0 |
| Remaining CRITICAL / HIGH | **0 / 0** (A13 is an owner-accepted deferral, not an unresolved defect) |

## Constitution alignment

Principles I–XV: PASS. The table is in plan.md, and nothing changed after A1/A2/A11.

## Owner-visible blockers (do not block Phase B)

- **OD-3**: migration apply (three files).
- **OD-8**: storageState plus a Pro account for signed-in Phase D.
- **OD-5**: worship aggregate.
- **OD-10**: `.env` tracking.
- Live `has_role` ACL is UNVERIFIED (ADM-G1). The owner reads the catalog before applying.

## Next actions

Phase A is clean. Proceed to Phase B (`phase-b-prompt.md`) on a fast model.
