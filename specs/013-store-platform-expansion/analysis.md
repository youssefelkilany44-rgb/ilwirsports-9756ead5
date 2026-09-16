# Analysis 013 - Cross-Artifact Consistency Report

**Run:** 2026-09-16, Phase A compiler (post-tasks, pre-implement) | **Mode:** read-only
over the artifacts, with repairs applied at the OWNING artifact and recorded in section 6.
**Artifacts:** [`spec.md`](spec.md) | [`plan.md`](plan.md) | [`tasks.md`](tasks.md) |
[`data-model.md`](data-model.md) | [`checklists/requirements.md`](checklists/requirements.md) |
[`checklists/release-readiness.md`](checklists/release-readiness.md) |
`.specify/memory/` constitution

---

## 1. Coverage map (FR -> tasks)

| Requirement | Tasks | Covered |
|---|---|---|
| FR-101 lifecycle | T102, T131 | yes |
| FR-102 field set | T102, T130 | yes |
| FR-103 conditional fields | T110, T130 | yes |
| FR-104 slug safety | T104, T135 | yes |
| FR-105 audit | T131 | yes |
| FR-110 ordered media | T100, T120 | yes |
| FR-111 gallery controls | T121, T160 | yes |
| FR-112 variant sync | T122 | yes |
| FR-113 progressive load / zero CLS | T121, T124 | yes |
| FR-114 gesture safety | T121, T160 | yes |
| FR-115 optional lightbox | T123 | yes (may be DECLINED with reason) |
| FR-120 additive kinds | T101, T103 | yes |
| FR-121 fulfilment policy | T110 | yes |
| FR-122 multi-capability | T110, T152 | yes |
| FR-123 feed/JSON-LD per kind | T102, T111 | yes |
| FR-130 no public raw URL | T105, T140 | yes |
| FR-131 entitlement on paid truth only | T141 | yes |
| FR-132 authorized endpoint | T142 | yes |
| FR-133 limits/revocation/audit | T140, T142 | yes |
| FR-134 customer access + resend | T143 | yes |
| FR-135 no shipping for digital | T144 | yes |
| FR-140 validated destination | T145 | yes |
| FR-141 payment + reveal policy | T145 | yes |
| FR-142 gated reveal | T141, T145 | yes |
| FR-143 target/rel + admin preview | T145 | yes |
| FR-144 no fabricated order | T145 | yes |
| FR-150 no HitPay for free | T150 | yes |
| FR-151 server-side authority | T150 | yes |
| FR-152 durable + idempotent claim | T150 | yes |
| FR-153 inventory + per-user limit | T150 | yes |
| FR-154 free physical ships / free digital fulfils | T151, T152 | yes |
| FR-155 receipt, admin visibility, abuse boundary | T151, T163 | yes |
| FR-160 no unbuilt capability advertised | T161 | yes |
| FR-161 no new pricing path | T134 | yes |
| FR-162 existing products/orders/feed unaffected | T112 | yes |

**All 36 FRs covered. No orphan requirement.**

## 2. Success criteria -> tasks

SC-101 -> T130/T131/T132 | SC-102 -> T121/T124/T160 | SC-103 -> T130 |
SC-104 -> T141 | SC-105 -> T142 | SC-106 -> T150 | SC-107 -> T145 |
SC-108 -> T112 | SC-109 -> T125/T133 | SC-110 -> T161 | SC-111 -> this report.

**All 11 mapped.**

## 3. User story -> phase

US1 -> Phase 3 | US2 -> Phase 2 | US3 -> Phase 4 | US4 -> Phase 4 |
US5 -> Phase 4 | US6 -> Phase 3. **All 6 mapped.**

## 4. Cross-feature boundary (no duplicate implementation ownership)

| Subject | Owner | 013's relationship |
|---|---|---|
| Quote authority / pricing | 006 | consumes only; T134 forbids a second price path |
| Checkout + HitPay + webhook truth | 006, 011, 012 | consumes only; webhook route listed untouchable (but see converge §9 B-1: two mandated, proof-bearing exceptions landed on the release branch) |
| Order state machine | 006 | hooks the committed paid transition; does not alter states |
| Refund / restock RPC | 012 (T015/T016) | untouched except converge §9 B-3 (physical-only restock scope, latch + grants preserved); T113 re-asserts the privilege negative |
| Store journey screen-to-screen | 012 FR-001 | 013 adds surfaces; 012 keeps release verification |
| Membership tiers and perks | 012 FR-004 | 013 sets member-pricing POLICY only |
| Session defects | 012 (incl. addendum Phase 8) | not touched by 013 |
| AdSense | 010 | not touched |
| Deen protection | 012 FR-013 | 013 checklist K re-asserts no store surface enters Deen |
| One-link product importer | `specs/one-link-product-importer` (SPECIFIED, not built) | **overlap risk - see finding A-3** |
| Store completion / launch readiness ledgers | parked docs, subject owned by 006 | no plan added, per registry rule |

**No duplicate implementation ownership**, subject to finding A-3 being honoured.

## 5. Constitution validation

- **Principle I (Git != Live):** every task names an evidence class; OG-104 separates
  browser proof; the planning branch is explicitly not a deploy. PASS
- **Principle II (one pricing formula):** FR-161 + T134 negative test. PASS
- **Principle III (RLS + column grants):** all new tables RLS-at-creation; T113 negatives;
  no grant widened; digital bucket private. PASS
- **Principle IV (six independent claims):** SC-104 demands the webhook claim specifically;
  source passes never substituted for live proof. PASS
- **Principle V (fail closed, no fabrication):** FR-144, FR-150, FR-160, SC-110, T161;
  T110 refuses to guess an unstated policy atom. PASS
- **Principle VI (owner-gated named):** OG-101..OG-107; no agent applies SQL, configures
  buckets, publishes, or enables live money. PASS
- **Worship free/private:** checklist section K. PASS
- **HitPay sandbox only:** OG-106. PASS
- **Mobile-first accessible, reduced-motion safe:** FR-111..FR-115, T160 section I. PASS
- **No force-push:** planning artifacts on `speckit/phase-a-2026-09-16`; merges only. PASS
- **Honest reporting with mandatory NOT DONE:** T199. PASS

**No constitution violations.**

## 6. Findings and repairs

| # | Severity | Finding | Disposition |
|---|---|---|---|
| A-1 | **Major** | Initial draft treated `search_code` returning `total_count: 0` as proof that no product-media table exists. The same response carried `incomplete_results: true`. | **Repaired at the owning artifact** (spec 1.3 + data-model Q2) before this report: absence is now explicitly UNVERIFIED and T100 is a blocking Phase-0 task. |
| A-2 | **Major** | Initial draft assumed `product_kind` could take new values by a simple constraint change. Its live storage shape is unknown, and if it is a PG enum the change is irreversible. | **Repaired**: T101 added as blocking P0; plan risk register rates it High; T103 may not start before T101 returns. |
| A-3 | **Major** | `specs/one-link-product-importer` is a real spec, status SPECIFIED-not-built, whose subject (creating products from an external link) overlaps 013's merchant admin. | **Recorded, not silently absorbed.** 013 does NOT implement the importer. `admin.store.import.tsx` and the existing `import_product_url_as_draft` / `store_import_marketplace_product` / `store_get_import_status` tooling remain that spec's property. T102 must record the boundary. If the implementation model finds 013 work colliding with the importer, it must stop and reconcile rather than build both. |
| A-4 | Minor | Initial field list re-added compare-at price, pre-order and scheduled release, all of which already exist as live columns. | **Repaired** in data-model 1.1 with an explicit reuse table and the rule that adding a second column for any of them is a defect. |
| A-5 | Minor | Task summary P0 count did not agree with per-task labels. | **Repaired** in `tasks.md` summary: the per-task labels are authoritative; the summary points to them rather than restating a number that can drift. |
| A-6 | Info | `ProductDetail.tsx` is 110293 bytes. A general refactor is tempting and out of scope. | Bounded at T121: extract the gallery only, no unrelated refactor. Recorded as a risk, not scheduled as work. |
| A-7 | Info | 3 of 4 live products are `power_up`; 8 of 9 physical products are archived. | Encoded in spec 1.1 and 012 addendum 12.2.2 as the priority justification. Not a defect. |
| A-8 | Info | `admin_list_tables` returns `schema_read_failed`, so the column inventory is one-row-derived. | Labelled as such in spec 1.2; OG-107 raised; T101 must confirm types/nullability/constraints before any migration. |
| A-9 | Info | `.specify/extensions.yml` does not exist; `.specify/` holds only `feature.json` and `memory/`. | No extension hooks to honour. Recorded so a later pass does not look for them again. |
| A-10 | Info | `.specify/feature.json` still points at `specs/012-final-release-convergence`. | **Left unchanged deliberately.** 012 remains the release entry point; 013 is additive and must not steal the active-feature pointer while release work is open. The implementation model may switch it when it starts Phase 0 of 013. |

## 7. Verdict

**CLEAN for Spec 013 - ready for implementation, with Phase 0 strictly blocking.**

Every FR maps to at least one proof-bearing task; every SC maps to a task; every user
story maps to a phase; no task exists without a requirement; no duplicate implementation
ownership (A-3 recorded and bounded); no constitution conflict; `[P]` markers are
file-disjoint within their phase.

**Three Major findings were repaired at their owning artifacts, not in this report.**
This report was not edited to say "clean" - the spec, data model and task list were
changed, and then re-checked.

### Residual risk carried forward deliberately (not defects)

1. Eight ambiguities (A1..A8 in the requirements checklist) are open **by design** and
   each has a blocking Phase-0 task. Implementation must not resolve any by assumption.
2. `product_kind`'s storage shape is the single highest-risk unknown; if it is an enum,
   the kind extension has no rollback and must be applied as a standalone owner step.
3. Live schema discovery is broken (OG-107), so the column inventory is one row's keys.
4. Browser, HitPay sandbox, storage-bucket and abuse-policy proofs are all gated
   (OG-102..OG-105). Source-level work proceeds; gated proofs are never reported green.

## 8. Cross-artifact check against Spec 012

| Check | Result |
|---|---|
| 013 does not restate or replace any 012 requirement | PASS |
| 013's new P0s do not collide with 012 T010-T019 (money) | PASS - 013 consumes, never modifies |
| 012's session addendum (FR-016..FR-018, T080-T089) is untouched by 013 | PASS |
| 012's owner gates OG-1..OG-8 are referenced, not redefined | PASS - 013 uses a separate OG-101.. range |
| SC-108 protects 012's live store baseline (12/4/59/9/33) | PASS |
| No 012 completed task is reset by 013 | PASS |

**Cross-feature boundary: CLEAN.**

## 9. Converge pass 2026-09-17 (release branch `implement/spec-kit-phase-b-2026-09-16`)

Analyze-only sweep for current inconsistencies between these artifacts and the tree.
Repairs applied at the owning artifacts (tasks.md global rule + T101/T103/T105, §4
above, plan §1, checklist H8, data-model Q1). No Spec 014 created. No
post-launch digital-download work expanded: launch kinds stay `physical` + `power_up`.

| # | Severity | Finding | Disposition |
|---|---|---|---|
| B-1 | **Major** | tasks.md global rule + checklist H8 + plan §1 ("webhook route untouchable / unmodified", "restock RPC untouched") contradict landed release work: paid CAS wiring (`639feb1e`) and restock physical scope (`8108679c5`). | **Repaired** at the owning artifacts: rule now records the two mandated exceptions with proof; any further touch needs the same mandate-plus-proof. |
| B-2 | Info | Spec §1.3 / analysis A-6 state `ProductDetail.tsx` is 110293 bytes. | **Checked, still exact** (110293 bytes on disk). No drift; T121 bound unchanged. |
| B-3 | **Major** | Analysis §4 "Refund / restock RPC untouched" stale after the physical-scope fix. | **Repaired** in §4 above. |
| B-4 | **Major** | Analysis §4 "webhook route untouchable" stale after the CAS wiring. | **Repaired** in §4 above. |
| B-5 | **Major** | tasks.md T101 still reads blocked/pending and T103/T105 read active, while the scope-reduction decision records T101 PROVEN_LIVE and reclassifies T103/T105 POST_LAUNCH. | **Repaired** in tasks.md (T101 CLOSED, T103/T105 POST_LAUNCH). Data-model Q1 annotated ANSWERED. |
| B-6 | Info | T160 reuses `npm run e2e:store-personas` with env `./.qa/store-personas.env`; the spec and provision script exist but `.qa/` does not. | **Noted, not repaired:** the env file is run-time tester input, not a doc defect. T160 stays gated until the file exists. |
| B-7 | Info | Guessed power-up PDP slugs (`/product/ascend` etc.) 404 in the browser sweep. | **Not a defect:** live catalog slugs are `momentum-2x-xp-24h`, `ascend-2x-xp-7-days`, `relentless-3x-xp-30-days` (public view read). Real power-up PDP renders honestly; full purchase path is env-blocked (see B-8). |
| B-8 | Info | PDP / guest-checkout quote / payment handoff cannot be exercised in this worktree: `SUPABASE_SERVICE_ROLE_KEY` unset locally and no HitPay sandbox credentials exist here. | **Recorded as BLOCKED (external).** Store grid, cart empty, orders, guest empty state verified: 35/35 overflow/a11y cells clean, zero non-abort network failures. Owner actions: supply `SUPABASE_SERVICE_ROLE_KEY` to the local env; supply `HITPAY_MODE`, `HITPAY_SANDBOX_API_KEY`, `HITPAY_SANDBOX_SALT`. |
| B-9 | Info | tasks.md summary P0 count vs per-task labels (A-5 pattern) after T103/T105 reclassification. | **No repair needed:** per-task labels remain authoritative and now carry their own status lines. |

### Release work completed on this branch and reflected above (not new tasks)

- Staff order refund status wired to the `refund_requests` ledger (`9d0503c53`;
  `src/lib/refund-state-machine.ts`, `staff-surfaces.functions.ts`, `StaffOrderChip.tsx`;
  11/11 `staff-refund-state` tests). Only ledger `refunded` confirms.
- Membership webhook topic mapping pinned (`8a2243b9c`): success -> active,
  failed/past_due -> past_due, cancelled -> cancelled, pending -> no RPC.
- Store head/SEO realigned to the launch catalog (`13c03b04a`; served title verified
  "The House Store | ILWIR SPORTS").
- Restock physical-scope migration authored (`8108679c5`,
  `supabase/migrations/20260916120000_restock_order_items_physical_scope.sql`) with
  10/10 isolated-DB proof; **application remains OWNER_GATED (OG-101 class)**.
- Reserve race proven on isolated postgres running the real migration SQL: stock=1,
  two concurrent buyers -> exactly one `INSUFFICIENT_STOCK`, invariants hold.

### NOT DONE (mandatory)

- No production SQL applied by any agent (catalog correction + restock scope await owner).
- No live-money, publish, or cutover actions taken.
- Spec 014 not created. Digital-download expansion not started.
