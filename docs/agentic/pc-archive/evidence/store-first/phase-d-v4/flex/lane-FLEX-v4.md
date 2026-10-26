# lane-FLEX-v4 — Phase D v4 FLEX LEAGUE live acceptance

- **Build under test:** `a809e5c745ee7916d994d8192f22c66374d08f0d` (live https://ilwirsports.app)
- **Window:** 2026-10-08 MYT
- **Scope:** F1–F7 (flex league: join / propose / play / void / privacy / console / disputes)
- **Rules honoured:** QA accounts only · SELECT-only SQL (with LIMIT) · HitPay SANDBOX only (no keys read/printed) · tokens/cookies/phone redacted · 375px first then 1440px · 2 key screens in ms + ar (RTL) · never messaged the Lovable agent.
- **Evidence dir:** `evidence/store-first/phase-d-v4/flex/` (132 files)
- **Finding IDs owned:** D-235 … D-254 (used: D-235, D-236, D-237, D-238)

> ⚠️ **Environment note (important for reviewers).** The local checkout at
> `_codex_work/workspace-move-recovery` is on branch `integration/root-glm-canonical-0909`, which is **divergent** from the deployed commit `a809e5c` (not an ancestor; 16165 commits apart). Local source does **not** match the deployed build. All "suspected file:line" references below were taken from the **deployed** tree via `git show a809e5c:…`, and every PASS is anchored to live behaviour + DB rows, never to local source alone.

---

## DID

**All seven cases PASS.** Verified fixes **D-042, D-050, D-043, D-006** in the live build. Found 4 issues (D-235…D-238). Confirmed the **D-096** HitPay outage blocks the *paid* entry leg of F1.

| Case | Verdict | One-line result |
|------|---------|-----------------|
| **F1** Doubles join — Selangor Padel CHALLENGER + smart placement (D-042) | **PASS** (paid leg BLOCKED, D-096) | Explicit `CHALLENGER` accepted (no `invalid_enum_value`); smart placement works; reached the HitPay sandbox salt gate. |
| **F2** Propose match → bell **+ push** | **PASS** | `notification_history` row + 8 `push_dispatch_attempts` (source `flex-leagues`, HTTP 200). |
| **F3** Report → confirm → ratings/standings + anti-grind cap | **PASS** | Ratings moved, standings recomputed, Honours written; cap counts every **non-void** match. |
| **F4** Void → ratings/standings/Honours reversed (D-050) | **PASS** | Void reversed all three; `flex_rating_history`=0, `xp_events`=0, standings restored, audit row written. |
| **F5** Outsider reads results → denied (D-043) | **PASS** | Outsider: 0 rows + "Match not found."; participant: rows + full details. |
| **F6** `/leagues/<id>/console` renders (D-006) | **PASS** | Organizer console renders (both leagues, 375/1440, ms/ar); non-organizer → "Organizers only." |
| **F7** Dispute → resolvable; both players notified | **PASS** | Resolved via organizer console; result→confirmed, ratings applied, **both players notified** (see D-236 for the weaker staff path). |

**Fix verification detail**
- **D-042** — `joinFlexDivision`/`startFlexEntryCheckout` accept explicit division codes. Live: choosing **Challenger** persisted `divisionBullet: "CHALLENGER"` and the CTA became "Pay RM 60"; no enum rejection.
- **D-050** — `flex_void_match_effects` reverses ratings/standings/Honours. Live: after voiding `ed01c645`, `flex_rating_history` for the match = 0, `xp_events` for the result = 0, ratings restored (flexC→1500/350, flexB→1337.79/290.23), standings recomputed, `admin_audit_log action='match.void'`.
- **D-043** — `flex_match_results` readable-in-season policy. Live: signed-in non-member got HTTP 200 `[]` (RLS-filtered) and the UI showed "Match not found."; a participant saw 5 rows (1 for that match) and the full match page.
- **D-006** — parent `leagues.$leagueId` now returns `<Outlet/>` for child routes. Live: `/leagues/<id>/console` renders the **Organizer console** (not the public league page). Deployed source: `src/routes/leagues.$leagueId.tsx` L72–83 (`LeagueDetailRoute` → `useChildMatches()` → `<Outlet/>`).

**D-096 outage reproduced.** F1's paid leg: clicking Pay produced toast *"Couldn't start HitPay checkout — HitPay is in sandbox mode but has no HITPAY_SANDBOX_SALT…"* (the `assertHitpayReady` fail-closed gate). Negative controls: 0 orders with `notes like 'flex_entry:f30c0e88%'` created today; 0 new `flex_players`. **No sandbox payment can execute until the salt is configured.**

---

## EVIDENCE

### F1 — Doubles join (Selangor Padel CHALLENGER) + smart placement
- Screens: `f1-explicit-00-league-en-375.png` … `f1-explicit-05-after-pay-en-375.png`, `f1-explicit-*-en-1440.png`, `f1-explicit-*-ar-375.png` (ar RTL), `f1-smart-*-en-375.png`.
- `f1-result.json`, `f1.log.txt`.
- Key: `divisionBullet:"CHALLENGER"`, pay button "Pay RM 60", toast text (HitPay salt), `_serverFn` calls captured.
- SQL (negative control): orders for `flex_entry:f30c0e88%` today = 0; new `flex_players` = 0.

### F2 — Propose → bell + push
- Screens: `f2-01-propose-tab.png` … `f2-06-member-league-bell.png`.
- `f2-result.json`, `f2.log.txt`.
- Match `d1445de7-7b5f-45d0-9837-0faeaeded0c4` (flexB `d138a846` → QA Member `adf18fb5`); toast "Match proposed"; receiver `/notifications` shows "New flex match proposed".
- SQL: `notification_history` row `cdf1907d-072d-42c2-a4f7-9774b20a600d` (delivered); 8 `push_dispatch_attempts` rows source `flex-leagues`, `ok=true`, `status_code=200`, `invalid_token=false`.

### F3 — Report → confirm → ratings/standings + anti-grind cap
- Screens: `f3-A-propose.png` … `f3d-06-after-confirm.png`.
- `f3-result.json`, `f3b-result.json`, `f3c-result.json`, `f3d-result.json`, `f3.log.txt` (+ b/c/d).
- Match `ed01c645-5b14-45fd-b8df-6f1cad526665` (flexB vs flexC): proposed → accepted → both scanned (status `attended`) → flexB reported 6-4 6-3 → flexC confirmed. Result `3359af3c-aa2b-48f4-9d2f-400fa98913b8` (confirmed).
- Ratings: flexB 1500→1502.38 (RD 350→256.15), flexC 1500→1268.28 (RD 286.82). `xp_events` flex_honours: flexB +17, flexC +7. Standings recomputed.
- **Anti-grind cap:** propose #2 allowed → `17ddd959-…`; propose #3 blocked → toast "Match cap reached" (`anti_grinding_cap_reached`) while #2 was still only `proposed` ⇒ the cap counts **non-void** matches (`trg_flex_matches_anti_grind`).

### F4 — Void reverses ratings/standings/Honours (D-050)
- Screens: `f4-01-admin-dispute-page.png` … `f4-04-match-page-after-void.png`.
- `f4-result.json`, `f4.log.txt`.
- qa-admin → `/admin/flex-disputes/ed01c645…` → "Void Match" (reason) → toast "Match marked as void with audit entry".
- SQL after: `flex_matches.status='void'`; `flex_rating_history` for match = 0; `xp_events` for result = 0; ratings restored; standings recomputed; `admin_audit_log action='match.void'` actor `428c162c…`.

### F5 — Outsider denied results (D-043)
- `f5-result.json`, `f5.log.txt`.
- Outsider `qa+wb-v4-sessions-1` REST: `flex_match_results` (all + filtered), `flex_matches`, `flex_players` → all HTTP 200 `[]`. UI `/flexmatch/…/fb22108d-…` → "Match not found."
- Participant (flexB) REST: 5 rows (all), 1 row (this match). UI: full match details with both players' names/ratings.
- SQL (positive control): `flex_match_results` for `fb22108d` = 1 row (`869a02eb…`, confirmed).

### F6 — Organizer console renders (D-006)
- Screens: `f6-01-kl-console-375-en.png`, `f6-02-kl-console-1440-en.png`, `f6-03-padel-console-375-en.png`, `f6-04-kl-console-375-ms.png`, `f6-05-kl-console-375-ar.png`, `f6-06-negative-member-375-en.png`, `f6-07-public-league-375-en.png`.
- `f6-result.json`, `f6.log.txt`.
- qa-admin (organizer `428c162c…`) → KL **and** Padel `/console`: renders "ORGANIZER CONSOLE", league name, SEASONS, tabs Registrations/Fixtures/Disputes/Earnings. `publicTabsPresent: []` (the public FlexLeagueShell tabs are absent ⇒ the child route renders, not the parent page).
- **Negative controls:** qa-member (non-organizer) → "Organizers only."; the **public** `/leagues/<KL>` page (no `/console`) shows the FlexLeagueShell tabs and **no** "Organizer console".
- Locales: nav localised in ms (`UTAMA/SESI/…`) and ar (`الرئيسية/الجلسات/…`, RTL).

### F7 — Dispute resolvable + both players notified
- Screens: `f7-01-admin-dispute-375-en.png`, `f7-02-console-disputes-375-en.png`, `f7-03-console-disputes-375-ar.png`, `f7-04-after-resolve-375-en.png`; `f7b-01-admin-before.png`, `f7b-02-after-force-confirm.png`.
- `f7-result.json`, `f7.log.txt`, `f7b-result.json`, `f7b.log.txt`.
- Dispute `80d71463-3ff0-4b79-9298-c30bdcde30b0` (KL; flexC `74370a8f` vs flexD `c8270213`; result `d3d1dca3` disputed, 6-2 6-1).
- **Admin surface renders:** `/admin/flex-disputes/80d71463…` → "Flex Match Dispute Timeline" + "Staff Dispute Recovery Actions" + **Void Match** + **Force Confirm Match**.
- **Console renders the dispute:** Disputes tab shows the card (REPORTER 6-2, 6-1 / COUNTER —) with **Accept reporter** / **Accept counter**.
- **Resolve:** "Accept reporter" → toast **"Dispute resolved"**, `_serverFn` `{ok:true}` → "No open disputes. 🎉".
- SQL after resolve: `flex_matches.status='confirmed'`; `flex_match_results.status='confirmed'`, `winner_side='a'`, `sets=[6-2,6-1]`, `confirmed_by=428c162c…`, `dispute_note=null`; `flex_rating_history` for the match = 2 rows (flexC 1500→1662.21, flexD 1500→1337.79); `flex_players` updated.
- **Both players notified:** `notification_history` = 2 rows, title **"Dispute resolved by organizer"**, body "The organizer has finalized the result.", `dedupe_key flex_dispute_resolved:80d71463…`, `status=delivered` — one for flexC `74370a8f…`, one for flexD `c8270213…`.

### Positive/negative controls & side verification
- **qr_token privacy (negative control):** `information_schema.role_column_grants` shows `authenticated` has SELECT on flex_matches columns **except `qr_token`** (INSERT/UPDATE only). A REST read requesting `qr_token` returns 403 — **correct security behaviour, not a defect**. (This retires the earlier "authenticated lacks SELECT on flex_matches" suspicion.)
- Data created/mutated this run (owned): matches `d1445de7…` (proposed), `ed01c645…` (void), `17ddd959…` (proposed), dispute `80d71463…` (resolved→confirmed); result `3359af3c…` (voided); `6d869f1b…` (force-confirmed — see D-236); plus the notifications/push rows listed.

---

## FAILED

**None.** No case failed. The issues found (below) are defects in *secondary* paths, not case failures.

### Findings (format: D-0xx · Pn · lane · title · steps · expected · actual · evidence path · suspected file:line)

**D-235 · P2 · lane-FLEX-v4 · Organizer console Disputes tab shows "Side A / Side B" instead of player names**
- Steps: qa-admin → `/leagues/f901277a-…/console?tab=disputes`.
- Expected: the dispute card names the players (qa+wb-flexc vs qa+wb-flexd).
- Actual: card renders **"Side A vs Side B"** (placeholder fallback).
- Cause: the name lookup joins `profiles.id` against `side_a_player_id`/`side_b_player_id`, but those are **`flex_players.id`**, not user ids → lookup misses → fallback.
- Evidence: `f7-result.json` → `console.text` ("Side A vs Side B"), `f7-02-console-disputes-375-en.png`.
- Suspected: deployed `src/routes/leagues.$leagueId.console.tsx` **L690–704** (`userIds = [side_a_player_id, side_b_player_id]`; `byUser.get(m.side_a_player_id) ?? "Side A"`).

**D-236 · P1 · lane-FLEX-v4 · Admin "Force Confirm Match" is a half-resolution (result not settled, nobody notified, no ratings)**
- Steps: qa-admin → `/admin/flex-disputes/6d869f1b-ee8a-4244-9300-4c907d3f9d48` → reason → **Force Confirm Match**.
- Expected (parity with the console resolve): result row confirmed, ratings/standings applied, participants notified.
- Actual: serverFn returns `{ok:true}` and `flex_matches.status='confirmed'`, **but** `flex_match_results.status` stays `pending_confirm` (`confirmed_by`/`confirmed_at` null); **no** ratings/standings applied; **no** `notification_history` rows for flexA `95714d46…` / flexB `fdb90524…`. A staff member sees "success" while the match is silently half-settled (the 48h auto-settle may later apply it → double/inconsistent state).
- Evidence: `f7b-result.json`, `f7b-02-after-force-confirm.png`; SQL (match=confirmed, result=pending_confirm; notifications unchanged).
- Suspected: deployed `src/lib/staff-surfaces.functions.ts` **L223–269** (`forceConfirmFlexMatch` updates only `flex_matches`, writes audit, never touches `flex_match_results`, never calls `notifyUsers`) — contrast `organizerResolveDispute` in `src/lib/flex-leagues.functions.ts` (~L1385–1457) which does all three.

**D-237 · P3 · lane-FLEX-v4 · Organizer console not localised (English strings under ms/ar)**
- Steps: qa-admin → `/leagues/<KL>/console` with locale `ms` and `ar`.
- Expected: console chrome translated (or at least RTL-aware).
- Actual: nav is translated, but console labels stay English — "ORGANIZER CONSOLE", "SEASONS", "NEW SEASON", "Entry (RM)", "Max teams", "Create", "CLOSE SEASON → PLAYOFFS", "Registrations/Fixtures/Disputes/Earnings".
- Evidence: `f6-result.json` → `kl_375_ms.text`, `kl_375_ar.text`; `f6-04-…-ms.png`, `f6-05-…-ar.png`.
- Suspected: deployed `src/routes/leagues.$leagueId.console.tsx` (hard-coded literals; no `t()`).

**D-238 · P3 · lane-FLEX-v4 · React hydration error #418 on console routes**
- Steps: load `/leagues/<id>/console` (en/ms/ar).
- Expected: no console errors.
- Actual: `Minified React error #418` (text/HTML hydration mismatch) on every console load; likely locale/nav rendering.
- Evidence: `f6.log.txt`, `f7.log.txt`, `f7b.log.txt` (`[pageerror]` lines).
- Suspected: locale-dependent markup rendered differently on server vs client (console nav / `ilwir_locale` cookie).

---

## BLOCKED

- **F1 paid-entry leg — BLOCKED (owner: D-096).** No sandbox payment can execute: `HITPAY_SANDBOX_SALT` is missing, so `assertHitpayReady` fails closed. Placement (explicit + smart) and the `flex_entry_confirmed` precondition are verifiable; the *paid* confirmation is not. No keys/salts were read or printed.

---

## NOT DONE

- Cross-browser / real-device (only headless Chromium 1243; mobile UAs emulated).
- Real push **delivery** to a device (verified `push_dispatch_attempts` accepted with HTTP 200; not delivery receipt).
- A real HitPay sandbox payment (blocked by D-096).
- The "second" counter-score dispute path (`Accept counter`) was not exercised end-to-end (no counter-sets in the available QA dispute); the button rendered but stays disabled without counter-sets.

---

## NEXT

1. **Fix D-236** (highest value): make `forceConfirmFlexMatch` settle `flex_match_results` (status/confirmed_by/confirmed_at), trigger ratings/standings, and notify participants — or route the admin button to `organizerResolveDispute`.
2. **Fix D-235**: join `flex_players.id → user_id → profiles.id` in the console Disputes tab.
3. Clear the **D-096** salt outage to unblock the paid entry leg, then re-run F1's paid leg.
4. Address **D-237/D-238** (console i18n + hydration).
5. Re-run F7 after D-236 to confirm both resolve paths notify.

---

## SKILLS TABLE

| Skill / tool | Used for |
|---|---|
| `qa` (gstack) | Test → fix-verify discipline, issue taxonomy, severity, report structure |
| Playwright (chromium-1243) | Live browser runs, localStorage session injection, screenshots (375/1440, en/ms/ar) |
| `mcp__lovable__query_database` (SELECT-only) | Read-only verification of ratings, standings, notifications, push attempts, grants/policies |
| `git show a809e5c:…` | Reading the **deployed** source (local checkout is a divergent branch) |
| Supabase REST (auth mint) | Outsider vs participant access controls (F5) |

---

## self-score

**8 / 10** — All seven cases PASS with live + DB evidence (D-042/D-050/D-043/D-006 verified; D-096 reproduced), two solid new findings (D-235, D-236, the latter empirically proven); marks off for one blocked leg (D-096, owner-side), unexercised `Accept counter` path, and relying partly on emulated (not real-device) push.
