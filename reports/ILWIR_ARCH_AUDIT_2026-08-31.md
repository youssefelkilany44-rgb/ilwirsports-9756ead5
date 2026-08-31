# ILWIR SPORTS — Deep System Architecture Audit (v2, consolidated)

**Scope:** read-only audit of `D:\app\ilwirsports2\_codex_work\workspace-move-recovery`
**Method:** 5 parallel sub-agents, every claim cross-verified against source/migrations by direct reads. False negatives from keyword search were corrected by hand (noted where).
**Branch state:** in-main. Git ≠ live — owner applies migrations and Publishes manually.

This report documents what is IN the code. Where the supplied directive describes features that are absent, misnamed, or simpler than stated, that divergence is the finding.

---

## 0. Executive Verdict

The codebase is a real, working sports platform with genuinely mature trust/attendance plumbing (QR handshake, squad lock, HitPay idempotency, fulfillment SLA). But the directive's spec and the shipped code disagree on a large surface. Roughly: the **flex/racket engine is 70% real**, the **football/team-league engine is 30% real and very recent**, the **tournament engine is functional but visually plain**, and the **clubs/membership layers diverge in naming, tiers, and structure** from the brief.

Two confirmed **bugs**, several **missing features**, and many **naming mismatches** are enumerated in §4.

---

## 1. Strengths / Gaps Matrix

| # | Directive claim | Verdict | Ground truth (file:line) |
|---|---|---|---|
| 1 | Glicko-2, 1500/350 | PARTIAL (mislabeled) | Engine is Glicko-1 (Glickman 1995), no σ/volatility. `flex-rating.ts:1`; DB `flex_glicko_update` header self-describes "Glicko-1" `20260618020703:320-321`. Migration `20260824160000:10` wrongly says "Glicko-2". Init 1500/350 confirmed `:303-304` + `20260618020703:59-60`. |
| 2 | Divisions: Premier vs Challenger | PARTIAL | Canonical = Elite/A/B/C/Veterans (`E/A/B/C/V`) `flex-leagues.functions.ts:21-33`. Premier/Challenger exist ONLY as KV Season-1 Padel-Doubles seed tiers `20260825030000:33`. |
| 3 | Deuce itf_standard/three_point/sudden_death | **BUG** | Match-level value is `itf` (zod `:488`, DB CHECK `20260618020703:127`); result-snapshot enum type is `itf_standard` `20260824160000:36`. Two vocabularies for one concept. |
| 4 | Mutual QR trust handshake | PARTIAL | Shared single `qr_token` (24h) + per-side `side_a_scanned_at`/`side_b_scanned_at`; both → `attended`. `:619-624,1461-1470`. Audit + rate-limit + documented race fix `:1431-1446`. Also a manual self-attest bypass `recordMatchAttendance :728-775` weakens "QR-only". |
| 5 | 24h auto-confirm | WRONG | 48h: `runAutoConfirmStaleFlexResults :1031`, cron comment `flex-auto-confirm.ts:2-7`. |
| 6 | Top-N → playoff bracket | EXISTS | `closeFlexSeason :1051-1209` → `single_elim` Finals + seeded `tournament_teams`. |
| 7 | Availability weekly matrix | **MISSING** | No availability/day-matrix anywhere. Scheduling is a `datetime-local` picker + "coordinate in DM" `ProposeMatchTab.tsx:186-194`. |
| 8 | Court venue selector | **MISSING** | No venue picker; `attachVenueSession :675-723` links an existing session; venue shows "TBD / Open session". |
| 9 | Squad lock 2h pre-kickoff | **EXISTS** | DB trigger + UI mirror. `20260831050000:113-190`, `league-roster.ts:14`. (Sub-agent false-negative corrected by direct read.) |
| 10 | 11 starters + 7 subs | MISSING (no cap) | `league_fixture_squads.is_starter` exists; no 11/7 count enforcement. `20260831050000:47-57`. |
| 11 | Match 2×45 + stoppage | MISSING | Arena football is a single 420s clock, same as futsal. `arena-sport-config.ts:81-97`. |
| 12 | Match sheet: goals/assists/MVP | EXISTS (session-level) | `session_goals` scorer+assist `types.ts:7096`; MVP `session_mvp_votes`/`castMvpVote` `session-wrapup.functions.ts:109-141`. Cards/fouls MISSING (only `quran_cards` — unrelated faith feature). |
| 13 | Tie-break Pts→GD→GS→H2H→FairPlay | PARTIAL (3 of 5) | `Pts→GD→GS` only `leagues.functions.ts:755-763`, `20260623122645:61-63`. No H2H, no Fair Play. |
| 14 | Double elim / group+knockout | MISSING | Enum capped `('single_elim','round_robin')` `20260510152021:3`; `competition-format.ts:28`. |
| 15 | Interactive SVG bracket + emerald path | MISSING | `Bracket.tsx` is flex-column DOM; no `<svg>`/`<path>`/highlighting. Mono ticker/live clock absent (`MatchCard` `tabular-nums` + static time). |
| 16 | Membership Community/Player RM39/Pro RM79 | MISSING (different nouns) | Tiers = `free/plus/pro/elite` `membership-perks.ts:14`; no RM price fields on tiers. |
| 17 | listing_kind='seo_landing' vs 'directory' | WRONG | Enum is `('community','directory')` `20260828140000:32`. "113 SEO pages" = 113 club ROWS (`:3` comment), Google's surface = 16 route files via `buildSeoLandingHead`. |
| 18 | club verified badge filter | MISSING | No `is_verified` on `clubs` (`20260510100008:110-122`); verified is host/profile-level only. |
| 19 | Dual join: instant open vs approval queue | PARTIAL | Free=instant, paid=approval. No `club_join_requests` table, no `is_open`/`join_policy`. |
| 20 | club_role admin → "coordinator" | MISSING | Enum `('owner','admin','member')` `20260510100008:12`; UI label is "Vice-captain", not "coordinator". |
| 21 | Fulfillment Unfulfilled→…→Delivered | PARTIAL (renamed) | `pending_review→paid→packed→shipped→delivered` `order-status-flow.ts:19-24`; server-enforced `order-transitions.ts`. |
| 22 | J&T/PosLaju/NinjaVan tracking | EXISTS | Carrier registry `shipping-carriers.ts:24-36`; tracked in ship modal `admin.orders.tsx:364-377`. |
| 23 | Days-to-ship urgency | EXISTS | 48h SLA, 12h due-soon, Shopee DTS model `order-fulfilment-sla.ts:20-97`. |
| 24 | Amber TEST ORDER badge | EXISTS (strongest) | `payment-mode.ts:62-87`, `PaymentModeBadge.tsx`, list/detail + print-surviving ink banner on packing slip `admin.orders_.$id.slip.tsx:92-98`. |
| 25 | HitPay payments ledger | PARTIAL (composite) | No single table; ledger = `payments` + `payment_audit_logs` + `webhook_events` + `store_audit_log`; surfaced in `admin.webhook-logs.tsx` + `admin.payouts.tsx`. HMAC `timingSafeEqual` + idempotency `api.public.webhooks.hitpay.ts:8-23,141-160`. |

---

## 2. Mathematical & State-Transition Specifications (as-built)

### 2a. Flex / racket rating (Glicko-1)
- Constants: `q = ln(10)/400 ≈ 0.0057565`; `g(RD) = 1/√(1 + 3q²·RD²/π²)`.
- Expected score: `E = 1/(1 + 10^(−g(RD_opp)·(r−r_opp)/400))`.
- `d² = 1/(q²·g²·E(1−E))`; `r' = r + (q/(1/RD² + 1/d²))·g·(s − E)`; `RD' = max(30, √(1/(1/RD² + 1/d²)))`.
- Amateur damping `k/32`; per-sport k: tennis 32, padel 28, pickleball/badminton 24 (`flex_sport_config` `20260618020703:305-310`).
- Scoring (Kotam-weighted): win=3 + set_bonus×sets_won, loss=1 + set_bonus×sets. Cross-division halves points.
- Match lifecycle: `proposed→accepted→attended→reported→pending_confirm→confirmed|disputed|auto_confirmed→void`. Attendance = 2 (singles) / 4 (doubles) rows.
- Honours XP on confirm: Win=5 + games_won; super-TB loss=3; per `confirm_flex_match_result` `20260824160000:155-172`.

### 2b. Team-league standings (football/basketball/volleyball)
- Points: football 3/1/0, basketball 2/1/0, volleyball 3/1/0 (sets) `20260618005400:16-25`.
- Tiebreak: `points DESC → (goals_for−goals_against) DESC → goals_for DESC` `20260623122645:61-63`.
- Standings recompute: full rebuild from played fixtures via `recompute_league_standings` trigger `20260618005400:28-80`.
- Fixtures: double round-robin (circle method + reverse legs) `leagues.functions.ts:414-503`.
- Squad lock: `squadAutoLockAt(scheduledAt) − 120min`; reason enum `captain_locked|kickoff_window|open|unscheduled` `league-roster.ts:20-63`.

### 2c. Store fulfillment
- Graph: `pending_review→paid→packed→shipped→delivered`; cancellable from `{pending,pending_review,paid,packed}`.
- SLA: dispatch within 48h; `due_soon` at ≤12h remaining; `late` label escalates with priority weight `order-fulfilment-sla.ts:37-112`.
- Sandbox/live: resolve HitPay mode default-sandbox; badge paid orders as amber "TEST ORDER" prominently; live quiet; unknown flagged "UNVERIFIED" `payment-mode.ts:62-165`.

---

## 3. Edge-Case / Race-Craft Table

| Scenario | Handling | Assessment |
|---|---|---|
| Both players scan QR within seconds (stale read each) | Read-back-from-write; Postgres serializes; idempotent attendance upsert | ✅ Solved, documented `:1431-1446` |
| Organizer double-taps close season | Existing-final guard; season closed only after Finals exists | ✅ `:1085-1154` |
| Repeat rematch grinding | DB anti-grinding cap surfaces `anti_grinding_cap_reached` | ✅ `:535` |
| Reporter confirms own report | `self_confirm_forbidden` | ✅ `:850` |
| Reporter disputes own report | `self_dispute_forbidden` | ✅ `:902` |
| QR brute force | 5 invalid / 10 min per-user rate limit + ip/ua audit | ✅ `:1356-1372` |
| Regenerate fixtures wipes results | Played-count guard; explicit confirm path; idempotent delete+insert | ✅ `leagues.functions.ts:435-502` |
| Deuce `itf` vs `itf_standard` divergence | **zod strips undeclared keys → tiebreak data silently lost** | ❌ latent bug (§4 #1) |
| Order stuck `pending` | `orderWaitingReason()` explains no-forward-action | ✅ `order-status-flow.ts:51-70` |
| Paid order aging unnoticed | `fulfilmentUrgency` sorts late-first, counts late | ✅ |
| Sandbox badge on printed slip | Ink banner in print template | ✅ |
| Playoff seeding | Sequential pairs 1v2, 3v4 — NOT standard bracket 1vN, 2v(N−1) | ⚠️ competitive-integrity caveat `tournaments.functions.ts:196,221-263` |

---

## 4. Recommendations + Test Assertions (for the engineering fleet)

### P0 — Bugs (fix)
1. **Deuce vocabulary fork** — one concept, two enums (`itf` vs `itf_standard`). Decide canonical, add DB CHECK + server zod alignment, and a test that a `three_point`/`sudden_death`/`itf_standard` proposal round-trips into `flex_matches.deuce_format` and `flex_match_results.result_deuce_format` without dropping keys.
2. **"Glicko-2" mislabel** — either implement true Glicko-2 (volatility σ, rating period φ) or rename headers/docs. Right now client, DB, and migration comments disagree.

### P1 — Clarity / truth-in-labeling (rename or document, no rebuild)
3. `listing_kind` = community/directory. Document that SEO landing is a route-layer concern (16 `buildSeoLandingHead` routes), and "113" is a club-row count, not a page count.
4. `club_role` has no coordinator; UI "Vice-captain". Pick one label and use it in console copy.
5. Tournament "formats" = single_elim + round_robin only. If double-elim/group+knockout are promised to users, they are net-new.

### P2 — Net-new features (build only if genuinely wanted)
6. Football 11v11: enforce starter/bench counts (CHECK or trigger on `league_fixture_squads`), add 2×45+stoppage clock, cards/fouls columns + match-sheet, H2H + Fair-Play tiebreak tiers, referee check-in role.
7. Availability weekly matrix + court venue selector for flex scheduling (currently DM-coordinated, venue = "TBD").
8. Interactive SVG bracket with path highlighting + mono ticker + live clock (current `Bracket.tsx` is plain DOM).
9. Membership pricing model (RM39/RM79) — tiers exist as free/plus/pro/elite without price fields; wire pricing into `memberships`.
10. Playoff seeding to standard bracket (1vN) from sequential pairs.
11. HitsPay unified ledger view (currently composite across 4 tables).

### Test assertions to add
- Two near-simultaneous QR scans (A,B) → status `attended`, exactly 2 attendance rows; A re-scan → `alreadyScanned:true`.
- 47h `pending_confirm` → auto-confirmed; 23h → untouched (48h boundary).
- Paid flex entry sandbox: HitPay request → webhook → order `paid` → `flex_players` activated.
- Fixture regenerate: played results prompt guard; exactly 0/1 delete+insert per season.
- Deuce round-trip: `proposeFlexMatch({deuce_format:"itf"})` → `flex_matches.deuce_format='itf'`; result snapshot stores `itf_standard` (after bug #1).
- Squad lock: captain lock at T−3h → edits blocked; auto lock at T−2h → edits blocked; reopen only by organizer.
- Standings: three-team tie on points → order follows GD then GS (fixture set pinning all three orders).
- Badge: sandbox order → "TEST ORDER" prominent on list, detail, and print slip; live order → quiet.

---

## 5. Honesty / Scope Notes

- **Read-only audit**: no code changed, no builds/tests run. All findings are static source/migration evidence (`file:line`), not runtime-verified behavior.
- **In-main ≠ live**: migrations are owner-applied by hand; Publish is owner-gated. Worktree truth may not match the deployed app.
- **Breadth asymmetry**: the flex/racket module is the deepest in the repo; football team-league is real but recent (roster/lock landed 2026-08-31); basketball/futsal are pickup play-formats (`5v5`/`4v4` labels), not separate league engines. There is no 11v11-vs-futsal-vs-basketball dimension in `leagues.format` (`team|flex_singles|flex_doubles` only).
- **Agent cross-check**: one sub-agent reported "squad lock MISSING" by keyword search; that was a false negative corrected by direct read of `20260831050000` + `league-roster.ts`. All other agent findings aligned with ground truth.
