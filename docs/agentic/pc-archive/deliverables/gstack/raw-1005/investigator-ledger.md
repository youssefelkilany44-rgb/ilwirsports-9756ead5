# Investigator-2 Findings Ledger — 2026-10-05

Author: investigator-2 (team gstack-phase-cd-audit-1005). READ-ONLY audit.
Worktree: D:/app/ilwirsports2/_codex_work/phase-c-0929 @ a4888e3c2 (= origin/main = prod version.json).

STATUS: COMPLETE (see Ledger + Counts below)

## Test run (2026-10-05 23:53 MYT, node v22.22.2)
- `node node_modules/vitest/vitest.mjs run src/test/prelaunch-hardening-1005.test.tsx src/test/phase-c-hotfix-1004.test.tsx`
  → **2 files passed, 34/34 tests passed** (24 + 10), exit 0, 7.2 s.
- GOTCHA: `npx vitest` run from the worktree resolved the vitest in the **parent** `D:/app/ilwirsports2/node_modules`, which has no `happy-dom`, so the run failed with "Cannot find package 'happy-dom'" and 0 tests collected. Use the vitest binary inside the worktree.

## Sources located
- Antigravity "CONDITIONAL GO" (D-01..D-04): C:/Users/joo/Downloads/ILWIR_ALL_IN_ONE/00_Brain/HANDOFF.md:22-26. It is not filed under evidence/; only LAUNCH_READINESS cites it.

## Live probes run by investigator-2 (2026-10-05 ~23:55 MYT, read-only)
- `/version.json` build = a4888e3c2ad981b005459c802a6ba4b14f7a4e27 (matches main).
- F-001 cold burst (curl, 8 requests): `/admin/store/products` returned 200 **2004 B with no `<body>`** on the 1st request; `/admin/orders?y=…` returned 200 2004 B with no body. That is 2 of 6 200-responses head-only. **Still reproduces.**
- DB via ilwirsports MCP `admin_select` (SELECT only):
  - `user_roles` role=admin → 3 rows: YUSUF (owner), **QA Admin**, **E2E Accept Peer User** → F-006 still open.
  - `profiles.can_organize=true` → **0 rows** → no Team League or session organizer exists.
  - `flex_match_results` status=confirmed → 1 row (869a02eb, 2026-10-05 11:48 UTC). This is the WorkBuddy RPC verification; no organic confirms yet.
  - `notifications` since 10-05 00:00 UTC: 1 `flex_match_confirmed` (11:48, written by the RPC), plus plan_reminder rows.
  - `notification_history` since 10-05 00:00 UTC: **0 rows**. Latest dedupe row is 10-04 22:00 UTC (support_msg). The F-011 fix through notifyUsers is not yet observed in production.
  - `push_dispatch_attempts`: **0 rows ever** → FCM delivery unproven.
  - `client_errors` latest = 10-04 23:57 UTC (Realtime CHANNEL_ERROR). There are no new errors since publish, and the last `admin_store_sale` failure was 10-04 21:51 UTC (before the fix).
  - products: `[QA] Ramadan Training Plan (PDF)` digital, `[QA] Free Dua Card (PDF)` digital, and `[QA] Partner Racket` external are all `published` + `is_active=false`. `[QA] Training Tee` is `draft`. Live sellable: Obsidian Energy + 3 power-ups.

## Ledger

Status key: FIXED+LIVE = DB-verified or bundle-verified on prod · FIXED-LIVE-UNTESTED = in deployed build a4888e3c2 but not exercised in a browser after publish · FIXED-DB-ONLY · OPEN · OWNER-ACTION · REGRESSED · BACKLOG (owner-scoped future work)

### A. WorkBuddy Phase D 10-05 defects (F-001..F-014)
| ID | Title | Source | Status | Evidence | What remains |
|---|---|---|---|---|---|
| F-001 | Head-only HTML on cold admin loads | WB §2 | **OPEN** | Reproduced today: 2/6 200-responses were 2004 B with no body (see probes) | Root-cause the hosting/SSR stream cut. Hypothesis only; not touched in 399e08f97 |
| F-002 | Admin shell "Loading admin" 3.1–3.7 s | WB §2 | OPEN | Not in 399e08f97 file list | Perf work |
| F-003 | React #418 hydration on /sessions | WB §2 | FIXED-LIVE-UNTESTED | 399e08f97 `src/components/cards/PremiumSessionCard.tsx` (+20/-), clock in useEffect at :413-416 | Browser console check on prod /sessions |
| F-004 | Signed-out /library fires 401 | WB §2 | FIXED-LIVE-UNTESTED | `src/routes/library.tsx:26-34` query `enabled: !lapsed && authConfirmed && !!user` | Prod network check |
| F-005 | Cold LCP home 4.7–5.7 s, PDP 3.4–4.0 s | WB §2 | **OPEN** | LAUNCH_READINESS §4.4 "Not addressed" | Perf pass (target < 2.5 s) |
| F-006 | QA/E2E accounts hold live admin | WB §2 | **OWNER-ACTION (open)** | Live: 3 admins incl. "QA Admin" 428c162c, "E2E Accept Peer User" 89960315 | Owner removes the role or rotates passwords (also Phase C 10-04 §5.5, commit cec57111f exposure) |
| F-007 | Unpublished product saved as status=published | WB §2 | FIXED-LIVE-UNTESTED | `src/lib/admin.functions.ts:1396` explicit 'draft'. Live `[QA] Training Tee` is `draft`. The 3 older QA rows are still `published`+inactive (pre-fix data) | Optional data cleanup of the 3 legacy rows |
| F-008 | Same-tier re-click cancels own HitPay plan | WB §2 | FIXED+LIVE (DB) | Migration 20261005120000 `claim_membership_checkout_slot` (:220), applied live 10-05 | Smoke #6: click Plus twice → same payable page |
| F-009 | Flex confirm blocked by rating guard | WB §2 | FIXED+LIVE (DB) | 20261005120000:66-161 (tx-local `ilwir.flex_rating_apply` flag). Live confirmed row 869a02eb @ 11:48 UTC | First organic confirm via UI (see FU-1) |
| F-009b | confirm_flex_match_result broken Honours subquery | LR §1 | FIXED+LIVE (DB) | 20261005120000:414-511 | — |
| F-010 | P0: 29 SECURITY DEFINER fns executable by anon/auth | WB §2 | FIXED+LIVE (DB) | 20261005120000:~30 list + REVOKE. LR §2 has_function_privilege verified. Not re-probed by me (admin_select reads tables only) | Owner: rotate cron secret (FU-6) |
| F-011 | Dedupe-keyed notifications never write; wrong log cols | WB §2 | FIXED-LIVE-UNTESTED | Index 20261005120000:211-213 (live). `notify.server.ts:326` `context:`, `fcm.ts:606` `route:`. Live notification_history: 0 rows since 10-05 → no prod traffic yet | Post-publish: Flex propose → history row + push |
| F-012 | Anon power-up PDP error card + raw QUOTE_SIGN_IN_REQUIRED | WB §2 | FIXED+LIVE (bundle) | `ProductDetail.tsx:852`, `useCommerceQuote.ts:70`. Prod bundle contains "sign-in-to-buy" (prior investigator) | Browser smoke #2 |
| F-013 | Flex UX gaps a–f (WAITING label, QR hint on dispute, wrong default division, silent repeat proposals, unexplained guards, stale Join btn) | WB §2 | **OPEN** | Not in 399e08f97 file list | UX pass |
| F-014 | Anti-grind cap only counts confirmed | WB §2 | FIXED+LIVE (DB) | 20261005120000:170 `trg_flex_matches_anti_grind` | — |

### B. Antigravity Phase D (CONDITIONAL GO) — source HANDOFF.md:22-26
| ID | Title | Status | Evidence | What remains |
|---|---|---|---|---|
| D-01 | Blank SKU "" → unique crash | FIXED-LIVE-UNTESTED | `src/lib/store-product-editor.ts:25` normalizeVariantSku; `product-authority.server.ts:220`; `admin.functions.ts:2113` nullable | Smoke #4 |
| D-02 | No alt-text editor blocks publish | FIXED-LIVE-UNTESTED | `routes/admin.store.products/-product-details.tsx:42-56` | Smoke #4 |
| D-03 | Active toggle crash (unhandled mutateAsync) | FIXED-LIVE-UNTESTED | `src/lib/query-client.ts:324-338` mutations `throwOnError: false` | Smoke #4 |
| D-04 | /checkout/success no token → slice crash/401 | FIXED-LIVE-UNTESTED | `checkout.success.tsx:233` "Sign in to view this order"; `ReceiptStatusIndicator.tsx:88-90` | Anon visit check |

### C. Other 10-05 fixes (LAUNCH_READINESS §1)
| ID | Title | Status | Evidence | What remains |
|---|---|---|---|---|
| EMAIL-409 | event-notification 409 run_failed retry | FIXED-LIVE-UNTESTED | `src/lib/email/send.server.ts:178,225-228` | Watch email logs for 409 |
| UI-MOJIBAKE | 57 garbled lines in admin product dialog | FIXED-LIVE-UNTESTED | 399e08f97 `-product-dialog.tsx` | Teammate i18n audit still counts 11 mojibake lines app-wide |
| TRUST-STRIP | 3 trust icons above Buy (owner conversion ask) | FIXED+LIVE (bundle) | `BuyTrustStrip.tsx`; prod bundle has trust-strip + i18n keys | Visual check at 375px + RTL |

### D. Open follow-ups named by team-lead
| ID | Title | Status | Evidence | What remains |
|---|---|---|---|---|
| FU-1 | confirmFlexResult TS path bypasses RPC → no Honours XP | **OPEN (P1)** | `src/lib/flex-leagues.functions.ts:1247-1255` direct `.update({status:"confirmed"})`. **The UI uses this path**: `routes/flexmatch.$leagueId.$matchId.tsx:734` `useServerFn(confirmFlexResult)`. Ratings and standings still move through the trigger (20261005120000:150-161). Honours exists only in RPC :506-511 | Switch to `supabase.rpc("confirm_flex_match_result")`. Until then, **every real player confirm skips Honours XP**. Also check auto-confirm (:1460) and admin resolve (`admin-competitions-hub.functions.ts:207`), which are the same direct-update pattern (UNVERIFIED whether they award Honours) |
| FU-2 | F-001 blank admin cold load | OPEN | see F-001 | — |
| FU-3 | F-005 LCP | OPEN | see F-005 | — |
| FU-4 | Full translation sweep | OPEN | Teammate `raw-1005/i18n-audit.json` totals: 1705 hardcoded strings, 225 identical-likely-untranslated, 53 wrong-script, 72 shadowed by en-spread, 7 placeholder mismatches, 11 mojibake (UNVERIFIED by me; produced by another teammate) | Sweep |
| FU-5 | 0 Team League organizers | OWNER-ACTION | Live `profiles.can_organize=true` → 0 rows | Approve ≥1 organizer; then run G1–G5 + E2–E5 |
| FU-6 | Cron secret rotation | OWNER-ACTION | LR §3/§4.2. It was readable by `authenticated` until 10-05 | Rotate vault secret + callers |
| FU-7 | F-006 QA admin accounts | OWNER-ACTION | see F-006 | — |
| FU-8 | Digital/free/external QA products switched off | OPEN (test gap) | Live: 2 digital_download + 1 external_link `[QA]` rows `is_active=false` | Activate in sandbox (or hidden) and run B1–B10. Digital PDF, free claim, external, guest, refund are **never proven E2E** |
| FU-9 | FCM real-device push | OPEN | `push_dispatch_attempts` = 0 rows ever | Device test after a Flex propose |
| FU-10 | Post-publish smoke list (LR §5, 7 steps) | OPEN | No evidence that it ran after a4888e3c2 publish | Run it |
| FU-11 | HitPay live flip | OWNER-ACTION | REQ-PAY-06; LR §3 | Live keys + RM 1 purchase/refund |
| FU-12 | Attack pass items not run (price tamper, guest token swap, free-claim, replay, XSS, guest-email takeover with autoconfirm=on) | OPEN | WB §3 "NOT RUN" | Security teammate |

### E. Phase C items (09-30 review + 10-04 report)
| ID | Title | Status | Evidence | What remains |
|---|---|---|---|---|
| SQL-01..03, SQL-05, MONEY-01..06, MEM-01..05, MEM-07, STD-01/02/08/09, STORE-01..06 | Phase C 09-30 P0/P1 repairs | FIXED-DB-ONLY / historically verified | PHASE_C_REVIEW_2026-09-30.md:20-38; migrations applied 09-30 per reconciliation | MEM-02 renewal heuristic needs a real sandbox renewal payload (UNVERIFIED) |
| SQL-04 | Captain transfer frozen | Superseded → FIXED | Owner ledger REQ-TLG-02 cites migration 20260926101000 | — |
| MEM-06/08/09, STD-03..07/10, A2 durable push, A3/4/7/8/9, B1 fflate | P2 logged, non-blocking | OPEN (backlog) | PHASE_C_REVIEW:40 | — |
| C1–C7, C9, C10 | Phase C 10-04 expert fixes | FIXED (code at a4888e3c2) | PHASE_C_REPORT_2026-10-04 §2 | C3/C4/C5 digital download paths never run E2E live (see FU-8) |
| C8 | Flex organizer review queue | OPEN (backlog) | PHASE_C_REPORT §2 | — |
| C11, C12 | Non-txn asset replace; free physical claim no admin notify | Accepted risk | PHASE_C_REPORT §2 | — |
| PC-OWN-4 | Decide Flex geo retention 24 h, repeat free claim same email, splash scope | OWNER-ACTION | PHASE_C_REPORT §5.4 | Owner decision (UNVERIFIED whether decided) |
| DEF-D02 | Obsidian customer_input_schema | FIXED (10-02) | PHASE_D_REPORT_2026-10-02:203 | — |
| DEF-D04 / REQ-FLX-04 | Dual-phone physical QR scan | BLOCKED (hardware) | PHASE_D_REPORT_2026-10-02:205 | Two-phone test |

### F. OWNER_REQUIREMENTS_LEDGER.md (202 lines; 61 REQ rows + 5 OPS/SEC)
Rows marked DONE (≈54) are **Antigravity-self-certified 10-02**. PHASE_D_RECONCILIATION_2026-09-30:15 already rejected several DONE claims (STR-02/07/10, MEM-02/03, FLX-02) as lacking live evidence, so treat ledger "DONE" as UNVERIFIED unless re-proven. Non-DONE rows:
| ID | Title | Status | Evidence | What remains |
|---|---|---|---|---|
| REQ-PAY-06 | HitPay LIVE switch | OWNER-ACTION | ledger:53 | Keys + flip |
| REQ-TLG-04 | Auto playoff progression | BACKLOG | ledger:78 | — |
| REQ-FLX-04 | Dual-phone acceptance | BLOCKED | ledger:90 | — |
| REQ-CHT-01 | WhatsApp-grade chat/unread | OPEN (PARTIAL) | ledger:124 | — |
| REQ-NOT-02 | FCM web push | OPEN (PARTIAL) | ledger:168; push_dispatch_attempts=0 | FU-9 |
| REQ-UUX-04 | WCAG AA via axe | **Conflict** — ledger says DONE; WB 10-05 §1-I says "axe scan not run" | ledger:159 vs WB:74 | Re-run axe |
| REQ-MEM-03 / D5 | Plus Locker discount intent | OWNER-ACTION | WB D5: Plus sees list price; intent unclear | Owner confirms whether Plus gets a Locker % |
| REQ-STR-01 | Store sellable | Partly proven | Physical guest checkout proven 10-02. Digital/free/external never | FU-8 |
| Phase C 10-04 §3 open | Matchmaking ("find partner"), prayer-aware create/propose, clubs redesign, SEO articles, light mode/RTL audit | OPEN (backlog) | PHASE_C_REPORT:58-63 | — |

### G. Regressions
- **None found.** 34/34 pinned tests pass at a4888e3c2. No Lovable/bot commits after a4888e3c2 (git log). Negative control: F-001 was never fixed, so its recurrence is OPEN, not REGRESSED.
- Watch-item (UNVERIFIED): the global `mutations.throwOnError:false` (D-03) changes error behaviour app-wide. Any mutation call site that relied on the error boundary now fails only via toast or report.

## Counts (52 tracked lines; grouped rows counted once)
- FIXED+LIVE (DB or bundle verified): 8 — F-008, F-009, F-009b, F-010, F-014, F-012, TRUST-STRIP, DEF-D02
- FIXED-LIVE-UNTESTED (in prod build, no post-publish browser proof): 10 — F-003, F-004, F-007, F-011, D-01..D-04, EMAIL-409, UI-MOJIBAKE
- FIXED-DB-ONLY / historical: 3 groups — Phase C 09-30 repairs, C1–C10 set, SQL-04
- OPEN: 17 — F-001, F-002, F-005, F-013, FU-1, FU-4, FU-8, FU-9, FU-10, FU-12, C8, MEM/STD P2 backlog, REQ-CHT-01, REQ-NOT-02, REQ-UUX-04 conflict, REQ-STR-01 partial, Phase C 10-04 backlog
- OWNER-ACTION: 8 — F-006, FU-5, FU-6, FU-11/REQ-PAY-06, PC-OWN-4, Plus discount intent, Publish-smoke sign-off, C11/C12 accept
- BLOCKED/BACKLOG: 3 — REQ-FLX-04/DEF-D04, REQ-TLG-04, C8 (also counted under OPEN)
- REGRESSED: 0

STATUS: COMPLETE
