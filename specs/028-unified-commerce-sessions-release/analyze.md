# Spec 028 — Analyze (Phase A gate)

Result: **0 CRITICAL · 0 HIGH · 3 MEDIUM (accepted with mitigation) · 2 LOW**.

## Findings
| ID | Sev | Finding | Resolution |
|---|---|---|---|
| AN-1 | MED | Local multi-rail code unpushed; tasks T010–T025 may be partly done | T001/T002 R0 first; every task R0 marks DONE-VERIFIED instead of re-implementing |
| AN-2 | MED | M1 depends on unknown sync/get function shapes | VERIFY spots + Q8/Q9; ESCALATE if unclear |
| AN-3 | MED | WhatsApp opt-in tables depend on unapplied 20261028100000 | Code returns `[feature_pending_migration]`; flag OFF (D3) |
| AN-4 | LOW | Ledger count conflict 200 vs 364 | T006 recount |
| AN-5 | LOW | ILWIR MCP connector unreachable from cloud | Owner re-auth; Phase D MCP lane |
| AN-6 | resolved | Zero-test rule vs template v3 test-per-task | D1: runtime proofs instead |
| AN-7 | resolved | "Manufacturing Locked" not in enum | D4 additive columns (M2) |
| AN-8 | resolved | Prompt literals (store_digital_entitlements, session_messages, commerce_orders, payment_gateway_settings, product_type) | mapped in data-model.md |
| AN-9 | resolved | Plan Part B "spec 028 only if score < 80" | superseded by owner order 2026-10-31 |
| AN-10 | resolved | Prompt routes `store.tsx` / `store.$slug.tsx` | real routes `_tabs.store.tsx` / `_tabs.product.$slug.tsx` |

## Write-set conflicts
None: lanes are disjoint (plan.md). Shared files owned by L0 (`types.ts`) and L5 (`mcp/index.ts`); `routeTree.gen.ts` regenerated only in Phase C.

## Traceability FR → Task
| FR | Tasks |
|---|---|
| 001 | T010, T022 |
| 002 | T011, T012 |
| 003 | T013, T021, T030 |
| 004 | T030, T036 |
| 005 | T014, T025 |
| 006 | T015, T025 |
| 007 | T020–T024 |
| 008 | T016, T022 |
| 009 | T010, T015 |
| 010 | T031 |
| 011, 012 | T032 |
| 013 | T033 |
| 014 | T034 |
| 015 | T035 |
| 016 | T037 |
| 017 | T033, T034 |
| 020, 022 | T050–T054 |
| 021, 023 | T055 |
| 030 | T042 |
| 031, 032 | T040, T041 |
| 033 | T045 |
| 034 | T043 |
| 035, 036 | T044, T020 |
| 040 | T060 |
| 041 | T061 |
| 042 | T062 |
| 043 | T063 |
| 044 | T064 |
| 045 | T065 |
| 046 | T066 |
| 047 | T067 |
| 048 | T068 |
| 049 | T069 |
| 050 | T070 |
| 051 | T071 |
| 052 | T072 |
| 060 | T090 |
| 061 | T091 |
| 062 | T092 |
| 063 | T093 |
| 064 | T094 |
| 070–072 | T080–T082 |
| 073 | T083 |
| 074 | T084 |
| 075 | T085 |
| 080–083 | C0–C10 |
| 090–092 | PHASE_D_PROMPT lanes PUSH, SESSIONS, T038 |

## Coverage of owner asks (OWNER_INPUT)
Store/sessions live 24/7 → NFR-4, FR-004/042, R4 · experts & skills → SKILLS_AND_EXPERTS + every task · cheap Phase C → PHASE_C_PROMPT cheap variant · WhatsApp auto review → FR-061 · MCP host/player/admin/staff → FR-023 · FCM Android Studio/desktop/iOS → FR-090, D6 · prayer/Overpass bug calls + T038 live → FR-052/092 · TikTok/Shopee with photos → FR-070–072 · real live dashboard → FR-035/036 · marketing opt-in/opt-out/preview → FR-062 · tier journey matrix → PRD · luxury micro-animations + five pillars → DESIGN_SYSTEM_LUXURY · future-proof coding → ENGINEERING_DOCTRINE.

READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.
