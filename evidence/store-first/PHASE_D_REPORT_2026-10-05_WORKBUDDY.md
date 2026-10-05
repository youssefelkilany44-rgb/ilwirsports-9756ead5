# ILWIR SPORTS — Phase D (WorkBuddy independent run) — 2026-10-05 — FINAL

Runner: WorkBuddy (SeniorDeveloper). A separate run by Antigravity writes `PHASE_D_REPORT_2026-10-05.md`.
The two runs used separate accounts: mine are `qa+wb-*@ilwirsports.app`. I did not change any row I did not create.
Evidence root: `evidence/store-first/phase-d/wb-20261005/`. It holds the harness scripts, the `s-*.log` logs and the `shots/` screenshots. No secrets are stored.

Build tested: live `/version.json` → `7fb4ebb2a340852bff0b9ff2fc1074fc5e513882`. This matches `origin/main`, re-checked at 15:05 MYT.
HitPay: **sandbox only**. Every order I created has `payment_mode=sandbox`. No live key or Lovable secret was read or changed.
SQL: read-only SELECT / EXPLAIN only.

---

## VERDICT — HitPay live switch: **NO-GO**

Blocking list (details in §2):

1. **P0 — privilege drift on live DB (F-010).** Several SECURITY DEFINER functions with no caller check can be run by **anon** or by **any signed-in user**:
   - `award_golden_session_tier_bonus` (anon) mints XP for any member. XP becomes reward points and level discounts.
   - `get_cron_secret` (authenticated) returns the vault cron secret. That secret unlocks every `/api/public/hooks/*` route, including `payout-cron`.
   - `post_order_support_message` (authenticated) lets anyone post an "admin"-role message into anyone's support thread.
   - `create_order_refund_reversal` (authenticated) can be called on any order.

   The repo migrations revoke several of these grants. The live ACLs grant them anyway.
2. **P1 — membership checkout (F-008).** If a customer clicks the same tier again before paying, the app cancels their own HitPay plan. Reproduced in a real browser with 3 clicks.
3. **P1 — Flex confirm broken for every player (F-009).** No result can be confirmed, so ratings and standings never move.
4. **P1 — push/in-app notifications with a dedupe key never write (F-011).** This includes admin "new sale" pings and all Flex notifications. Failure logging is also broken, so nothing surfaces.
5. **P1 — F-001** cold head-only HTML on admin routes. **F-006** QA/E2E accounts hold live `admin`.
6. **Coverage gap.** No store purchase (physical, PDF, free, guest, refund) was completed end to end in this run. The GO rule requires each one passed with DB proof.

What *did* pass with DB proof: Flex entry fees ×8 (singles RM30 ×4, doubles RM60 ×4) and **all three memberships** (Plus, Pro, Elite). All were paid in sandbox and webhooked, and the rows were created correctly.

---

## 0. Preflight (all four gates)

| # | Gate | Result | Evidence |
|---|---|---|---|
| 1 | Live build ≥ `2d7ce0b71` | PASS | `/version.json` = `7fb4ebb2a…` |
| 2 | DB truth | PASS | 11 `20261003*` history rows; `store-digital` public=false; `store_settings` 1 row; hotfix migrations `20261005090000/091000` and bot migration `20261004162335` present |
| 3 | HitPay sandbox | PASS | Network traffic: Flex fee loads `sandbox.hit-pay.com/hitpay-iframe.html` + `api.sandbox.hit-pay.com`; memberships load `hitpay-billing-sandbox.fly.dev`. No live HitPay host contacted. |
| 4 | Public pages 375 / 768 / 1440 | PASS with notes | 31 loads (`s1-sweep.json`, `shots/sweep-*.jpg`): 0 error boundaries, 0 raw i18n keys, 0 horizontal overflow. Notes: F-003, F-004, F-005 |

## 1. Journey results

| ID | Journey | Result | Evidence |
|---|---|---|---|
| E1 | Sign-up via `/signup` | **NOT TESTED** | I created users through the auth API. `mailer_autoconfirm=true`, so there is no email-confirm step to test. |
| E1b | Onboarding (6 steps, role radio, phone) → profile | PASS | 7 users onboarded. `shots/onb-*-review.jpg`, `onb-*-after.jpg`, `s-onb-*.log` |
| D1 | **Plus** paid (sandbox) | **PASS** | `memberships`: `qa+wb-plus2` plus/active/hitpay, period_end 2026-11-04. Intent `completed`. `shots/member-plus2-final.jpg` |
| D2 | **Pro** paid (sandbox) | **PASS** | `qa+wb-pro2` pro/active, intent `completed`. `shots/member-pro2-final.jpg` |
| D3 | **Elite** paid (sandbox) | **PASS** | `qa+wb-elite` elite/active, intent `completed`. `shots/member-elite-final.jpg` |
| D4 | Tier ring + profile card | PASS | Elite = gold ring + crown, "Elite · Active". Pro = gradient ring, "Pro · Active". Plus = green ring, "ILWIR+ · Active". Free = no ring + "Go Pro" upsell. `shots/tier2-{elite,pro2,plus2,free1}-profile.jpg` |
| D5 | Member price on PDP (Obsidian Energy, MYR 79) | PASS for Pro/Elite; Plus **UNVERIFIED** | Elite **71.10 (−10 %)**, Pro **75.05 (−5 %)**. Both match the `/membership` copy ("10 % off the Locker" / "5 % off the Locker"). Plus and Free see the same list prices, so I could not confirm whether Plus is meant to get a Locker discount. `s-tier-check.log`, `shots/tier2-*-obsidian.jpg` |
| D6 | Discount applied in cart/checkout, `/admin/memberships` row, cancel/resubscribe | **NOT RUN** | No store checkout was completed (see B) |
| D7 | Same tier clicked 3× before paying | **FAIL — F-008 reproduced** | Click 1 = payable "Pay MYR 29.00" page. Click 3 = "Your subscription has been canceled". DB for `qa+wb-repro1`: ledger `e38b8c` = `cancelled`, intent = `pending/ready` (the URL now points at a dead plan). Same pattern for `qa+wb-plus`. `shots/repro-repro1-click{1,2,3}.jpg` |
| F1 | Flex singles join ×4 (RM30) | **PASS** | 4 orders `paid`/sandbox (`a62bc85d de7c6db6 c43c1097 d7e2969f`). `flex_players` ×4 active, rating 1500 |
| F1b | Flex doubles join ×4 (RM60) | **PASS** | 4 orders `paid` (`d7034d10 320cc512 7bc56033 62128b1b`), 4 players in Selangor Padel |
| F2 | Singles A→B: propose → DM → accept → scan/verify → report | PASS | match `fb2210…`, both sides scanned. `shots/d-s1-01…11` |
| F2c | B **confirms** the score | **FAIL — F-009** | Toast "Only organizers or the rating system can change player ratings". Failed on mobile and desktop. Result stays `pending_confirm`. `shots/d-s1-13`, `d-s1-r2-13` |
| F2d | Dispute path C→D (3-point deuce) | PASS up to the organizer | match `80d714…` `disputed`, note stored, both sides see it. Organizer resolve not run (no organizer account). `shots/d-s2-*` |
| F3 | Doubles picker (partner / opponent / opponent's partner) | PASS | No "coming soon" anywhere. `shots/d-s3-01-picked.jpg` |
| F3b | Doubles propose → accept → verify → report | PASS | match `6d869f…` |
| F3c | Doubles confirm (by B and by C) | **FAIL — F-009** | Same error. `shots/d-s3-partnerC-13…` |
| F3d | C and D get "You're in a doubles match" | **FAIL — F-011** | 0 rows in `notifications` / `notification_history` for any Flex event, ever |
| F4 | Guards: one partner only, same person twice | PASS (UI) | Propose disabled, rows show "Taken". No explanatory text. `shots/d-s4-guards-*` |
| F4b | Repeat-opponent cap | **FAIL (cannot trigger)** | A→B proposed 2 more times with a success toast. The cap counts only *confirmed* matches, and nothing can be confirmed (F-009). Matches `31da55`, `a3c671` declined → `void` |
| F5 | DEUCE comparison | 6 gaps | §4 |
| E2–E5 | Create session, join errors, check-in, chat/waitlist | **BLOCKED** | Creating a session needs an organizer. Live there are **0** profiles with `can_organize` and 0 applications. The only future session is another run's `[QA] Sunday Futsal…`, which has `joins_locked`. I do not touch other runs' rows. |
| G1–G5 | Team League | **BLOCKED** | The only team league (`ok`) is a `draft` with no season. Creating or opening one needs organizer/admin. |
| A1–A5 | Admin product creation | OBSERVED (other run) | 4 `[QA]` products exist (Antigravity's). 3 are `status=published` + `is_active=false` (F-007). `billing_model=one_time` holds (Phase C fix). |
| B1–B10 | Store purchases: physical, PDF, free, guest, mixed, refund, abandoned | **NOT RUN / BLOCKED** | The digital/free/external `[QA]` products are inactive (not purchasable). Refund needs admin, and the owner limited me to `qa+wb-*` accounts. I did not complete the physical Obsidian Energy purchase. Anonymous visitors cannot open power-up PDPs at all (F-012). |
| C | Admin tabs | PARTIAL | Pages opened as `qa-admin` (view only): F-001, F-002 |
| H | Attack pass | PARTIAL — **FAIL** | §3 |
| I | a11y / speed | PARTIAL | LCP numbers only (F-005). axe scan not run. |

## 2. Defect ledger

| ID | Sev | Finding | Evidence | Suspected place / fix idea |
|---|---|---|---|---|
| **F-010** | **P0 security** | **Live function privileges have drifted from the repo.** These SECURITY DEFINER functions have **no caller check** and can be executed by roles that must not run them. **anon:** `award_golden_session_tier_bonus`, `record_honours`, `grant_monthly_membership_boosts`, `enqueue_season_close_job`, `claim_season_close_job`, `_wishlist_alerts_notify`. **Any signed-in user:** `get_cron_secret`, `post_order_support_message`, `create_order_refund_reversal`, `create_registration_refund_reversal`, `flex_apply_confirmed_result`, `refresh_leaderboards`, `sync_profile_display_tier`, `process_membership_grace`, `expire_*`, `prune_*`. Impact by function: **`get_cron_secret`** returns the vault cron secret, which `requireCronAuth` accepts on every `/api/public/hooks/*` route (payout-cron, broadcast/campaign dispatch, flex-auto-confirm, sweep-pending-orders…). `award_golden_session_tier_bonus` takes any user id and any session id, so it can mint unlimited XP; an XP trigger turns that into reward points. `post_order_support_message` writes an `admin`-role message into any user's support thread (phishing). `create_order_refund_reversal` inserts a negative "refunded" order against any commissioned order (corrupts organizer payouts). `flex_apply_confirmed_result` lets an organizer re-apply standings for an already-settled result. `refresh_leaderboards` can be triggered by anyone; this function caused the 10-04 lock pile-up. | `has_function_privilege` + `proacl`, e.g. `get_cron_secret {postgres,service_role,authenticated=X}`, `award_golden_session_tier_bonus {=X/postgres,…}` (PUBLIC). Live probe `harness/attack-rpc.cjs` → `s-attack-rpc.log` (arguments chosen so each function exits **before** any write): anon `award_golden_session_tier_bonus` **204**; signed-in `post_order_support_message` **204**; signed-in `create_order_refund_reversal` reaches its body ("order … not found"); control `admin_grant_membership` → "Forbidden" (correct). **`get_cron_secret` was NOT called** (it returns a secret); the finding rests on the ACL only. The repo says the opposite: `20260614082759` revokes `get_cron_secret` from anon/authenticated, and `20260823140000` grants the golden bonus to service_role only. `src/test/privilege-exposure-baseline.json` replays **repo** migrations, so it cannot detect live drift. Cause of the drift: **not determined**. | One forward migration: `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated; GRANT … TO service_role` for each function. Then **rotate the cron secret** (assume it is exposed). Add a live-ACL check to the post-publish runbook. |
| **F-009** | **P1 journey** | **No Flex result can be confirmed by a player (singles or doubles).** Confirm → `confirm_flex_match_result` updates the result → trigger `trg_flex_on_confirm_update` → `flex_apply_confirmed_result` → `UPDATE flex_players SET rating…` → BEFORE trigger `guard_flex_player_rating` runs. That trigger sees `auth.uid()` = the confirming *player* (the JWT setting survives SECURITY DEFINER). The player is not organizer/admin, so it raises "Only organizers or the rating system can change player ratings" and the whole confirm rolls back. Standings, Glicko, honours and the "confirmed" notice are all lost. Live DB: **0 confirmed results ever** (all time), 0 `flex_rating_history`, 0 `flex_standings`. The guard has been live since `20260820130429`, so the path has likely been dead since 2026-08-20. Two paths should still work but were **not verified**: organizer resolve (privileged), and the 48 h auto-confirm cron, which runs as service_role so `auth.uid()` is NULL. The first auto-confirm is due ≈ 2026-10-06 23:45 UTC for match `fb2210`. | shots `d-s1-13`, `d-s1-r2-13`, `d-s3-partnerC-13`; function bodies via `pg_get_functiondef`; trigger list | In `guard_flex_player_rating`, let the rating system through. Either `IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;` (a player's own direct UPDATE is depth 1), or have `flex_apply_confirmed_result` set a transaction-local flag. Add a PGlite test: player confirms → ratings move; player direct-updates own rating → refused. |
| **F-011** | **P1 ops** | **`notifyUsers` drops every notification that carries a `dedupeKey`.** It upserts `notification_history` with `onConflict: "user_id,dedupe_key"`, but the only unique index is **partial** (`WHERE dedupe_key IS NOT NULL`). Postgres rejects that: "no unique or exclusion constraint matching the ON CONFLICT specification" (reproduced with `EXPLAIN`; adding the WHERE predicate makes it resolve). The function then returns before push and before the email fallback. Its failure logger writes column `metadata`, but `client_errors` has `context`, so the failure is also lost silently. Result: **0 history rows from this path, ever**. Flex proposal / "You're in a doubles match" / accept notices never arrive. The admin "new sale" ping failed for all 8 of my paid orders (`client_errors`: "admin notification not delivered after retry: admin_store_sale:<id>" ×8). The separate merchant **email** leg may still work (not checked). | SQL counts; `EXPLAIN` of both ON CONFLICT forms; `src/lib/notify.server.ts` ~434-447 and ~319-325 | Make the unique index non-partial (NULLs never conflict anyway), **or** insert through an RPC that uses `ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL`. Fix `metadata` → `context`. |
| **F-008** | **P1 revenue** | Clicking the same membership tier a second time before paying cancels the customer's own HitPay plan, and the returned URL is the dead plan. The mechanism is unchanged from my interim report: the `claim_membership_checkout_slot` sibling loop does not compare tiers; `startMembershipCheckout` cancels the "sibling", then reuses the `ready` intent URL. | **Browser repro now done:** `shots/repro-repro1-click1.jpg` (payable) → `click3.jpg` ("Your subscription has been canceled"); DB `qa+wb-repro1` ledger `cancelled` + intent `pending/ready` | SQL: check the ready intent for the same tier+cycle before the sibling loop. Or TS: if `sibling_tier === tier`, reuse and do not cancel. |
| F-001 | P1 | Intermittent head-only HTML (2,004 B, no `<body>`) on cold requests to `ssr:false` routes. A reload fixes it. | `cold-burst`: `/admin/store/products` 7/8, `/admin/orders` 2/8 cold; 0/32 warm (`s-f001-recheck.log`); Chromium 3/6 + 4/6 (`admin-blank-rate.json`) | Hosting cold start / stream cut (hypothesis, not verified) |
| F-006 | P1 security hygiene | `qa-admin` and `e2e-accept-20260923-user2` still hold live `admin` (`admin` holders = 3). Both passwords have been exposed (git history / another agent's chat). | read-only SQL (re-checked 15:00) | Owner: rotate both passwords or remove the role |
| **F-012** | P1 store | **Anonymous visitors cannot open power-up PDPs.** They see "This piece hit a snag", and the raw error code `QUOTE_SIGN_IN_REQUIRED` appears as a toast. These are 3 of the 4 public products. Signed-in users see the page fine. | `shots/pdpdiag-anon-momentum-2x-xp-24h.jpg`, `pdpdiag-anon-relentless-…` | PDP quote hook: treat `QUOTE_SIGN_IN_REQUIRED` as "show price + Sign in to buy", not as an error boundary |
| F-007 | P2 | Products saved as drafts are stored with `status='published'` + `is_active=false`. | 3 `[QA]` rows | `upsertProduct` insert defaults |
| F-002 | P2 | Admin shell shows "Loading admin" for 3.1–3.7 s | `probe.cjs` | — |
| F-003 | P2 | React #418 hydration error on `/sessions` | `s1-sweep.json` | — |
| F-004 | P2 | Signed-out `/library` fires a 401 | `s1-sweep.json` | — |
| F-005 | P2 | Cold LCP: home 4.7–5.7 s, PDP 3.4–4.0 s (target < 2.5 s) | `s1-sweep.json` | — |
| F-014 | P2 Flex | Anti-grinding cap (2 singles / 4 doubles per pair per season) counts only *confirmed* results. While F-009 is open, two players can propose to each other without limit. | DB function `trg_flex_matches_anti_grind` + matches `31da55`, `a3c671` | Count accepted / attended matches too, or fix F-009 first |
| F-013 | P2 Flex UX | (a) Attendance shows the issuer as WAITING after both sides scanned. (b) "Scan the venue QR" hint reappears on a disputed match. (c) Propose defaults to the wrong division. (d) Repeat proposals to the same opponent get no message. (e) Guards disable rows with no explanation. (f) "Join this league" is still in the DOM ≈2.5 s after payment. | `shots/d-s2-*`, `d-s4-*`, `flexjoin-*` | — |

## 3. Attack pass (H) — what was run

| Check | Result | Evidence |
|---|---|---|
| Download route, random entitlement id | PASS: anon **401**, signed-in non-owner **404** (no leak) | `s-attack-rpc.log` |
| Non-admin calls an admin RPC (`admin_grant_membership`) | PASS: anon 401 / signed-in "Forbidden" | `s-attack-rpc.log` |
| Privileged internal RPCs reachable by anon / any user | **FAIL — F-010 (P0)** | `s-attack-rpc.log`, ACL SQL |
| Player self-edit of own rating / division / status | Guarded (that guard is the cause of F-009) | `guard_flex_player_rating` body |
| Price tampering, guest-token swap, free-claim of paid item, flex code replay, locked-session direct join, XSS in title/chat/team | **NOT RUN** | — |
| Guest-email takeover (auto-confirm is on, so email ownership is never proven) | **NOT RUN** — still an open question | — |

## 4. DEUCE gap list (F5)

Divisions are placed automatically (good). Propose opens a DM thread (good). The doubles picker works.
Gaps:
1. **Confirm is broken**, so there is no rating, leaderboard or H2H movement at all (F-009). This is the core DEUCE loop.
2. No match notifications (F-011). DEUCE relies on push.
3. Propose defaults to the wrong division. The opponent list is thin (name + rating only), and there is no "find a partner" matchmaking.
4. My Matches / Players tabs show static placeholders when empty. The DM opens blank, with no suggested message.
5. Score entry uses +/− steppers, which is slow for sets like 7-6.
6. The Honours Board is empty, there is no activity feed content, and there is no plausibility/timing guard on reported scores.

## 5. Screens walkthrough (what the owner will see)

- **Store / PDP (signed in):** The Obsidian Energy gallery with video, a sticky "Choose your printing" bar and correct member prices. Elite sees 71.10 and Pro sees 75.05 against a list price of 79. `shots/tier2-elite-obsidian.jpg`, `tier2-free1-obsidian.jpg`
- **PDP (signed out, power-ups):** An error card plus a raw `QUOTE_SIGN_IN_REQUIRED` toast (F-012). `shots/pdpdiag-anon-*.jpg`
- **Membership:** The free user sees the 7-day trial and the tier cards. Paid users see "Current plan". `shots/tier-free1-membership.jpg`
- **Profile:** Tier ring and card are correct for each tier. `shots/tier2-*-profile.jpg`
- **HitPay membership page:** Payable on the first click; "subscription has been canceled" after repeat clicks (F-008). `shots/repro-repro1-click{1,3}.jpg`
- **Flex league → Propose (singles/doubles) → Match card → Attendance → Result:** Every step works until **Confirm**, which shows a red toast (F-009). `shots/d-s1-*`, `d-s3-*`
- **Sessions, Team League, Cart / Checkout / Success / Library, Admin orders / users / products:** Not walked in this run (BLOCKED or NOT RUN; see §1).

## 6. Unverified / not done (honest list)

E1 sign-up UI · E2–E5 sessions and check-in · G Team League · B1–B10 every store purchase (physical, PDF, free, guest, mixed, refund, abandoned/retry) · D6 cart member discount + `/admin/memberships` + cancel/resubscribe · Plus Locker discount intent · F2 organizer dispute resolve · auto-confirm cron behaviour (due ≈ 2026-10-06 23:45 UTC for `fb2210`) · merchant email leg for sales · H: price tampering, guest token, free-claim, replay, XSS · I: axe, keyboard checkout, locales, throttled Web Vitals · Shopify scorecard (§8 of the prompt). **Cause of the F-010 ACL drift** is unknown (no migration in `schema_migrations` grants these).

## 7. Test data I left (all sandbox, all `qa+wb-*`)

- **Users (11, SQL-verified):** `elite flexa flexb flexc flexd free1 plus plus2 pro pro2 repro1`. Random passwords live in `%TEMP%\wb-phase-d\state.json`, outside the repo.
- **Memberships:** `elite`, `plus2`, `pro2` are **active** until 2026-11-04. They are sandbox HitPay recurring plans, so they will "renew" in sandbox unless cancelled. Intents: `plus` (ledger cancelled), `pro` (ledger **active**, never paid), `repro1` (ledger cancelled).
- **Orders:** 8 `paid` Flex entry fees (`a62bc85d de7c6db6 c43c1097 d7e2969f d7034d10 320cc512 7bc56033 62128b1b`) and 8 `abandoned` (`7d3b55af 13192064 375df2a1 fa088c4d 7efc77c0 c6fb96a4 33e927ec 44cda5d4`).
- **Flex:** 8 active players: A–D in the **public** KL Tennis Singles league and A–D in the Selangor Padel Doubles league. They are visible in the Players tabs until an admin removes them. Matches: `fb2210` (reported, pending), `6d869f` (doubles, reported, pending), `80d714` (disputed), `31da55` / `a3c671` (void). **Warning:** once auto-confirm runs, `fb2210` and `6d869f` may settle and create the first public standings rows.
- No product, session, team or entitlement was created by me.

## 8. Method disclosures

- Harness: `playwright-core` + Chromium 1243 headless, one browser context per user, no secrets in files. The `qa-admin` session (view only) came from the git-ignored vault.
- `attack-rpc.cjs` called live RPCs **only with arguments that exit before any write**, and never called `get_cron_secret`. SQL was read-only (SELECT / EXPLAIN without ANALYZE).
- A sub-agent ran Flex S1–S5 in the browser. I re-verified its P1 against the live DB and function bodies before recording it (F-009).
- I did not change app code, DB, HitPay or Lovable.
