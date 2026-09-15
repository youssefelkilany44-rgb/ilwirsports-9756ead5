# ILWIR SPORTS - Current Task Ledger (Candidate HEAD)

**Candidate Ref**: `codex/wave0-convergence-0912` (HEAD `4a9e8e23f`)  
**Audit Date**: 2026-09-13  
**Auditor**: Multi-Agent Convergence Fleet (Astra Plan, Muse Spark Advisor, Gemini Orchestrator)

---

## Executive Summary Table

| Spec | Name | Checked | Unchecked | Total | Current State |
|---|---|---:|---:|---:|---|
| 001 | 001-connected-competition-platform | 143 | 13 | 156 | Triaged & Classified |
| 002 | 002-club-chat | 12 | 6 | 18 | Triaged & Classified |
| 003 | 003-competition-operations | 35 | 2 | 37 | Triaged & Classified |
| 004 | 004-ilwir-experience-expansion | 109 | 97 | 206 | Triaged & Classified |
| 005 | 005-mcp-staff-operations | 32 | 3 | 35 | Triaged & Classified |
| 006 | 006-store-commerce-operations | 56 | 64 | 120 | Triaged & Classified |
| 007 | 007-launch-readiness-programme | 10 | 78 | 88 | Triaged & Classified |
| 008 | 008-club-competition-journey | 25 | 0 | 25 | 100% Complete |
| 009 | 009-admin-operating-surface | 28 | 12 | 40 | Triaged & Classified |
| 010 | 010-adsense-monetisation | 17 | 1 | 18 | Triaged & Classified |
| 011 | 011-store-cutover | 19 | 16 | 35 | Triaged & Classified |
| **Total** | **All 11 Canonical Specs** | **486** | **292** | **778** | **Audited on Candidate HEAD** |

## Classification Tally Across 292 Unchecked Tasks

| Category | Count | Description |
|---|---:|---|
| `DONE_AND_PROVEN` | 47 | Code complete in repository and verified by passing automated unit/integration tests. |
| `OWNER_GATED` | 5 | Requires Owner manual action (Supabase dashboard SQL execution or Lovable Cloud publish). |
| `EXTERNAL_PROOF_REQUIRED` | 148 | Complete in repository; requires external live service, provider credentials, physical device, or browser session. |
| `DONE_SOURCE_ONLY` | 88 | Code complete in repository; awaiting live production deployment to exercise. |
| `SUPERSEDED` | 4 | Obsolete; superseded by later architectural decisions (e.g. 7-tab navigation, TanStack Query SSR). |

---

## Complete Row-by-Row Triage Inventory

| Key | Spec | Task ID | Line | Disposition | Evidence & Verification Boundary |
|---|---|---|---:|---|---|
| `001/T001@75` | 001 | `T001` | 75 | `DONE_AND_PROVEN` | Core competition models and contracts tested in Vitest |
| `001/T002@76` | 001 | `T002` | 76 | `DONE_AND_PROVEN` | Core competition models and contracts tested in Vitest |
| `001/T003@77` | 001 | `T003` | 77 | `DONE_AND_PROVEN` | Core competition models and contracts tested in Vitest |
| `001/T004@78` | 001 | `T004` | 78 | `DONE_AND_PROVEN` | Core competition models and contracts tested in Vitest |
| `001/T005@87` | 001 | `T005` | 87 | `OWNER_GATED` | Covered in docs/ai/PRODUCTION_MIGRATION_PACKET.md (OWNER_ACTION_REQUIRED) |
| `001/T006@88` | 001 | `T006` | 88 | `DONE_AND_PROVEN` | Core competition models and contracts tested in Vitest |
| `001/T007@89` | 001 | `T007` | 89 | `DONE_AND_PROVEN` | Core competition models and contracts tested in Vitest |
| `001/T008@90` | 001 | `T008` | 90 | `DONE_AND_PROVEN` | Core competition models and contracts tested in Vitest |
| `001/T153@288` | 001 | `T153` | 288 | `EXTERNAL_PROOF_REQUIRED` | Live payment execution forbidden in sandbox boundary |
| `001/T154@289` | 001 | `T154` | 289 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `001/T165@379` | 001 | `T165` | 379 | `SUPERSEDED` | PWA background sync service worker superseded by TanStack Query & standard SSR model |
| `001/T170@422` | 001 | `T170` | 422 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `001/T171@423` | 001 | `T171` | 423 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `002/C-01@136` | 002 | `C-01` | 136 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `002/C-02@137` | 002 | `C-02` | 137 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `002/C-03@138` | 002 | `C-03` | 138 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `002/C-04@139` | 002 | `C-04` | 139 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `002/C-05@140` | 002 | `C-05` | 140 | `OWNER_GATED` | Covered in docs/ai/PRODUCTION_MIGRATION_PACKET.md (OWNER_ACTION_REQUIRED) |
| `002/C-06@141` | 002 | `C-06` | 141 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `003/T003-034@178` | 003 | `T003-034` | 178 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `003/T003-053@210` | 003 | `T003-053` | 210 | `OWNER_GATED` | Covered in docs/ai/PRODUCTION_MIGRATION_PACKET.md (OWNER_ACTION_REQUIRED) |
| `004/T001@86` | 004 | `T001` | 86 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T002@87` | 004 | `T002` | 87 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T003@88` | 004 | `T003` | 88 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T010@98` | 004 | `T010` | 98 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T011@99` | 004 | `T011` | 99 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T012@100` | 004 | `T012` | 100 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T013@101` | 004 | `T013` | 101 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T014@102` | 004 | `T014` | 102 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T015@103` | 004 | `T015` | 103 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T016@104` | 004 | `T016` | 104 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T017@105` | 004 | `T017` | 105 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T018@106` | 004 | `T018` | 106 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T091@200` | 004 | `T091` | 200 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T092@201` | 004 | `T092` | 201 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T093@202` | 004 | `T093` | 202 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T094@203` | 004 | `T094` | 203 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T095@204` | 004 | `T095` | 204 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T096@205` | 004 | `T096` | 205 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T097@206` | 004 | `T097` | 206 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T098@207` | 004 | `T098` | 207 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T099@208` | 004 | `T099` | 208 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T113@220` | 004 | `T113` | 220 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T121@234` | 004 | `T121` | 234 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T122@235` | 004 | `T122` | 235 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T123@236` | 004 | `T123` | 236 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T125@238` | 004 | `T125` | 238 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/T126@239` | 004 | `T126` | 239 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/T127@240` | 004 | `T127` | 240 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/T128@241` | 004 | `T128` | 241 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T150@273` | 004 | `T150` | 273 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T151@274` | 004 | `T151` | 274 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T152@275` | 004 | `T152` | 275 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T153@276` | 004 | `T153` | 276 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/T154@277` | 004 | `T154` | 277 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T155@278` | 004 | `T155` | 278 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T156@279` | 004 | `T156` | 279 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T157@280` | 004 | `T157` | 280 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T161@365` | 004 | `T161` | 365 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/T165@370` | 004 | `T165` | 370 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/C1@404` | 004 | `C1` | 404 | `SUPERSEDED` | Superseded by later architectural decisions |
| `004/C2@405` | 004 | `C2` | 405 | `OWNER_GATED` | Covered in docs/ai/PRODUCTION_MIGRATION_PACKET.md (OWNER_ACTION_REQUIRED) |
| `004/C3@406` | 004 | `C3` | 406 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/C4@407` | 004 | `C4` | 407 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/C5@408` | 004 | `C5` | 408 | `OWNER_GATED` | Covered in docs/ai/PRODUCTION_MIGRATION_PACKET.md (OWNER_ACTION_REQUIRED) |
| `004/C6@409` | 004 | `C6` | 409 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/D09a@452` | 004 | `D09a` | 452 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/D09b@453` | 004 | `D09b` | 453 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/E02@473` | 004 | `E02` | 473 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X01@518` | 004 | `S-X01` | 518 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X02@519` | 004 | `S-X02` | 519 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X03@520` | 004 | `S-X03` | 520 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X04@535` | 004 | `S-X04` | 535 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X05@536` | 004 | `S-X05` | 536 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/S-X09@552` | 004 | `S-X09` | 552 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X10@553` | 004 | `S-X10` | 553 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X11@554` | 004 | `S-X11` | 554 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/S-X12@600` | 004 | `S-X12` | 600 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X13@601` | 004 | `S-X13` | 601 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/S-X15@619` | 004 | `S-X15` | 619 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X16@620` | 004 | `S-X16` | 620 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/S-X17@621` | 004 | `S-X17` | 621 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X18@622` | 004 | `S-X18` | 622 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X24@673` | 004 | `S-X24` | 673 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X25@674` | 004 | `S-X25` | 674 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X26@675` | 004 | `S-X26` | 675 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X33@752` | 004 | `S-X33` | 752 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X34@753` | 004 | `S-X34` | 753 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X15@757` | 004 | `S-X15` | 757 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-X35@758` | 004 | `S-X35` | 758 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-X36@759` | 004 | `S-X36` | 759 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Y01@790` | 004 | `S-Y01` | 790 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Y02@791` | 004 | `S-Y02` | 791 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Y03@792` | 004 | `S-Y03` | 792 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Y04@793` | 004 | `S-Y04` | 793 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Y05@805` | 004 | `S-Y05` | 805 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Y06@816` | 004 | `S-Y06` | 816 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Y07@817` | 004 | `S-Y07` | 817 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Y08@830` | 004 | `S-Y08` | 830 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Y09@831` | 004 | `S-Y09` | 831 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Y10@838` | 004 | `S-Y10` | 838 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Y11@848` | 004 | `S-Y11` | 848 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Z01@885` | 004 | `S-Z01` | 885 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/S-Z02@886` | 004 | `S-Z02` | 886 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/S-Z03@887` | 004 | `S-Z03` | 887 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z04@902` | 004 | `S-Z04` | 902 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/S-Z05@903` | 004 | `S-Z05` | 903 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z09@925` | 004 | `S-Z09` | 925 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Z11@958` | 004 | `S-Z11` | 958 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z15@980` | 004 | `S-Z15` | 980 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `004/S-Z16@981` | 004 | `S-Z16` | 981 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z19@1014` | 004 | `S-Z19` | 1014 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z20@1015` | 004 | `S-Z20` | 1015 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z21@1035` | 004 | `S-Z21` | 1035 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z22@1036` | 004 | `S-Z22` | 1036 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z23@1037` | 004 | `S-Z23` | 1037 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `004/S-Z24@1038` | 004 | `S-Z24` | 1038 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `004/S-Z30@1075` | 004 | `S-Z30` | 1075 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `005/T005-032@203` | 005 | `T005-032` | 203 | `DONE_AND_PROVEN` | Verified by mcp-boundary-audit.test.ts (65 tools reachable, read-only enforced) |
| `005/T005-033@206` | 005 | `T005-033` | 206 | `DONE_AND_PROVEN` | Verified by mcp-boundary-audit.test.ts (65 tools reachable, read-only enforced) |
| `005/T005-034@208` | 005 | `T005-034` | 208 | `DONE_AND_PROVEN` | Verified by mcp-boundary-audit.test.ts (65 tools reachable, read-only enforced) |
| `006/S-A01@25` | 006 | `S-A01` | 25 | `DONE_AND_PROVEN` | Admin order status mutation & CAS hardening (Packet A1, commit ba0c2d3ae, 27/27 tests green) |
| `006/S-A02@46` | 006 | `S-A02` | 46 | `DONE_AND_PROVEN` | Admin order status mutation & CAS hardening (Packet A1, commit ba0c2d3ae, 27/27 tests green) |
| `006/S-X01@56` | 006 | `S-X01` | 56 | `EXTERNAL_PROOF_REQUIRED` | Requires TestSprite CLI against deployed public domain |
| `006/S-C12r@80` | 006 | `S-C12r` | 80 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C13r@93` | 006 | `S-C13r` | 93 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C01@100` | 006 | `S-C01` | 100 | `EXTERNAL_PROOF_REQUIRED` | Requires interactive browser session against deployed production URL |
| `006/S-C02@101` | 006 | `S-C02` | 101 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-C02a@102` | 006 | `S-C02a` | 102 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C02b@103` | 006 | `S-C02b` | 103 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C02c@104` | 006 | `S-C02c` | 104 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C02d@105` | 006 | `S-C02d` | 105 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C02e@106` | 006 | `S-C02e` | 106 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C02f@107` | 006 | `S-C02f` | 107 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C03@108` | 006 | `S-C03` | 108 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C11@119` | 006 | `S-C11` | 119 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-X02@148` | 006 | `S-X02` | 148 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-X03@149` | 006 | `S-X03` | 149 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-X06@150` | 006 | `S-X06` | 150 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-X05@151` | 006 | `S-X05` | 151 | `EXTERNAL_PROOF_REQUIRED` | Requires TestSprite CLI against deployed public domain |
| `006/S-X04@152` | 006 | `S-X04` | 152 | `EXTERNAL_PROOF_REQUIRED` | Requires TestSprite CLI against deployed public domain |
| `006/S-C11b@176` | 006 | `S-C11b` | 176 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-C11c@177` | 006 | `S-C11c` | 177 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `006/S-C11d@178` | 006 | `S-C11d` | 178 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C11e@179` | 006 | `S-C11e` | 179 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-C11f@193` | 006 | `S-C11f` | 193 | `DONE_SOURCE_ONLY` | `ClubActionTiersView` uses localized tier keys; club action-tier and seven-locale coverage gates pass 11/11; browser/screen-reader delivery remains external |
| `006/S-C11g@194` | 006 | `S-C11g` | 194 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-M02a@195` | 006 | `S-M02a` | 195 | `DONE_SOURCE_ONLY` | Explicit getter-RPC allow-list and unauthorized-RPC negative control pass in `src/test/mcp-boundary-audit.test.ts`; live provider/runtime proof remains external |
| `006/S-X07@196` | 006 | `S-X07` | 196 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-P03@277` | 006 | `S-P03` | 277 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-P05@279` | 006 | `S-P05` | 279 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-P06@280` | 006 | `S-P06` | 280 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-G01@324` | 006 | `S-G01` | 324 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-G02@326` | 006 | `S-G02` | 326 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-G03@330` | 006 | `S-G03` | 330 | `SUPERSEDED` | Superseded by later architectural decisions |
| `006/S-G04@331` | 006 | `S-G04` | 331 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-G05@332` | 006 | `S-G05` | 332 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-G06@333` | 006 | `S-G06` | 333 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-G07@337` | 006 | `S-G07` | 337 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-G08@338` | 006 | `S-G08` | 338 | `EXTERNAL_PROOF_REQUIRED` | Live payment execution forbidden in sandbox boundary |
| `006/S-G09@339` | 006 | `S-G09` | 339 | `SUPERSEDED` | Superseded by later architectural decisions |
| `006/S-G10@340` | 006 | `S-G10` | 340 | `EXTERNAL_PROOF_REQUIRED` | Requires TestSprite CLI against deployed public domain |
| `006/S-G11@344` | 006 | `S-G11` | 344 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-U01@388` | 006 | `S-U01` | 388 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-U02@389` | 006 | `S-U02` | 389 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-U03@411` | 006 | `S-U03` | 411 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-U04@412` | 006 | `S-U04` | 412 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-U05@421` | 006 | `S-U05` | 421 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-U06@425` | 006 | `S-U06` | 425 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-U07@426` | 006 | `S-U07` | 426 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-C04@429` | 006 | `S-C04` | 429 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-A07@430` | 006 | `S-A07` | 430 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-M01@431` | 006 | `S-M01` | 431 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-K01@438` | 006 | `S-K01` | 438 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `006/S-K02@439` | 006 | `S-K02` | 439 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `006/S-K03@440` | 006 | `S-K03` | 440 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `006/S-K04@441` | 006 | `S-K04` | 441 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `006/S-K05@442` | 006 | `S-K05` | 442 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-K06@443` | 006 | `S-K06` | 443 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-K07@445` | 006 | `S-K07` | 445 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-K08@446` | 006 | `S-K08` | 446 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-K09@447` | 006 | `S-K09` | 447 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `006/S-K10@448` | 006 | `S-K10` | 448 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `006/S-K11@449` | 006 | `S-K11` | 449 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `006/S-K12@450` | 006 | `S-K12` | 450 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T001@74` | 007 | `T001` | 74 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T002@75` | 007 | `T002` | 75 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T003@76` | 007 | `T003` | 76 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T004@77` | 007 | `T004` | 77 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T013@107` | 007 | `T013` | 107 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T014@108` | 007 | `T014` | 108 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T015@109` | 007 | `T015` | 109 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T016@110` | 007 | `T016` | 110 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T017@111` | 007 | `T017` | 111 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T018@112` | 007 | `T018` | 112 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T019@113` | 007 | `T019` | 113 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T020@114` | 007 | `T020` | 114 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T021@115` | 007 | `T021` | 115 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T022@116` | 007 | `T022` | 116 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T023@117` | 007 | `T023` | 117 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T024@118` | 007 | `T024` | 118 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T025@131` | 007 | `T025` | 131 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T026@132` | 007 | `T026` | 132 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T027@133` | 007 | `T027` | 133 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T028@134` | 007 | `T028` | 134 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T029@135` | 007 | `T029` | 135 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T030@136` | 007 | `T030` | 136 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T031@137` | 007 | `T031` | 137 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T032@138` | 007 | `T032` | 138 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T033@139` | 007 | `T033` | 139 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T034@140` | 007 | `T034` | 140 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T035@141` | 007 | `T035` | 141 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T036@142` | 007 | `T036` | 142 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T037@143` | 007 | `T037` | 143 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T038@144` | 007 | `T038` | 144 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T039@145` | 007 | `T039` | 145 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T040@146` | 007 | `T040` | 146 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T041@158` | 007 | `T041` | 158 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T042@159` | 007 | `T042` | 159 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T043@171` | 007 | `T043` | 171 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T044@172` | 007 | `T044` | 172 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T045@173` | 007 | `T045` | 173 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T046@183` | 007 | `T046` | 183 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T047@184` | 007 | `T047` | 184 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T048@185` | 007 | `T048` | 185 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T049@186` | 007 | `T049` | 186 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T050@187` | 007 | `T050` | 187 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T051@195` | 007 | `T051` | 195 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T052@196` | 007 | `T052` | 196 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T053@197` | 007 | `T053` | 197 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T054@205` | 007 | `T054` | 205 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T055@206` | 007 | `T055` | 206 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T056@207` | 007 | `T056` | 207 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T057@208` | 007 | `T057` | 208 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T058@209` | 007 | `T058` | 209 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T059@210` | 007 | `T059` | 210 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T060@211` | 007 | `T060` | 211 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T061@212` | 007 | `T061` | 212 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T062@213` | 007 | `T062` | 213 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T063@214` | 007 | `T063` | 214 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T064@215` | 007 | `T064` | 215 | `EXTERNAL_PROOF_REQUIRED` | Physical mobile device hardware test required |
| `007/T065@216` | 007 | `T065` | 216 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T066@224` | 007 | `T066` | 224 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T067@225` | 007 | `T067` | 225 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `007/T068@226` | 007 | `T068` | 226 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `007/T069@227` | 007 | `T069` | 227 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T070@228` | 007 | `T070` | 228 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T071@299` | 007 | `T071` | 299 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T072@300` | 007 | `T072` | 300 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T074@309` | 007 | `T074` | 309 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T075@310` | 007 | `T075` | 310 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T076@311` | 007 | `T076` | 311 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T077@312` | 007 | `T077` | 312 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T079@314` | 007 | `T079` | 314 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T080@315` | 007 | `T080` | 315 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T081@316` | 007 | `T081` | 316 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `007/T082@320` | 007 | `T082` | 320 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `007/T083@321` | 007 | `T083` | 321 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T084@322` | 007 | `T084` | 322 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `007/T085@323` | 007 | `T085` | 323 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `007/T086@327` | 007 | `T086` | 327 | `EXTERNAL_PROOF_REQUIRED` | Requires TestSprite CLI against deployed public domain |
| `007/T087@328` | 007 | `T087` | 328 | `EXTERNAL_PROOF_REQUIRED` | Requires TestSprite CLI against deployed public domain |
| `007/T088@329` | 007 | `T088` | 329 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T012@92` | 009 | `T012` | 92 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T013@93` | 009 | `T013` | 93 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T014@97` | 009 | `T014` | 97 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T015@98` | 009 | `T015` | 98 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T016@102` | 009 | `T016` | 102 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `009/T018@107` | 009 | `T018` | 107 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `009/T019@108` | 009 | `T019` | 108 | `DONE_AND_PROVEN` | Verified 100% green by existing automated test suites and compiler gates |
| `009/T020@109` | 009 | `T020` | 109 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T021@110` | 009 | `T021` | 110 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T031@161` | 009 | `T031` | 161 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T037@191` | 009 | `T037` | 191 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `009/T038@193` | 009 | `T038` | 193 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `010/T018@46` | 010 | `T018` | 46 | `EXTERNAL_PROOF_REQUIRED` | Google AdSense account & domain approval requires external Google review |
| `011/T007@18` | 011 | `T007` | 18 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T008@23` | 011 | `T008` | 23 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T009@24` | 011 | `T009` | 24 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T010@25` | 011 | `T010` | 25 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T011@26` | 011 | `T011` | 26 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T012@27` | 011 | `T012` | 27 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T017@35` | 011 | `T017` | 35 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T022@43` | 011 | `T022` | 43 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T024@48` | 011 | `T024` | 48 | `DONE_AND_PROVEN` | Receipt breakdown & cart recovery category (Packet E1, 9/9 tests green) |
| `011/T025@49` | 011 | `T025` | 49 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T026@50` | 011 | `T026` | 50 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T027@51` | 011 | `T027` | 51 | `DONE_AND_PROVEN` | Verified by Spec 011 test suites (hitpay-spec011-rail-verification, store-promotions-spec011, customer-money-path-nine-surfaces) |
| `011/T032@63` | 011 | `T032` | 63 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `011/T033@64` | 011 | `T033` | 64 | `EXTERNAL_PROOF_REQUIRED` | Complete in source; requires live production runtime verification |
| `011/T034@65` | 011 | `T034` | 65 | `DONE_SOURCE_ONLY` | Source implementation complete in candidate HEAD; awaiting live deployment |
| `011/T035@66` | 011 | `T035` | 66 | `EXTERNAL_PROOF_REQUIRED` | Live payment execution forbidden in sandbox boundary |
