# ILWIR SPORTS — Auth everywhere, admin blank/500, MCP full control, Phase D v4

**Date**: 2026-10-08
**Scenario**: End-to-end delivery (audit → implementation → gate → push)
**Members involved**: Investigator (auth matrix) + QA & Release (Phase D v4 prompt) + implementation teammates mcp-dev and auth-dev. The lead orchestrated, verified and pushed.

---

## 📌 TL;DR
- Overall: 🟡 **Conditional pass**. All code is on `main` = `959e6a5a0` and passed the push gate (tsc, guard tests, diff review, and a production build when shared boundaries change). Production is still on `3a17ffe1c` until the owner presses **Publish**.
- The Google/Apple sign-in failure in the owner's photos is root-caused from the database: all 44 broker sessions before the fix were never adopted by the browser. The fix is live, but it is **UNVERIFIED** because 0 real sign-ins have happened since.
- The first blank-`/admin` fix caused a live regression (intermittent 500). It is fixed and pushed.
- Blockers that need the owner: Publish; turn **email confirmation ON** (account pre-hijack risk); remove 2 stray admins; set the HitPay webhook salts.

## 🎯 Key conclusions

| Item | Content |
|---|---|
| Go / No-Go | 🟡 Conditional Go: Publish `959e6a5a0`, then do one real Google and one real Apple sign-in |
| Severity | 🔴 1 (admin 500, fixed) / 🟠 5 (auth F2, F3a, F3b, F5; F4 is an owner setting) / 🟡 3 (F6, F7, F8) / 🟢 F9 native-only |
| Action items | 9 |
| Owners | Owner: Publish + settings · Engineering: F7 nonce, Capacitor OAuth, refund e2e |

## 1. Member conclusions

### 🔧 Investigator: auth scenario matrix (Google / Apple / email)
- Production already served `3a17ffe1c` (it includes the OAuth fix `819bfee15`), and the bundle marker was confirmed. In the database, **44/44 broker sessions never refreshed** before the fix. The newest Google and Apple users are stuck at `onboarded=false`.
- Passing live: cancel/access_denied, bare callback, bad code, open-redirect blocking, expired reset link, `/signup` alias, and the preview A-B-A guard.
- Failing: a malformed token left the callback spinning forever (F2). Two Google entry points used Supabase-native OAuth, which returns 400 (F3). There was no detection of in-app webviews (F5). The signup copy referred to a 6-digit code that is never sent (F8). The callback never verifies the OAuth `state` parameter, a login-CSRF risk (F7). Capacitor origins are rejected by the broker (F9).
- Also caught the live **/admin 500 regression** from the first blank-page fix.

### ✅ QA & Release: Phase D v4 prompt
- `evidence/store-first/PHASE_D_PROMPT_2026-10-08_V4_TEAM.md` has 19 sections and about 103 cases, with AUTH first (A1–A20). The other lanes are GATE, SESSIONS, STORE, PAY, MCP, MEMBERSHIPS, FLEX, TEAM, PUSH, EMAIL, SECURITY, DESIGN/I18N and SEO. Finding IDs start at **D-055**.
- Step 0 marks items as BLOCKED-ON-PUBLISH, not FAIL, when the live SHA is older than the build under test. The lead resolved 2 of its 3 UNVERIFIED table names: `memberships`, and the `oauth-callback` error source.

## 2. Delivery list

| Commit | Change | Proof |
|---|---|---|
| `ce157030b` | Gate: `src/server.ts` and the shell guard count as build boundaries | Push gate OK |
| `cf07346fa` | MCP 94→103 tools: `host_remove_player`, `host_delete_session` (only never-used future sessions; the live FK audit is recorded in the code), `host_mark_refund`, `store_list_orders`, `store_get_order`, `store_update_order_status`, `store_refund_order` (sandbox, idempotency key, status returned verbatim), `store_sales_report` (paid orders only), `store_bulk_update_products` (through the product authority) | 21 new tests; 207/207 MCP tests; tsc 0; production build OK |
| (PHASE_D v4) | Phase D v4 prompt | 19 sections |
| `29fe13aa0` | **/admin intermittent 500 fixed.** Every failure mode retries, then serves a capped self-reload page with "Try again". Gate: `src/lib/mcp/**` is treated as server-only; R7 only flags status filters/writes; R1 ignores regex lines in tests | New stream-error tests; gate negative controls (`.eq/.in/.update` with `'paid'` are still blocked); production build OK |
| `959e6a5a0` | **Auth**: the callback never hangs (F2), uses href+replace navigation (F6); admin Google login and Settings Connect Google go through the Lovable broker (F3); in-app webview "Open in browser" banner (F5); autoconfirm signup copy and dead OTP box removed (F8); 4 keys × 7 locales | Negative control: the new callback test **fails on the old code** and passes on the fix. 17 entry-point tests. 52 auth/i18n files and 523 tests pass. tsc 0 |

**Rollback:** each commit is self-contained, so `git revert <sha>` works on any of them. Production can be rolled back in the Lovable version history to `3a17ffe1c`.

## ✅ Actions

| # | Action | Owner | Urgency |
|---|---|---|---|
| 1 | Publish in Lovable, then check that `/version.json` = `959e6a5a0` and run 10 cold loads of `/admin/login` (expect 0 × 500) | Owner | P0 |
| 2 | Do one real Google and one real Apple sign-in on a phone, then run the proof SQL in the auth matrix §5 | Owner / QA | P0 |
| 3 | Turn **ON** email confirmation (Lovable Cloud → Auth). This closes pre-hijack via Google auto-link | Owner | P1 |
| 4 | Remove admin from `qa-admin@` and `e2e-accept-20260923-user2@`; rotate the cron secret (unchanged since 2026-06-14) | Owner | P1 |
| 5 | Set `HITPAY_SANDBOX_WEBHOOK_SALT` to all endpoint salts, comma-separated, then run the sandbox refund of order `26ba7c6d` (`store_refund_order` or admin) | Owner → Eng | P1 |
| 6 | Hand the Phase D v4 prompt to the test team | Owner | P1 |
| 7 | F7 login-CSRF nonce. Trade-off: it breaks "finish sign-in in another browser" | Owner decides → Eng | P2 |
| 8 | Call `queryClient.clear()` on sign-out (shared-device cache) | Eng | P2 |
| 9 | Capacitor OAuth: `server.url`, or `@capacitor/browser` plus the real assetlinks/AASA values. Only needed if the native app ships | Eng | P3 |

## ⚠️ Known limitations
- No MCP tool has been run end-to-end against the live DB. Phase D v4 lane C8/C9 covers that.
- iOS PWA OAuth and the Safari 7-day ITP storage cap are platform limits and remain UNVERIFIED on a device.
- FCM delivery is still unproven (0 push dispatch attempts ever). Team League is blocked by 0 organizers.

## 📚 Member output index
- Investigator: `evidence/store-first/phase-d/auth-matrix-2026-10-08.md`
- QA & Release: `phase-c-0929/evidence/store-first/PHASE_D_PROMPT_2026-10-08_V4_TEAM.md`
- Handoff: `phase-c-0929/HANDOFF.md` (top entry, 2026-10-08 01:40)

> This report was produced with AI assistance by the Software Workshop team. Key decisions should be reviewed by the engineering owner.
