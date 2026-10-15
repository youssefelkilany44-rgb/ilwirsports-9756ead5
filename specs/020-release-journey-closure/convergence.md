# Spec 020 — Convergence record (T027)

Date: 2026-10-14. Worktree `D:/app/ilwirsports2/_codex_work/phase-c-0929`, branch `fix/017-launch-blockers`.
Method: `/speckit.converge` read the ACTUAL repository diff and the artifact set, not the implementer's report.

## Diff actually assessed (git, explicit paths)
```
src/components/support/SupportChat.tsx | 157 ++++++++-----
src/lib/cart.functions.ts              |   2 +-
src/lib/commerce-quote.server.ts       |   4 +-
src/lib/email/send.server.ts           |  27 +++-
src/lib/store/free-claim.functions.ts  |  16 +++
src/server.ts                          | 131 +++++------
6 files changed, 236 insertions(+), 101 deletions(-)
new: src/lib/worker-request-context.server.ts, src/test/worker-request-context.test.ts, src/test/email-suppression-reason.test.ts
mod: src/test/cart-digital-preview-no-shipping.test.ts, commerce-quote-resolver.test.ts, free-claim-receipt-email.test.ts, support-chat-attribution.test.tsx
```
Pre-existing dirty files (`public/*.json`, `reports/*`, `src/routeTree.gen.ts`, `.specify/feature.json`, `HANDOFF.md`) are NOT part of this work and were left untouched.

## Intent inventory and assessment
| Source | Assessed | Result |
|---|---|---|
| FR-001 preserve slices + purchase/delivery parity + privacy-safe support | I1/I2/I3 repairs, owner files, executing tests | MET (source/local) |
| FR-002 bounded receipt continuation + safe suppression reason | C-RECEIPT, C-MAIL, safeguards intact | MET (source/local); deployed outcome unproven |
| FR-003 inventory + disposition every unchecked task | 204 frozen + 51 supplemental + 7 documents/77 units | MET |
| FR-004 execution cards with owners/tests/security/proof class | contracts/delivery.md cards; no SOURCE_GAP survived positive control | MET (no card required) |
| FR-005 whole-app matrix on the correct published build | Phase D T031–T035 | NOT MET — owner Publish gate |
| FR-006 premium mobile/a11y/RTL/truthful states | no UX surface redesigned; existing surfaces preserved | MET at source; Phase D verifies |
| FR-007 evidence-class separation | execution-log classes kept separate | MET |
| FR-008 one writer, serial runs, preserve unrelated edits | single writer; serial suites; dirty paths preserved | MET (see F1 for suite evidence) |
| FR-009 sandbox, least privilege, owner-controlled production | no production mutation; no secrets; no grant widening | MET |
| FR-010 real guidance invocation, no blanket loading | 4 skills invoked and recorded | MET |
| FR-011 complete handoffs; no readiness overclaim | execution log + convergence + named gates | MET |
| SC-001 100% disposition, zero omissions | 204/204 + separate totals; validator exit 0 | MET |
| SC-002 no new purchase/support failure, no privacy leak | 27/27 + 19/19 + 75/75 + 40/41 (1 documented baseline); customer view performs zero profile queries | MET (local) |
| SC-003 100% of planned cases carry a status | Phase D not executed | NOT MET — owner Publish gate |
| SC-004 narrow/desktop usable | no layout change; Phase D measures | NOT MET — Phase D |
| SC-005 no unresolved Critical/Important reaches main | no main push performed; baseline failures accounted | MET (no push) |
| SC-006 published identity matches reviewed release | requires Publish | NOT MET — owner gate |
| US1/AC1–AC5, US2/AC1–AC3, US4/AC1–AC3 | code + local evidence present | MET at source/local |
| US3/AC1–AC4 | build-bound journey matrix | NOT MET — owner Publish gate |

## Findings
| ID | Gap type | Severity | Source | Evidence | Remaining work |
|---|---|---|---|---|---|
| F1 | partial | MEDIUM | FR-008 / SC-002 | Full-suite evidence incomplete: 1086 test files exist; a direct shard 1/4 run passed 90 files with **no failure** before the 15-minute cap, and the relaunched four-shard run died on shard 1 with a native `memory allocation … failed` (exit 127). The partial output's only failures belong to documented baseline files (`hitpay-preflight-certification`, `release-payment-boundaries`, `server-roster-enforcement`). `tsc --noEmit` exhausted memory at ~2 GB on three heap settings (3072/4096/6144 MiB). | Re-run T025/T026 once the owner frees memory. UNVERIFIED — not a PASS, and not new code work. |
| F2 | missing | HIGH (gate) | FR-005 / SC-003 / SC-006 / US3 | No published build exists for this candidate; Phase D requires the owner's Publish. | T031–T035 after Publish. Owner gate. |
| F3 | missing | HIGH (gate) | FR-011 / C-PHASES | Independent frontier Phase C review has not run against this diff. | T028 using `phase-c-review.md`. Frontier gate. |
| F4 | missing | HIGH (gate) | plan Quality Gates | Off-machine exact-SHA production build not produced. | T030. Owner/CI gate. |

Findings F2–F4 are the already-tasked owner/frontier gates, not new fast-model work. F1 is a re-execution of existing T025/T026, not new work.

## Convergence outcome
No new actionable, implementable gap was found for the Phase B source scope, so **no Convergence phase was appended to `tasks.md`** (append-only contract respected; existing tasks were neither renumbered nor rewritten).

**Converged for the implementable Phase B scope.** The implementation satisfies the specified source-level intent; the remaining obligations are named gates (F2–F4) and one incomplete verification run (F1), none of which may be converted into a completion claim.

## Explicit non-claims
- The application is NOT release-ready. Source tests, a green suite and a push are not deployment proof.
- `RUNTIME_GAP` on 162 frozen rows and 45 supplemental rows means "closure evidence not obtained" — it is not a defect count.
- No local production build was run; the off-machine build remains a separate gate.
