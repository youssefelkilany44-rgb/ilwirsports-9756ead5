# R1 — Requirement evidence base: owner voice × live QA (12 areas)

Author: Reese (User Researcher, Product Strategy Team) · Date: 2026-10-17 · Research only, no source edits.
Method: theme coding → pattern recognition → insight → evidence link → frequency × impact ranking.

## 0. Sources, conventions, limits

| Tag | Path (repo root `D:/app/ilwirsports2/_codex_work/phase-c-0929`) | Nature |
|---|---|---|
| ORL | `OWNER_REQUEST_LEDGER.md` (206 lines; rows A1–K2, sweeps 08-28) | Owner voice, agent-maintained |
| MRL | `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md` (202 lines; REQ-*) | Owner voice + agent status claims (2026-10-02) |
| OL | `specs/020-release-journey-closure/open-ledger.json` (204 rows, L001–L204) | Unchecked task claims from 16 specs |
| GAP | `specs/020-release-journey-closure/verified-gap-cards.md` | **Contains 0 cards** (header only, lines 1–4) |
| MLI | `specs/020-release-journey-closure/missing-ledger-inventory.md` | 7 un-tasked spec documents |
| D02 | `evidence/store-first/PHASE_D_REPORT_2026-10-02.md` | Antigravity live run ("certified READY") |
| D05 | `evidence/store-first/PHASE_D_REPORT_2026-10-05_WORKBUDDY.md` | WorkBuddy live run, F-001..F-014 |
| LR5 | `evidence/store-first/LAUNCH_READINESS_2026-10-05.md` | Same-day fix record for F-0xx |
| D11 | `evidence/store-first/PHASE_D_V5_2026-10-11.md` | V5 run, D-0xx/D-2xx/D-3xx re-checks |
| D5 | `evidence/store-first/PHASE_D_V5_SPEC020_REPORT workbuddy.md` (692 lines) | PHD5-001..007, 5-role run |
| S016/S018/S021 | `specs/016-…/spec.md`, `specs/018-…/spec.md`, `specs/021-…/spec.md` | Owner-direction specs |
| HO | `HANDOFF.md` (most recent sections, lines 1–240) | Agent chronology |

Conventions: citations are `TAG:line`. Status vocabulary: DONE / PARTIAL / TODO / BLOCKED / OWNER.
**UNVERIFIED** = I could not confirm it from the files read. I did not inspect live, DB or code beyond 4 targeted greps.
Severity scales differ by report: D05 uses P0–P2, D5 uses Important/Medium/Low, D11 uses P1–P3. I quote them as given.

Limits:
- The owner's raw transcripts (`TX`, `AG`, `RS`, `IM` in MRL:5–9) live outside the repo and were **not read**. "Owner voice" here is therefore second-hand, through agent ledgers. Quotes are direct only where a ledger marks them as the owner's words.
- Open-ledger area bucketing (section (f) in each area) is my classification of row text. 49 rows are process/release/cross-cutting and are counted in §13.
- Frequency × impact scores are analyst judgment. F = independent sources raising the theme (1–5). I = user/money/trust impact (1–5).

### 0.1 Open-ledger shape (204 rows)
- By disposition: 152 VERIFY_THEN_IMPLEMENT_OR_CLOSE, 35 OWNER_OR_EXTERNAL_GATE, 17 RECONCILE_STALE_OR_DUPLICATE (OL counts; brief:23).
- By spec: 004 = 55 · 007 = 43 · 006 = 36 · 012 = 19 · 009 = 10 · tier-ranker = 10 · 011 = 9 · 001 = 6 · 018 = 5 · 005 = 3 · 003 = 2 · supabase-env-hotfix = 2 · 002/008/019/club-page-rebuild = 1 each (OL:6–151).
- **No row carries `evidence`** (0/204 non-null, script count). Every row is a claim.
- Phase B reclassified the same 204 rows as SUPERSEDED 17 / OWNER_BLOCKED 25 / RUNTIME_GAP 162 / **SOURCE_GAP 0** (HO:98). This matches GAP being empty.
- By area (my bucketing): Auth/i18n 9 · Home/discovery 11 · Sessions 15 · Clubs 11 · Flex 2 · Team League/Tournaments 17 · Store buyer 41 · Store staff/MCP 4 · Membership 12 · Admin 21 · Chats/Notif 10 · Deen 2 · Cross-cutting/release 49.

**Headline insight:** the backlog has no known code gaps. It is a backlog of **unproven runtime claims** (162 RUNTIME_GAP). Agents can't sign in, so they can't close them (D5:537–546, ORL:115–118).

---

## 1. Auth / Profile / Onboarding / i18n

**(a) Owner's stated needs**
- Never interrupt recovery routes; a bare callback resolves ≤5 s; signup records agreement versions (FR-018-14, S018:30).
- Settings must be obvious: gear plus a "Settings & privacy" row, and a first-visit hint (US-11 / FR-016-40, S016:30, S016:62).
- Dark/light toggle on Profile (ORL J2, ORL:94).
- Back arrow logic must be consistent (REQ-UUX-03, MRL:158; ORL D1, ORL:43).
- 7 locales incl. RTL Arabic/Urdu; `dir="rtl"` must be server-rendered (S021:164; brief:12).
- Community Builder invite link must track the **current** session. Owner's own words: "it is showing an old session" (ORL E1, ORL:54).
- Ask ILWIR companion: "Make it feel alive — responsive, thinking, human" and "Verify it actually works" (ORL C1/C2, ORL:36–37).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| E1/E2 invite link/share | DONE (source) | ORL:54–55 `3a7f52c2e`; live UNVERIFIED |
| J2 theme toggle on Profile | DONE | ORL:94 `a4b819d9c` |
| Onboarding 6 steps → profile | DONE (live) | D05:48 E1b PASS, 7 users |
| Sign-up UI (`/signup`) | TODO / not tested | D05:47 (`mailer_autoconfirm=true`, no confirm step) |
| Email confirmation ON | OWNER | HO:189 (pre-hijack risk via Google auto-link) |
| OAuth broker (Google/Apple) | PARTIAL | HO:176 "0 real Google/Apple sign-ins since" fix |
| D-055 `/orders` signed-out guest | DONE (source 10-11) → later live PASS | D11:94; D5:442 |
| D-056 bare callback ≤5 s | DONE (tight 4.83 s) | D11:102 |
| RTL locales (PHD5-003) | **BLOCKED / open** | D5:530 (#418 on 8/8 ar/ur probes) |
| Ask companion C1/C2 | TODO | ORL:36–37; OL L132 (localStorage shell) |
| Login CSRF nonce (F7), Capacitor OAuth (F9) | OWNER / open | HO:191 |

**(c) Live QA findings**
- **PHD5-003 (Important; RTL launch-blocking).** Site-wide React #418 when locale ≠ en (D5:35). The fix attempt was pushed (D5:474), but it is **still broken live**: SSR sends `<html lang="ar" dir="rtl">` with an English `<h1>` (D5:530). Root cause: a module-singleton zustand store (D5:535). ms/id/tr/fr are UNVERIFIED (D5:641).
- **D-059 (P3).** `/ar-sa` RTL passes, but `/ar` and `/ar/` return 404 with no redirect (D11:109).
- **A10/A18 PASS.** The OAuth error is XSS-safe and the open redirect is blocked. Copy nit: the heading reads "Oauth" (D11:101,103).
- **D-055.** FAIL live 10-11, then PASS 10-16 (D11:104; D5:442).
- **Guest-email takeover** is NOT RUN and remains "an open question" (D05:104).

**(d) Contradictions**
- PHD5-003 was reported "fixed" by its unit test (`rtl-locale-ssr-hydration` 9/9, D5:474). Live it is still broken (D5:530). The test builds the store with an explicit locale and never runs the module-init path (D5:535).
- D11:109 calls RTL a **PASS** on `/ar-sa` (lang/dir only). D5:296 found **12/12** RTL route×locale combinations failing hydration. The two checks measured different things.
- REQ-UUX-03 Back arrow is **DONE** (MRL:158). ORL:205 still lists "the admin back-hierarchy" as **not done**.

**(e) Pain themes (F×I)**
1. Non-English users get a broken first render (PHD5-003): F4 × I5 = **20**.
2. Agent cannot sign in, so all signed-in profile surfaces are UNVERIFIED: F4 × I4 = **16** (ORL:115; D5:546; HO:15).
3. Auth hardening is parked as owner items (email confirm, CSRF, QA passwords): F3 × I4 = **12**.
4. Companion feels fake (localStorage shell): F2 × I2 = **4**.

**(f) Open-ledger rows: 9.** Key: L030 (RTL verify every surface), L124 (extract hard-coded strings, 7 tabs), L125 (RTL route-by-route at 375px), L187 (D-055/056 consent-gate fixes, spec 018 T032), L132 (AI companion backing), L127 (one canonical rating source).

**(g) Unknowns for owner**
- Turn on email confirmation now (trade-off: friction vs account pre-hijack)? (HO:189)
- Is RTL a launch market, i.e. does PHD5-003 block launch, or is it en-first launch? (D5:292)
- Should `/ar` redirect to `/ar-sa`? (D11:109)
- Does the Ask companion stay in launch scope? (ORL:36; OL L132)

---

## 2. Home & public discovery (counters, ads, SEO hubs)

**(a) Owner's stated needs**
- og:image must work on WhatsApp shares, with per-page distinctiveness (ORL A1/A2, ORL:18–19).
- "Run the AI article agent — articles table has 0 rows"; SEO + GEO + AEO review (ORL H1/H2, ORL:78–79).
- AdSense compliant, `ads.txt`, "allow ads" prompt removed per owner instruction (REQ-SEO-02, MRL:178).
- Public Home/Sessions/Clubs/Deen indexable, FAQ answer-ready, entity-rich (US-10, S016:28; FR-016-30..33, S016:54–61).
- 2026-10-16 owner direction: "close public trust problems found in Phase D5" (S021:7). Counters must agree. No QA products, no "slot unavailable" frames, no hardcoded city (S021:24–39).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| A1/A2 og:image raster cards | DONE (hub heads UNVERIFIED till Publish) | ORL:18–19 |
| D-341 og:image type | DONE live | D11:110 |
| Sitemaps/robots/llms.txt | DONE | MRL:177; D11:112 |
| H1 article engine (0 rows) | TODO | ORL:78; ORL:205 |
| hreflang on every indexable page | **TODO (FAIL live 10-11)** | D11:108 |
| Canonical on `/leagues` | **TODO (FAIL live 10-11)** | D11:107 |
| Counters Home vs /play (41 vs 51) | TODO | S021:28; brief:31 |
| Ads failure frame | TODO | brief:33; `AdsterraNativeBanner.tsx:242` (grep confirmed) |
| Hardcoded "Kuala Lumpur" | TODO (owner decision) | `HomeIntro.tsx:39`, `StoreTodayStrip.tsx:103` (grep confirmed) |
| Bottom nav ≤5 items at 375px | TODO (CRITICAL in source spec) | OL L096 |

**(c) Live QA findings**
- **PHD5-002 (Low).** Duplicate `<h1>` on `/membership` and `/compete`. Record-only (D5:36, D5:649).
- **PHD5-004 (Low).** `/store` 5.04–5.15 s outlier; 39/40 probes under 5 s (D5:13, D5:37).
- **F-005 (P2).** Cold LCP on Home 4.7–5.7 s vs a 2.5 s target (D05:91).
- **F-003 (P2).** #418 on `/sessions` (10-05) (D05:89). Later: zero #418 on en guest routes (D5:556–567).
- **Club soft-404 (P3).** `/clubs/<bad>` returns 200 "Club not found" with no noindex (D11:106).
- Guest Scenario A: **PASS 13/13**, zero overflow at 375 px (D5:550–567).

**(d) Contradictions**
- REQ-SEO-01 is DONE and MRL marks SEO "DONE" broadly (MRL:177–179). D11 shows hreflang **0 on six hubs** and no canonical on `/leagues` (D11:107–108). FR-016-30 required both (S016:54).
- REQ-STR-04 says "zero fake or draft products" (MRL:27). QA products are publicly visible today (brief:34; D5:392, "3 product links" incl. 2 `qa-*`).

**(e) Pain themes**
1. Public trust leaks (mismatched counters, QA products, ad failure card, KL hardcode): F3 × I5 = **15**.
2. SEO hygiene claimed done but failing live (hreflang/canonical): F2 × I4 = **8**.
3. Content engine never run (0 articles): F2 × I3 = **6**.
4. Speed (LCP 4.7–5.7 s; `/store` 5 s outlier): F3 × I3 = **9**.

**(f) Open-ledger rows: 11.** Key: L096 (S-U01 bottom-nav ≤5, CRITICAL), L186 (D-338/339/340/341 canonicals/404/og), L129 (public play crawlable), L130 (structured data/sitemap/canonical), L045/L046 (scroll and filter restore).

**(g) Unknowns for owner**
- Counter definition is resolved in S021:15. Should "players" also be filtered (test/orphan accounts, cf. OL L112)?
- Is "Kuala Lumpur, Petaling Jaya…" in `HomeIntro` intentional SEO copy or the defect the brief claims? `StoreTodayStrip` "· Kuala Lumpur" may be a timezone label. **Needs owner ruling.**
- Keep Adsterra at all, or collapse-only (S021:19)?
- Who runs H1 (article engine)? It needs an admin session (ORL:119).

---

## 3. Sessions (find / host / join / waitlist / QR check-in / session payments)

**(a) Owner's stated needs**
- "Zero regressions on session create/edit/join/leave" (REQ-SES-01, MRL:99). Sessions are "The Core Product" (MRL:95).
- Host lock denies joins; capacity with waitlist; no QR/phone leakage; host can't mint attendance alone; no self-insert bypass (REQ-SES-03..08, MRL:101–106).
- "Session create / host / share walkthrough" (ORL I3, ORL:87).
- Host does every operation from MCP and the app: create, edit, cancel, lock, roster, message, check-in, recap (US-8 / FR-016-20, S016:26, S016:50).
- Share URL stable across edits; OG card updates within 5 min (FR-016-21, S016:51).
- Waitlist backfill on `Out` with T-60 confirm. "Escalation stops at messaging — no player-facing calling" (owner decision, OL L120).
- Session times without an offset are read as Asia/Kuala_Lumpur (FR-018-07, S018:23). Delete only never-used future sessions (S018:11).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| REQ-SES-01..08 | DONE per MRL (contract tests + migrations) | MRL:99–106 |
| Live create/join/check-in/waitlist journeys (E2–E5) | **BLOCKED** | D05:68 (0 profiles with `can_organize`) |
| CUJ-2 Play | **BLOCKED** (no fixtures) | OL L094 |
| Join without phone → `AddPhoneToJoinSheet` | DONE (rolled-back live txn) | HO:201–202 |
| MCP host tools (remove/delete/refund, seat myself, guided create) | DONE (source) | HO:185, HO:211 |
| D-138 KL timezone, D-139 slugs, D-075 UI delete | DONE in spec 018 scope; live UNVERIFIED | S018:23–24 |
| Radius filter empty dead end | TODO | brief:35; S021:39 |
| Waitlist backfill (T039) | OWNER decision captured, unbuilt | OL L120 |
| Signed-in join/waitlist/host console (D5) | BLOCKED | D5:644 |

**(c) Live QA findings**
- **D05 E2–E5 BLOCKED.** "Live there are 0 profiles with `can_organize`" (D05:68). HO:192 repeats "0 organizers" on 10-08.
- **S-G10 (Medium).** "No sessions in your area yet" near KL (OL L094).
- **D5 Scenario A.** `/sessions` 200, #418 = 0, no `qr_token`/`payment_qr_url` leak (D5:557, D5:601). Anon ACL 401 on `sessions` and `session_participants` (D5:593–598).
- **F-003 (P2).** #418 on `/sessions` (10-05, D05:89). Not reproduced 10-16 (D5:557).

**(d) Contradictions**
- MRL marks all 8 REQ-SES rows **DONE** (MRL:99–106). Every live session journey has been BLOCKED in each run since (D05:68; D5:644; OL L094). DONE here means contract-tested, not live-proven.
- D02 says "Discovery: Nearby, Trending, and My Sessions tabs audited" (D02:163). OL L094 says Play "cannot run" near KL, with no sessions.
- REQ-SES-04 "automatic waitlist queueing" is DONE (MRL:102). Waitlist backfill/promotion tests (OL L120, L121) are open.

**(e) Pain themes**
1. No organizers or session fixtures, so the core loop is never proven live: F4 × I5 = **20**.
2. Discovery dead ends (radius empty, "no sessions near you"): F3 × I4 = **12**.
3. Host roster correctness (host listed twice, include-host count): F1 × I3 = **3** (OL L114, L115).

**(f) Open-ledger rows: 15.** Key: L120 (waitlist backfill, OWNER), L094 (CUJ-2 Play fixtures), L171 (OG-1 join migration matrix, OWNER), L172 (attended_at + verified XP, OWNER), L114 (host-not-participant), L036 (recurrence: generate or honest badge).

**(g) Unknowns for owner**
- Who is the first real organizer? Approve QA organizer profiles for live tests? (D05:68)
- Recurring sessions: generate occurrences, or make the badge descriptive only? (OL L036)
- Should the empty radius state widen automatically or ask? (S021:39 states ask.)

---

## 4. Clubs

**(a) Owner's stated needs** — the owner's **#1 complaint**: "freaking mazes" (ORL:21).
- "Delete the 72 legacy club rows — they are tests" (ORL B1, ORL:25). Delete the `klllll…` junk club (B2, ORL:26).
- "The 64 international club pages are SEO, **keep them** — but they are not real clubs and must not read as official" (ORL B3, ORL:27).
- "Redesign the Clubs tab head to toe — contrast, clarity, professional" (ORL B4, ORL:28).
- "Research how famous apps + Malaysian sports apps do clubs." Sportall named by the owner (ORL B5, ORL:29).
- "Deep input/output logic for clubs" (ORL B6, ORL:30).
- Clubs are free social hubs with no forced paywall (REQ-CLB-01, MRL:114).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| B1/B2 delete legacy/junk | **OWNER** (still) | ORL:25–26, 163, 199 |
| B3 SEO vs real separation | DONE in MRL / TODO in ORL | MRL:116 vs ORL:27; migration `clubs_listing_kind` OWNER (ORL:186, 197) |
| B4 redesign | WIP, flag `clubs` OFF | ORL:28; ORL:203 "Clubs tab visual redesign" still not done |
| B5 research | TODO | ORL:29 |
| B6 discovery (listClubs returned only joined) | DONE `08-28c` | ORL:185 |
| Crest/banner cropping | TODO | OL L041 |
| Club chat schema migration | OWNER | OL L007 |
| CUJ-5 Belong to a club | TODO | OL L140 |

**(c) Live QA findings**
- `/clubs` guest: 200, no #418, no overflow (D5:560).
- **Club soft-404 (P3)** (D11:106).
- No signed-in club journey has been run in any report read (ORL:115; D5:644). **UNVERIFIED.**

**(d) Contradictions**
- **Club count.** ORL B3 says "64 international club pages" (ORL:27). The 08-28 sweep says "~113 SEO directory pages" (ORL:186). MRL says "Directory of 113 SEO club pages" (MRL:116).
- **Status.** REQ-CLB-03 separation is **DONE** "verified on live routes" (MRL:116). ORL B3 is still **TODO** (ORL:27), and `listing_kind` was "DONE (migration OWNER)" (ORL:186).
- **Duplicate ID.** "B6" means "Deep input/output logic" (TODO, ORL:30) and also "Club discovery did not exist" (DONE, ORL:185). Same ID, two requirements.

**(e) Pain themes**
1. Clubs feel like a maze; redesign unfinished and flag OFF: F3 × I5 = **15**.
2. Test/legacy rows pollute the directory, waiting on the owner: F3 × I4 = **12**.
3. SEO pages may read as official clubs: F2 × I4 = **8**.

**(f) Open-ledger rows: 11.** Key: L023 (staff-only verification, no self-verify), L024 (`featured` ≠ verified), L026/L027 (honours only from verified records; stories labelled), L041 (crop), L140 (CUJ-5), L192 (owner republish).

**(g) Unknowns for owner**
- Exact delete list: 72 legacy rows vs ~113 directory rows. Which survive as SEO pages? (ORL:25, 186, 199)
- Turn the `clubs` flag ON before or after the redesign? (ORL:28)
- What is the verified-club badge workflow, and who grants it? (OL L023, L025)

---

## 5. Flex League

**(a) Owner's stated needs**
- Ladder for Padel, Tennis, Badminton; QR-verified attendance; self-scan rejection (REQ-FLX-01..03, MRL:87–89).
- Physical dual-phone acceptance test (REQ-FLX-04 "Owner Mandate", MRL:90).
- Owner is about to "invite people to the Flex League" (S016:11). A player wants confirming a result to move ratings **and** award Honours XP (US-4, S016:22).
- Staff force-confirm uses the same authority as dispute resolution (FR-018-11, S018:27).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| Entry fees (singles RM30, doubles RM60) | DONE live ×8 sandbox | D05:56–57 |
| Propose → DM → accept → scan → report | DONE live | D05:58, 62 |
| **Player confirm (F-009)** | FAIL 10-05 → fix "Applied" same day | D05:59, 81; LR5:22–23 |
| Auto-confirm cron | DONE live 10-11 (`flipped:1`) | D11:92 |
| Physical dual-phone scan | **BLOCKED** | MRL:88, 90; D02:205 |
| Notifications for Flex (F-011) | FAIL 10-05 → index applied, code "in branch" | D05:82; LR5:24 |
| Honours = XP? | **OWNER decision** | OL L054 (S-Z01 CRITICAL) |
| Signed-in Flex writes (D5) | BLOCKED | D5:644 |

**(c) Live QA findings**
- **F-009 (P1).** "No Flex result can be confirmed by a player… Live DB: 0 confirmed results ever… path has likely been dead since 2026-08-20" (D05:81).
- **F-014 (P2).** Anti-grind cap counts only confirmed results (D05:92).
- **F-013 (P2 UX).** Issuer shown WAITING after both scans; wrong default division; unexplained disabled rows; join CTA lingers 2.5 s (D05:93).
- **DEUCE gaps.** No matchmaking, empty placeholders, slow +/− score steppers, empty Honours Board (D05:108–115).
- **D-006 (P3).** A padel Flex doubles console shows Team League wording (D11:117).

**(d) Contradictions**
- D02 (10-02) reported "Ladder rankings, challenge issuance, and Elo calculations audited" (D02:159). D05 (10-05) found **0 confirmed results ever, 0 `flex_rating_history`, 0 `flex_standings`** (D05:81). Ratings could not have been audited.
- REQ-FLX-05 dispute console is **DONE** (MRL:91). The organizer resolve path was "not run (no organizer account)" (D05:60).
- S016:74 says the confirm RPC was "Proven live 2026-10-05 as `qa+wb-flexB`, 200 ok". The same day D05:59 recorded FAIL. Sequence: fix applied mid-day (LR5:22). Post-publish SC-3 proof (S016:81) is **UNVERIFIED** in the files read.

**(e) Pain themes**
1. Core rating loop silently dead for ~6 weeks: F3 × I5 = **15** (closure UNVERIFIED live).
2. Match notifications missing (F-011): F3 × I4 = **12**.
3. QA players visible in **public** leagues (8 players in KL Tennis / Selangor Padel): F1 × I4 = **4** (D05:136).
4. Physical QR test never possible: F3 × I3 = **9**.

**(f) Open-ledger rows: 2** (plus Flex items embedded in L008, L172). Key: L054 (Honours-as-XP owner decision), L039 (honours idempotency test is a string match).

**(g) Unknowns for owner**
- Honours XP: option (a), (b) or (c)? (OL L054)
- Remove the 8 `qa+wb-flex*` players and their matches from public leagues? (D05:136)
- Who will run the two-phone physical QR test, and when? (MRL:90)

---

## 6. Team League & Tournaments

**(a) Owner's stated needs**
- Futsal 5v5/6v6 and Football 11v11; captain transfer within the roster; registration fee with tier discount (REQ-TLG-01..03, MRL:75–77).
- Automatic playoff progression (REQ-TLG-04, MRL:78).
- "Arena, leagues, team leagues, tournaments, staff — audit + 30-day trend research" (ORL I1, ORL:85).
- "Test leagues + test accounts for singles / doubles / team / tournament" (ORL I2, ORL:86).
- "Delete the `klklkk` test tournament" (ORL B2, ORL:26). "leagues/tournaments guidance copy" is still outstanding (ORL:204).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| REQ-TLG-01/02/03/05 | DONE (source/migration) | MRL:75–79 |
| REQ-TLG-04 playoffs | TODO (backlog) | MRL:78 |
| Team League live G1–G5 | **BLOCKED** (only league `ok`, a draft) | D05:69 |
| Draft league `ok` removed | DONE 10-11 (owner OK) | D11:93 |
| D-255 Team HQ renders | DONE live 10-11 | D11:116 |
| D-257 season-close readiness MCP | DONE live 10-11 | D11:119 |
| D-258 captain invite/accept | TODO (deferred, new feature) | S018:38 |
| `/teams` directory + team identity (US5) | TODO / UNVERIFIED | OL L013–L021; HO:98 says tests may exist under other names |
| `season_close_jobs` RLS | TODO (CRITICAL in source spec) | OL L049 |
| klklkk deletion | OWNER | ORL:26, 163 |

**(c) Live QA findings**
- **D-158/238/262.** #418 on Team HQ, the league console and `/library` (10-11). Root cause UNVERIFIED (D11:118). Spec 018 row still open (OL L189).
- `/compete` guest PASS 10-16 (D5:559), with PHD5-002 duplicate h1 (D5:36).
- D02 claimed "active single-elimination tournament cards with bracket navigation" (D02:158). No later run walked tournaments. **UNVERIFIED.**

**(d) Contradictions**
- REQ-TLG-03 lists Pro **10%** / Elite **25%** fee discounts (MRL:77). Store "Locker" discounts are Pro **5%** / Elite **10%** (D05:53). These may be different products, but no source reconciles one discount policy. **Needs owner confirmation.**
- MRL:79 marks capacity/withdrawal DONE. No live run has registered a team (D05:69).

**(e) Pain themes**
1. No live league or tournament to test; no organizer accounts: F4 × I4 = **16**.
2. Security gaps on league infra (`season_close_jobs` RLS, roster IDs readable): F1 × I5 = **5** (OL L049, L050).
3. Team identity/directory unclear: F1 × I3 = **3**.

**(f) Open-ledger rows: 17.** Key: L049 (S-Y01 RLS CRITICAL), L050 (SSRF + roster IDs readable), L139 (CUJ-4 organise from two accounts), L138 (CUJ-3 pay to compete), L013/L014 (`/teams` routes), L003 (owner: service fee on competition entries?).

**(g) Unknowns for owner**
- Is there a service fee on competition entries? (OL L003)
- Playoffs: in launch scope or backlog? (MRL:78)
- One discount policy across Locker and league fees? (MRL:77 vs D05:53)

---

## 7. Store buyer (catalogue / PDP / cart / checkout / orders / digital downloads)

**(a) Owner's stated needs**
- "Make Store live and sellable in Sandbox; flip keys when approved" (REQ-STR-01, MRL:24). "Shopify-grade" (REQ-STR-02, MRL:25).
- Launch catalogue = Obsidian Energy jersey + 3 boosts (REQ-STR-04, MRL:27). Jersey personalisation (REQ-STR-06, MRL:29).
- "No errors on a real order"; "Successful payment shows an accepted state, fast and responsive" (ORL F1/F2, ORL:61–62).
- Guest checkout (REQ-STR-14, MRL:37). A product page that never crashes, plus a guest path (US-3, S016:21).
- A receipt email the moment HitPay confirms (US-1, S016:19).
- Sticky Buy bar flush (owner screenshot, REQ-STR-16, MRL:39). Old bag items don't block checkout (REQ-STR-17, MRL:40).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| Guest sandbox checkout RM 89 | DONE (10-02, simulator webhook) | MRL:24; D02:98, 130 |
| Personalisation 3 modes | DONE live | D02:61–64 |
| PDP sticky bar ≤80 px | DONE live (79 px) | D11:122 |
| Free/paid/physical PDP copy (PHD5-005) | DONE live 10-16 | D5:531 |
| Power-up PDP for guests (F-012) | FAIL 10-05 → "Sign in to buy" PASS 10-11 | D05:86; D11:123 |
| Guest checkout entry honest | DONE live 10-16 (no submit) | D5:569 |
| Real paid purchase via **genuine** HitPay webhook | **TODO / FAIL** | D11:129 (no genuine delivery verified since 10-07) |
| Sandbox refund | TODO (0 refunds ever) | S016:42; D11:128 |
| Receipt email delivery | UNVERIFIED | OL L080 |
| 8 failed delivery jobs (D-276) | FAIL 10-11 | D11:127 |
| HitPay LIVE | OWNER / NO-GO | MRL:53; D5:669 |

**(c) Live QA findings**
- **D05 coverage gap.** "No store purchase (physical, PDF, free, guest, refund) was completed end to end in this run" (D05:28, D05:71).
- **S-G02 (CRITICAL, earlier).** "orders are paid for and never confirmed"; order sat `pending` 25+ min (OL L088).
- **F-007 (P2).** Drafts stored `published` + `is_active=false` (D05:87).
- **PHD5-004 / PHD5-005 / PHD5-006** (D5:37–39). Last two fixed live (D5:531–532).
- Free item still offered "Buy it now — straight to checkout" (P3, D11:124).
- QA products publicly listed: `qa-free-dua-card`, `qa-ramadan-training-plan` (D5:392–395, D5:603).

**(d) Contradictions**
- **Biggest in the store.** D02 "certified READY FOR SANDBOX COMMERCE" and said "100% empirically proven live" (D02:16, 20). But its webhook was **simulated** through `/admin/notifications/hitpay-simulator` (D02:130). D11:129 later found "no genuine HitPay delivery has verified since 10-07". MRL REQ-PAY-02 "DONE" rests on the simulator (MRL:49).
- REQ-STR-04 says the catalogue has "zero fake or draft products" (MRL:27). Two QA products are active and public (D5:603; brief:34).
- REQ-NOT-03 says branded receipts are **DONE** (MRL:169). Email delivery remains "UNVERIFIED" (OL L080), and 8 delivery jobs stayed `failed` (D11:127).
- REQ-STR-13 refunds are **DONE** (unit tests). "0 refunds ever recorded" (S016:42), and order `26ba7c6d` is still `paid` (D11:128).
- REQ-STR-14 guest checkout is DONE. Guest checkout is **single-item only** (S016:75).

**(e) Pain themes**
1. Payment confirmation never proven with a real provider webhook: F4 × I5 = **20**.
2. "Certified" reports later contradicted, which erodes owner trust: F3 × I5 = **15**.
3. Test products visible to buyers: F3 × I4 = **12**.
4. Refund never exercised: F3 × I4 = **12**.

**(f) Open-ledger rows: 41** (largest area). Key: L088 (S-G02 paid never confirmed, OWNER), L060/L061 (prove webhook shape; salt equals endpoint), L085 (sandbox refund provider half), L070/L078 (guest + member checkout walk), L089 (sweeper not firing, UNVERIFIED), L057 (null/zero `total_cents` count).

**(g) Unknowns for owner**
- Delete or hide the QA products? A data fix is preferred (S021:16). Who executes it?
- Approve one controlled sandbox purchase + refund on the published SHA? (OL L103, D11:129)
- Multi-item guest cart: needed for launch? (S016:75)

---

## 8. Store staff ops + MCP connector

**(a) Owner's stated needs**
- "MCP skills for admins **and** users" (ORL K1, ORL:101).
- "Product-import skill: add a product from ChatGPT, generate product photos + brand." "Importer backend already exists — do not rebuild it" (ORL K2, ORL:102).
- "No back arrow on /connect"; "Connector settings should route into Ask with chat open"; "Clear, automatic MCP setup guidance" (ORL D1/D2/D4, ORL:43–46).
- "to add a product (JSON or Shopee/Shopify URL) and edit/publish any field… I can run the store from chat" (US-7, S016:25).
- Save on a published product is live within seconds, Shopify/Shopee-like (US-6, S016:24).
- "Owner wants full product manageability from the connector; today 10 gaps force the admin UI" (S021:110).
- Orders admin urgency, Shopee "Days to Ship" model (ORL G6, ORL:184).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| D1/D3/D5/D6 /connect UX | DONE `32441aef9` | ORL:43–48 |
| D2 route into Ask, D4 setup guidance | TODO | ORL:44, 46 |
| K1 skills, K2 import skill | TODO | ORL:101–102; ORL:204 |
| MCP tools 93 → 94 → 103 → 107 | DONE (source) | HO:212, 203, 185; brief:18 |
| MCP store gaps G1–G10 | TODO | brief:39; S021:108 |
| G6 orders urgency | DONE | ORL:184 |
| `updateOrderStatus` accepts any string | Open (policy) | ORL:167 |
| Refund authority to store_manager | DONE (migration) | MRL:36 |

**(c) Live QA findings**
- `/mcp` unauthenticated returns 401 JSON (D11:113). D-257 MCP season readiness PASS (D11:119).
- **F-W3** admin resend is LOCAL_TESTED only (HO:85). Signed-in admin resend is BLOCKED (HO:40).
- No live MCP store-mutation run in D5 or D05. **UNVERIFIED.**

**(d) Contradictions**
- FR-016-12 says MCP "covers product create (JSON), import, field edit, media, variants and publish" (S016:47). S021 lists 10 still-missing capabilities, including typed patch (`z.record(z.any())`) and typed variants (brief:39). The earlier spec's coverage claim is overstated.
- MCP tool count drift (93/94/103/107) across HO:212, HO:203, HO:185 and brief:18. Not wrong, but no single source of truth.

**(e) Pain themes**
1. Owner still forced into the admin UI for products: F4 × I4 = **16** (repeat request).
2. Connector onboarding is unclear (D2/D4): F2 × I3 = **6**.
3. Loose server contracts (order status free-text, `z.any` patches): F2 × I4 = **8**.

**(f) Open-ledger rows: 4.** L100 (Store MCP tool audit, RECONCILE), L102 (import/feeds/outbox verify), L142 (CUJ-7 fulfil with audit log), L099 (reservations admin, RECONCILE). MCP gaps are mostly **outside** the 204 rows (new in S021).

**(g) Unknowns for owner**
- Hard delete only with zero orders (resolved, S021:17). Should MCP also allow price changes without preview/confirm?
- Constrain `updateOrderStatus` to a state machine? (ORL:167: "a policy decision")
- Do user-facing MCP skills (K1 "users") stay in launch scope?

---

## 9. Membership & boosts

**(a) Owner's stated needs**
- Full tier ladder Free / ILWIR+ / Pro / Elite (REQ-MEM-01, MRL:61).
- Tier discount applied automatically (REQ-MEM-03, MRL:63). Perks kept until period end (REQ-MEM-04).
- "Bought boost shows immediately on profile" (REQ-MEM-07, owner decision, MRL:67).
- Charity/Barakah Fund must stay absent: "Listing a charitable pledge as 'Coming soon' is still making the pledge" (D5:609; S021:20).
- Unbuilt perks say "Coming soon"; paid tiers fail closed when plan IDs are NULL (S021:135–137; brief:40).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| Plus/Pro/Elite sandbox purchase | DONE live 10-05 | D05:49–51 |
| Tier ring/profile card | DONE live | D05:52 |
| Member price on PDP (Pro −5 %, Elite −10 %) | DONE; Plus UNVERIFIED | D05:53 |
| F-008 same-tier re-click cancels own plan | FAIL 10-05 → "Applied" | D05:83; LR5:25 |
| PHD5-007 guest `/membership/billing` | FIXED live 10-16 | D5:533 |
| Scenarios B–E (Free/Plus/Pro/Elite) | **BLOCKED** | D5:572; Pro account doesn't exist (brief:45) |
| Plan IDs NULL on every tier | OWNER | D5:585 |
| Unbuilt perks list | 5 host-ranking + others "Coming soon" | D5:610–612 |

**(c) Live QA findings**
- **F-008 (P1 revenue).** Click 3 shows "Your subscription has been canceled" (D05:55).
- **PHD5-007 (Medium).** Fixed (D5:40, D5:533).
- MB1 prices PASS: "monthly RM12/29/59 and yearly RM120/290/590 match `membership_tiers`" (D11:121).
- Data layer: `plus 1200 / pro 2900 / elite 5900` cents (D5:579–583).

**(d) Contradictions** (the most material set in this report)
- **Prices.** MRL REQ-MEM-01 (MRL:61) and D02 (D02:152) say **RM 19.90 / 49.90 / 99.90**. The team brief repeats this (brief:10). Live DB and live page show **RM 12 / 29 / 59** (D5:581–583; D11:121), and D05 saw "Pay MYR 29.00" for Pro (D05:55). A source grep for `19.90|49.90|99.90` in `src/` finds no membership hits (only prayer data/tests). **The brief is stale on prices.**
- **Plan IDs.** S016:73: "Do membership tiers need live plan IDs? **No.** … the amount+cycle path is used." D5:673 lists NULL plan IDs as a LIVE **blocker**, and brief:40 says paid tiers "must fail closed". These are opposite rulings.
- **Unbuilt perks.** Tier-ranker L203 wants the 5 host-ranking keys **removed** from `UNBUILT_PERKS` (i.e. built). S021:135 requires them to show "Coming soon". Both can't be true at once without the tier-ranker migration (L198, OWNER).
- **QA admin as tier proof.** REQ-MEM-01 verified Elite on `qa-admin@` (MRL:61). F-006 says that account must lose admin, or its password must rotate (D05:85).

**(e) Pain themes**
1. Price truth: three sources disagree: F3 × I5 = **15**.
2. Paid tier journeys never run signed-in post-fix: F3 × I5 = **15**.
3. Perk honesty (Coming soon vs built vs removed Barakah): F3 × I4 = **12**.

**(f) Open-ledger rows: 12.** Key: L164 (verify `membership-perks.ts` prices and 4 identities), L170 (purchase → entitlement), L198 (tier-ranker migration, OWNER), L203 (drop 5 keys from UNBUILT_PERKS), L201 (Pro/Elite host outranks free).

**(g) Unknowns for owner**
- **Which price list is correct, RM12/29/59 or RM19.90/49.90/99.90?** Must be answered before any copy or spec work.
- Does Plus get a Locker discount? (OI-3, S016:76; D05:53)
- Create a Pro QA account, or will the founder run Scenario D himself? (S021:13)
- Plan IDs: needed for LIVE recurring billing or not? (S016:73 vs D5:673)

---

## 10. Admin (dashboard KPIs, analytics, user journey, roles, lists)

**(a) Owner's stated needs**
- "Every admin tab audited for real input/output logic." Owner: **"feels like dead tabs"** (ORL G1, ORL:69).
- "Add **user** recent activity to the admin dashboard" (ORL G2, ORL:70).
- "The user map is dead — **asked for before, still not working**" — marked "Repeat request. Verify before claiming" (ORL G3, ORL:71).
- "Use spec-kit … for the admin audit" (ORL G4, ORL:72).
- 2026-10-16: "fix admin role and row limits, give admins a user-journey view" (S021:7).
- Shopify-quality admin navigation (REQ-ADM-01, MRL:145). Support chat shows human names (REQ-ADM-02).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| G2 user activity | DONE `a5af4524e` | ORL:70 |
| G3 user map | DONE `304d0a431`; **live UNVERIFIED** | ORL:71 |
| G1 audit every tab | TODO | ORL:69; OL L148 (honest empty states) |
| super_admin ≠ admin in SQL | TODO (Critical in S021) | brief:36; S021:47 |
| KPIs summed from capped samples | TODO | brief:37; `admin-user-engagement.functions.ts:41 .limit(2000)` (grep confirmed) |
| Merged per-user journey | TODO | brief:38; S021:91 |
| F-001 head-only HTML on admin cold | FAIL 10-05 → fixed `29fe13aa0` → B9 PASS 10-11 | D05:84; HO:179–180; D11:115 |
| F-006 QA accounts hold admin | OWNER (partly done: e2e-accept removed 10-07) | D05:85; HO:213 |
| Orphan/test accounts excluded from metrics | TODO | OL L112, L113 |

**(c) Live QA findings**
- **F-001 (P1).** Cold `/admin/store/products` head-only 7/8 (D05:84). Later B9 `/admin/store` cold 10/10 rendered (D11:115).
- **F-002 (P2).** "Loading admin" for 3.1–3.7 s (D05:88).
- Admin tabs PARTIAL, view-only (D05:72). No admin run in D5, blocked (D5:644).

**(d) Contradictions**
- REQ-ADM-04: owner account "`role = 'admin'`" confirmed (MRL:148). S021:47: "Founder accounts hold `super_admin`; today ~70 checks match literal `admin` only." The brief counts ~25 `includes("admin")` + 15 `.eq("role","admin")` (brief:36). The **role and the count of checks** both differ by source.
- REQ-STR-09 "Admin store tabs functional without dummy data" is **DONE** (MRL:32). ORL G1 "feels like dead tabs" is TODO (ORL:69). OL L148 still asks to replace fabricated or placeholder values.
- G3 user map is marked DONE although the owner flagged it as a repeat and said "verify before claiming" (ORL:71). No live verification appears in any report read. **UNVERIFIED.**
- OL L065–L067 (spec 005) asked the owner on ~2026-09 to verify `has_role` source and role counts. Still open, and the same root issue as the S021 super_admin finding.

**(e) Pain themes**
1. Admin numbers can't be trusted (caps, orphan/test accounts, role lockout): F4 × I5 = **20**.
2. "Dead tabs", with repeated asks: F3 × I4 = **12**.
3. No unified user journey for support/fraud: F2 × I4 = **8**.

**(f) Open-ledger rows: 21.** Key: L065/L066/L067 (`has_role` verify, anon EXECUTE, role counts, OWNER), L148 (honest empty states), L112/L113 (exclude orphan/test accounts), L152 (375 px operable), L157 (hydration bounces).

**(g) Unknowns for owner**
- Which accounts hold `super_admin` vs `admin` today? (OL L067 query never run)
- Revoke `has_role` EXECUTE from anon? (OL L066)
- What should the "user map" show? Live G3 acceptance criteria are absent.

---

## 11. Chats / Notifications / Email / Push

**(a) Owner's stated needs**
- "WhatsApp-grade chat UX with accurate unread counts" (REQ-CHT-01, MRL:124). Separate Sessions/Host/DM tabs (REQ-CHT-03).
- A "new sale" email/push for every paid order (US-2, S016:20). Owner gets EMAIL on every paid order (HO:3832 historic).
- "Push notifications proven on a real device" (US-12, S016:30). Quiet hours in KL time (OL L005).
- Email/FCM failure never rolls back payment (REQ-PAY-04, MRL:51).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| REQ-CHT-01 | PARTIAL | MRL:124 |
| REQ-CHT-02 session chat gate | DONE | MRL:125 |
| Club chat schema migration | OWNER | OL L007 |
| F-011 dedupe-key notifications dropped | FAIL 10-05 → index applied, code in branch | D05:82; LR5:24, 46 |
| FCM push delivered on a device | **TODO / UNVERIFIED** | MRL:168; LR5:56; HO:192 |
| Outbox drain (24 jobs stuck) | DONE source FR-016-01; P6 PASS 10-11 | S016:35; D11:125 |
| 8 failed paid-delivery jobs | FAIL 10-11 | D11:127 |
| D-198 push false-success toast | TODO (spec 018) | OL L188 |
| SupportChat I2/I3 | LOCAL_TESTED; live BLOCKED | HO:95; D5:644 |

**(c) Live QA findings**
- **F-011 (P1 ops).** "0 history rows from this path, ever." The admin "new sale" ping failed for all 8 paid orders (D05:82).
- **F-004 (P2).** Signed-out `/library` fires a 401 (D05:90).
- A future-timestamped message exists (OL L052, cause UNVERIFIED).

**(d) Contradictions**
- REQ-NOT-01 outbox "guaranteed delivery" is **DONE** (MRL:167). Three days later D05 found notification history "0 rows… ever" on the dedupe path (D05:82). On 10-11, 8 jobs were still `failed` (D11:127).
- MRL:165 marks branded receipts DONE. "Email delivery remains UNVERIFIED… DNS records are not delivery proof" (OL L080).

**(e) Pain themes**
1. Silent notification failure (owner never hears of sales; players miss matches): F4 × I5 = **20**.
2. Push never proven on a device: F4 × I4 = **16**.
3. Chat unread accuracy unproven: F1 × I3 = **3**.

**(f) Open-ledger rows: 10.** Key: L005 (real push + KL quiet hours, OWNER), L173 (device push proof, EXTERNAL), L080 (email delivery proof), L007 (club chat migration, OWNER), L038 (contact addresses on unverified mail domain), L188 (D-198/196/195 push fixes).

**(g) Unknowns for owner**
- Is `mail.ilwirsports.app` receiving inbound mail (privacy@/legal@/support@)? (OL L038)
- Native Android push in scope? (OI-2, S016:65, 76)
- Remove owner Gmail as a test recipient (D-277)? (S018:40)

---

## 12. Deen

**(a) Owner's stated needs**
- "Worship features strictly free and private" (REQ-DEN-01, MRL:134). Live copy: "Deen is free. Forever. Worship features will never be monetized." (D02:154).
- Accurate Malaysian prayer times (REQ-DEN-02, MRL:135). Modest imagery (REQ-DEN-03).
- Public Deen content is generic and sincere. User worship data is never indexable (FR-016-33, S016:61).

**(b) Current status**
| Item | Status | Evidence |
|---|---|---|
| REQ-DEN-01..04 | DONE per MRL | MRL:134–137 |
| Prayer times vs e-Solat | **PARTIAL**: Asr/Maghrib 1 min late (2 of 5) | OL L093 |
| CUJ-8 Worship parity | TODO | OL L143 |
| Public Deen SEO/FAQ | Source per spec 016; live UNVERIFIED | S016:54–61 |

**(c) Live QA findings**
- **S-G09 (Medium).** "Asr 16:23 vs 16:22 and Maghrib 19:20 vs 19:19 … This is worship content, so a minute matters" (OL L093).
- No Deen route in the D5 13-route guest sweep (D5:556–567). No later live Deen check was found in the reports read. **UNVERIFIED.**

**(d) Contradictions**
- REQ-DEN-02 says "Regional timezone calculation verified live" (DONE, MRL:135). S-G09 measured two of five times off by a minute (OL L093). It's open in the ledger and was never reconciled.

**(e) Pain themes**
1. Prayer-time accuracy (religious trust): F2 × I5 = **10**.
2. Deen not in recent live sweeps: F1 × I3 = **3**.

**(f) Open-ledger rows: 2.** L093 (1-minute drift), L143 (CUJ-8 e-Solat parity, no paywall).

**(g) Unknowns for owner**
- Is JAKIM e-Solat the canonical authority, with ihtiyati applied or not? (OL L093 mentions a debug-only IHTIYATI map)

---

## 13. Cross-area: release, process, identity (49 open-ledger rows)

Key rows: L053 (S-Y11 prove production parity), L058/L059 (all CI workflows fail; read the first red step), L147 (deployed SHA stale since 09-08), L166/L167/L181 (exact-SHA publish/verify), L081 (QA fixtures before spend), L032/L033 (owner applies N1–N9), L006 (10 pending migrations report).

- **Identity stamp.** DEF-D01 `build: "unknown"` was "RESOLVED / OVERTURNED" on 10-02 (D02:202). It persists on 10-15/16 (D5:11, D5:523; HO:12). Between those dates it showed real SHAs (D05:7 `7fb4ebb2…`; D11:99 `e6facef69`). So the stamp is **intermittent**, not resolved.
- **A-B-A preview-auth guard stripped by the Lovable bot, repeatedly.** HO:235 "THIRD time" (10-05), HO:200 "5th time" (10-07), HO:4 "the third occurrence" (10-16). **The counts contradict each other.** The true count is ≥5 and UNVERIFIED.
- **`.env` not gitignored** (D5:548). No `.env` secret scan in CI (brief:41).
- **F-010 (P0 security, 10-05).** Live SECURITY DEFINER ACL drift, including `get_cron_secret` readable by any signed-in user (D05:17–23, 80). Fixed and verified the same day (LR5:21, 45). The owner was then asked to **rotate the cron secret** (LR5:55; HO:170, 190, 222). Rotation done? **UNVERIFIED.**

---

## 14. Top 15 insights (ranked by frequency × impact)

| # | Insight | F×I | Evidence |
|---|---|---|---|
| 1 | **"DONE" in MRL means "contract-tested", not "live-proven".** At least 12 MRL DONE rows were later contradicted live (SES, FLX, NOT, SEO, STR-04, DEN-02, ADM-04, UUX-03). | 5×5=25 | §1–12 (d) |
| 2 | **The 204-row backlog is all runtime proof, 0 source gaps.** The bottleneck is a signed-in QA path, not code. | 5×5=25 | HO:98; GAP:1–4; D5:537–546 |
| 3 | **No signed-in browser session is possible for agents**, so Scenarios B–E, admin, host, club, Flex writes and receipts are BLOCKED. | 5×5=25 | D5:546, 644; ORL:115; brief:45 |
| 4 | **Payment truth rests on a simulator.** No genuine HitPay webhook has been verified since 10-07, and 0 refunds have ever been made. | 4×5=20 | D02:130; D11:128–129; S016:42 |
| 5 | **Silent notification failure** (F-011, 8 failed jobs). The owner did not get sale alerts; push has never reached a device. | 4×5=20 | D05:82; D11:127; LR5:56 |
| 6 | **Admin numbers are untrustworthy** (capped samples, super_admin lockout, orphan/test accounts). | 4×5=20 | brief:36–37; S021:47; OL L112 |
| 7 | **Sessions, the core product, has never had a live host journey**: 0 organizers, no fixtures. | 4×5=20 | D05:68; HO:192; OL L094 |
| 8 | **RTL is broken site-wide (PHD5-003)**, and unit tests passing masked it. | 4×5=20 | D5:530, 535 |
| 9 | **Membership prices conflict**: RM19.90/49.90/99.90 vs RM12/29/59. The brief is stale. | 3×5=15 | MRL:61; D02:152; D5:581; D11:121 |
| 10 | **Earlier "certified READY" reports were later contradicted**, which wastes owner trust and repeat effort. | 3×5=15 | D02:20 vs D05:81, D11:129 |
| 11 | **Clubs remains the #1 complaint**: redesign WIP, flag OFF, deletions owner-gated for 7+ weeks. | 3×5=15 | ORL:21–30, 163, 199, 203 |
| 12 | **Test data leaks into public**: QA products, QA Flex players in public leagues, QA admins. | 3×4=12 | D5:603; D05:136; D05:85 |
| 13 | **Owner wants to run the store from ChatGPT**, asked 3 times; 10 MCP gaps remain. | 4×4=16 | ORL:101–102; S016:25; S021:110 |
| 14 | **Release identity is unreliable** (`build: unknown` intermittent; bot strips the A-B-A guard ≥5 times). | 4×3=12 | D5:523; HO:4, 200, 235 |
| 15 | **Worship accuracy**: prayer times 1 minute late on 2 of 5, unreconciled with the DONE claim. | 2×5=10 | OL L093; MRL:135 |

## 15. Repeat requests: the owner had to ask more than once

**Rule:** ORL:106 "Record requirements here; never ask him to repeat himself."
**EXPLICIT** = a ledger records the owner saying he asked before. **INFERRED** = the same ask appears in ≥2 owner-sourced, dated documents.

| # | Request | Type | Asks found | Status today |
|---|---|---|---|---|
| R1 | **User map in admin works** | EXPLICIT: "asked for before, still not working… Repeat request" | ORL:71 | DONE in source, **live UNVERIFIED** |
| R2 | **Admin tabs are real, not "dead tabs"; audit every tab** | INFERRED | ORL G1:69 + G4:72 (08-28); Spec 009 (OL L148–L157); S021:7 (10-16) | TODO |
| R3 | **Run the store / products from ChatGPT via MCP** | INFERRED | ORL K1/K2:101–102; S016 US-7:25 (10-06); S021:110 (10-16) | PARTIAL (G1–G10 open) |
| R4 | **Clubs: delete test rows, redesign, stop the maze** | INFERRED (ledger: "#1 complaint") | ORL:21–30; repeated as open at ORL:163, 199, 203 | OWNER + WIP |
| R5 | **HitPay: a real order with no errors, ready to flip live** | INFERRED | ORL F1/F2:61–62; MRL REQ-STR-01:24; S016 US-5:23; S021:18; D5:667 | NO-GO |
| R6 | **Light-mode contrast/clarity "across every screen in the owner's screenshots"** | INFERRED | ORL J1/J3:93–95; ORL:205; OL L133 (T066) | TODO / OWNER |
| R7 | **Push notifications proven on a real device** | INFERRED | MRL REQ-NOT-02:168; S016 US-12:30; OL L005, L131, L173 | UNVERIFIED |
| R8 | **Ask companion feels alive and works** | INFERRED | ORL C1/C2:36–37; ORL:203; OL L132 | TODO |
| R9 | **Session create/host/share walkthrough; host ops from MCP** | INFERRED | ORL I3:87; S016 US-8:26 | Source DONE, live BLOCKED |
| R10 | **Leagues/tournaments audit and test accounts** | INFERRED | ORL I1/I2:85–86; ORL:204; S021:13 (still no Pro account) | BLOCKED |
| R11 | **Consistent Back navigation** (incl. admin hierarchy) | INFERRED | ORL D1:43; MRL REQ-UUX-03:158; ORL:205 | PARTIAL |
| R12 | **Invite link shows the current session**: "showing an old session" | EXPLICIT complaint (single ask) | ORL:54 | DONE source |
| R13 | **Remove test data / QA admin roles / rotate passwords and cron secret** | INFERRED (asked of owner repeatedly; owner-side) | HO:189–190, 222; LR5:55; D05:85; D5:118 | OWNER, UNVERIFIED |

## 16. Contradiction register (consolidated)

| # | Claim A | Claim B | Severity |
|---|---|---|---|
| C1 | Tier prices RM19.90/49.90/99.90 (MRL:61; D02:152; brief:10) | RM12/29/59 live DB + page (D5:581–583; D11:121) | **High** |
| C2 | Plan IDs not needed (S016:73) | NULL plan IDs are a LIVE blocker / must fail closed (D5:673; brief:40) | High |
| C3 | Store "100% empirically proven live", READY (D02:16, 20) | Simulated webhook (D02:130); no genuine webhook since 10-07 (D11:129) | High |
| C4 | Flex Elo/ladder "audited" (D02:159) | 0 confirmed results ever (D05:81) | High |
| C5 | Outbox "guaranteed delivery" DONE (MRL:167) | 0 notification rows ever; 8 failed jobs (D05:82; D11:127) | High |
| C6 | Owner has `admin` (MRL:148) | Founder holds `super_admin`, locked out (S021:47) | High |
| C7 | Catalogue "zero fake or draft products" (MRL:27) | 2 QA products active and public (D5:603) | Medium |
| C8 | SEO DONE (MRL:177) | hreflang/canonical FAIL (D11:107–108) | Medium |
| C9 | REQ-CLB-03 DONE, 113 SEO pages (MRL:116) | ORL B3 TODO, "64" pages (ORL:27); ~113 (ORL:186) | Medium |
| C10 | "B6" = deep I/O logic TODO (ORL:30) | "B6" = discovery DONE (ORL:185) | Low (ID collision) |
| C11 | Prayer times verified live (MRL:135) | 2/5 one minute late (OL L093) | Medium |
| C12 | `build: unknown` RESOLVED (D02:202) | Persists 10-16 (HO:12) | Medium |
| C13 | A-B-A strip "third" (HO:235, HO:4) | "5th" (HO:200) | Low (counting) |
| C14 | PHD5-003 fixed by unit test (D5:474) | Still broken live 8/8 (D5:530) | High |
| C15 | Team fee discounts Pro 10 %/Elite 25 % (MRL:77) | Locker Pro 5 %/Elite 10 % (D05:53) | Low–Med (policy) |
| C16 | MCP covers create/edit/variants/publish (S016:47) | 10 gaps incl. untyped patch/variants (brief:39) | Medium |
| C17 | UNBUILT host perks → remove from set (OL L203) | Must show "Coming soon" (S021:135) | Medium |
| C18 | Open ledger 35 OWNER gates (OL) | 25 OWNER_BLOCKED after Phase B (HO:98) | Low (taxonomy) |

## 17. Owner-decision queue (deduplicated, highest first)
1. Correct membership price list (C1), and whether plan IDs are required (C2).
2. Provide one signed-in QA mechanism (storageState / service-role / credentials) and a Pro account (D5:656; S021:13).
3. Execute the test-data purge: 72 legacy clubs, klklkk, QA products, QA Flex players, QA admin roles (ORL:25–26; D05:85, 136; D5:603).
4. Approve one sandbox purchase + refund + genuine webhook on the published SHA (D11:128–129; OL L103).
5. Honours-as-XP choice (OL L054). Competition service fee (OL L003). Plus Locker discount (S016:76).
6. RTL as a launch market or not (PHD5-003). Email confirmation ON (HO:189). Cron secret rotated? (LR5:55)
7. Prayer-time authority and ihtiyati (OL L093).
8. Acceptance criteria for the admin "user map" (R1) and the "user journey" view (S021:91).

## 18. Recommended follow-up research
- Read the owner transcripts (TX/AG/RS/IM, MRL:5–9) to turn INFERRED repeats into verbatim quotes. **Not done here.**
- Verify live: G3 user map, F-011 post-publish notification row, cron-secret rotation, SC-3 Flex `xp_events` (S016:81).
- Pull `user_roles GROUP BY role` (OL L067) to settle C6.
