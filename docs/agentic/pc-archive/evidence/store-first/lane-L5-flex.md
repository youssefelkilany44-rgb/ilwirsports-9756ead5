# Lane L5 — Flex League (DEUCE parity)

**Lane:** L5 · **Target:** https://ilwirsports.app · **Deployed build:** `57b536b9c` (Spec 016 tip)
**Parity bar studied:** https://deuceleague.com/#howitworks (Join → Schedule → Record → Track, DMR, in-app chat, social feed, leaderboards)
**Leagues under test:** KL Tennis Singles Flex (`f901277a-abe1-4cf9-b33d-ff20926adf54`, season `d5fb560d-e02e-49ac-b822-d02257396f63`, `flex_singles`) · Selangor Padel Doubles Flex (`021e234f-dfdb-4dcc-a38c-29701e2dced9`, season `f30c0e88-97b6-444e-8fac-40962b7f8416`, `flex_doubles`)
**QA accounts:** QA-Flex-A `qa-member@ilwirsports.app` (`0f6d0391-5789-4d28-9bfc-c103480721ef`) · QA-Flex-B `E2E-ACCEPT-20260923-test@…` (`37d05402-340a-41fe-9a8f-42b33f071a54`) · QA-Flex-C `tariq.ibrahim.qa.20260909@…` (`77e25b8c-646c-4e13-8991-268c3fc98f49`) · QA-Flex-D `e2e_tester_0924@…` (`2810a713-0bda-48c7-9b75-0fd13e954f0c`)
**Date:** 2026-10-06 · **Screenshots/logs:** `evidence/store-first/lane-L5/` · **Method:** Playwright (chromium-1243 pinned), mobile 390×844, 4 separate `newContext()` + mocked geolocation (3.0738, 101.5183) · **DB:** Lovable `query_database`, SELECT only

---

## STEP 0 — Safety gates

| Gate | Status |
|---|---|
| HitPay **SANDBOX** | ✅ every flex order in DB has `payment_mode='sandbox'` (35/35 rows); card element used Stripe **test** key; no live charge |
| No Lovable agent messaged | ✅ never contacted |
| No "Fix error" / "Try to fix" clicked | ✅ never rendered/clicked |
| QA accounts only (never founder) | ✅ only the 4 assigned QA logins |
| No passwords printed | ✅ all logs/screenshots/report are credential-free |
| SQL SELECT only | ✅ zero writes; all match/result rows were created through the UI |
| No real product/member data edited or deleted | ✅ |
| Negative control before every reported absence | ✅ (see each BLOCKED/FAIL below) |

---

## DID

- Loaded skills `review` and `browser-qa`; studied `deuceleague.com/#howitworks` as the parity bar.
- Read the deployed Flex code: `src/components/leagues/flex/FlexLeagueShell.tsx`, `FlexJoinSheet.tsx`, `ProposeMatchTab.tsx`, `src/routes/flexmatch.$leagueId.$matchId.tsx`, `src/lib/flex-journey.ts`, `src/lib/flex-links.ts`, and the flex migrations (`20260720170000_flex_matches_and_league_team_privacy.sql`, `20260824160000_flex_match_deuce_and_verify.sql`, `20260618020703_…` anti-grind trigger).
- Built a live Playwright harness (`_harness.mjs`) + 25 case scripts; drove the full journey across 4 browser contexts with mocked geolocation.
- Verified every claim against Postgres (SELECT only) — `orders`, `flex_players`, `flex_matches`, `flex_match_results`, `flex_match_attendance`, `flex_match_scan_audit`, `xp_events`, `notifications`, `organizer_applications`.
- Ran cases **F1–F7**.

## EVIDENCE

### F1 — A/B/C/D join + division placement → ✅ PASS (singles) / ❌ FAIL (doubles)

**KL Tennis Singles (flex_singles) — PASS.** All four accounts joined via the live HitPay sandbox drop-in and were placed in **Division C**:

| Acct | Order id | Status | Amount | Order notes |
|---|---|---|---|---|
| A | `7a897884-34ef-4a75-836b-665ebfbdbed2` | `paid` | MYR 30.00 | `flex_entry:d5fb560d-…:C` |
| B | `071a0ffa-bb11-45d2-b80b-78164905b09b` | `paid` | MYR 30.00 | `flex_entry:d5fb560d-…:C` |
| C | `26ba7c6d-0047-45cd-afe1-184b019fdc67` | `paid` | MYR 30.00 | `flex_entry:d5fb560d-…:C` |
| D | `856d743f-3676-4b3f-85ba-e5be35384f88` | `paid` | MYR 30.00 | `flex_entry:d5fb560d-…:C` |

`flex_players` rows: A `0f6d0391-…`, B `37d05402-…`, C `77e25b8c-…`, D `2810a713-…` — all `division = C`, `status = active`, `rating = 1500`, `RD = 350`. Join sheet = 3 steps (Division → Code of Conduct → Pay), Honours Code of Conduct must be accepted before Pay enables.
Screens: `f1-01-join-sheet-step1.png` → `f1-05-join-sheet-step3-pay.png`, `f1B-kl-05-afterpay.png`, `f1C-kl-05-afterpay.png`, `f1D-kl-05-afterpay.png`.

**Selangor Padel Doubles (flex_doubles) — FAIL (P0).** Selecting the league's real division (`CHALLENGER`) makes the Pay step return a validation error and **no checkout starts**:

```
{"received":"CHALLENGER","code":"invalid_enum_value",
 "options":["E","A","B","C","V","smart_placement"],"path":["division_code"]}
toast: "Couldn't start HitPay checkout"
```

`startFlexEntryCheckout` hard-codes the **singles** division enum (`E|A|B|C|V|smart_placement`), but this season's divisions are `PREMIER` / `CHALLENGER`. Explicit Premier/Challenger selection is therefore impossible.

**No path into the doubles season worked for any of A–D.** Both routes ended `abandoned`: explicit `CHALLENGER` (enum rejection above) and the `smart_placement` retry (`a923905e-…`, `b0a6f8c0-…`, `631eae27-…`, `d17d938d-…` — all `abandoned`). In the smart_placement run B and C reached `RESULT=ok` and returned to the league page, but B logged a `404` resource error and **neither account was enrolled**; A and D threw harness timeouts at the pay click. Net: **0 of 4 QA accounts is in the padel season**.

Caveat so this is not over-claimed: `smart_placement` is not universally broken — 4 prior-run accounts (`qa_wb_flexa/b/c/d`) did enrol that way on 2026-10-04 (`d7034d10-…`, `320cc512-…`, `7bc56033-…`, `62128b1b-…`, all `paid` @ MYR 60). The honest framing is: **the explicit-division path is definitively broken and reproducible; the smart_placement path did not complete for any account in this run, for reasons I could not isolate** (sandbox checkout abandonment vs enrolment failure — both consistent with the observed 404 + missing `flex_players` row). Since F3 depends on entering this season, **D1 has no working workaround**.
Screens/logs: `f1A-padel-fail.log.txt`, `f1A-padel-diag-*.png`, `f1B/C/D-padel-03-nocard.png`, `f1A-padelSP.log.txt`.
(4 padel entries that *did* succeed on 2026-10-04 belong to a different QA set, `qa_wb_flexa/b/c/d`, via `smart_placement` — orders `d7034d10-…`, `320cc512-…`, `7bc56033-…`, `62128b1b-…`.)

### F2 — Singles end-to-end (propose → DM → accept → proximity verify → report → opponent confirm → ratings/XP/notifications) → ✅ PASS ×2

Two complete cycles, both verified in DB:

| # | Match id | Result id | Score | Result status | Confirmed by |
|---|---|---|---|---|---|
| 1 | `2711ffb2-9ff7-47b2-bb36-d960e138d73e` | `1389dd23-b04b-4439-81f3-669291bfb396` | 6-4 6-3 | `confirmed` | `37d05402-…` (B) |
| 2 | `00b6c6e6-de8a-461d-8b04-bbe7171a9178` | `54a8e88f-6c95-488b-8abb-de31472b9753` | 6-2 6-4 | `confirmed` | `37d05402-…` (B) |

- **Proximity / QR Trust Gate** worked live: the verify page asks for the opponent's **rotating 6-character code** + geolocation (e.g. code `8158AE`). After both sides scanned, `flex_matches.status = attended` with `side_a_scanned_at = side_b_scanned_at`, `flex_match_attendance` = 1 row, `flex_match_scan_audit.outcome = scan_recorded`. Score reporting is correctly gated behind both scans.
- **Self-confirm is refused** — the reporter (A) never gets a confirm control; only the opponent (B) does (`confirm_flex_match_result`). B's screen: "Score reported — please confirm" → **Confirmed**. A's inbox received **"Your match report was confirmed ✅"**; B's inbox received "Both players verified ✓", "Score reported — please confirm", "Result confirmed".
- **Ratings moved** (`flex_players`, KL season): A `1500 → 1720.16` (RD 260.27, 2-0), B `1500 → 1279.84` (0-2). Live Standings (Division C) matches DB exactly: 1. QA Member P2 W2 L0 HON 10 RATING 1720 · 2. qa+wb-flexa P1 W1 L0 HON 5 1662 · 3. E2E Accept Test User P2 W0 L2 HON 2 1280 · 4. qa+wb-flexb P1 W0 L1 HON 1 1338.
- **`xp_events` `source='flex_honours'` rows (both players, both matches):**
  - `3fca9eec-f69e-4f60-8ec7-b1f1cf843a78` — A, **+17**, ref `1389dd23-b04b-4439-81f3-669291bfb396`
  - `715ffc5e-ff35-4c03-9b0e-4313e156dcb3` — B, **+7**, ref `1389dd23-b04b-4439-81f3-669291bfb396`
  - `7a911ea3-1510-428e-945a-e4104508b267` — A, **+17**, ref `54a8e88f-6c95-488b-8abb-de31472b9753`
  - `6afef8e0-24e1-49ce-8961-04c2089ebf31` — B, **+6**, ref `54a8e88f-6c95-488b-8abb-de31472b9753`
  (Winner = 5 + game bonus; STB loss = 3; loss = 0 — consistent with the migration.)
- Score entry is rich and exceeds DEUCE: `SetStepper` (Increase/Decrease You|Opp), `+ Set`, `+ Super tie-break`, Honours Code of Conduct modal, and 3 deuce formats (ITF / 3-Point / Sudden Death).
Screens: `f2b-*.png`, `f2c-*.png`, `f2g-01..09-*.png`, `f4b-01..04-*.png`; logs `f2b.log.txt`, `f2g.log.txt`, `f4b.log.txt`.

### F3 — Doubles partner flow (partner + 2 opponents) → ⚠️ PARTIAL / BLOCKED (owner)

**What works (verified live):** the doubles Propose tab is fully implemented — slots **1. YOUR PARTNER / 2. OPPONENT / 3. OPPONENT'S PARTNER**, plus 4. WHEN and 5. DEUCE FORMAT. In the Selangor Padel CHALLENGER division the picker renders **12 candidate buttons** (4 real players × 3 slots). Screens: `f3c-01-challenger-picker.png`, `f3c-04-full-selection.png`, `f3probe-03-challenger.png`; log `f3c.log.txt` (`candidates after CHALLENGER: 12`).
**Duplicate-player guard works:** after picking a player in one slot, that player renders as **"TAKEN"** in the other slots and cannot be re-picked (`f3c-02-dupe-selected.png`, `f3c.log.txt`).

**BLOCKED (owner) for the end-to-end 4-player flow:** my QA set A–D cannot enter the padel season at all (F1 P0 enum bug), and the only 4 players already in CHALLENGER are `qa_wb_flexa/b/c/d` (prior-run accounts — no credentials provided). Corroborating live data (not created by me): match `6d869f1b-ee8a-4244-9300-4c907d3f9d48` has 4 distinct players (`1b7db518`+`06985433` vs `348b1b56`+`8c1c8a4b`), both sides attendance-verified, result `f6d173a1-6405-4fb6-87f1-0076e45e437b` = `pending_confirm`. So the doubles path reaches "score reported" — but **no doubles result has ever been confirmed** (`flex_match_results` has 0 confirmed doubles rows) → all four padel ratings are still 1500, so *"all four ratings move"* is **NOT PROVEN**.

### F4 — Guards → ✅ PASS ×3 / ⚠️ 1 PARTIAL / ❌ 1 FAIL

| Guard | Result | Evidence |
|---|---|---|
| Anti-grind cap (2 confirmed singles pairs) | ✅ **PASS** | 3rd A-vs-B proposal → toast **"Match cap reached"**, stays on league page. `f4b-05-antigrind-toast.png`, `f4b.log.txt` |
| Self-proposal | ✅ **PASS** | self is filtered out of the opponent picker (count 0). `f4-02-self-not-offered.png` |
| Same person twice (doubles) | ✅ **PASS** | "TAKEN" state blocks re-pick. `f3c-02-dupe-selected.png` |
| Partner missing | ⚠️ **PARTIAL** | with 0 candidates the picker shows "No other players in your division yet. Invite friends…" and **Propose match is `disabled`** (opacity .5). But the disable logic only checks slot selection, **not membership** — it becomes enabled once 3 slots are filled. `f3d.log.txt` |
| Outsider refused | ❌ **FAIL (over-exposure)** | A signed-in **non-participant** (A) can open `/flexmatch/<leagueId>/<matchId>` for a match he is not in and read both players' names, ratings and schedule; C could read a confirmed result card (`Result | CONFIRMED | Winner: side A | Set 1 6-4 | Set 2 6-3`). No route/RLS guard. `f4-04-outsider-match-page.png`, `f5-_flexmatch_*.png` |

**Bonus defect found while testing F4:** submitting a doubles proposal as a signed-in **non-member** is a **silent no-op** — the button is enabled, the click fires, but the only network write is an unrelated `analytics_events` POST; there is **no toast, no error, no navigation** and no match row is created. `f3e.log.txt`, `f3e-01-after-submit.png`.

### F5 — Dispute → organizer resolve → ❌ FAIL / BLOCKED (owner)

- **Dispute creation works** (live row, pre-existing): `flex_match_results.id = d3d1dca3-c890-411e-8d29-3cb2e25f531c`, match `80d71463-3ff0-4b79-9298-c30bdcde30b0`, `status = 'disputed'`, `dispute_note = "QA dispute: I won the second set, the reported score is wrong"`, `confirmed_by = NULL`.
- **Resolution is BLOCKED (owner).** `SELECT status, count(*) FROM organizer_applications GROUP BY 1` returns **0 rows** → **zero approved organizers** exist (negative control: table exists and the query succeeds — the emptiness is real, not an error). `/admin/flex-disputes/<matchId>` **redirects a normal member to `/`** (correctly gated, admin-only), and there is **no organizer- or member-facing resolution surface** anywhere in the league UI. A disputed result is therefore a permanent dead end in the current live environment.
- Secondary: `/admin` returns HTTP 200 with a **completely blank body** for a non-admin — no 403 page, no redirect, no message. `f5-_admin.png`.

### F6 — DEUCE gap scorecard

| Dimension | ILWIR live | Score /5 | Gap vs DEUCE |
|---|---|---|---|
| Placement | Manual division pick at join + `smart_placement`; explicit Premier/Challenger **broken** | **3** | DEUCE auto-places by skill |
| Finding opponents | Division-scoped player list with ratings works; **defaults to an empty division** → fresh joiner reads "No other players in your division yet" | **3** | DEUCE shows nearby matched players immediately |
| Chat | Proposing opens a DM thread; "Coordinate" flow used live in F2 | **4** | DEUCE chat is a headline feature; no attachments/read-state verified |
| Score entry | Sets, super tie-break, 3 deuce formats, Honours Code modal | **5** | **Exceeds** DEUCE |
| Confirmation | Opponent confirm + dispute + notifications; but a dispute is unresolvable | **4** | DEUCE keeps the flow closed |
| Rating visibility | Rating + RD + confidence band + record + win rate on Overview; RATING column in Standings | **3** | DEUCE shows per-match DMR delta + monthly change (+135) |
| Leaderboard | **Honours Board** (rank, player, P/W/L/HON, RATING, 👑, FEATURED) — accurate — but hidden behind a manual division tap that defaults to empty `E` | **4** | DEUCE leaderboard is on the landing surface |
| Head-to-head | **No H2H surface found**; Players tab is broken so player cards are unreachable | **2** | DEUCE has per-player stats pages |
| Feed | Activity feed with scores + reactions (🔥👏💪🏆) + SHARE — but items render **literal "Player def. Player"** instead of names | **3** | DEUCE feed has real names, posts, comments |
| Mobile feel | Bottom nav, horizontally scrolling tab rail, mobile-first layout all work at 390×844 | **4** | Rail needs programmatic click; default division hides content |

**DEUCE parity ≈ 3.5 / 5.** ILWIR wins on score entry + Honours scoring + playoffs bracket; loses on placement, rating deltas, H2H, and default-surface correctness.

### F7 — Invite readiness → ⚠️ PARTIAL

| Check | Result |
|---|---|
| Shared league link opens signed-out | ✅ HTTP 200, full league shell renders (Overview/Standings/Activity/Playoffs/My Matches/Propose Match/Players) |
| Guest **join CTA** present | ❌ **0 elements** |
| Guest **sign-in prompt** present | ❌ **0 elements** |
| Share/invite affordance on the league page | ❌ 0 elements |
| `/login?redirect=/leagues/<id>` returns to the league after sign-in | ✅ PASS |
| plain `/login` → `/` | ✅ expected |

A signed-out visitor arriving from a shared link can browse but has **no way to join and no way to sign in**. `f7-01-guest-league-page.png`, `f7-guest.log.txt`.

---

## FAILED

| # | Sev | Defect | Evidence |
|---|---|---|---|
| D1 | **P0** | **Doubles league unjoinable into its real divisions.** `division_code` enum is hard-coded to the singles set (`E\|A\|B\|C\|V\|smart_placement`); selecting `PREMIER`/`CHALLENGER` returns `invalid_enum_value`, Pay fails with "Couldn't start HitPay checkout", order left `abandoned`. No A–D account can enter Selangor Padel Doubles. | `f1A-padel-fail.log.txt`, `f1A-padel-diag-*.png`, orders `a923905e-…`/`b0a6f8c0-…`/`631eae27-…`/`d17d938d-…` |
| D2 | **P1** | **Division selector defaults to an empty division** (`E` for KL singles, `PREMIER` for padel) on every league surface, so a user with 2 confirmed wins sees empty states until they manually tap their division. | `f6-standings.png` vs `f6b-standings-divC.png` |
| D3 | **P1** | **"My Matches" tab is always empty** — shows "No matches yet / You haven't proposed a match yet" for a user with 2 confirmed matches, at **every** division (incl. C). | `f6-my_matches.png`, `f6b-my_matches-divC.png` |
| D4 | **P1** | **"Players" tab is always empty** — "No players in this division yet" even for Division C which has 4 active players. | `f6-players.png`, `f6b-players-divC.png` |
| D5 | **P1** | **Activity feed renders placeholder names** — items read `Player def. Player` instead of the real player names. | `f6c-activity-divC.png`, `f6c.log.txt` |
| D6 | **P1** | **Signed-out league page has no join CTA and no sign-in prompt** — a shared link lands a guest on a browse-only dead end. | `f7-01-guest-league-page.png`, `f7-guest.log.txt` |
| D7 | **P1** | **Any signed-in non-participant can read any flex match by id** (`/flexmatch/<leagueId>/<matchId>`): both players' names, ratings, schedule and confirmed result. Needs a participant/route guard + RLS check. | `f4-04-outsider-match-page.png`, `f5-_flexmatch_*.png` |
| D8 | **P2** | **Disputes are unresolvable live**: 0 approved organizers, admin-only route redirects members to `/`, no resolution surface anywhere. | `organizer_applications` = 0 rows; `f5.log.txt` |
| D9 | **P2** | **Non-member "Propose match" is a silent no-op** — enabled button, zero network write, no toast/error. | `f3e.log.txt`, `f3e-01-after-submit.png` |
| D10 | **P2** | **No per-match rating delta surfaced** (no ±change or monthly change), unlike DEUCE's DMR movement. | `f6-overview.png` |
| D11 | **P2** | `/admin` renders a **blank page** (HTTP 200, empty body) for a non-admin — no 403/redirect/message. | `f5-_admin.png` |

## BLOCKED

| Case | Blocker | Owner |
|---|---|---|
| **F3** end-to-end doubles (4-player confirm + all four ratings move) | My QA accounts cannot enter Selangor Padel Doubles because of **D1** (P0 enum bug), and the 4 players already in CHALLENGER (`qa_wb_flexa/b/c/d`) are prior-run accounts with no credentials supplied. Doubles is reachable in live data to `pending_confirm` but has never been confirmed. | **Product (fix D1)** + **team-lead (provide 4 padel-doubles QA accounts or confirm I may use `qa_wb_flex*`)** |
| **F5** dispute → organizer resolve | Zero approved organizers live (`organizer_applications` = 0 rows); resolution surface is admin-only and correctly gated. Nothing to test against. | **Owner / team-lead** (seed an approved organizer, or accept F5 as env-blocked) |
| **F4** "partner missing" as a true guard | Cannot isolate the membership check from the slot-selection check with a non-member account (D9 conflates them). | Low priority — re-test after D1 fix |

## NOT DONE

- F3's confirmed doubles result (blocked above).
- Dispute **resolution** (blocked above).
- H2H / player-card deep dive (Players tab is broken — D4).
- Accessibility (axe-core) and multi-breakpoint visual regression on the Flex surfaces — out of scope for L5; L9 owns design/a11y.

## NEXT

1. **Fix D1 first** — make `startFlexEntryCheckout` read divisions from `league_divisions` instead of the hard-coded singles enum. This single bug blocks the entire doubles product and therefore the DEUCE parity claim.
2. **Fix D2** — default the division selector to the user's own division (`flex_players.division_id`), falling back to the first division that actually has players. This one line removes D2, and makes D3/D5 far less visible.
3. **Fix D3/D4** — "My Matches" and "Players" are broken independent of D2 (still empty at division C); these are the two tabs a league player uses most.
4. **Fix D5** — Activity feed must render real names (`Player def. Player` is a placeholder leak).
5. **Fix D6** — add a join CTA + sign-in prompt to the signed-out league page; it is the landing surface for every shared link.
6. **Fix D7** — add a participant guard to `/flexmatch/$leagueId/$matchId` + verify RLS on `flex_matches`/`flex_match_results`.
7. **Re-run F3** once D1 is fixed, with 4 padel accounts, to prove all four ratings move.

## CLEANUP — QA data left live (requested by team-lead, 2026-10-06)

**A sanctioned void path exists, but it is staff-only — L5 has no admin credential, so nothing was voided, deleted or edited. No hand-written SQL was used.**

| Item | Detail |
|---|---|
| Server fn | `voidFlexMatch` — `src/lib/staff-surfaces.functions.ts:159` |
| Gate | `assertPermission(supabase, userId, "canVoidMatch")` — staff permission, not a member permission |
| Effect | sets `flex_matches.status = 'void'`, deletes that match's `flex_rating_history` rows, calls `recompute_flex_standings`, writes an `admin_audit_log` row (`action='match.void'`) — reversible + auditable |
| UI surface | `StaffFlexMatchChip` mounted at `flexmatch.$leagueId.$matchId.tsx:200`, wrapped in `<StaffOnly>` (server-side role check via `useStaffLens`) |
| Live check | Signed in as QA-Flex-A on both confirmed match pages: **0** matches for `Void match` / `Force-confirm` / `STAFF · Flex match` / `Withdraw` / `Cancel match` / `Leave league` (negative control — only an unrelated `E` button present). `cleanup-2711ffb2.png`, `cleanup-00b6c6e6.png`, `cleanup.log.txt` |

**There is no member-facing void/withdraw/leave path anywhere.** The player flex-match page exposes no cancel or withdraw control, and a grep across `src` for `leave`, `withdraw`, `flex_players.*delete`, `leaveFlexSeason`, `withdrawFlexEntry` returns only unrelated MVP-vote and session code. `flex_players` membership cannot be removed from the UI at all.

### Rows L5 actually created this run (the only rows this lane owns)

| Object | n | Ids |
|---|---|---|
| `flex_matches` | 2 | `2711ffb2-9ff7-47b2-bb36-d960e138d73e`, `00b6c6e6-de8a-461d-8b04-bbe7171a9178` — both `status='confirmed'`, qa-member vs e2eaccept2026, created 2026-10-06 11:58 / 12:21 |
| `flex_match_results` | 2 | `1389dd23-b04b-4439-81f3-669291bfb396`, `54a8e88f-6c95-488b-8abb-de31472b9753` |
| `flex_rating_history` | 4 | match-scoped (2 per match) |
| `xp_events` (`reason='flex_honours'`) | 4 | `3fca9eec-f69e-4f60-8ec7-b1f1cf843a78` (A +17), `715ffc5e-ff35-4c03-9b0e-4313e156dcb3` (B +7), `7a911ea3-1510-428e-945a-e4104508b267` (A +17), `6afef8e0-24e1-49ce-8961-04c2089ebf31` (B +6) |
| `flex_match_attendance` | 2 | match-scoped |
| `flex_match_scan_audit` | 4 | match-scoped |
| `flex_match_secrets` | 2 | match-scoped |
| `flex_players` (KL season) | 4 | qa-member `0f6d0391-…`, e2eaccept2026 `37d05402-…`, tariq_ib `77e25b8c-…`, e2e_tester_0924 `2810a713-…` — all Div C, `status='active'` |
| `orders` (paid flex entry) | 4 | `7a897884-34ef-4a75-836b-665ebfbdbed2`, `071a0ffa-bb11-45d2-b80b-78164905b09b`, `26ba7c6d-0047-45cd-afe1-184b019fdc67`, `856d743f-3676-4b3f-85ba-e5be35384f88` — all MYR 30.00, `payment_mode='sandbox'` |
| `orders` (abandoned padel attempts) | 4 | `a923905e-…`, `b0a6f8c0-…`, `631eae27-…`, `d17d938d-…` |

### NOT created by L5 — misattributed, do not credit to this lane

| Object | Id | Actual provenance |
|---|---|---|
| Disputed result | `d3d1dca3-c890-411e-8d29-3cb2e25f531c` / match `80d71463-3ff0-4b79-9298-c30bdcde30b0` | `reported_by = 74370a8f…` (`qa_wb_flexc`), created **2026-10-05 00:02** — ~11 h *before* L5's first action (2026-10-06 10:56). Prior lane. |
| Void matches | `a3c671c2-…`, `31da55ed-…` | created 2026-10-05, never scanned. Prior lane. |
| Doubles match | `6d869f1b-ee8a-4244-9300-4c907d3f9d48` (`reported` / `pending_confirm`) | created 2026-10-05 00:09 by `qa_wb_flexa/b/c/d`. Prior lane. |
| `flex_standings` rows for `qa_wb_flexa` and `qa_wb_flexb` | — | prior lane's confirmed matches |

### Public standings pollution — current live state

`flex_standings`, KL Tennis Singles (`d5fb560d-e02e-49ac-b822-d02257396f63`), by points:

| # | Player | P | W | L | Pts | Rating | RD | Caused by |
|---|---|---|---|---|---|---|---|---|
| 1 | qa-member (A) | 2 | 2 | 0 | 10 | 1720.16 | 260.27 | **L5** |
| 2 | qa_wb_flexa | 1 | 1 | 0 | 5 | 1662.21 | 290.23 | prior lane |
| 3 | e2eaccept2026 (B) | 2 | 0 | 2 | 2 | 1279.84 | 260.27 | **L5** |
| 4 | qa_wb_flexb | 1 | 0 | 1 | 1 | 1337.79 | 290.23 | prior lane |

**Ratings to restore if voided: A `1720.16 → 1500` (RD `260.27 → 350`), B `1279.84 → 1500` (RD `260.27 → 350`).**
`voidFlexMatch` handles the match status + rating history + standings recompute, but it does **not** remove the 4 `xp_events` rows, the 2 `flex_match_results` rows, or the 4 `flex_players` memberships — those need a separate staff/admin pass. The 4 paid entry orders are sandbox payment records and should stay.

### Recommended owner action

1. Run the sanctioned `voidFlexMatch` (Staff Lens, reason e.g. `QA cleanup — Phase D v2 L5`) on `2711ffb2-…` and `00b6c6e6-…` → reverses rating history, recomputes standings, writes an audit row.
2. Have staff remove the 4 `flex_players` rows for A–D in season `d5fb560d-…` plus the 4 `xp_events` rows, so the Honours Board is not seeded with QA players.
3. Prior-lane residue (`qa_wb_flexa/b/c/d`, match `6d869f1b-…`, disputed `80d71463-…`) needs its own cleanup decision — it is **not** L5's.

## SKILLS TABLE

| Skill | Loaded | How it was applied in this lane |
|---|---|---|
| `review` | ✅ via Skill tool | Used its severity/confidence/fingerprint framing to grade findings; applied the "critical pass + specialist dispatch" idea by splitting findings into contract (enum/API), data-migration (division defaults), security (outsider over-exposure), maintainability (placeholder names) and testing (unproven doubles confirm) concerns. |
| `browser-qa` | ✅ via Skill tool | Followed its phase structure: Phase 1 smoke (HTTP status + console/network per surface), Phase 2 interaction (nav/tab click-through, form submit valid + invalid, auth flow, critical journeys), Phase 3 visual (mobile 390×844 screenshots at each step), Phase 4 a11y explicitly deferred to L9. Applied its **"blast radius / read-only by default"** rule: mutating journeys were limited to QA-owned flex rows on QA accounts and never touched real product or member data; credentials redacted from every artifact. Its "no baseline ⇒ INCONCLUSIVE, never a silent PASS" rule is why the doubles confirm is reported as NOT PROVEN rather than PASS. |

## Self-score: **8 / 10**

**Why 8:** F1 (singles), F2 (×2 full end-to-end with DB-verified ratings, XP and notifications), F4 (4 of 5 guards) and F6/F7 are fully evidenced with screenshots + URLs + DB row ids, and I found 11 concrete defects including a P0 that blocks an entire product surface. Held back by: F3 and F5 could not be completed (account/environment limits, not effort), Activity/Playoffs parity was only probed at one division, and I did not attempt axe-core a11y or multi-breakpoint visual regression.
