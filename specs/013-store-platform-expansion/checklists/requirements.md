# Checklist 013 - Requirements Quality

Run before implementation. Every row must be PASS or carry a named gate.

## Coverage

| # | Item | State |
|---|---|---|
| R1 | Every FR (FR-101..FR-162) maps to >=1 task | PASS - see analysis.md section 1 |
| R2 | Every SC (SC-101..SC-111) maps to >=1 task | PASS - see analysis.md section 2 |
| R3 | Every user story US1..US6 maps to a phase | PASS |
| R4 | No task exists without a requirement | PASS |
| R5 | No requirement lacks a proof-bearing task | PASS |
| R6 | No duplicate implementation ownership with 006 / 011 / 012 | PASS - see analysis.md section 4 |

## Clarity

| # | Item | State |
|---|---|---|
| C1 | No task reads like "improve store" / "fix media" / "make UI better" | PASS |
| C2 | Every task names its owning file(s) or an explicit discovery step | PASS |
| C3 | Every task names what NOT to modify, where a boundary exists | PASS |
| C4 | Every UI task names loading / empty / error / success / offline / retry | PASS |
| C5 | Every P0 names a negative control or an explicit gate | PASS |
| C6 | Parallel `[P]` markers only on file-disjoint tasks | PASS - 12 marked, packets listed |

## Honesty

| # | Item | State |
|---|---|---|
| H1 | No UNVERIFIED fact is stated as fact | PASS - Q1..Q7 tracked in data-model.md |
| H2 | Column inventory is labelled as one-row-derived, not a schema | PASS - spec 1.2 |
| H3 | `search_code` zero-result is explicitly NOT treated as proof of absence | PASS - spec 1.3 |
| H4 | No Lovable state asserted | PASS - no connector in this environment |
| H5 | No local Windows path claimed as read | PASS |
| H6 | Migration filename never used as evidence of application | PASS - data-model section 5 |
| H7 | CDP measurement never relabelled as Playwright | PASS - tasks global rules, T160 |

## Safety

| # | Item | State |
|---|---|---|
| S1 | No production SQL authored as executable by an agent | PASS - T103 is an owner package |
| S2 | No RLS relaxation, no widened column grant | PASS |
| S3 | Digital assets required to be in a private bucket | PASS - FR-130, T105, T140 |
| S4 | Entitlement creation gated on durable payment truth only | PASS - FR-131, T141 |
| S5 | Free claim forbidden from touching HitPay | PASS - FR-150, T150 |
| S6 | No fabricated local order for external CTA | PASS - FR-144, T145 |
| S7 | HitPay webhook route touchable only under explicit mandate plus named proof (two recorded exceptions: paid CAS `639feb1e`, restock physical scope `8108679c5`) | PASS - plan section 1, tasks.md global rule, analysis §9 |
| S8 | Live real-money remains forbidden | PASS - OG-106 |
| S9 | Backward compatibility is a gate, not a wish | PASS - SC-108, T112 |

## Ambiguities deliberately left open (must be closed in Phase 0, not guessed)

| # | Open question | Owning task |
|---|---|---|
| A1 | `product_kind` storage shape (enum vs text+CHECK) — **CLOSED 2026-09-17: text + CHECK, PROVEN_LIVE** (see T101) | T101 |
| A2 | Does an ordered media table already exist | T100 |
| A3 | Do variants exist as rows and carry media | T100 |
| A4 | Existing entitlement/boost-grant table | T100 |
| A5 | Slug mutability policy | T104 |
| A6 | Private bucket for digital assets | T105 |
| A7 | How feed builders switch on kind today | T102 |
| A8 | Whether a lightbox improves the current design | T123 (may be DECLINED) |

None of A1..A8 may be resolved by assumption. Each has a blocking task.
