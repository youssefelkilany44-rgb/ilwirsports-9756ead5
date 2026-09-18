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
| DEEN | [~] | free/private HOLD; FIXED foreign-city JAKIM mislabel wave 5 (4 tests); D2 tz polish open |
| AUTH/ONBOARDING | [~] | FIXED deep-link loss for first-time onboarders wave 5; return path verified |
| ADMIN | [?] | spec 009; button-by-button audit queued |
| EMAIL | [x] | code-complete; FIXED silent session-confirmation drop wave 5 |
| FCM/PUSH | [~] | LIVE 2026-09-17: 7 tokens/5 users, 0 failures � registration recovered; dispatch attempts 0, delivery UNPROVEN |
| SEO | [x] | sitemap/robots/JSON-LD PRESENT; root hreflang FIXED wave 4; store head FIXED wave 1 |
| ADSENSE | [x] | spec 010 code-complete: publisher tag, ads.txt, CMP v2, consent gating, privacy policy |
| PWA | [~] | manifest COMPLETE; removed never-registered precache SW + lying pill; offline shell exempt wave 5 |
| MOBILE/RESPONSIVE | [?] | 35-cell sweep green @ merge; full route matrix queued |
| ACCESSIBILITY | [?] | contrast gate green; full audit queued |
| PERFORMANCE | [?] | build green; measurement queued |
| SECURITY/RLS | [x] | code-level audit CLEAN 2026-09-17 (0 critical/high) |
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
| 1 | 2026-09-17 | P0 product identity: store head/OG/JSON-LD → ILWIR Obsidian Energy; 301 placeholder slug; owner-gated restore SQL; 301 lock tests | COMMIT 8490bf79; browser-verified SSR + redirect |
| 2 | 2026-09-17 | /discover 500 → 200: DB promise array moved inside try/catch (supabaseAdmin lazy Proxy threw at construction, bypassing never-empty fallback); store heading "The House Store" → "Official Store" | COMMIT 79f2dca1; 3 fallback tests; fallback observed live in dev log |
| 3 | 2026-09-17 | dead RewardLadder + QuickAddSheet + store-rewards.functions (no renderer) removed | COMMIT 8812ef4e; 15 store tests pass |
| 4 | 2026-09-17 | security/RLS audit (CLEAN, 0 critical/high), SEO audit, dead-code sweep: 93 files / 11,498 lines removed (45 components + 45 lib + stale tests, import-graph BFS verified); root hreflang en-MY/ms-MY/x-default added (4 tests); OG user card honours is_public | COMMIT 75bc3d9ce; 1821 domain tests pass; tsc clean; production build GREEN (NODE_OPTIONS=--max-old-space-size=8192) |

## AUDIT RESULTS (code-level, 2026-09-17)

- SECURITY/RLS: **CLEAN** — no exposed secrets (admin client hard-throws on missing env, no hardcoded fallbacks); admin cross-user reads dual-gated (requireSupabaseAuth + assertAdmin has_role); guest checkout capability-scoped to order_id+guest_token; HitPay webhook dual-HMAC + timingSafeEqual + fail-closed on missing salt; amount tampering blocked server-side (quotes re-hashed, 3-way webhook amount verification); idempotency is a pre-write DB gate. 2 LOW notes: `.env` committed by design (anon-only; pre-commit hook suggested), OG user handle card is_public inconsistency (FIXED wave 4).
- SEO: sitemap PRESENT (segmented products/sessions/blog/clubs/venues/sports, fail-closed 503 on DB error); robots.txt PRESENT (admin/api/private disallowed, AI crawlers welcomed, sitemap referenced); structured data broad + validated (Product/CollectionPage/BlogPosting/Event/SportsClub/Organization); AdSense READY (publisher tag, ads.txt, real ad unit, Google Consent Mode v2 + IAB TCF v2.2 CMP, privacy policy). Root canonical intentionally NOT added (per-page canonical exists; root one would duplicate).
- DEAD CODE: ~11.5k lines removed after import-graph BFS from 336 route files + server/start/router entrypoints. Live prayer path re-verified as prayer-canonical → prayer-times.functions (deleted modules were superseded).

## ENVIRONMENT LIMITATIONS (2026-09-17)

- Local dev server (port 8082) 404s the `virtual:tanstack-start-client-entry` module, so no client hydration → persistent skeletons on guest-gated routes in LOCAL DEV ONLY. Source byte-identical to a worktree where hydration works; same physical node_modules. Not reproduced on a second port either. Production build path is unaffected (client entry is emitted at build time). Guest /chats correctly redirects to /login on a hydrating server (verified). CLASSIFIED: local-dev vendor quirk, NOT a product defect.
- Playwright chromium headless shell fails to launch under vitest ("Invalid file descriptor to ICU data") → root-level `vitest run` aborts on the browser project. Targeted node-environment runs are the reliable gate (tsc + 1821 domain tests).
- `SUPABASE_SERVICE_ROLE_KEY` and HitPay sandbox vars unavailable locally.

| 5 | 2026-09-17 | register session-confirmation template (silent email drop); AUTH deep-link threading via onboarding; DEEN foreign-city JAKIM gate (4 tests); PWA offline-pill removal + ilwir-offline-v1 prune exemption; production build GREEN | COMMIT d22474d29; 40 domain tests pass |
| 6 | 2026-09-17 | defect-class sweep: 4 SEO backends degraded (city/club/tournament/profile), blog/authors/PDP loaders guarded, wishlist drain outer guard, join-email non-sent logging, 7 dormant template names dropped; 7-test seo-degraded-fallback suite | COMMIT f31d5b406; tsc clean |
| 7 | 2026-09-17 | 28 notify events registered + invariant test (routes + dynamic names) | COMMIT 6af7aaea6 |
| 8 | 2026-09-17 | DEEN D2: prayer-log day follows user tz (feed + toggle) | COMMIT ffd8e5d92 |
| 9 | 2026-09-17 | money-safety: session cancel refund ledger, membership intent reuse, join/kick/club guards, 30 notify registrations, admin P0 confirms + role audit | COMMIT 446909cc3 |
| 10 | 2026-09-17 | renewal double-apply key, absent-amount hold on initial, truthful cancel response (providerCancel) | COMMIT 3855d9d67; 18 boundary tests |
| 11 | 2026-09-17 | admin P1s: dead host audience removed, campaign edit select fixed, broadcast audit rows, payout confirm | COMMIT cb287d936 |
| 12 | 2026-09-18 | CLOSURE �3+�4: QR challenge authority migration + app wiring + 12-test suite; verified-XP migration promoted; 3 stale suites updated | COMMIT 074763c5e; 110 attendance/XP tests |
| 13 | 2026-09-18 | CLOSURE �5 chat RLS narrow migration + 5-test suite; �6 membership ordering (docs evidence + migration + handler + 7 tests); �7 club-fee canonical HitPay rail + migration + client + i18n + 5 tests | COMMITS f7c43e09, 136f4b92, db1dcf00 |
| 14 | 2026-09-18 | CLOSURE �8 AdSense boundaries (exclusions + fail-closed slot + ConsentBanner + 4 tests, fixed failing slot test); �9 club-chat retry parity + 2 tests; �10 flex withdraw flow + event + 4 tests; �11 enrichment write-once migration + 4 tests | COMMITS 593def53, 301cad31, b710d961, 331c2395 |
| 15 | 2026-09-18 | CLOSURE �12 commerce (postcode, DuitNow flag, sweeper) + 4 tests; �13 false-green splits (007/008/009/012/006); �14 catalog supersede banner + 3-test guard; �15 migration-history investigation (clean) + contract test; �20 cutover packet | COMMITS e066e616, dc7166d1, aa09354d, 7696e6cce, c595bac7 |
| 16 | 2026-09-18 | RELEASE-DOC CORRECTION (no source change): packet A/B/C truth refreshed to 9b49adf75 / 29-ahead (obsolete 7696e6cce labelled obsolete); LOVABLE_SOURCE_SYNC_GREEN pre-SQL gate added (N); O reordered to exact owner sequence; P version.json pre-build vs post-build rule; J rollbacks made executable via Jc pre-flight capture + exact inverse SQL; U shipping classified PARTIALLY_MITIGATED (not a launch P0) | DOC-ONLY, no source change |
| 17 | 2026-09-19 | FULL TASK RECONCILIATION + GENUINE SOURCE CLOSURE: all 855 checkbox rows across Specs 001-013 reconciled vs source (506->670 checked; remaining 185 = external/owner/future gates, zero missing source). 4 genuine gaps found + closed: S-X02 XP curve canonical import, S-X03 xp-curve-drift-gate (4 tests), T012 receipt breakdown wiring (3 tests, no more MYR 0.00), T034 email QA guard + stale reaper + retry idempotency (7 tests). CANDIDATE REBASED to ff2473e40 / 32-ahead; 9b49adf75 labelled SUPERSEDED (had those 4 gaps). tsc clean, build green, 6980 passed / 12 pre-existing failures (stash-attributed to base) | COMMIT ff2473e40 |