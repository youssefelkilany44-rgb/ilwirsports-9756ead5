# PHASE D v4 — Live Team Acceptance Report of ILWIR SPORTS (Spec 015 + 016 + 017 + auth/admin fixes)

**Date:** 2026-10-08 (MYT)
**Target:** https://ilwirsports.app
**Live build at run start:** `a809e5c745ee7916d994d8192f22c66374d08f0d` (== `origin/main` tip, verified ≥ `ce157030b`)
**Live build re-checked 2026-10-08 ~17:50 MYT:** `version.json` now returns `"build":"unknown"`, `"branch":"edit/edt-91a590ce-…"` — see **D-098**
**Team:** `gstack-phase-d-v3` (lead = gstack-lead)
**Status:** ✅ **COMPLETE** — 16 lanes dispatched across 4 waves; 15 delivered reports. See §0 for the honest per-lane ledger.

---

## 0. Run status (honest ledger of what actually ran)

| Lane | Wave | Status | Report |
|---|---|---|---|
| AUTH | 1 | ✅ **DONE** | `evidence/store-first/phase-d-v4/auth/lane-AUTH-v4.md` |
| SESSIONS | 1 | ✅ **DONE** | `evidence/store-first/phase-d-v4/sessions/lane-SESSIONS-v4.md` |
| STORE | 1 | ✅ **DONE** | `evidence/store-first/phase-d-v4/store/lane-STORE-v4.md` |
| PAY | 1 | ✅ **DONE** | `evidence/store-first/phase-d-v4/pay/lane-PAY-v4.md` |
| MCP-ChatGPT | 2 | ✅ **DONE** | `evidence/store-first/phase-d-v4/mcp-chatgpt/lane-MCP-chatgpt-v4.md` |
| GATE | 2 | ✅ **DONE** | `evidence/store-first/phase-d-v4/gate/lane-GATE-v4.md` |
| MEMBERSHIPS | 2 | ✅ **DONE** | `evidence/store-first/phase-d-v4/memberships/lane-MEMBERSHIPS-v4.md` |
| PUSH | 2 | ✅ **DONE** | `evidence/store-first/phase-d-v4/push/lane-PUSH-v4.md` |
| TEAM | 3 | ✅ **DONE** (T1/T3 PASS, T2/T4 FAIL — 3× P1) | `evidence/store-first/phase-d-v4/team/lane-TEAM-v4.md` |
| EMAIL | 3 | ✅ **DONE** (E2/E4/E6/E7 PASS; E1 FAIL, E3/E5 BLOCKED) | `evidence/store-first/phase-d-v4/email/lane-EMAIL-v4.md` |
| FLEX | 3 | ✅ **DONE** (F1–F7 **all PASS**) | `evidence/store-first/phase-d-v4/flex/lane-FLEX-v4.md` |
| MCP-Gemini | 3 | ✅ **DONE** (tool-level C1–C4 PASS; assistant-UI BLOCKED) | `evidence/store-first/phase-d-v4/mcp-gemini/lane-MCP-gemini-v4.md` |
| SECURITY | 4 | ✅ **DONE** (S1–S5 + all guards PASS; S6 BLOCKED owner) | `evidence/store-first/phase-d-v4/security/lane-SECURITY-v4.md` |
| SEO | 4 | ✅ **DONE** (O1/O2/O4/O5/O7 PASS; O3/O6 partial) | `evidence/store-first/phase-d-v4/seo/lane-SEO-v4.md` |
| DESIGN/I18N | 4 | ✅ **DONE** (0 overflow · RTL clean · 0 missing keys · LCP>4 s ×4) | `evidence/store-first/phase-d-v4/design/lane-DESIGN-v4.md` |
| retest of Wave 1–3 FAILs | 4 | ⬜ not run — see §6 (open items) | — |

---

## 1. Step 0 preflight (lead) — 🟢 GREEN

| Check | Expected | Actual | Verdict |
|---|---|---|---|
| Live build ≥ `ce157030b` | yes | `a809e5c74` (== main tip at run start) | ✅ |
| Key commits in live | 819bfee15, 3a17ffe1c, 3d4464b16, aadff6565, a7ba57050 | all IN live | ✅ |
| `count(*) user_roles where role='admin'` | 2 | **2** | ✅ |
| `has_function_privilege('authenticated','public.flex_void_match_effects(uuid)','execute')` | false | **false** | ✅ |
| Outbox drain (`support_delivery_jobs` / `store_paid_delivery_jobs`) | none queued | **0 queued** (8 store `failed` flagged) | ✅ |
| Webhook health (2 h) | no "Invalid signature" | 0 rows (no traffic) | ⚠️ inconclusive |

---

## 2. Verdict — HitPay live flip

### 🔴 NO-GO

| # | GO condition | Status |
|---|---|---|
| 1 | 0 open P0/P1 in AUTH, GATE, SESSIONS, STORE, PAY | ❌ **FAIL** — **D-096 (P0)**, **D-095 (P1)**, **D-135 (P1)** |
| 2 | B7 refund PASS (incl. order `26ba7c6d`) | ❌ **FAIL** — blocked at the credential gate; row `3f848daa` stuck `UNVERIFIED` |
| 3 | §7.2 header deliveries verify | 🚫 **BLOCKED (owner)** — no salt, no traffic |
| 4 | C1–C4 PASS in at least one assistant | 🚫 **BLOCKED — no assistant is automation-reachable.** ChatGPT: `chatgpt.com` **403** to headless. Gemini: reachable (200) but behind a sign-in wall, and **Edge v154 App-Bound Encryption (ABE) blocks cookie decryption** — verified 3 ways with a negative control (non-auth cookies decrypt fine). Tool-level C1–C4 pass via a real OAuth 2.1+PKCE harness, but the condition is worded *"in at least one assistant"*, so it cannot be claimed. |
| 5 | A17 A-B-A PASS | ✅ **PASS** (video evidence) |

### 🟢 Auth sub-verdict: GO (with caveats)
A5, A7, A8, A9, A10, A11, A12, A13, A16, **A17**, A18, A19, A20 **PASS**. A1–A4 + A15 real-device **BLOCKED (owner: no QA Google/Apple identity)**. A6 **N/A** (`mailer_autoconfirm=true`).

---

## 3. Lane results (all waves)

| Lane | Verdict | Self-score | Headline |
|---|---|---|---|
| **AUTH** | ⚠️ PASS (caveats) | 9/10 | A17 A-B-A leak gate PASS (video, 0 frames). A11 telemetry + negative control. Google/Apple BLOCKED (owner). |
| **SESSIONS** | ✅ PASS | 9/10 | S1–S20, 64 artifacts. Slug aliases (`aadff6565`), waitlist promotion, QR countdown, host guards verified. S2 paid BLOCKED. |
| **STORE** | ⚠️ FAIL (P0 env) / PASS (ops) | 8/10 | B6 fulfilment admin→buyer verified. B8 edit-to-live **10.3 s**. B9 10/10 clean. B1/B3/B4/B5/B7/B10 blocked by D-096. |
| **PAY** | ⚠️ FAIL (P0 env) / PASS (integrity) | 8/10 | §7.1 100% form-hmac valid. §7.3 cross-env guard PASS. §7.4 sandbox 42 / live 0. D-053 fix confirmed live. |
| **MCP-ChatGPT** | ⚠️ PASS (tools) / FAIL C5 | 9/10 | 103 tools; all 9 "missing" tools present. C1/C3/C4 PASS. C5 FAIL (D-138). Assistant-UI BLOCKED. |
| **MCP-Gemini** | ⚠️ tool-level PASS / UI BLOCKED | 9/10 | Reproduced D-135 independently + corrected the line to `payment-qr-payload.ts:100`. |
| **GATE** | ✅ PASS (G1 headline) | 7.5/10 | **36-row feature × tier matrix, 0 mismatches** vs `PERK_MIN_TIER`. G5/G6/G7/G8 PASS. G3/G4 BLOCKED. |
| **MEMBERSHIPS** | ⚠️ PASS (read-only) | 8.5/10 | Prices match; F-008 dedup verified; cron boost verified. MB3 BLOCKED. D-176 money-adjacent. |
| **PUSH** | ✅ PASS | 8/10 | Desktop + **Android PWA lock-screen push proven**; first-ever `push_test` click. P3/P4 BLOCKED. |
| **FLEX** | ✅ PASS | 8/10 | **F1–F7 all PASS.** D-042/D-043/D-050/D-006 all verified live. New P1 D-236. |
| **TEAM** | ⚠️ T1/T3 PASS, T2/T4 FAIL | 7.5/10 | Organizer path **exists**. **3× P1**: D-255 (Team HQ 500), D-256 (readiness 403), D-257 (MCP readiness broken). |
| **EMAIL** | ⚠️ E2/E4/E6/E7 PASS | 7/10 | **2× P1**: D-275 (receipts drop money lines), D-276 (permanent delivery failure). |
| **SECURITY** | ✅ PASS | 9/10 | **273/273 tables RLS-on**; 12/12 `session_guard_required` + negative control; cron secret unreadable. |
| **DESIGN/I18N** | ✅ PASS | 8.5/10 | **0 horizontal overflow** across 15 screens; RTL clean (9/9 chevrons mirrored); 0 missing i18n keys. All 4 LCP > 4 s. |
| **SEO** | ⚠️ O1/O2/O4/O5/O7 PASS | 6/10 | 359 sitemap URLs. hreflang incomplete. **D-344 corroborates D-098.** |

---

## 4. Defect ledger (D-055+)

| ID | Sev | Lane | Title | Evidence | Suspected file:line |
|---|---|---|---|---|---|
| **D-096** | 🔴 **P0** | STORE + PAY | **Live sandbox checkout AND refunds are down — the API-key salt is missing from the live runtime.** Checkout shows *"HitPay is in sandbox mode but has no `HITPAY_SANDBOX_SALT` or `HITPAY_SALT` configured."* Live `/admin/payments-health` = **API KEY Configured · WEBHOOK SALT Absent · Fails Closed**. Root cause: `resolveHitpayCredentials` needs `["HITPAY_SANDBOX_SALT","HITPAY_SALT"]`; the owner's saved secret is named `HITPAY_SANDBOX_WEBHOOK_SALT` (**a different variable**) **and** has not been published to live. | `store/b1-paysec-clicked-1440.png`, `store/b1-v4.log`, `pay/` | `src/lib/hitpay-mode.ts:74–107` |
| **D-095** | 🟠 **P1** | STORE | Free digital claim fails — client sends `shipping: null`, server Zod is `.optional()` (not `.nullable()`) → `invalid_type`. | `store/b2c-after-confirm.png`, `store/b2c-v4.log` | `src/components/store/useAddToCartFlow.ts:275` + `src/lib/store/free-claim.functions.ts:55` |
| **D-135** | 🟠 **P1 — CONFIRMED ×2** | MCP (ChatGPT **+ Gemini**, ≡ D-215) | `host_upload_payment_qr` refuses the owner's live DuitNow QR. **Sharpened proof:** raw payload begins `00020201021126690014A0000006150001010658`; stored CRC `8BF9` == computed `8BF9`; a `000201` variant would require `C85E` → **the parser is the bug, not the QR**. PayNet V1.5 lists `000202` ("Version 02") as standard. **Gemini independently reproduced it** (valid `000202` → `[not_payment_qr]`, while `000201` verifies) and **corrected the line**: the isolation is the version field at **`src/lib/payment-qr-payload.ts:100`** (ChatGPT's cited line 87 was off), plus `qr-validator.ts:202`. | `mcp-chatgpt/`, `mcp-gemini/` | `payment-qr-payload.ts:100`, `qr-validator.ts:202` |
| **D-216** | 🟡 P2 | MCP (Gemini) | QR decode failure → the **vision fallback returns a hallucinated host** (`maps.google.com`, `qrs.ly`, `m.youtube…`) — **even for images on the app's own storage**. Generalises D-136; the same PNG decodes locally with jsQR. | `mcp-gemini/` | vision fallback |
| **D-217** | 🟢 P3 | MCP (Gemini) | MCP-created sessions have `slug=null` → share link is the raw id (confirms D-139). | `mcp-gemini/` | session create |
| **D-138** | 🟠 **P1** | MCP | **`host_edit_session` shifts the session time by +8 h.** It stores a bare MYT ISO string as UTC → the OG card showed *"Fri 9 Oct, 5:30 am"* for a 9:30 pm MYT session; re-editing with an explicit `+08:00` produced the correct *"Thu 8 Oct, 9:30 pm"*. | `mcp-chatgpt/` | `host_edit_session` |
| **D-136** | 🟡 P2 | MCP | Vision fallback hallucinated hosts (`arweave.net`, `v.qq.com`, `wa.me`). | `mcp-chatgpt/` | vision fallback |
| **D-139** | 🟢 P3 | MCP | Slug is null on MCP-created sessions. | `mcp-chatgpt/` | session create path |
| **D-140** | 🟢 P3 | MCP | Promo banner is not SSR'd. | `mcp-chatgpt/` | store banner |
| **D-176** | 🟠 **P2 (money-adjacent)** | MEMBERSHIPS | **The "Manage" CTA on a lower tier starts a paid downgrade AND cancels the current subscription at the provider — with no confirmation dialog.** A mis-tap can cancel a live membership. | `memberships/` | `/membership` upgrade surface |
| **D-175** | 🟡 P2 | MEMBERSHIPS | Billing page shows no card brand (MB6 spec gap). | `memberships/` | `/membership/billing` |
| **D-178** | 🟡 P2 | MEMBERSHIPS | Membership pages are English-only in `ms`/`ar` (RTL itself is correct). | `memberships/` | locale files |
| **D-177** | 🟢 P3 | MEMBERSHIPS | No proration / switch / next-charge copy on the upgrade surface. | `memberships/` | `/membership` |
| **D-179** | 🟢 P3 | MEMBERSHIPS | Mid-cycle joiners get no monthly boost until the 1st of the next month. | `memberships/` | cron `expire-club-memberships` |
| **D-196** | 🟡 P2 | PUSH | `delivered_at` is unreachable for standard `notification_history` rows — the SW guard expects NULL but inserts default to `now()`. Clicks do work. | `push/` | SW delivery stamp |
| **D-198** | 🟡 P2 | PUSH | **False-success toast** "Push enabled · device registered" when the persist is skipped (no session) — **zero rows created**, user told it worked. | `push/` | push registration |
| **D-195** | 🟢 P3 | PUSH | Token `platform` flip-flops `android-pwa` ↔ `web` (last writer wins; admin shows WEB for a PWA). | `push/` | `fcm_tokens` |
| **D-197** | 🟢 P3 | PUSH | A fresh desktop token vanished 10:17→10:29 with no audit trail on token deletes. | `push/` | `fcm_tokens` |
| **D-155** | 🟡 P2 | GATE | `PerkGate` / `EarlyAccessGate` upsell shows **no MYR price** and its CTA goes to `/membership` with **no tier anchor** (clubs/sessions do use the hash). | `gate/` | `PerkGate.tsx:44–66`, `EarlyAccessGate.tsx:93` |
| **D-157** | 🟡 P2 | GATE | Checkout failure UX: raw HitPay config message, then a ~20 s misleading *"Opening secure checkout…"* overlay. | `gate/` | `membership.tsx:318,324–334` |
| **D-156** | 🟢 P3 | GATE | Duplicated brand string "Unlock with ILWIR ILWIR+". | `gate/` | `PerkGate.tsx:58` |
| **D-158** | 🟢 P3 | GATE | Recurring React #418 hydration mismatch on membership/session/onboarding (5×). | `gate/` | hydration |
| **D-255** | 🟠 **P1** | TEAM | **Team HQ page collapses to "Something went wrong."** — `Could not find a relationship between 'league_team_players' and 'profiles'` (the FK points at `auth.users`, not `profiles`). Roster **MIN** is enforced live; **MAX is unreachable** because the page dies. | `team/` | Team HQ query / FK |
| **D-256** | 🟠 **P1** | TEAM | **Season-close readiness crashes admin + console** — `permission denied for function list_public_league_teams` (**`service_role` lacks EXECUTE**). | `team/` | `list_public_league_teams` grants |
| **D-257** | 🟠 **P1** | TEAM | **MCP `admin_season_close_readiness` is broken** — `column league_seasons.end_date does not exist`, and it reads a non-existent `league_matches`. | `team/` | season-close readiness |
| **D-258** | 🟡 P2 | TEAM | No captain invite / player accept flow. | `team/` | team roster |
| **D-259** | 🟡 P2 | TEAM | Cross-team duplicate player allowed. | `team/` | roster constraints |
| **D-260** | 🟡 P2 | TEAM | Team League pages are English-only in `ms`/`ar`. | `team/` | locale files |
| **D-261** | 🟢 P3 | TEAM | Misleading copy on the team-league surface. | `team/` | copy |
| **D-262** | 🟢 P3 | TEAM | React #418 hydration mismatch. | `team/` | hydration |
| **D-275** | 🟠 **P1** | EMAIL | **All order + membership receipts silently drop Subtotal / Discount / Shipping.** The receipt query selects a **non-existent** `orders.discount_cents` → live REST `400 / 42703`; local render shows `HAS 'Subtotal': false`. | `email/raw`, `email/render` | `src/lib/guest-account.server.ts` (`fetchOrderBreakdownWith`) |
| **D-276** | 🟠 **P1** | EMAIL | **Paid-status orders whose only payment is `pending` fail delivery permanently** — 8 `store_paid_delivery_jobs` stuck at `attempts=5`, `failed`, `store_paid_payment_unavailable` (orders `fcbcbedc`, `26624c92`). Buyer never gets a receipt. | `email/raw` | `src/lib/store-paid-delivery.server.ts` (`resolvePaidOrder`) |
| **D-277** | 🟡 P2 | EMAIL | Production mail is sent to **real owner Gmail addresses** (test hygiene / PII). | `email/` | mailer config |
| **D-236** | 🟠 **P1** | FLEX | **Admin "Force Confirm Match" is a half-resolution.** The match flips to `confirmed` but the result stays `pending_confirm`, **no ratings are applied and nobody is notified** — empirically proven, in contrast to the working `organizerResolveDispute` path. | `flex/` | staff force-confirm |
| **D-235** | 🟡 P2 | FLEX | Console Disputes tab shows "Side A/B" instead of player names (`profiles.id` vs `flex_players.id` key mismatch). | `flex/` | console disputes |
| **D-237** | 🟢 P3 | FLEX | Organizer console not localised (English labels under ms/ar). | `flex/` | console i18n |
| **D-238** | 🟢 P3 | FLEX | React hydration error #418 on console routes. | `flex/` | hydration |
| **D-295** | 🟡 P2 | SECURITY | 8 anon-callable SECDEF read functions still lack an inline auth predicate (incl. `has_role`). Core P0 (`get_cron_secret`, `award_golden_session_tier_bonus`, `flex_void_match_effects`) **is** revoked. | `security/raw/DB-EVIDENCE.md` | SECDEF grants |
| **D-296** | 🟢 P3 | SECURITY | `transfer_club_ownership` is EXECUTE-able by `anon`. | `security/` | function grants |
| **D-297** | 🟢 P3 | SECURITY | No `ALTER DEFAULT PRIVILEGES … REVOKE EXECUTE` in `public` (future-drift durability). | `security/` | default privileges |
| **D-298** | 🟢 P3 | SECURITY | `.claude/settings.local.json` contains a `Bash(claude *)` allow rule (local tooling hygiene). | `security/` | local settings |
| **D-335** | 🟡 **P2** | SEO | **hreflang is incomplete on canonical pages** — they emit only `en-MY`, `ms-MY`, `x-default`; **`ar`, `id`, `tr`, `ur`, `fr` are absent**. The full 35-entry set exists only on locale-prefixed pages. | `seo/` | `src/routes/__root.tsx:307–312` |
| **D-337** | 🟡 **P2** | SEO | **`/store`, the PDP and `/login` emit ZERO hreflang tags.** | `seo/` | route head config |
| **D-338** | 🟡 P2 | SEO | `/leagues/<id>` has **no canonical** and returns **HTTP 200 for a soft-404**. | `seo/` | league route |
| **D-339** | 🟡 P2 | SEO | `/sessions/<id>` has no canonical. | `seo/` | session route |
| **D-344** | 🟡 **P2 (corroborates D-098)** | SEO | **`version.json` `build:"unknown"`; the live commit `a809e5c` is NOT an ancestor of HEAD — the served source is unreproducible.** Independently confirms the lead's D-098: the production domain is serving an un-published/editor build. | `seo/` | deployment |
| **D-336** | 🟢 P3 | SEO | hreflang non-reciprocal, with a conflicting `x-default`. | `seo/` | `__root.tsx` |
| **D-340** | 🟢 P3 | SEO | `/session/<bad>` soft-404. | `seo/` | session route |
| **D-341** | 🟢 P3 | SEO | PDP `og:image:type=jpeg` while the actual image is `.webp`. | `seo/` | PDP head |
| **D-342** | 🟢 P3 | SEO | No locale URLs in the sitemaps. | `seo/` | sitemap gen |
| **D-343** | 🟢 P3 | SEO | `sitemap-uk.xml` is empty. | `seo/` | sitemap gen |
| **D-315** | 🟡 **P2** | DESIGN | **Mobile LCP > 4 s on all four surfaces** (Slow-4G 150 ms/1.6 Mbps + 4× CPU): home **5380 ms**, session **19690 ms**, PDP **4544 ms**, login **20486 ms**. CLS 0 everywhere. | `design/` | perf |
| **D-316** | 🟡 **P2** | DESIGN | **Payload 4.3–7.0 MB** per page. | `design/` | bundle |
| **D-319** | 🟡 **P2** | DESIGN | **68 sub-44 px tap targets** across 15 screens (home 4, onboarding 1, store 1, PDP 1, leagues 4, league 3, console 10, session 13, profile 26, settings 4, membership/overview 1). *(227 further hits are `.tap-44` `::after`-expanded = PASS.)* | `design/` | tap targets |
| **D-317** | 🟡 P2 | DESIGN | PDP **INP 560 ms** (others 168/120/72 ms). | `design/` | perf |
| **D-318** | 🟢 P3 | DESIGN | One latent unresolved dynamic i18n key (`store.kind.digitalDownload`) on a hidden node. | `design/` | i18n |
| **D-320** | 🟢 P3 | DESIGN | 15 controls below 24 px (WCAG 2.5.8). | `design/` | a11y |
| **D-321** | 🟢 P3 | DESIGN | The floating "Playbook" chip overlaps checkout fields. | `design/` | checkout layout |
| **D-055** | 🟡 P2 | AUTH | "Updated agreements" `LegalConsentGate` modal interrupts `/reset-password`. | `auth/` | `src/components/legal/LegalConsentGate.tsx:60` |
| **D-056** | 🟡 P2 | AUTH | Bare `/auth/callback` redirect takes ~8–12 s (target ≤5 s). | `auth/` | `src/lib/oauth-callback-session.ts:13` |
| **D-057** | 🟡 P2 | AUTH | New email signup does not backfill agreement versions into `profiles_private`. | `auth/` | `src/routes/login.tsx:490` |
| **D-075** | 🟡 P2 | SESSIONS | No UI button to delete an empty future session (MCP/API only). | `sessions/` | `src/components/sessions/ManageSessionSheet.tsx:480` |
| **D-076** | 🟡 P2 | SESSIONS | Dynamic SVG OG card renders kickoff time in UTC, not Asia/Kuala_Lumpur. | `sessions/` | `src/routes/api.public.og.session.$sessionId.ts:68` |
| **D-097** | 🟡 P2 | STORE | Mobile PDP sticky bar measures 81 px at 375 px (spec ≤80 px). | `store/b11-*` | `src/components/store/ProductDetail.tsx` |
| **D-117** | 🟢 P3 | PAY | Misleading "payment being confirmed" copy on an unpaid pending order. | `pay/` | order status copy |
| **D-077** | 🟢 P3 | SESSIONS | No dedicated QA sandbox merchant DuitNow QR asset in the repo. | `sessions/` | test fixtures |
| **D-078** | 🟢 P3 | SESSIONS | Venue-picker pin disclosure needs excessive scrolling at 375 px. | `sessions/` | `VenuePickerSheet.tsx` |
| **D-098** | 🟡 **P2 (deployment hygiene)** | LEAD | **The production domain is serving an un-published/editor build.** `https://ilwirsports.app/version.json` now returns `"build":"unknown"`, `"branch":"edit/edt-91a590ce-…"` (at run start it was `a809e5c74` / `__orphan__`). A publish appears to be required. | `curl version.json` | n/a |

---

## 5. Owner action list (names only — never values)

| # | Action | Where |
|---|---|---|
| 1 | 🔴 **Add `HITPAY_SANDBOX_SALT`** — the **API-key salt** shown beside `HITPAY_API_KEY` in HitPay Sandbox → **Settings → API Keys**. (Note: `HITPAY_SANDBOX_WEBHOOK_SALT` is a *different* variable and does not satisfy checkout.) | Lovable → Secrets |
| 2 | 🔴 **Click Publish** so the secrets reach the live runtime — the saved `HITPAY_SANDBOX_WEBHOOK_SALT` still reads **Absent** live, and `version.json` reports an editor branch. | Lovable → Publish |
| 3 | Reconcile the stuck `refund_requests` row `3f848daa-2cf0-4cd5-abf0-2c4c7ff6c705` (burned idempotency key `refund:26ba7c6d…:full`). | Owner / DBA |
| 4 | Provide a throwaway QA Google identity + QA Apple ID (A1–A4, A15). | Owner |
| 5 | **Provide an automation-usable AI-assistant session** (ChatGPT or Gemini) — both are currently unreachable to headless automation (chatgpt.com 403; Gemini behind a sign-in wall that Edge v154 ABE blocks). Without it, GO condition #4 cannot be satisfied by an agent. | Owner |
| 5 | Provide a QA sandbox merchant DuitNow QR asset (S2). | Owner |
| 6 | **Cleanup:** the QA team-league season `d23522de-…` was left `active` — D-256's crash blocked the revert inside the SELECT-only scope. Needs an owner-approved state change. | Owner / DBA |
| 7 | **Organizer capability:** `organizer_applications` = 0 and `can_organize` = 0/118 users. A path exists (`/become-organizer` renders; the admin door works), but **no real user can currently become an organizer** — decide whether to open it. | Owner |

---

## 6. SKILLS TABLE

| Lane | Skill / tool | How used | What it produced |
|---|---|---|---|
| AUTH | Playwright `chromium.launchPersistentContext` + `recordVideo` | Drove A5/A7/A8/A9/A10/A11/A16/A17/A18/A19/A20 | A17 video, HARs, 88 screenshots |
| AUTH | `mcp__lovable__query_database` (SELECT) | `auth.users`, `client_errors`, `one_time_tokens`, duplicate-email check | A5/A8/A11/A16 DB proof |
| SESSIONS | `mcp__lovable__query_database` (SELECT) | Verified `sessions`, `session_participants`, slug-alias triggers | S1–S20 DB proof |
| SESSIONS | Playwright + Android emulator (ADB/CDP) | Wizard, join, QR, offline | 64 screenshots |
| STORE | `qa` / `webapp-testing` / `e2e-testing` (Skill tool) | B1–B11 journeys | 60+ screenshots, `b9-admin-store-reloads.json` |
| STORE | `mcp__lovable__query_database` (SELECT) | `orders`, `refund_requests`, `payments` | B7 root cause |
| PAY | `hitpay` / `engineering-payments-billing-engineer` (Skill tool) | §7.1–§7.4 | `lane-PAY-v4.md` |
| MCP-ChatGPT | Live MCP endpoint via OAuth 2.1 + PKCE (DCR) | C1–C13 tool-level | 113 transcripts, `tools-list-admin.json` |
| MCP-Gemini | Live MCP endpoint via OAuth 2.1 + PKCE + browser reachability probes | C1–C4 tool-level; assistant-UI reachability | 33 transcripts, `gemini-blocker-notes.md` |
| GATE | `mcp__lovable__query_database` (SELECT) + Playwright | Gate matrix vs `PERK_MIN_TIER`; F-008 | 92 evidence files, 36-row matrix |
| MEMBERSHIPS | `mcp__lovable__query_database` (SELECT) + Playwright | `memberships`/`membership_tiers`/intents | pricing + intent proof |
| PUSH | Playwright + Android emulator (`dumpsys`) + SQL | Desktop + Android PWA lock-screen push | 10 screenshots, 9 diag JSONs |
| FLEX | Playwright + SQL | D-042/D-043/D-050/D-006 verification | 132 files (78 PNG) |
| TEAM | Playwright + SQL | Organizer capability + league lifecycle | 3× P1 |
| EMAIL | SQL + REST probes + template render | Receipt/delivery/reminder/bounce | `raw/`, `render/`, `shots/` |
| SECURITY | `security-review` / `security-sweep` (Skill tool) + SQL | ACLs, RLS, guards, refusals | `raw/DB-EVIDENCE.md`, `mcp-guards-results.json` |
| DESIGN/I18N | Playwright + CDP network shaping + a11y checks | 375px, RTL, i18n keys, Lighthouse | 178 PNG, 23 JSON |
| SEO | `curl` + XML/JSON-LD parsing (read-only, `lite`) | robots/sitemap/canonical/OG/JSON-LD/hreflang | 11 findings |

**Overall self-score (lead): 8/10** — 15 of 16 lanes delivered real, evidence-backed reports and the run correctly root-caused the P0 and 8 P1s. Deductions: the 429-driven restarts; the production domain serving an **un-published/editor build** (D-098/D-344) which makes file:line citations best-effort; and my own placeholder-file mistake, since corrected.

---

## 7. Open items / not done (honest)

1. **Wave 4 retest of Wave 1–3 FAILs** was **not run** — the payment-related FAILs (B1/B3/B4/B5/B7/B10, G3/G4, MB3, S2, C9-refund) are all blocked on the same owner action (D-096), so a retest before the salt is restored would reproduce identical results.
2. **A1–A4 / A15 real-device OAuth** — BLOCKED (owner: no QA Google/Apple identity).
3. **A14 / P3 native APK** — BLOCKED (no signed APK exists).
4. **P4 iOS PWA push** — BLOCKED (no iPhone).
5. **C1–C7 assistant-UI leg** — BLOCKED (no automation-reachable assistant).
6. **S6 / §7.2 webhook signature verification** — BLOCKED (owner: no salt, therefore no traffic).
7. **Cleanup:** QA team-league season `d23522de-…` left `active`; one pending membership intent for `qa+wb-free1` (auto-abandons in 30 min); `HITPAY_DEBUG` should be confirmed unset.

---

*Compiled by gstack-lead. All lanes reported; team idle.*
