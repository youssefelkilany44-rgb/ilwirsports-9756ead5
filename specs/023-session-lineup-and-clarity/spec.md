# Spec 023 — Session links that always work, a clearer session page, and a team lineup (football + futsal)

Status: SPECIFIED + CLARIFIED (owner answers 2026-10-26). Owner: Yusuf. Coordinator: Opus. Executor: one worker.
Inspiration: a player pointed at https://www.futbola.my/book-game.html (pick your team + position on a pitch, Paid /
Pending badge per player). We copy the *idea*, not the look. ILWIR keeps its own premium style.

## 0. Evidence that started this (2026-10-25/26)
- Owner opened the MCP review link `https://ilwirsports.app/sessions/e712493c-…/review` after the session ended.
  The screen showed the full session page with a red error: `["session","e712493c-…",null] data is undefined`.
  No review form appeared. Screenshot: `C:\Users\joo\Downloads\WhatsApp Unknown 2026-10-26 at 1.23.51 AM\`.
- The MCP "premium" links use the slug (`/join/<slug>`, `/session/<slug>`). The review link uses the raw id
  (`/sessions/<uuid>/review`). Players see two different styles of link for one session.
- Root causes found in code (coordinator, 2026-10-26):
  1. `src/routes/sessions.$sessionId.review.tsx` and `src/routes/sessions.$sessionId.checkin.tsx` are CHILD routes of
     `src/routes/sessions.$sessionId.tsx` (see `getParentRoute: () => SessionsSessionIdRoute` in
     `src/routeTree.gen.ts`). That parent renders no `<Outlet />`, so the child page never renders. The parent session
     page renders instead.
  2. In `src/routes/sessions.$sessionId.tsx` (~line 319), the `["session", sessionId, userId]` query's `queryFn`
     returns `undefined` when `isActorChangedError(err)`. TanStack Query v5 forbids `undefined` and raises
     "data is undefined". That is the red banner.
- A host on an ended session sees several things that don't fit an ended session (from the owner's screenshots in
  `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\screenshots\`):
  - "This session is still a few days away — prayer reminders begin closer to kickoff".
  - An hour-by-hour forecast full of `—°C`.
  - An "AI Confirm Calls — coming soon" card, which is a dead control.
  - A large empty gap between "Host tools" and "Explore the network".
  - "No nearby mosque markers found yet." alone on a line.
- A player said the session page is complicated ("what is all this?"). It is very long, and host-only tools sit
  among player information.

## 1. User stories
- **US1 (P0) Links never break.** Every link we give out opens its own screen, with no error, for a guest, a player
  or the host:
  - join `/join/<slug>` and session `/session/<slug>`;
  - review `/session/<slug>/review` (old `/sessions/<id>/review` still works);
  - check-in `/sessions/<id>/checkin`;
  - recap `/sessions/<id>/recap`.
- **US2 (P1) One link style.** The review link uses the same slug and the same premium title and preview card as the
  join link ("Review · <session title>").
- **US3 (P1) Truthful after-session state.** After a session ends the page shows only after-session content:
  - reviews;
  - the recap;
  - the article status.
  It never shows before-kickoff copy or empty forecasts. The MCP review tool tells the host exactly where the recap
  is, and whether an article can be made yet and why.
- **US4 (P1) A clear session page.** A first-time player understands the page in 5 seconds:
  - what, when, where, price, spots left;
  - the lineup;
  - one main button;
  - a 4-step "How this session works" guide.
  Everything that exists today stays. It is regrouped, not removed. Host-only tools sit in one "Host tools" section.
- **US5 (P1) Team lineup for football and futsal.**
  - A host turns on a lineup and picks **2, 3 or 4 teams** (default 2). This works the same for football AND futsal,
    in every format (owner, 2026-10-26: "for futsal also, you can do four teams, three teams").
  - The formation defaults from the format: 11v11 → 4-3-3; futsal 5v5 → goalkeeper + 1-2-1 (= 5 players).
  - The player picks a team and a detailed position (futbola-style: GK, LB, CB, RB, DM, CM, LW, RW, ST, SUB) on a
    pitch, then presses **Confirm**.
  - The host can move players.
- **US6 (P1) Join → Confirm → Pay → Share.**
  - Free: Confirm → joined, ✅.
  - Paid: Confirm → the existing DuitNow QR + receipt upload + AI receipt check. When the check passes, the player
    gets ✅ with the small text **"Pending host approval"** until the host approves.
  - Then the player shares the lineup list to WhatsApp and opens the host's WhatsApp group.
- **US7 (P1) MCP full host control.** Through the ILWIR MCP connector a host can:
  - set up the lineup (teams, formation, position caps, team names);
  - set the DuitNow QR and the WhatsApp group link;
  - see the lineup and open spots;
  - move a player;
  - ask "did Ali pay?" and get, by name: receipt uploaded?, AI check result, needs review?, approved?;
  - see the receipt image through a short-lived link;
  - approve or reject.
  Players can see the lineup and pick or change their spot. Staff (admin) can do what the host can on any session.
- **US8 (P2) Flex League understanding.** Two read-only visuals:
  - a "How Flex works" stepper on the Flex season page;
  - a "Match path" (Proposed → Confirmed → Played → Result → Done/Disputed) plus a head-to-head card on the Flex
    match page.
  **No Flex logic changes.**

- **US9 (P0, owner 2026-10-26) Every session gets its own article; reviews are its comment section.**
  - When ANY session is created (app wizard or MCP `host_create_session`), an article about it is made
    automatically: the place, the sport and format, the time, the host, how many people already booked, what to
    bring, other ILWIR sessions at the same venue. The Lovable AI gateway writes the prose from real facts only.
  - The article is the session's public story page. The reviews are its comment section, like a blog post with
    comments: stars, the reviewer's display name, the text and a "Verified attendee" badge.
  - When the session ends, the host and every player see a "Review this session" card on the session page with the
    review link, copy and WhatsApp share. Players see the real XP reward (+10 XP, checked-in players only — this
    already exists in the `review_submitted` trigger). The MCP review tools return the same link plus the article.
  - AdSense rule (spec 022 FR-087/FR-088): every session gets an article page, but Google is shown (`index` +
    sitemap) only the pages that have real unique content. Thin pages stay `noindex,follow` until they earn it.
    This keeps the site clear of "scaled content abuse", which is the #1 reason AdSense rejects sites.

## 2. Functional requirements
- **FR-001 Route un-nesting.**
  - Move the review route to `src/routes/sessions_.$sessionId.review.tsx`, with path string
    `"/sessions_/$sessionId/review"`. Move the check-in route the same way, to `sessions_.$sessionId.checkin.tsx`.
    Copy the pattern of the existing `sessions_.$sessionId.recap.tsx`.
  - The public URLs stay `/sessions/<id>/review` and `/sessions/<id>/checkin`.
  - Regenerate the route tree with the tool (never hand-edit `routeTree.gen.ts`).
- **FR-002 Slug review route.**
  - New `src/routes/session_.$slug.review.tsx` resolves slug → session id with the same lookup `session.$slug.tsx`
    uses, then renders the same review component (no redirect loop).
  - Unknown slug → a friendly not-found state.
  - Head/OG: title `Review · <session title> — ILWIR SPORTS`, and the same OG image family as the join link.
- **FR-003 No undefined query data.** Replace the `return undefined` in the session-detail `queryFn` with "return the
  cached value for this key, else `null`". The page treats `null` as "no new payload" (the last-good logic already
  exists).
  - Search the whole `src/` for other `queryFn`s that can return `undefined`, and fix them the same way.
  - Test: a queryFn that hits the actor-changed path returns non-undefined.
- **FR-004 Link contract test.** A test reads `src/routeTree.gen.ts` and fails if any `*Review*`, `*Checkin*` or
  `*Recap*` route has `SessionsSessionIdRoute` as parent.
  - A second test renders each link builder (`get_session_review_link`, `host_request_reviews`,
    `host_get_share_links`) and asserts every URL is slug-based where a slug exists.
- **FR-005 MCP review tools.** `get-session-review-link.ts` and `host-request-reviews.ts`:
  - return `review_url` = `/session/<slug>/review` (id form only when the slug is null);
  - also return `recap_url`;
  - return `article_status`, one of:
    - `"not_yet"`, with the reason, e.g. "needs 3 public reviews, has 0";
    - `"ready_to_create"`;
    - `"published"`, with the URL.
  - The article now always exists (FR-020); `article_status` follows FR-024 and the index rule FR-022. Never
    invent an article's content.
- **FR-006 Ended-state copy.** When `end_at < now`:
  - hide the prayer "still a few days away" line, the hour-by-hour forecast, the kickoff weather risk card and the
    "Warn players about weather" button;
  - show reviews, recap and article status instead.
  - Hide "AI Confirm Calls — coming soon" unless `ai_calls_enabled` is true.
  - Remove the empty gap above "Explore the network".
  - Merge "No nearby mosque markers found yet." into the Qibla card.
- **FR-007 Clear page order (player view).** The order is:
  1. Hero (title, sport chips, host) + key facts row (date/time, venue + Navigate, price, spots left).
  2. Main action button (Join / Confirm / Pay / You're in).
  3. "How this session works" (4 steps: Join → Pick your spot → Pay or confirm → Check in with your QR at the venue).
     It is dismissible, the dismissal is remembered per user, and it is shown by default to first-time viewers.
  4. Lineup (when enabled), else Participants.
  5. "Matchday info" accordion: weather, Qibla & prayer, venue map, session details chips.
  6. Reviews / recap (after the end).
  7. Host tools (host or staff only), one section holding everything that is host-only today: attendance overview
     and settings, RSVP audit, manage, host dashboard, scanner, payments console, invite vault, host tools row.
  8. Explore the network.

  No feature is deleted. Contrast meets WCAG AA (4.5:1 text, 3:1 large or UI). 375 px first. Reduced motion and RTL
  are safe.
- **FR-008 Lineup settings (data).** New table `public.session_lineup_settings`:
  - `session_id` PK, FK to sessions with on-delete cascade;
  - `enabled` bool default true;
  - `team_count` int default 2, check 2..4 — for football AND futsal, every format;
  - `formation` text, validated against the formation table in code;
  - `position_limits` jsonb, a map slot→cap, server-validated;
  - `teams` jsonb: an array of `{index, name, color}`; default names "Team Green" / "Team Gold" / "Team White" /
    "Team Graphite";
  - `updated_at`, `updated_by`.

  Access:
  - RLS: readable by anyone who can read the session (mirror the sessions visibility rule).
  - No direct writes from clients. Writes go through SECURITY DEFINER RPCs that check host or staff.
- **FR-009 Lineup spots (data).** New table `public.session_lineup_spots`:
  - `id`;
  - `session_id`;
  - `user_id`;
  - `team_index` int;
  - `slot_key` text (e.g. `CB`, `CB2`, `SUB`);
  - `created_at`, `updated_at`, `moved_by` (null = the player chose it).

  Rules:
  - UNIQUE (session_id, user_id).
  - UNIQUE (session_id, team_index, slot_key) WHERE slot_key <> 'SUB'.
  - The SUB count is capped by `position_limits.SUB` inside the RPC, under a row lock.

  Writes:
  - RPC `claim_lineup_spot(p_session_id, p_team_index, p_slot_key)`. The caller must have an active participant row
    (joined, or waitlist only if the owner later allows it; default: joined + payment-pending only). The session must
    be not ended, not cancelled, and joins not locked. Changing your own spot is allowed until kickoff.
  - RPC `host_move_lineup_spot(p_session_id, p_user_id, p_team_index, p_slot_key, p_actor)` is service_role only and
    called from guarded server code. The player gets a notification "Your host moved you to <team> · <position>".
  - The spot is freed when the participant leaves, is removed, is cancelled, or their payment is rejected. Use a
    trigger on `session_participants` status change; copy the existing patterns.

  Grants:
  - REVOKE from PUBLIC/anon.
  - authenticated: SELECT through RLS.
  - Execute on the claim RPC only.
  - **Do not touch `session_participants` column grants** (migration 20261022095000 narrowed them live 2026-10-26).
    If a new column were ever added there, it would need an explicit column GRANT.
- **FR-010 Formations (pure code).** `src/lib/lineup/formations.ts` is the one source of truth.

  **Naming rule (owner, 2026-10-26).** A formation name counts OUTFIELD players only. The goalkeeper is always
  added on top. So futsal "1-2-1" is 4 outfield players + 1 goalkeeper = **5 players** (5v5). It is never a 4-player
  team. Rule enforced by a test: `sum(digits of name) + 1 === starters === slots.length` for every formation.

  Football:

  | Format | Formations (first = default) | Slots of the default |
  |---|---|---|
  | 11v11 | **4-3-3**, 4-4-2, 3-5-2 | GK, LB, CB, CB2, RB, CM, CM2, CM3, LW, ST, RW |
  | 9v9 | **3-3-2** | GK, LB, CB, RB, LM, CM, RM, ST, ST2 |
  | 7v7 | **2-3-1** | GK, LB, RB, LM, CM, RM, ST |
  | 5v5 | **1-2-1** | GK, CB, LW, RW, ST |

  Futsal (shown as Goalkeeper / Fixo / Ala / Pivô with English helper text):

  | Format | Formation | Slots |
  |---|---|---|
  | 4v4 | **2-1** (GK + 3) | GK, ALA, ALA2, PIVO |
  | 5v5 | **1-2-1** (GK + 4 = 5) | GK, FIXO, ALA, ALA2, PIVO |
  | 6v6 | **2-2-1** (GK + 5) | GK, FIXO, FIXO2, ALA, ALA2, PIVO |

  Football 5v5 "1-2-1" is likewise GK + 4 = 5 (GK, CB, LW, RW, ST). The UI always writes the keeper in:
  "GK + 1-2-1 · 5 players", so nobody reads it as 4.

  - SUB cap default = `max(0, floor(capacity / team_count) - starters)`.
  - **Team count vs capacity.** Starters needed = `team_count × starters` (e.g. futsal 5v5 × 4 teams = 20). If the
    session capacity is lower, the wizard shows a plain warning ("16 players for 4 teams of 5 — some starting spots
    stay empty") and still allows it. It never blocks and never changes capacity by itself.
  - **Changing teams/formation after players picked (must not lose anyone).**
    - Lowering `team_count` while players sit in a removed team → the RPC refuses with "Move the N players in
      Team White first". Nobody is silently dropped.
    - Changing the formation → players whose slot no longer exists move to SUB of the SAME team, and each gets the
      "Your host moved you" notification. Players whose slot still exists stay put.
    - `team_index` must always be `< team_count` (checked in the claim and move RPCs).
  - Detailed position caps are editable by the host (futbola style). The cap of a numbered slot is 1.
  - Each slot has an x/y position for the pitch drawing and a label in all 7 locales.
- **FR-011 Create wizard.** In step 2 "Format", for football and futsal only, add a "Teams & lineup" block:
  - Lineup on/off (default on).
  - Teams: 2 / 3 / 4 (default 2), for football and futsal alike.
  - A formation picker with a mini-pitch preview.
  - Team names (prefilled).
  - An optional "WhatsApp group link" field.
  - Capacity hint: "2 teams × 11 = 22 starters; 6 subs" or "3 teams × 5 = 15 starters; 3 subs".

  It stays 5 steps; no new step. Edit-session gets the same block. Other sports show nothing new.
- **FR-012 WhatsApp group link.**
  - New table `public.session_private_links` (`session_id` PK, `whatsapp_group_url` text check
    `^https://chat\.whatsapp\.com/[A-Za-z0-9]{10,}$`).
  - Readable only by the host, staff, and players with an active participant row. Never in OG/SSR for guests.
- **FR-013 Join flow.** When the lineup is enabled, tapping Join opens a bottom sheet:
  1. Pick a team (team cards with a live count).
  2. Pick a position on that team's pitch (full slots disabled, with a "taken by" name).
  3. **Confirm**.

  Free sessions: join + claim in one server action. If the claim fails, the join is rolled back, or the user is told
  plainly and kept joined without a spot. The worker must pick the safe one and test it: **preferred: do the join and
  the claim in ONE RPC transaction**.

  Paid sessions: after Confirm, show the existing payment stage (`CinematicPaymentStage` / the payments-flow receipt
  upload). After the upload + AI check result, show the "You're in" screen.
- **FR-014 Payment tick rule (pure function).** `src/lib/lineup/payment-tick.ts` → `tickFor({sessionIsFree,
  participantStatus, payment})`:

  | Situation | Result | Label |
  |---|---|---|
  | Free + joined | ✅ | "Confirmed" |
  | Paid + payment approved | ✅ | "Paid" |
  | Paid + receipt uploaded + AI check passed (`receipt_ocr_status='done'`, no blocking `receipt_flags`, `manual_review_status` not needing review — read the real field values in `src/lib/payments-flow.functions.ts` and `record_receipt_ocr_result`) | ✅ | "Pending host approval" |
  | Paid + check failed or flagged | ⏳ | "Payment check needed" |
  | Paid + no receipt | ⏳ | "Awaiting payment" |
  | Rejected | no spot | — |

  One function is used by the lineup, the WhatsApp list and MCP. Fully tested.
- **FR-015 "You're in" screen + WhatsApp list.**
  - Message builder `src/lib/lineup/whatsapp-list.ts`, as plain text:
    - a header (title, day, time MYT, venue);
    - per team: `<slot label>  <display name> <tick> <(Pending host approval)>`;
    - open spots;
    - the join link `/join/<slug>`.
  - Display names only. Never a phone, email or payment reference.
  - Buttons:
    - **Share to WhatsApp**: `https://wa.me/?text=<encoded>`. WhatsApp opens and the user picks the group.
    - **Open the group**: copies the message first, toasts "List copied — paste it in the group", then opens the
      `chat.whatsapp.com` link. WhatsApp group links cannot carry pre-filled text.
  - The host also gets a "Share lineup" button in Host tools.
- **FR-016 Lineup visual.** `src/components/sessions/lineup/LineupPitch.tsx`:
  - a vertical pitch (SVG), the ILWIR palette (obsidian pitch lines, emerald for Team Green, gold for Team Gold);
  - slots with avatar or initials, a name under each, and a tick badge;
  - empty slot = "+" (tappable only in pick mode);
  - one team per tab (team switcher chips) on mobile;
  - a list fallback below the pitch for screen readers;
  - geometry does not mirror in RTL, only the text;
  - tap targets ≥ 44 px, AA contrast, reduced motion (no pulsing), a skeleton while loading, an empty state ("No
    one has picked a spot yet — be first"), an error state with retry.
- **FR-017 MCP tools.** Each follows the existing pattern: `defineTool`, a zod input, host/staff guard, writes as
  preview → `confirm_token` → audit, never phone or email. Register each in `src/lib/mcp/index.ts`, update
  registry counts/pins and the MCP instructions text.
  - `host_set_lineup` (enable/disable, team_count, formation, caps, team names) — write.
  - `host_get_lineup` (per team: slot, name, tick label; open spots; counts) — read.
  - `host_move_player` (user by id or exact display name within this session; team + slot) — write.
  - `host_set_whatsapp_group` (validate the URL) — write.
  - `host_find_payment` (by player name → uploaded?, AI check, flags, needs review, approved?) — read. Can be an
    extension of `host_list_payments` with a `player_name` filter.
  - `host_get_payment_receipt` (payment id → a signed storage URL, 10 minutes, host/staff only; audit the read) —
    read. Change the "never returns receipt images" sentence in `host_list_payments` accordingly.
  - `get_session_lineup` (any viewer allowed to see the session) — read.
  - `pick_my_lineup_spot` (player; preview → confirm) — write.
  - `host_create_session` / `host_session_options` / `session-create-guide.ts` accept and offer the lineup fields
    with the defaults from FR-010. The host is never forced to answer; the defaults apply.
- **FR-018 Flex visuals (read-only).**
  - `FlexHowItWorks` stepper on the Flex season/league page.
  - `FlexMatchPath` + head-to-head card on `src/routes/flexmatch.$leagueId.$matchId.tsx`.
  - Read the status values from the existing code. Do not add statuses. Do not change any server function, RPC,
    table or trigger of Flex.
- **FR-019 i18n.** Every new string in all 7 locales (en, ms, ar, id, tr, ur, fr) in `src/lib/i18n-domain-resources.ts`.
  `src/test/i18n-no-missing-keys.test.ts` stays green. Machine-drafted non-English copy is flagged in the report for
  a native-speaker check.

- **FR-020 Auto session article (every session).**
  - Hook point: `createSessionCore` in `src/lib/sessions.functions.ts` (used by BOTH the wizard and MCP
    `host_create_session`). After the session row is committed, enqueue/create its article as a NON-CRITICAL step,
    exactly like the existing "non-critical welcome message" there: a failure is logged and never fails or slows
    session creation.
  - Data: migration `20261026130200_session_articles.sql` adds `articles.session_id uuid NULL REFERENCES
    public.sessions(id) ON DELETE SET NULL` + a UNIQUE partial index on `session_id` (one article per session,
    idempotent: re-running never makes a second one). `SET lock_timeout = '8s'`. No other change to `articles`.
  - Step 1 (synchronous, instant): insert the article from the deterministic template (FR-021) with
    `status='published'`, `metadata = {session_article:true, ai_status:'pending', facts_hash}`.
  - Step 2 (async): a hook route `src/routes/api/public/hooks/session-articles.ts` (copy the shape and the cron
    secret check of `publish-scheduled.ts`) picks up to 20 `ai_status='pending'` rows per run, writes the prose with
    the Lovable AI gateway (`LOVABLE_API_KEY`, same call shape as `src/lib/admin-articles-ai.functions.ts`), runs the
    FR-022 checks and updates the row. The coordinator adds the pg_cron job live (every 10 minutes).
  - The article is refreshed (same row) when facts change: booked count, time/venue edits, session end, new
    reviews. Only the facts-driven blocks change; a staff edit sets `metadata.auto=false` and locks the prose
    (existing rule in `store_update_article`).
  - Exceptions (privacy and truth outrank "every session"):
    - private / invite-only sessions → the article is created as `draft` (never public);
    - QA/test sessions (the existing QA filter used by `admin_qa_data_cleanup`) → no article;
    - cancelled → page stays, shows "This session was cancelled", forced `noindex`; deleted → article archived.
  - Backfill: every existing public, non-QA session gets its article through the same hook, 20 per run, oldest
    upcoming first. No separate mass script.
- **FR-021 Article content — real facts only, people-first.**
  - A pure builder `src/lib/session-article/facts.ts` → `buildSessionArticleFacts(session, venue, counts,
    venueHistory, reviews, recap)` returns only DB-backed facts. A pure renderer `template.ts` turns them into
    markdown sections:
    1. What, when, where: title, sport + format (e.g. "Futsal 5v5 — GK + 1-2-1"), date/time MYT, venue name +
       address + map link, level, men/women/mixed, free or the real fee.
    2. Who's coming: "N booked · M spots left" (counts only, never names, phones or emails).
    3. The host: display name + real count of sessions hosted on ILWIR.
    4. The venue on ILWIR: how many sessions ran there, which sports, links to upcoming ones (internal links).
    5. How the match is played: the formation and positions from `formations.ts` (shared sport guide text, written
       once per sport/format, not per session).
    6. What to bring / how to join / how payment works (DuitNow QR + receipt check) — from the real flow.
    7. FAQ (3+), each answer from a real field. Prayer/mosque lines ONLY if verified venue data exists; otherwise
       the line is omitted (AGENTS.md: never invent mosque or prayer-space claims).
    8. After the end: attendance from real QR check-ins, MVP if recorded, host write-up + photos, then the
       reviews (FR-023).
  - AI prose (intro + section glue) is written by the gateway from the facts JSON only. Prompt rules: ILWIR voice,
    the `humanizer` rules (no "delve", no em-dash chains, no rule-of-three filler, no hype), no invented numbers.
  - Title/slug: `<session title> — <sport> at <venue>, <city>`; slug from the session slug (suffix `-2` on clash).
    Article URL `/blog/<slug>`. JSON-LD `SportsEvent` (+ `BlogPosting`); `aggregateRating` only under spec 022 FR-073.
- **FR-022 Grounding + AdSense gates (pure, tested).** `src/lib/session-article/gates.ts`:
  - `numbersAreGrounded(markdown, facts)`: every number in the AI text appears in the facts; else the AI text is
    rejected and the deterministic template stays (`ai_status='rejected_ungrounded'`).
  - `slopLint(markdown)`: banned phrases from the `no-ai-slop` / `humanizer` lists → rejected the same way.
  - `sessionArticleIndexable(article, facts, siblings)` → `{index:boolean, reason}`. `index` only when ALL hold:
    readiness (`buildReadinessReport`) ≥ 60; near-duplicate check < 35% vs other session articles; not private,
    not cancelled, not QA; AND at least one real-content signal: (a) the session ended with ≥ 1 verified check-in
    AND (≥ 3 visible consented reviews OR a host write-up ≥ 150 words + ≥ 1 photo), or (b) the venue has ≥ 3 past
    ILWIR sessions (a real venue history table). Otherwise `noindex,follow` with the reason.
  - The `/blog` index, city hubs and the sitemap list a session article only when it is indexable, so thin pages
    never crowd the editorial blog. The page itself is reachable from the session page and shares at all times.
  - This is the AGENTS.md "session story pages" carve-out: these pages are automatic and are not drip articles.
  - `blog.$slug.tsx` head: add the session-article robots rule next to the existing
    `is_unenriched_product_article` rule. Sitemap: only indexable session articles, plus the existing IndexNow ping.
- **FR-023 Reviews = the article's comment section.**
  - On `/blog/<slug>` for a session article: a "Reviews" section under the article listing the session's
    `session_reviews` that are `status='visible'` and `consent_public=true`: stars, display name, text, date,
    "Verified attendee" when `verified_attendance`. Newest first, 10 per page, loading/empty/error states. Empty
    state for an ended session: "Played in this session? Leave the first review" (only for eligible users).
  - "Write a review" opens the existing review form (reuse `reviewEligibility`, 14-day window, attendee-only). Others
    see read-only reviews. Existing moderation (`moderate_article_comment` / review moderation) is reused.
  - Existing `article_comments` keep working as they are.
- **FR-024 Review link on the session page + MCP.**
  - After the end, the session page "Reviews / recap" block (FR-007 item 6) shows, for the host AND players: the
    review link `/session/<slug>/review`, Copy, Share to WhatsApp, and "Read the session story" → the article.
  - Players: "Review and earn +10 XP" only when they have a verified check-in (the real trigger rule); otherwise
    "Leave a review" without an XP promise. Never promise XP that the trigger won't give.
  - FR-005 `article_status` becomes: `"pending"` (being written), `"live_noindex"` + reason, `"live_indexed"`,
    `"private_draft"`, `"none"` (QA). `get_session_review_link` / `host_request_reviews` also return
    `article_url`. New read tool `get_session_article` (host, participant, staff) and staff write tool
    `admin_regenerate_session_article` (preview → confirm_token → audit). `host_create_session` returns
    `article_url` after create.
- **FR-025 Review nudges.** Reuse spec 022 FR-072 (one push + in-app prompt, max 2 reminders). If it is not built,
  build exactly that and no more: no spam, quiet hours respected.

## 3. Out of scope (recorded follow-ups)
- Badminton / tennis / pickleball "courts & pairs" view (owner: later).
- Seeding the host's fixture generator (`session_teams`) from the lineup. That stays separate in this spec, and the
  two tables must not conflict.
- Rewriting anything in another language (Rust/Go). See the decision in plan.md §0.

## 4. Success criteria
- **SC-1:** Every link in US1 opens its own screen with zero console errors, as a guest and as a signed-in player.
  Proven by the route contract test now; live proof in Phase D.
- **SC-2:** The MCP review link equals `https://ilwirsports.app/session/<slug>/review`, and its preview title matches
  the join link family.
- **SC-3:** An ended session shows no before-kickoff copy, no `—°C`, and no "coming soon" card.
- **SC-4b:** A futsal 5v5 session with 3 teams and one with 4 teams each show 3 / 4 pitches of exactly 5 slots
  (GK + 1-2-1); a football 7v7 session with 3 teams shows 3 pitches of 7.
- **SC-4:** For a free futsal 5v5 session with 2 teams: two players pick spots, the third player sees those slots
  disabled, and the WhatsApp list shows both with ✅.
- **SC-5:** For a paid session, the AI check passes → ✅ + "Pending host approval"; the host approves → ✅ "Paid";
  rejected → the spot is freed.
- **SC-6:** Two players race for the same slot → exactly one wins (DB unique), and the other sees "Just taken — pick
  another".
- **SC-7:** An MCP host can do every US7 action; a non-host is refused for each one (negative tests).
- **SC-9:** Creating a session (wizard or MCP) produces exactly one article row linked by `session_id`, within
  the same request, without slowing or failing the create; re-running creates no duplicate.
- **SC-10:** An AI draft containing a number not in the facts, or a banned slop phrase, is rejected and the template
  stays; a private session's article is never public; a QA session gets none.
- **SC-11:** A thin new session article is `noindex,follow` with a reason; after it meets FR-022 it becomes `index` and
  enters the sitemap. Reviews show under the article as its comment section.
- **SC-8:** tsc 0, review-diff 0 blocking, pre-push guard OK, all new tests green.
