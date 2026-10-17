# R2 — Competitive & Best-Practice Research: ILWIR SPORTS Consumer Areas

Author: Compa (Competitive Analyst, Product Strategy Team) · Date: 2026-10-17 · Spec 021 Phase A
Scope: research only. No `src/`, migrations or git changes were made.

## Method and evidence rules

- External claims cite a numbered source `[n]`. The list is at the end. All sources were fetched on 2026-10-17 unless marked otherwise.
- Repo claims cite `path:line` under `D:/app/ilwirsports2/_codex_work/phase-c-0929/`. For anything marked absent, two naming variants were grepped first.
- ILWIR status key: ✅ present (repo evidence), ⚠️ partial or present but enforcement/quality unverified, ❌ absent (two-variant grep negative), **unknown** (could not tell from a desk check).
- Competitor key: ✅ documented in the vendor's own help, product page or store listing; ⚠️ partial or conditional; ❌ vendor doc says it is not supported; `—` not verified (no claim is made).
- **Not verified (no claims made):** Strava Clubs help pages (redirected to unrelated articles or login), the Reclub store description (store pages returned an editorial page), the Meetup waitlist help article (404), Toornament features (404), Global Tennis Network, TennisLadder, UTR verified-results docs (no usable page), and Padel Mates. Where these were requested, the gap is stated instead of guessing.
- Dates: help-centre "updated" stamps are relative to 2026-10-17. NN/g articles from 2014–2021 are flagged as older but still cited for principles.

---

## 0. Malaysia market context (brief)

| Topic | Finding | Source |
|---|---|---|
| Pickleball supply in KL | An independent directory lists **48 courts** across Bukit Kiara, Mont Kiara, Damansara, PJ, Subang and Cheras, "from RM30/hr". Examples: Pickle Point Damansara RM35–70/hr, PickleDepot Sentul RM60–80/hr. Venues book through their own portals (e.g. playbypoint). | [41] |
| Pickleball league formation | The National Pickleball League (NPL) Season 1 is Klang Valley only, with **21 constituency-based teams** and 11 categories (Open/Novice/Senior). It builds on Stadium KWC's Super League: "more than 2,400 participants across 60 completed league legs over the past two years". The prize target is RM250k in year 1. A pilot ran on 3–4 Oct 2026. | [40] |
| Market sentiment | A Pickleball News Asia podcast episode (23 Jan 2026) is titled "Has The Malaysia Pickleball Bubble Burst". The boom is real but a shake-out is being debated. | [39] |
| Reclub in Malaysia | At the Asia Pickleball Summit 2.0 (6–7 Jun 2026, Hextar World Empire City, Malaysia), Reclub's founder and CEO gave a talk titled **"The Rise of the Reclub Economy"**. KL clubs (TTDI Pickleball Community, Big Dink Energy, Everyone Mimpi) also spoke. This makes Reclub the incumbent organiser tool for SEA pickleball communities. | [42] |
| Futsal/football | Metahub/Footballhub operates pitches in Puchong, Klang, Puncak Alam, Kota Kemuning and Genting. Booking is **by WhatsApp with a deposit** (RM50/100), the balance is paid on the day, and the deposit is forfeited for cancellation within 7 days. A public "Join As Opponent" matchup board lists team slots at RM300–530 per team. They run Division 1/2/Social leagues that require a "registration fee" and a "refundable security deposit". | [43] |
| Futsal pro pyramid | FAM runs the Malaysia Premier Futsal League (Div 1/2) and the Malaysia Futsal Cup. | [44] |
| Payments: HitPay MY | HitPay MY pricing lists Touch 'n Go **1.9%** and ShopeePay **1.5%**. Domestic cards are **1.2% + RM1**, international cards 3% + RM1. There are no setup or monthly fees, refunds carry no extra fee, and the original fee is non-refundable. Non-card payouts are T+2. | [45] |
| Payments: national rails | DuitNow QR is "Malaysia's National QR Standard established by PayNet under BNM's Interoperable Credit Transfer Framework". A Xendit MY channel list includes FPX, GrabPay, ShopeePay and Touch 'n Go. | [46][47] |
| PDPA 2024 amendments | **Phase 1 (1 Jan 2025):** data-subject rights and portability. **Phase 2 (1 Jun 2025):** mandatory DPO and breach notification. **Breach notification:** notify the Commissioner within **72 hours**; notify data subjects within **7 days** where there is a risk of significant harm; keep a breach register for at least 2 years. **DPO requirements:** resident ≥180 days a year, fluent in BM and English, appointment notified to the Commissioner, DPO email published. **Penalties:** up to RM1m and/or 3 years. **Other changes:** biometric data is now sensitive; data processors are directly liable; the cross-border whitelist is removed. | [48][49] |
| PDPA thresholds (secondary source, verify with JPDP) | A DPO is required when processing data on >20,000 data subjects, >10,000 subjects' sensitive data, or when doing systematic monitoring. The DPO must be notified within 21 days. Phase 3 enforcement starts Jun 2026. Three new guidelines (DPIA, automated decision-making, privacy by design) were issued 30 Apr 2026. | [50] |

**Implications for ILWIR**
1. Reclub is the de-facto organiser tool for pickleball and badminton communities in KL. ILWIR should differentiate on faith-aware trust and futsal/football team play rather than compete head-on on generic meet tooling.
2. Malaysian futsal still runs on WhatsApp plus deposits. A structured "find opponent / fill my team" flow with a transparent deposit and forfeit policy is a gap ILWIR can own.
3. Payments need **e-wallet and DuitNow QR first**, with cards second. HitPay's MY rate card favours local rails for fees. This stays owner-gated: HitPay LIVE is NO-GO per the brief.
4. Because ILWIR holds location data, faith signals (prayer settings) and possibly minors' data, DPO and breach-runbook readiness is a launch-trust item, not a nice-to-have.

---

## 1. Session discovery, hosting, joining, waitlist, check-in, split payments

### 1.1 What the best apps do, screen by screen

**Playtomic (padel/tennis open matches)** [1]–[8]
- *Find a match:* Home → "Find a match" → sport → where → when → list. Each result lets you **join an existing open match or open one yourself** [5].
- *Create match:* choose **Competitive vs Casual** (locked after creation) and gender (or open) [5].
- *Join gating:* matches have a level range. A player outside it "can request your spot. If all the players accept you, you will be able to join" [5].
- *Pay at join:* "to join a public match you have to pay online". You can pay a partner's share [5].
- *Court auto-reservation by fill level:* with 2 players the court is reserved if >12h out, with 3 if >4h, and with 4 always. The system "predicts match completion based on time, club popularity, and player patterns" and auto-cancels matches that won't fill, with automatic refunds [3].
- *Cancellation:* if the match is not full, cancel any time. If it is full, cancel only up to 24h before; inside 24h the app blocks cancellation [3].
- *No-show:* players can leave up to 24h before. After that, a no-show can be reported via the chat ("Player X didn't show up"). The absent player gets a **debt** that blocks app use until paid. Attending online payers are refunded and the **result is voided** so levels are not affected. Reports close after 7 days or once a result is confirmed [2].
- *Split payment:* "Pay your part" at booking. The booking owner sees each player as pending or paid. There are three guarantee mechanisms: pre-auth hold, card on file, or debt on the owner. Unpaid shares fall to the owner **2 hours after the match ends** [4].
- *Community:* match chat, kudos to teammates, block/report a player [1].

**Spond (club/team events)** [9]–[13]
- *Event creation:* event vs match, meet-up time ("attendance") separate from start, location opens in the user's map app [10].
- *Default response:* "Unanswered" or "Automatically enrolled". Auto-enrol is recommended for weekly training [10].
- *Auto-reminder* to non-responders either 48h after the invite or 48h before the event, plus a manual "🔔 Send reminder" [10].
- *Registration deadline:* after it passes, members can still decline (to clean up their app), and admins can override [10].
- *Waiting list:* first come, first served. When someone withdraws, **the first person on the waitlist gets a push offer; if they decline, the offer cascades to the next** [10].
- *Payment:* a registration fee is charged at join. **Waitlisted members are not charged until they accept a place.** Admins can mark cash or exempt payers as attending. Refunds are **not** handled in-app [11].
- *Pay after event:* the payment request pre-selects actual attendees [11].
- *Attendance:* admins register attendance on the day, which **locks participants' answers** to stop last-minute declines. The export includes the attended %, late arrivals and valid absences [12].
- *Public events (beta):* sign up via a web page **without a Spond account**, with a listing on spond.com/discover. Limitations: no waitlist yet, free events only [13].

**Pickleheads Pro (organiser tool)** [14][15]
- Home shows honest local counts ("50 upcoming games · 0 nearby courts · 0 local coaches" for SG at fetch time), then a dated list of upcoming games [14].
- Organiser features: **automatic waitlisting** ("automatically added if a spot opens up"), self check-in, hidden sessions, co-hosts, weekly recurring invites, invite by skill or DUPR, players without accounts, +1 guests, payments with **automatic refund policies**, notification channel control (email, SMS, push), and printable QR flyers [15].

**Plei (pickup soccer)** [16]: Find game → Reserve spot ("view game details, invite friends and interact with other players on the roster") → "Check-in at the facility". Skill level is "curated" per testimonial. Women-only pickup games are run with a partner. Plei's cancellation and refund policy was not on the fetched page and is not claimed.

**Timeleft (stranger meetups)** [17]: no bios and no swiping. Book city, language and availability. **"We reveal the location and your group just before."** Groups are mixed by age range, personality and language. Dietary restrictions are asked at booking. 18+ only. Relevance: this is a "show up and trust the host" model with a curated group.

**Metahub (MY futsal/football)** [43]: a "Match Up" board shows "Team A VS ?" with a **Join As Opponent** CTA and price per team. The booking includes "full squad of referees" and water.

**Reclub (SEA meets)** [18][19]: the vendor says meets offer "team assignments, RSVP's + waitlists". Clubs can "Track attendance, collect payments, assign teams". A public meet page shows title, duration, venue with map link, **per-player price**, format and rules [19]. Payment rails, reliability or no-show scoring, and waitlist promotion logic are **not verified**.

**Meetup:** the help article was not retrievable. Organiser house rules from real groups show a common practice: waitlisted members must not attend, late drop-outs (<48h) are counted, and repeat offenders are paused [20][21]. This is community-enforced, not a platform guarantee.

### 1.2 Empty-results / radius
- No competitor doc fetched describes an automatic "widen radius" action. Playtomic's league filter exposes **Distance** and a "Leagues I Can Play" toggle as user-controlled filters [24].
- Best-practice basis is NN/g: never show a "totally empty" state. State the status ("There are no records to display for the selected…"), give learning cues, and give **direct pathways** (a button that does the next action). Showing "No records" and then populating later is "particularly harmful" to trust [30].
- **Pattern for ILWIR:** when the search is empty, (a) say why (radius X km, sport Y, date Z), (b) offer one-tap "Widen to 25 km" / "Any day" / "All sports", (c) offer "Host this session" prefilled with the same filters, and (d) offer "Notify me when one appears". The brief records that ILWIR's `/sessions` radius filter currently dead-ends (`src/routes/_tabs.sessions.tsx:1342-1403`). A grep for `widen|expandRadius|expand_radius` in that file found nothing.

### 1.3 Feature matrix — Sessions

| Feature | ILWIR | Playtomic | Spond | Pickleheads | Reclub | Plei |
|---|---|---|---|---|---|---|
| Discover nearby sessions with filters | ✅ (`src/routes/_tabs.sessions.tsx`) | ✅ [5] | ⚠️ Discover beta [13] | ✅ [14] | ✅ [18] | ✅ [16] |
| Empty-state recovery (widen radius, host CTA) | ❌ dead end per brief; no widen symbol found | — | — | — | — | — |
| Level-gated join + request-to-join | unknown | ✅ [5] | — | ✅ invite by skill/DUPR [15] | — | ⚠️ "curated" [16] |
| Waitlist | ✅ (`src/test/session-waitlist-wire.test.ts`, `src/test/sessions-cancel-waitlist-integrity.test.ts`) | — | ✅ cascade offer [10] | ✅ auto-add [15] | ✅ [18] | — |
| Waitlist charged only on acceptance | unknown | n/a | ✅ [11] | — | — | — |
| Auto-reminders to non-responders | ⚠️ reminder hook exists (`src/routes/api/public/hooks/session-reminders.ts`) | — | ✅ 48h [10] | ✅ [15] | ✅ "automatic notifications" [18] | — |
| QR / self check-in | ✅ (`src/components/sessions/QrAttendancePass.tsx`, `src/routes/sessions_.$sessionId.scan.tsx`) | — | ⚠️ admin marks [12] | ✅ self + host [15] | — | ✅ [16] |
| Attendance locks late declines | unknown | ✅ 24h lock when full [3] | ✅ [12] | — | — | — |
| No-show tracking | ✅ count exists (`src/test/profile-no-show-count.test.ts`, `src/lib/session-attendance.functions.ts`) | ✅ debt + void result [2] | ⚠️ export only [12] | — | — | — |
| No-show financial consequence | unknown | ✅ [2] | ❌ refunds off-app [11] | — | — | — |
| Split payment, per-player pay status | ❌ no `split_pay`/`splitPay`/`pay_your_share`/`split_bill` symbol | ✅ [4] | ⚠️ per-player fee [11] | ✅ [15] | ✅ "collect payments" [18] | — |
| Host co-hosts | unknown | — | ✅ admin roles [27] | ✅ [15] | — | — |
| Guest sign-up without account | unknown | ❌ account required [5] | ✅ public events [13] | ✅ [15] | — | — |
| Auto-cancel under-filled session + auto-refund | unknown | ✅ [3] | — | ✅ auto refunds [15] | — | — |

### 1.4 Patterns to copy
1. **Pay-to-commit with clear refund windows** (Playtomic 24h full-match lock [3]). Show the rule *before* the join tap.
2. **Waitlist cascade with "pay on accept"** (Spond [10][11]). The offer goes to #1 with an expiry, then #2. No money is held from waitlisted users.
3. **No-show = void result + make attendees whole** (Playtomic [2]). Tie the no-show to the reliability score rather than shaming.
4. **Fill-level → venue commitment** (Playtomic court reservation thresholds [3]). For ILWIR futsal: show "Pitch confirmed once 8/10 paid".
5. **Per-player pay status visible to the host** (Playtomic "View" pending/paid [4]), with the owner as backstop only if they opt in.
6. **Format chips: Competitive vs Casual**, locked once created [5]. This protects ratings integrity.
7. **Join as opponent** board for team sports (Metahub [43]). It fits Malaysian futsal behaviour.
8. **Honest local counters, including zeros** (Pickleheads "0 nearby courts" [14]).

### 1.5 Anti-patterns to avoid
- Refunds "outside the app" (Spond [11]). This pushes disputes into WhatsApp and erodes trust in paid sessions.
- Debt that silently falls on the organiser (Playtomic's default backstop [4]) without explicit opt-in. Hosts in community sport are volunteers.
- "No records" flashes before content loads, and dead-end empty states [30].
- Countdown or "only 2 spots left" urgency that isn't real. The FTC lists fake countdown timers as a dark pattern [37].

### 1.6 Trust and conversion psychology
- **Commitment and consistency:** a small upfront payment raises show-up rates because the player has made a commitment. Playtomic builds its whole no-show system on that payment [2][4].
- **Loss aversion, used fairly:** a forfeit only motivates if the rule is visible and symmetrical, so attendees get refunds when someone else no-shows [2].
- **Certainty reduces abandonment:** in Baymard's data, 40% abandon over extra costs, 19% don't trust the site with card details, 18% are put off by forced account creation, and 12% couldn't see the total cost up-front [36]. Show the all-in per-player price (incl. fee) on the card, offer local wallets, and allow guest or deferred sign-up.

---

## 2. Clubs (hubs, roles, announcements, chat, featured clubs)

### 2.1 What the best apps do
**Spond groups** [27][28]
- *Roles and permissions:* custom admin roles with Manage (Settings, Members incl. viewing hidden contact info, Administrators, Files, Fundraising), Privacy (override the message age limit), and Publish (Events, Payments, Polls, Posts). Members can be given posting rights [27].
- *Contact visibility:* "All Members" or "Only Administrators". **Members can change their own preference** [27].
- *Safeguarding:* a messaging age limit (13–18), guardians can view children's messages, report reasons (harassment, impersonation, unauthorised sales) [28].
- *Moderation:* admins can delete any message in group chats, shown as "This message was deleted" without naming the deleter. Read receipts show "Seen by N" [28].
- *Group description* is shown to prospective members joining via code or link [27].

**WhatsApp Communities** [25][26]
- Admins send **announcements to the whole community**. Members chat in topic subgroups. Groups support events, polls and files. Messages are end-to-end encrypted [25].
- Per-chat mute for 8 hours, 1 week or Always [26].

**Discord Community Onboarding** [23]
- New members answer short questions before joining. The answers assign roles and channels. Discord requires at least 7 default channels and recommends "short and sweet" answers. Raid protection replaces bot-gated verification.

**Reclub clubs** [18][19]: "All the tools you need to manage your players, in one place". Public club pages are listed by city. Reclub is a Public Benefit Corporation and states it defines success "by the number of active sports communities we can support" [22].

**Strava Clubs:** not verified (help URLs redirected). No claims made.

### 2.2 Feature matrix — Clubs

| Feature | ILWIR | Spond | WhatsApp Comm. | Discord | Reclub |
|---|---|---|---|---|---|
| Club page with description | unknown | ✅ [27] | ⚠️ | ✅ | ✅ [18] |
| Granular admin roles | unknown | ✅ [27] | ⚠️ admin only [25] | ✅ [23] | — |
| Announcements channel separate from chat | unknown | ✅ posts vs messages [27] | ✅ [25] | ✅ | — |
| Member contact visibility control | unknown | ✅ [27] | — | — | — |
| Admin message moderation | unknown | ✅ [28] | ✅ admin controls [25] | ✅ | — |
| Minor safeguarding (age limit, guardian view) | unknown | ✅ [28] | — | — | — |
| Pre-join onboarding questions → roles | unknown | — | — | ✅ [23] | — |
| Featured/discoverable clubs | unknown (72 legacy clubs pending owner delete per brief) | ⚠️ Discover "coming soon" for club profiles [13] | — | — | ✅ by city [19] |

### 2.3 Patterns to copy
1. **Announcements ≠ chat.** Use a one-way, admin-only announcement lane plus opt-in chat. WhatsApp Communities is the mental model Malaysian users already know [25].
2. **Role presets with toggles** ("Host", "Treasurer", "Moderator") modelled on Spond Manage/Publish/Privacy [27].
3. **Member-controlled phone visibility**, defaulting to admins-only [27]. This is critical for a Muslim, mixed-gender community.
4. **Two or three onboarding questions on join** (sport, level, women-only interest) that auto-subscribe the member to sub-channels [23].
5. **Feature clubs only on real activity** (e.g. ≥1 session hosted in the last 30 days). This follows Reclub's "active communities" success metric [22].

### 2.4 Anti-patterns
- Featuring dead or legacy clubs. The brief notes 72 legacy clubs awaiting an owner-gated delete. Social proof backfires when numbers look low or stale [33].
- Exposing phone numbers by default.
- Free-for-all posting in the main feed. Spond warns that people added to a chat later see all prior history [28], so be explicit about this.

### 2.5 Psychology
Belonging (Reclub charter [22]) plus **identity signalling**: featured badges must be earned so they mean something. Safe defaults lower the cost for cautious users (women, parents) to join.

---

## 3. Flex League ladders (challenges, verification, disputes, auto-forfeit)

### 3.1 What the best apps do
**Challengers Ranking (club ladder SaaS)** [31]
- **One-tap challenge** to "a rival at your level" sends a push notification. The opponent has **two days to respond**: "the app does the chasing". A squash FAQ says "48-hour challenge response, deadline-based expirations, walk-overs".
- Score entry: "One player reports, the other confirms." The ranking updates live.
- "Know your opponent": record, streak and head-to-head before the match.
- Clubhouse feed celebrates results. Ladders are separate per category.
- It explicitly positions against "Excel + WhatsApp" ("loses traction in a week").

**Playtomic level and results** [6][7][8]
- Initial level from a one-time questionnaire, then dynamic. Changes depend on result, opponent and partner level, and a **reliability %** (low for new players means bigger swings). A certified leveling session sets reliability to 50% [6].
- Only competitive matches move levels. Results can be **rejected by a player**. Score validity rules are enforced in-app [6][8].
- Once a result is accepted, a change requires a form plus a **screenshot of the other team agreeing**. Unresolved disputes become 0-0 (no winner). There is a **one-week window** to add results, and match history cannot be deleted [7].

**Pickleheads / DUPR** [15][32]
- "Auto-sync and verify scores to DUPR". "Require a DUPR account to sign up and tap once to submit results. Scores are automatically validated" [15].
- DUPR: anyone can self-report, or "let your club handle it". The 2.000–8.000 scale starts at NR (Not Rated). It is more accurate after 10–20 matches [32].

**iTennisLadder** [34]: players enter their own scores and see the ranking effect immediately. Supports singles, doubles, box ladders and integrated payments. Ladders are private by default.

**Not verified:** UTR verified vs unverified results, Global Tennis Network and TennisLadder rule specifics, Padel Mates. No claims made.

### 3.2 Feature matrix — Flex ladders

| Feature | ILWIR | Challengers Ranking | Playtomic | Pickleheads/DUPR | iTennisLadder |
|---|---|---|---|---|---|
| Challenge with response deadline | ⚠️ "deadline" state in journey model (`src/lib/flex-journey.ts:12`) | ✅ 48h [31] | n/a | ⚠️ ladder via spreadsheet [15] | ✅ [34] |
| Report + opponent confirm | ⚠️ `reported_awaiting_confirm` (`src/lib/flex-journey.ts:143`) | ✅ [31] | ✅ accept/reject [6] | ✅ validated [15] | ⚠️ self-entry [34] |
| Independent verification (QR / club) | ✅ QR-verified per brief (product line) | — | ⚠️ leveling clubs [6] | ✅ DUPR clubs [32] | — |
| Dispute state + resolution path | ⚠️ `disputed` → `walkover_awarded` (`src/lib/flex-journey.ts:145`) | — | ✅ form + 0-0 fallback [7] | — | — |
| Auto-forfeit / walkover | ⚠️ `walkover_awarded` event (`src/lib/flex-journey.ts:74`); automation unknown | ✅ walk-overs [31] | ✅ no-show void [2] | — | — |
| Result entry window | unknown | — | ✅ 1 week [7] | — | — |
| Rating reliability shown | unknown | — | ✅ [6] | ✅ NR→rated [32] | — |
| Head-to-head preview | unknown | ✅ [31] | — | — | — |
| Doubles/pair ladders | unknown | ✅ [31] | ✅ partner level [6] | ✅ | ✅ [34] |

### 3.3 Patterns to copy
1. **48-hour response SLA with automatic expiry**, then walkover. Announce the deadline in the challenge card [31].
2. **Two-party confirm with a timeout**: if the opponent doesn't confirm within N hours, the result auto-confirms *only if* the match was QR-verified. Otherwise it goes to a dispute queue.
3. **Dispute fallback = "no result" (0-0)**, not admin guesswork [7]. Keep history immutable [7].
4. **Reliability indicator** next to the rating ("Provisional · 3 matches") [6][32].
5. **Head-to-head preview** before accepting a challenge [31].
6. **Casual vs Competitive** flag so friendlies don't move rankings [6].

### 3.4 Anti-patterns
- Ladders that rely on captains chasing results in WhatsApp [31].
- Editable or deletable history. Playtomic forbids deleting match history [7].
- Rating swings with no explanation. Playtomic has to publish an explainer for "why my level changed differently from my partner" [6].

### 3.5 Psychology
**Fairness perception** matters more than accuracy. Users accept losses when the rules are visible, symmetrical and time-boxed. Seeing the ladder move live is the reward loop ("That's the adrenaline that fills courts" [31]). Walkovers protect *active* players from being blocked by inactive ones.

---

## 4. Team Leagues and Tournaments (fees, rosters, fixtures, standings, playoffs)

### 4.1 What the best apps do
**Playtomic Leagues** [24][29]
- Filter by Activity=League, sport, location, distance, date, "**Leagues I Can Play**" (matches gender and level), and gender [24].
- The detail page shows level, gender, **registration deadline**, structure (groups, teams, rounds), schedule, **points system**, welcome pack and prizes, and **teams already registered** [24].
- Join → add teammate → pay → confirmation email [24].
- **Reschedule:** "Suggest another date". One person per team can accept or reject. Accepted means auto-rescheduled and everyone notified. "The request will be disabled if the opposing team fails to respond within the specified timeframe" [29].

**LeagueApps** [51][52]: registration, payments, communications, scheduling, reporting and facilities. **Payment plans / installments with autopay**, invoices with status (amount due and paid), stored cards. Built on Stripe.

**TeamSnap** [53]: Free plan covers scheduling, messaging, assignments, payments and roster (<15). Premium adds **Availability and RSVP tracking**, ad-free for owners and managers (US$10.83/mo billed annually).

**Challonge** [54][55][56]
- Tie-breaks: match wins, game/set wins, points scored, points difference, set difference, a custom points system, **wins vs tied participants (head-to-head)**, Median-Buchholz (Swiss), and manual tie-breaks [54].
- Registration: hosted sign-up page, invites, substitutions, seed by rating (Pro), paid tournaments via Stripe with **refunds handled by the organiser** [55][56].

**Playpass** [57]: scheduling, registration, memberships, check-in and attendance, waivers, sponsor packages. **"We are privacy-first… do not use third-party advertising trackers or sell personal information."** API-ready "for AI agents".

**Metahub (MY futsal leagues)** [43]: Division 1, Division 2 and Social tiers. **Registration fee plus refundable security deposit** ("refundable upon league completion if no violations occur"). Referees are included.

**Toornament:** features page 404. Not claimed.

### 4.2 Feature matrix — Leagues and tournaments

| Feature | ILWIR | Playtomic | LeagueApps | Challonge | Metahub (MY) |
|---|---|---|---|---|---|
| Registration with deadline + teams-registered list | unknown | ✅ [24] | ✅ [51] | ✅ [55] | ⚠️ WhatsApp [43] |
| Registration fee online | ⚠️ HitPay sandbox only (brief) | ✅ [24] | ✅ [52] | ✅ Stripe [56] | ⚠️ deposit [43] |
| Installments / payment plans | unknown | — | ✅ [52] | — | — |
| Refundable conduct deposit | unknown | — | — | — | ✅ [43] |
| Eligibility filter ("Leagues I can play") | unknown | ✅ [24] | — | — | ✅ divisions [43] |
| Opponent-approved reschedule | unknown | ✅ [29] | — | — | ⚠️ admin [43] |
| Configurable tie-breakers incl. head-to-head | unknown | ⚠️ points system [24] | — | ✅ [54] | — |
| Disputes on match sheets | ⚠️ `league-sheet-confirm.functions.ts`, `tournaments.functions.ts` reference disputes | — | — | — | — |
| Season close readiness | ✅ `src/lib/season-close-readiness.functions.ts` | — | — | — | — |
| Organiser-handled refunds | unknown | — | ⚠️ | ✅ [56] | ⚠️ |

### 4.3 Patterns to copy
1. **League detail as a contract**: deadline, format, points system, tie-break order, prizes, and refund and deposit rules all visible *before* pay [24][54].
2. **"Teams already registered" list** as honest social proof [24].
3. **Refundable conduct deposit** (local norm [43]) as an opt-in tool for organisers. It reduces walkovers.
4. **Captain-to-captain reschedule with expiry** [29].
5. **Explicit tie-break ladder** with head-to-head [54].
6. **Installments** for larger team fees [52]. Malaysian team captains often front the money.

### 4.4 Anti-patterns
- Payment collected in-app but refunds "handled by organiser" with no policy surface [56].
- Standings without a published tie-break order. This causes end-of-season disputes.
- Registration via WhatsApp DMs and manual deposits [43]: the status quo ILWIR should replace.

### 4.5 Psychology
Captains carry **social and financial risk** (fronting fees, chasing teammates). Tools that reduce captain risk, such as split-pay, installments and a deposit returned for good conduct, convert captains, and captains bring 5–10 players each.

---

## 5. Onboarding, auth, profile, i18n incl. RTL

### 5.1 Guidance
- **NN/g (2020):** "avoid creating app onboarding whenever possible". Deck-of-cards tutorials are not recommended. Prefer contextual tips. Onboarding is justified only when you need user info to start, when the experience is highly tailored, or for novel workflows. "Visual-design customization… doesn't belong in onboarding". "If you can't explain why gathering that data is beneficial at launch, this information should be gathered later" [58].
- **Apple HIG (updated 10 Jun 2024):** "fast, fun, and optional". "Postpone nonessential setup". Ask for permission when people first use the feature unless the app can't function without it. "Prefer letting people experience your app… before prompting them for ratings or purchases" [59].
- **Baymard:** 18% abandon when forced to create an account. The average checkout has 11.3 fields, but 8 are usually enough. 84% of sites don't delay account creation [36][60].
- **Material 3 RTL:** mirror layout and directional icons (back, forward, send). **Do not mirror** media controls, clocks, circular refresh or clockwise progress. Linear progress fills from the right (except Hebrew). Graphs and charts stay LTR for **Persian and Urdu**. Help icons mirror in Urdu and Persian. Keep email and URL order intact. Use leading/trailing, not left/right [61].
- **W3C i18n:** use Accept-Language for the first guess, *but* put language links on every page, written in their own language. **"If the user switches to a different language, offer them the opportunity to remember that choice… overriding their browser settings"** (cookie or localStorage). Don't use IP to guess language, and don't use flags for languages [62].

### 5.2 Feature matrix — Onboarding and i18n

| Feature | ILWIR | Playtomic | Pickleheads | Spond public | Best-practice ref |
|---|---|---|---|---|---|
| Browse before sign-up | unknown | ⚠️ account to join [5] | ✅ no account [15] | ✅ no account [13] | [59] |
| Level self-assessment once, then dynamic | unknown | ✅ [6] | ✅ quiz [14] | — | [58] |
| Contextual permission ask (location, push) | unknown | — | — | — | [59][63] |
| 7 locales incl. RTL ar/ur | ⚠️ present, but SSR renders English for ar/ur → React #418 (PHD5-003, `src/lib/i18n.tsx:6923` per brief) | — | — | — | [61] |
| Locale persistence across SSR | ❌ module-singleton store (brief) | — | — | — | [62] |
| Language switcher in own script, no flags | unknown | — | — | — | [62] |

### 5.3 Patterns to copy
1. **Value first, then account**: browse sessions, clubs and Deen without login; ask for an account at join or pay [59][36].
2. **Three-field profile at sign-up** (name, sport, area). Collect level, position and gender preference progressively at first relevant use [58].
3. **Locale resolution order:** explicit user choice (cookie, read on the server) > profile setting > Accept-Language > `en`. Render `<html lang dir>` on the server from that resolution. This is the fix pattern for PHD5-003 [62].
4. **RTL checklist from M3**: mirror nav and arrows; keep media, clock, times and score digits LTR; keep charts LTR for Urdu; keep phone numbers and emails LTR inside RTL text [61].
5. **Language names in their own script** (العربية, اردو, Bahasa Melayu), with no flags [62].

### 5.4 Anti-patterns
- Deck-of-cards intros and theme pickers in onboarding [58].
- Asking for push or location on first launch [63][59].
- Server rendering one language and the client another: a hydration error plus a flash of the wrong direction (PHD5-003).

### 5.5 Psychology
**Reciprocity:** users who have received value first accept more requests later [63]. RTL users judge app quality on direction correctness. M3 notes that broken RTL rendering "can… negatively impact user sentiment and trust" [61].

---

## 6. Home and public discovery trust signals (counters, social proof, ads, programmatic SEO)

### 6.1 Guidance and competitor practice
- **Honest counters:** Pickleheads shows real local numbers including zeros, scoped to the user's area ("See all in SG") [14]. Playtomic shows "Teams already registered" on leagues [24].
- **Social-proof risk:** NN/g warns "the most significant risk… is the perception that too few people approve". Social widgets can also slow pages [33]. *(2014 article; principle still valid.)*
- **Dark patterns:** the FTC (Sep 2022) names disguised ads, **fake countdown timers** and buried fees as dark patterns [37].
- **AdSense, empty slots:** AdSense marks units `data-ad-status="unfilled"`. It collapses unfilled units only when that won't reflow (outside the viewport); otherwise it shows **blank space**. Publishers may hide unfilled units with CSS (`ins.adsbygoogle[data-ad-status="unfilled"]{display:none!important}`) or show a house ad. Google advises against loading units initially hidden [64].
- **AdSense labels:** "Publishers may only label Google ads with either '**Advertisements**' or '**Sponsored Links**'". No misleading headings. No "Help keep this site running… check out our sponsors!" style copy. **No Google ads on screens where private communication is the primary focus (DMs, live chats)** [65].
- **Programmatic SEO:** Google's spam policy defines **doorway abuse** to include "multiple domain names or pages targeted at specific regions or cities that funnel users to one page" and "substantially similar pages". **Scaled content abuse** covers "many pages… for the primary purpose of manipulating search rankings". Keyword stuffing includes "blocks of text that list cities and regions" [66]. The helpful-content self-check asks whether you are "producing lots of content on many different topics in hopes that some of it might perform well" [67].
- **Good sport×city hub example:** Pickleheads city pages show real **Locations / Courts / Games counts** per city (Toronto 161/465/253, Singapore 81/251/52) and link to live listings [14]. The page is useful because it is a live index, not boilerplate.

### 6.2 Feature matrix — Home trust

| Signal | ILWIR | Pickleheads | Playtomic | Policy ref |
|---|---|---|---|---|
| Live counters scoped and filtered (city, upcoming, public) | ❌ unfiltered counts: `src/lib/play-page.functions.ts:33-38`, `src/lib/home.functions.ts:286-291` (brief) | ✅ [14] | ✅ registered teams [24] | [33][37] |
| City derived from user/location, not hardcoded | ❌ "Kuala Lumpur" hardcoded `src/components/home/HomeIntro.tsx:39` (brief) | ✅ [14] | ✅ [24] | — |
| Unfilled ad slot collapses / house ad | ❌ public "Sponsored slot unavailable" card in `src/components/ads/AdsterraNativeBanner.tsx` (brief) | n/a | n/a | [64] |
| Ad label wording compliant | unknown (uses "Sponsored"; AdSense allows only "Advertisements"/"Sponsored Links") | — | — | [65] |
| No ads in chat/DM screens | unknown | — | — | [65] |
| QA/test items hidden from public | ❌ `qa-free-dua-card`, `qa-ramadan-training-plan` public (brief) | — | — | [37] |
| Sport×city hubs with live data | ⚠️ city pages exist (e.g. `src/routes/badminton-petaling-jaya.tsx`, `src/routes/padel-subang.tsx`); data depth unknown | ✅ [14] | — | [66][67] |

### 6.3 Patterns to copy
1. **Counter = a query the user could reproduce:** "12 upcoming public sessions within 15 km this week". Show zero gracefully, with a CTA to host [14][30].
2. **Collapse unfilled ads** with the official CSS hook, or show a first-party house promo (e.g. "Host a session"). Never show failure copy [64].
3. **Label ads "Advertisements" or "Sponsored Links"** (AdSense) and keep them visually distinct from session cards [65].
4. **Sport×city hub pages only where real inventory exists** (venues, sessions, clubs ≥ threshold). Otherwise `noindex`. Each page carries unique live lists, venue facts and prices [14][66][67].
5. **"Registered teams" / "players going" lists** with real avatars, opt-in only [24].

### 6.4 Anti-patterns
- Inflated or unscoped global counts, which feel fake to a local user.
- "Sponsored slot unavailable" failure cards: they expose plumbing and signal low quality.
- Hundreds of near-identical "{sport} in {city}" pages: doorway and scaled-content risk [66].
- Test or QA products visible publicly.

### 6.5 Psychology
Trust is **calibrated by the first number a user can check**. If "1,240 players" contradicts an empty list two taps later, everything else loses credibility. That inaccurate-status effect is what NN/g calls "particularly harmful" [30].

---

## 7. Deen / faith-aware features

### 7.1 What the apps do
**Muslim Pro (Bitsmedia, Singapore)** [68][69][70]
- Prayer times and adhan per location, Qibla, Quran, tracker, duas, AiDeen chatbot, Ummah Pro community, Qalbox video, Giving (sadaqah/zakat), halal restaurant and prayer-space finder. It supports Bahasa Melayu, Arabic and Urdu [69].
- **Free tier is ad-supported**; the widget is Premium "or unlock it by watching a short ad" [69]. B Corp certified in 2025 [68].
- **Google Play Data safety (fetched 2026-10-17):** "This app may share these data types with third parties: **Location**, Personal info and 6 others" [69].
- **2020 controversy:** Motherboard/VICE (17 Nov 2020) found Muslim Pro "was sending granular location data to X-Mode", a broker that sold to defence contractors and ultimately the US military. X-Mode was "not mention[ed]… in its privacy policy". Muslim Pro then terminated its data partners [70]. The FTC's Jan 2024 order against X-Mode/Outlogic bans selling sensitive location data, explicitly including **places of worship** [71][72].

**Pillars (UK)** [73][74]
- "Ad-free, privacy focused and built by Muslims". Students built it after the data leak [73].
- Privacy policy (Aug 2026): **no account required**; **prayer times calculated on-device; coordinates never sent to servers**; no IP or precise location in analytics; **analytics and crash reporting are opt-out toggles**; no ad IDs or trackers; **country-level** notification topics only; "Your data is an amaanah" [74].

**Athan (IslamicFinder)** [75]: daily goals, **Menstrual Mode** (mark prayers excused, period-aware reminders), salah streaks, Hijri calendar. Play Data safety: "**No data shared with third parties**". Ad-free via Pro.

**Prayer Now** [76]: "**Allows auto Silent mode during the Prayer Timings**" and auto-mutes the adhan when the phone is flipped. Its App Store privacy label lists usage data used for tracking and third-party advertising.

**Tawhid** [77]: "silent, beep, and do not disturb modes" for adhan alerts.

### 7.2 Feature matrix — Deen

| Feature | ILWIR | Muslim Pro | Pillars | Athan | Prayer Now |
|---|---|---|---|---|---|
| Prayer times + Qibla + dhikr | ✅ Deen tab (brief) | ✅ [69] | ✅ [73] | ✅ [75] | ✅ [76] |
| Always free, no paywall on core | ✅ by policy (brief) | ⚠️ widget paywalled/ad-unlock [69] | ✅ [73] | ⚠️ ads unless Pro [75] | ⚠️ ads [76] |
| No ads in Deen surface | unknown | ❌ ad-supported [69] | ✅ [74] | ⚠️ [75] | ❌ [76] |
| On-device calculation, coordinates not uploaded | unknown | ❌ shares location [69] | ✅ [74] | unknown | unknown |
| No third-party data sharing | unknown | ❌ [69] | ✅ [74] | ✅ [75] | ❌ tracking [76] |
| No account needed | unknown | — | ✅ [74] | — | — |
| Auto-silence during salah | ⚠️ `notif_silent_prayer` toggle, default on (`src/routes/settings.notifications.tsx:108-111,214`); not referenced in `src/lib/notify.server.ts`, which handles generic quiet hours at lines 7/89 | — | — | — | ✅ device silent [76] |
| Menstrual / excused mode | unknown | — | — | ✅ [75] | — |

### 7.3 Patterns to copy
1. **Pillars-style privacy contract on the Deen tab:** on-device prayer calculation, coordinates never stored server-side, no ads, no account required, and a plain-language "amaanah" statement [74].
2. **Data-safety parity:** ILWIR's store listings and privacy policy should be able to say "No data shared with third parties" for Deen [75].
3. **Prayer-aware notification hold:** queue non-urgent pushes during salah windows and release them after, rather than drop them. A setting already exists (`notif_silent_prayer`). The enforcement path in the notifier needs verification.
4. **Respectful defaults:** a short adhan option for workplaces (a Pillars user review praises "short and unintrusive" [73]); excused-prayer mode for women [75].

### 7.4 Anti-patterns
- **Monetising faith-context location data.** The Muslim Pro/X-Mode case is the canonical cautionary tale [70][71].
- Ads or "watch an ad to unlock" inside worship features [69].
- Precise location in analytics events. Pillars strips it explicitly [74].

### 7.5 Psychology
For Muslim users, privacy is framed as **amanah (trust)**, a religious obligation, not just a setting [74]. A single breach of that trust spreads through community networks (Pillars was created *because* of one [73]). Being "always free and private" is a brand moat only if it is provable (store data labels plus policy).

---

## 8. Chats, notifications, push

### 8.1 Guidance and practice
- **NN/g push (2018):** ask for permission only after showing value, and say what notifications will contain. **Batch: "If you have more than five notifications that you need to send at once, combine them into a single message"**. Prioritise relevance. Provide **per-type in-app toggles** and frequency or importance caps [63].
- **Android channels:** one channel per notification type. Users control each channel's importance. Use channel groups per account. Provide in-app links to the channel settings [78].
- **WhatsApp:** per-chat mute for 8 hours, 1 week or Always. Mute syncs across devices [26].
- **Spond chat:** @mentions notify the mentioned person, "Seen by N / Seen by all", archive, per-chat notification toggle, admin delete, report reasons [28].
- **Prayer-time quiet hours:** **no mainstream sports or chat app was found doing this**. Prayer apps do device-level silencing (Prayer Now [76], Tawhid [77]). ILWIR's prayer-aware notification hold would be a differentiator, provided enforcement is real.

### 8.2 Feature matrix — Chats and notifications

| Feature | ILWIR | Spond | WhatsApp | Pickleheads | Guidance |
|---|---|---|---|---|---|
| Per-category notification prefs | ✅ many toggles (`src/routes/settings.notifications.tsx:201`) | ⚠️ per-chat [28] | ⚠️ | ✅ email/SMS/push [15] | [63][78] |
| Quiet hours | ✅ start/end + KL default (`src/test/notification-quiet-hours-kl-default.test.ts`) | — | — | — | [63] |
| Digest / minimal mode (batching) | ✅ `notif_digest_mode`, `notif_minimal_mode` (`src/routes/settings.notifications.tsx:201`) | — | — | — | [63] |
| Daily caps, cooldowns, dedupe | ✅ claimed in `src/lib/notify.server.ts:7,89` | — | — | — | [63] |
| Prayer-time hold | ⚠️ toggle only; enforcement unverified | — | — | — | (none found) |
| Per-chat mute with durations | unknown | ✅ toggle [28] | ✅ 8h/1w/always [26] | — | — |
| Read receipts / "seen by N" | unknown | ✅ [28] | ✅ | — | — |
| @mentions | ✅ `notif_mentions` pref (`src/routes/settings.notifications.tsx:201`) | ✅ [28] | ✅ | — | — |
| Report / block in chat | unknown | ⚠️ report only, no block [28] | ✅ | — | — |
| No ads in DM/chat screens | unknown | — | — | — | [65] |

### 8.3 Patterns to copy
1. **Bundle bursts** ("5 new messages in Futsal Selangor Club") [63].
2. **Per-chat mute 8h / 1 week / Always**: WhatsApp-native expectations for Malaysian users [26].
3. **Unread badges that reconcile:** the tab badge equals the sum of per-chat unread counts. This follows the read-state model of Spond and WhatsApp [28]; implementation specifics are not documented publicly.
4. **Prayer-aware hold:** defer non-critical pushes during salah windows for users who opt in. Waktu solat source = the same on-device or JAKIM-method calc used in Deen. Never defer safety-critical items (session cancelled, venue changed).
5. **Ask for push after the first join**, with a preview of what they'll get [63].

### 8.4 Anti-patterns
- Ads in chat screens (AdSense prohibits them) [65].
- Unread badges that never clear, or counts that disagree across surfaces.
- Notification permission on first launch [63].
- "Turn them off in settings" as an excuse for over-sending [63].

### 8.5 Psychology
Notifications spend **attention credit**. Batching and relevance preserve it, and a respectful prayer hold *earns* it by signalling shared values.

---

## 9. Top patterns to copy (ranked)

1. **Pay-to-commit with visible cancellation windows** and **no-show → void result + refund attendees** (Playtomic) [2][3].
2. **Waitlist cascade, charged only on accept** (Spond) [10][11].
3. **Empty state = status + "Widen radius" / "Any day" + "Host this"** (NN/g) [30].
4. **Per-player split pay with pending/paid visibility** on DuitNow/TNG/FPX (Playtomic model on MY rails) [4][45][46].
5. **Honest, scoped counters including zeros** (Pickleheads) [14].
6. **Collapse unfilled ads** via `data-ad-status`; label only "Advertisements"/"Sponsored Links"; no ads in chat [64][65].
7. **48h challenge SLA → walkover; two-party confirm; dispute → 0-0; immutable history** [7][31].
8. **League page as contract**: deadline, format, tie-break order, refund and deposit rules, registered teams [24][54].
9. **Announcements lane separate from chat, plus role presets and member-controlled phone visibility** (WhatsApp Communities, Spond) [25][27].
10. **Value-first onboarding**: browse without an account; contextual permission asks [58][59].
11. **Server-resolved, persisted locale** (choice > profile > Accept-Language) and **M3 RTL rules** [61][62].
12. **Pillars-grade Deen privacy**: on-device calculation, no ads, no third-party sharing, opt-out analytics, and a prayer-aware notification hold [74][76].

## 10. Top anti-patterns to avoid

1. Selling or sharing faith-context location data (the Muslim Pro/X-Mode case) [70][71].
2. Inflated or unscoped counters and fake urgency [33][37].
3. Public "ad failed" cards or blank ad boxes [64].
4. Doorway or scaled sport×city pages without real inventory [66][67].
5. Refunds handled "outside the app" and debt silently assigned to hosts [4][11].
6. Dead-end empty states and "No records" flashes before data loads [30].

## 11. Strategic notes (positioning vs Reclub/Playtomic)

- **Reclub** owns organiser tooling for pickleball and badminton in SEA [42]. Playtomic owns club-booked padel and tennis with payments and levels [1]. Neither is faith-aware, and neither serves **Malaysian futsal team play**, which still runs on WhatsApp plus deposits [43].
- **Differentiate:** (a) the trust stack (honest counters, transparent refunds, privacy-first Deen); (b) futsal/football "fill my team / find opponent" with deposits and split pay on local rails; (c) prayer-aware scheduling and notifications; (d) a women-only/mixed session flag. Plei shows demand for women-only pickup [16].
- **Catch up:** waitlist-pay-on-accept, split pay, reliability-scored ladders with 48h SLAs, AdSense-compliant ad slots, and locale persistence.
- **Defend:** keep Deen provably private (store data-safety labels) before scaling ads anywhere else. Any ad SDK on Deen screens would undercut the core promise.

---

## Citations

[1] Playtomic Help — Open Matches & Community index. https://playerhelp.playtomic.com/hc/en-gb/categories/19506604158737-Open-Matches-Community
[2] Playtomic Help — "What happens if a player doesn't show up?" (updated ~7 days before 2026-10-17). https://playerhelp.playtomic.com/hc/en-gb/articles/43240624037393-What-happens-if-a-player-doesn-t-show-up
[3] Playtomic Help — "Cancellation Policy for Open Matches (Padel & Tennis)" (updated ~16 days prior). https://playerhelp.playtomic.com/hc/en-gb/articles/19831672824465-Cancellation-Policy-for-Open-Matches-Padel-Tennis
[4] Playtomic Help — "How to split the payment of a reservation" (updated ~4 months prior). https://playerhelp.playtomic.com/hc/en-gb/articles/19832089052561-How-to-split-the-payment-of-a-reservation
[5] Playtomic Help — "How to sign up for an Open Match". https://playerhelp.playtomic.com/hc/en-gb/articles/19832151055121-How-to-sign-up-for-an-Open-Match-Padel-Tennis
[6] Playtomic Help — "How the Playtomic level system works" (updated ~16 days prior). https://playerhelp.playtomic.com/hc/en-gb/articles/43310980754193-How-the-Playtomic-level-system-works
[7] Playtomic Help — "How to edit incorrect match results". https://playerhelp.playtomic.com/hc/en-gb/articles/19831850222609-How-to-edit-incorrect-match-results
[8] Playtomic Help — "Invalid Match Results". https://playerhelp.playtomic.com/hc/en-gb/articles/19831884782865-Invalid-Match-Results
[9] Spond Help Centre home. https://help.spond.com/app/en
[10] Spond — "Features in events" (21 Apr 2026). https://help.spond.com/app/en/articles/129730-features-in-events
[11] Spond — "Payment for events" (23 Mar 2026). https://help.spond.com/app/en/articles/129968-payment-for-events
[12] Spond — "Register attendance and download attendance history" (27 Aug 2026). https://help.spond.com/app/en/articles/131887-register-attendance-and-download-attendance-history-in-the-spond-app
[13] Spond — "Public events (beta)" (7 Sep 2026). https://help.spond.com/app/en/articles/682684-public-events-beta
[14] Pickleheads home (SG view, fetched 2026-10-17). https://www.pickleheads.com/
[15] Pickleheads Pro features. https://www.pickleheads.com/pro
[16] Plei home. https://www.plei.com/
[17] Timeleft home + FAQ. https://timeleft.com/
[18] Reclub home. https://reclub.co/
[19] Reclub public meet example + Clubs page. https://reclub.co/m/FEFRZYJ ; https://reclub.co/platform/clubs
[20] Tennis Nashville — Meetup House Rules (waitlist etiquette). https://playtennis.usta.com/TennisNashville/MeetupEvents/HouseRules
[21] Simply Epicurious Meetup group (late drop-out rules). https://www.meetup.com/de-DE/simply-epicurious/
[22] Reclub Charter (PBC). https://reclub.co/charter
[23] Discord — Community Onboarding FAQ. https://support.discord.com/hc/en-us/articles/11074987197975-Community-Onboarding-FAQ
[24] Playtomic Help — "How to Join a League" (updated ~7 months prior). https://playerhelp.playtomic.com/hc/en-gb/articles/19831998047633-How-to-Join-a-League
[25] WhatsApp Help — About communities. https://faq.whatsapp.com/495856382464992
[26] WhatsApp Help — Mute or unmute chat notifications. https://faq.whatsapp.com/694350718331007
[27] Spond — "Group settings for group admins" (1 Sep 2026). https://help.spond.com/app/en/articles/133292-group-settings-for-group-admins-in-spond-app
[28] Spond — "Messages" (27 Aug 2026). https://help.spond.com/app/en/articles/129677-messages
[29] Playtomic Help — "How to reschedule a League Match". https://playerhelp.playtomic.com/hc/en-gb/articles/19831461521681-How-to-reschedule-a-League-Match
[30] NN/g — "Designing Empty States in Complex Applications: 3 Guidelines" (19 Sep 2021). https://www.nngroup.com/articles/empty-state-interface-design/
[31] Challengers Ranking — tennis/padel/pickleball ladder app. https://challengersranking.com/
[32] DUPR home + FAQ. https://www.dupr.com/
[33] NN/g — "Social Proof in the User Experience" (19 Oct 2014). https://www.nngroup.com/articles/social-proof-ux/
[34] iTennisLadder. https://itennisladder.com/
[35] (reserved; not used)
[36] Baymard — "50 Cart Abandonment Rate Statistics 2026" (last updated 22 Sep 2025). https://baymard.com/lists/cart-abandonment-rate
[37] FTC — "FTC Report Shows Rise in Sophisticated Dark Patterns" (15 Sep 2022). https://www.ftc.gov/news-events/news/press-releases/2022/09/ftc-report-shows-rise-sophisticated-dark-patterns-designed-trick-trap-consumers
[38] (reserved; not used)
[39] Pickleball News Asia home (incl. Jan 2026 podcast title). https://pickleballnewsasia.com/
[40] Pickleball News Asia — "Malaysia's New National Pickleball League" (~2 weeks before 2026-10-17). https://pickleballnewsasia.com/malaysias-new-national-pickleball-league-ambitious-plans-to-support-malaysias-pickleball-ambitions/
[41] Pickle Kuala Lumpur directory (2026). https://picklekualalumpur.com/
[42] Asia Pickleball Summit 2.0 (6–7 Jun 2026, Malaysia). https://asiapickleballsummit.com/
[43] Metahub / Footballhub (MY) — matchups, FAQs, leagues. https://metahub.my/
[44] FAM — Leagues. https://fam.org.my/leagues
[45] HitPay Malaysia pricing. https://hitpayapp.com/my/pricing
[46] Standard Chartered MY — DuitNow QR. https://www.sc.com/my/bank-with-us/scan-and-pay/
[47] Xendit — Malaysia payment channels. https://www.xendit.co/zh-h5/payment-channel/?ordr=title&pm-country=malaysia&pm-category=direct-debit;e-wallet;mobile-banking;paylater;qr
[48] Sidley Austin — "Important Changes to Malaysia's Data Protection Laws" (7 Aug 2024). https://www.sidley.com/en/insights/newsupdates/2024/08/important-changes-to-malaysias-data-protection-laws
[49] ASEAN Briefing — "Malaysia Tightens Data Protection from June 2025" (25 Apr 2025). https://www.aseanbriefing.com/news/malaysia-tightens-data-protection-from-june-2025/
[50] Baijiahao (law-firm column) — PDPA amendment enforcement (6 Jul 2026; secondary, verify with JPDP https://www.pdp.gov.my/). https://baijiahao.baidu.com/s?id=1869926340409769125
[51] LeagueApps home. https://leagueapps.com/
[52] LeagueApps — Payments. https://leagueapps.com/youth-sports-management-platform/payments/
[53] TeamSnap — Teams plans. https://www.teamsnap.com/teams
[54] Challonge KB — "Rank and Tie Break Statistics" (updated 26 Aug 2026). https://kb.challonge.com/en/article/rank-and-tie-break-statistics-1p5f7y4/
[55] Challonge KB — Registration category. https://kb.challonge.com/en/category/registration-c1s5r6/
[56] Challonge KB — "Refunds for Paid Tournaments" (via [55]). https://kb.challonge.com/en/category/registration-c1s5r6/
[57] Playpass — About. https://playpass.com/about
[58] NN/g — "Mobile-App Onboarding: An Analysis of Components and Techniques" (21 Jun 2020). https://www.nngroup.com/articles/mobile-app-onboarding/
[59] Apple HIG — Onboarding (changelog 10 Jun 2024). https://developer.apple.com/design/human-interface-guidelines/onboarding
[60] Baymard — "Checkout flow average form fields" (26 Jun 2024). https://baymard.com/blog/checkout-flow-average-form-fields
[61] Material Design 3 — Bidirectionality & RTL. https://m3.material.io/foundations/layout/bidirectionality-rtl
[62] W3C i18n — "Guiding users to translated pages". https://www.w3.org/International/questions/qa-site-conneg
[63] NN/g — "Five Mistakes in Designing Mobile Push Notifications" (18 Nov 2018). https://www.nngroup.com/articles/push-notification/
[64] Google AdSense Help — "Use the data-ad-status parameter to hide unfilled ad units". https://support.google.com/adsense/answer/10762946
[65] Google AdSense Help — Ad placement policies. https://support.google.com/adsense/answer/1346295
[66] Google Search Central — Spam policies (doorway, scaled content, keyword stuffing). https://developers.google.com/search/docs/essentials/spam-policies
[67] Google Search Central — Creating helpful, reliable, people-first content. https://developers.google.com/search/docs/fundamentals/creating-helpful-content
[68] Muslim Pro website (features, FAQ, B Corp 2025). https://www.muslimpro.com/
[69] Google Play — Muslim Pro listing + Data safety (updated 12 Oct 2026). https://play.google.com/store/apps/details?id=com.bitsmedia.android.muslimpro
[70] VICE/Motherboard — "Muslim Pro Stops Sharing Location Data After Motherboard Investigation" (17 Nov 2020). https://www.vice.com/en/article/g5bq89/muslim-pro-location-data-military-xmode
[71] FTC — "FTC Order Prohibits Data Broker X-Mode Social and Outlogic from Selling Sensitive Location Data" (Jan 2024). https://www.ftc.gov/news-events/news/press-releases/2024/01/ftc-order-prohibits-data-broker-x-mode-social-outlogic-selling-sensitive-location-data
[72] 安全内参 / Tsinghua — analysis of the FTC X-Mode case (11 Apr 2024). https://www.secrss.com/articles/65200
[73] Pillars website. https://www.thepillarsapp.com/
[74] Pillars Privacy Policy (last updated Aug 2026). https://www.thepillarsapp.com/privacy
[75] Google Play — Athan (IslamicFinder) listing + Data safety (updated 13 Oct 2026). https://play.google.com/store/apps/details?id=com.athan
[76] App Store — Prayer Now: Azan Prayer Times (description + privacy label). https://itunes.apple.com/cn/app/id1081440836
[77] App Store — Tawhid: Prayer, Quran, Ramadan (20 Feb 2026). https://apps.apple.com/us/app/tawhid-prayer-quran-athan/id1668618911
[78] Android Developers — Create and manage notification channels. https://developer.android.com/develop/ui/views/notifications/channels

### Repo evidence index (paths under `D:/app/ilwirsports2/_codex_work/phase-c-0929/`)
- Waitlist: `src/test/session-waitlist-wire.test.ts`, `src/test/sessions-cancel-waitlist-integrity.test.ts`, `src/lib/sessions.functions.ts` (23 waitlist refs)
- No-show: `src/test/profile-no-show-count.test.ts`, `src/lib/session-attendance.functions.ts`, `src/lib/host-ops.functions.ts`
- QR check-in: `src/components/sessions/QrAttendancePass.tsx`, `src/routes/sessions_.$sessionId.scan.tsx`
- Flex journey states: `src/lib/flex-journey.ts:12,74,143,145`
- Notification prefs: `src/routes/settings.notifications.tsx:42,108-111,201,214`; pipeline `src/lib/notify.server.ts:7,89`; quiet-hours tests `src/test/notification-quiet-hours-kl-default.test.ts`, `src/test/notification-quiet-hours-dedupe.test.ts`
- `notif_silent_prayer` is referenced in lib only by `src/lib/account.functions.ts` and `src/lib/reminder-copy.ts`. It was not found in `src/lib/notify.server.ts`, so enforcement is unverified.
- Split pay negative control: `split[_ ]?pay|splitPay|pay_your_share` returned 0 hits in `src/`. `splitBill|split_bill` returned 0 hits in `src/lib` (the `per_player` matches were unrelated files).
- Radius widen negative control: `widen|expandRadius|expand_radius|increase radius` returned 0 hits in `src/routes/_tabs.sessions.tsx`.
- Counters, hardcoded city, ad failure card, QA products, i18n singleton: as recorded in the team brief (`research/_brief.md:29-35`).
