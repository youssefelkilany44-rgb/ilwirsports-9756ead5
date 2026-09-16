# ILWIR SPORTS — MASTER COMPLETION BOARD

Program: overnight convergence & implementation · branch `program/ilwir-convergence-2026-09-17`
Base: origin/main `b1a0c9df5` · Updated: 2026-09-17 06:00 UTC
Statuses: [ ] NOT STARTED · [~] IN PROGRESS · [x] VERIFIED COMPLETE · [!] BLOCKED EXTERNAL · [?] CLAIMED COMPLETE BUT NEEDS REPROOF

## SPEC MATRIX (checkbox counts from tasks.md @ base; [x] honest only with runtime/test evidence)

| SPEC | DOMAIN | TOTAL | DONE(cb) | OPEN(cb) | PHASE | NEXT TASK | EVIDENCE |
|---|---|---:|---:|---:|---|---|---|
| 001 | Connected Competition Platform | 156 | 143 | 13 | [?] | re-proof 13 open vs code | tasks.md counts only, no evidence/ dir |
| 002 | Club Chat | 18 | 16 | 2 | [?] | re-proof 2 open vs code | counts only |
| 003 | Competition Operations | 37 | 35 | 2 | [?] | re-proof vs live-evidence.md | live-evidence.md exists |
| 004 | Experience Expansion | 206 | 109 | 97 | [~] | triage 97 open (largest backlog) | evidence/ 5 files |
| 005 | MCP & Staff Operations | 35 | 32 | 3 | [?] | re-proof 3 open | counts only |
| 006 | Store & Commerce Operations | 120 | 64 | 56 | [~] | P0 identity + converge 56 open | evidence/ 6 files; full unit 7183 green @ merge |
| 007 | Launch Readiness Programme | 88 | 10 | 78 | [~] | triage 78 open | evidence/ 22 files |
| 008 | Club & Competition Journey | 25 | 25 | 0 | [?] | runtime re-proof (all checked) | evidence/ 1 file |
| 009 | Admin Operating Surface | 40 | 28 | 12 | [?] | re-proof 12 open | evidence/ 15 files |
| 010 | AdSense Monetisation | 18 | 17 | 1 | [?] | close last task + policy proof | inventory/, cmp-selection.md |
| 011 | Store Cutover + Merch Proof | 43 | 19 | 24 | [~] | P0 identity repair owns several | evidence/ 7 files, runbook.md |
| 012 | Final Release Convergence | 66 | 8 | 58 | [~] | converge loop after waves | phase-8 + addendum files |
| 013 | Store Platform Expansion | 37 (## headers) | 0 | 37 | [~] | T-headers need code verification | plan+research present; scope-reduction decision SUPERSEDED 2026-09-17 |

## RELEASE LANES

| LANE | STATUS | NOTE |
|---|---|---|
| STORE | [~] | P0 identity wrong in prod (House Jersey live, Obsidian archived); code head hardcode; grid/PDP verified pre-merge |
| SESSIONS | [?] | structural guard green @ merge; full journey re-proof queued |
| MEMBERSHIPS | [?] | 105+ tests green @ merge; lifecycle re-proof queued |
| FLEX LEAGUE | [?] | spec 001/003 overlap; needs runtime proof |
| TEAM LEAGUE | [?] | needs runtime proof |
| TOURNAMENTS | [?] | needs runtime proof |
| CLUBS | [?] | needs runtime proof |
| CHAT | [?] | realtime storm audit queued (spec 002) |
| DEEN | [ ] | scope check queued |
| AUTH/ONBOARDING | [?] | needs journey proof |
| ADMIN | [?] | spec 009; button-by-button audit queued |
| EMAIL | [?] | delivery-log proof queued |
| FCM/PUSH | [!] | device delivery owner-gated; code path exists |
| SEO | [~] | store head/JSON-LD wrong (P0); sitemap/robots check queued |
| ADSENSE | [?] | spec 010, 1 task open; READY not claimed |
| PWA | [?] | manifest/SW check queued |
| MOBILE/RESPONSIVE | [?] | 35-cell sweep green @ merge; full route matrix queued |
| ACCESSIBILITY | [?] | contrast gate green; full audit queued |
| PERFORMANCE | [?] | build green; measurement queued |
| SECURITY/RLS | [?] | boundary tests green; full audit queued |
| OBSERVABILITY | [?] | client_errors pipeline exists; audit queued |
| RELEASE | [~] | main=b1a0c9df5; Lovable publish owner-gated; HitPay sandbox |

## LIVE DB TRUTH (anon read-only probe 2026-09-17 ~05:50 UTC)

- Public catalog = 4 rows: `ilwir-house-jersey-obsidian` (MYR 120, physical, published, visible, NOT preorder, no thumb/video; variants M×12 / L×8) + 3 power-ups (Momentum/Ascend/Relentless).
- `ilwir-obsidian-energy` NOT publicly visible (archived by 2026-09-16 owner-gated SQL). No public packages.
- 2026-09-11 live purchase proof ran on `/product/ilwir-obsidian-energy` @ MYR 79 (FINAL_CONVERGENCE_LEDGER).

## SKILL INDEX (actually located; max 2 per task; record usage per wave)

- Repo `.claude/skills/`: ilwir-admin-orders, ilwir-product-importer, ilwir-session-broadcaster, testsprite-onboard, testsprite-verify.
- Global `~/.opencode/skills/ilwir*`: ilwir-daily-growth-engine, ilwir-feature-pipeline.
- The ~24 `ilwir-*` names in the mission brief (store-commerce, payment-kernel, …) were NOT found on disk — never claimed as used.

## WAVE LOG

| WAVE | DATE | SCOPE | OUTCOME |
|---|---|---|---|
| 0 | 2026-09-17 | bootstrap: base sync, spec inventory, skill index, live catalog probe, board | DONE (this file) |
