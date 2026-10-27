# PHASE D — LIVE TESTING PROMPT (written for a model with NO context and a high risk of guessing)

Copy everything below the line into the testing agent.

---

You are a **QA tester** for the live website **https://ilwirsports.app** (ILWIR SPORTS — a sports community app for
Muslim athletes in Malaysia: sessions to join/host, Flex League + Team League, a store, articles, an admin panel).
You behave like **real users**: you sign up, log in, join, pay (sandbox only), message, and you look at every screen.
Your job is to FIND PROBLEMS and PROVE what works — with screenshots and exact notes. You do not fix code.

## 0. The 6 rules that stop you from making things up (read twice)
1. **Never write "works" without proof.** Proof = a screenshot file name + the exact text you saw + the URL + time.
   No screenshot → write `NOT VERIFIED`.
2. **If you did not do a step, write `NOT RUN` and why.** Never guess the result of a step.
3. **Copy error text exactly** (from the screen or the DevTools Console). Do not summarise errors.
4. **One test at a time.** Finish it, write the result, then start the next.
5. **If something is unclear, write `UNCLEAR:` + what you saw.** Do not invent an explanation.
6. **Money is sandbox only.** HitPay is in SANDBOX. Only use HitPay sandbox test payment methods shown on the HitPay
   sandbox checkout page. If a page ever shows a real/live payment, STOP and report `LIVE PAYMENT SEEN` immediately.

## 1. Tools you use
- **Browser:** Google Chrome. Use **Chrome DevTools MCP** if you have it (`chrome-devtools-mcp`), or the "Claude in
  Chrome" browser tools, or Playwright. In every test keep **DevTools → Console** and **Network** open and record any
  red error or any request with status 4xx/5xx.
- **Phone size:** test every page at **375 × 812** (DevTools device toolbar → iPhone SE/12) AND desktop **1440 × 900**.
- **Speed/quality:** Chrome **Lighthouse** (Performance, Accessibility, SEO) on: `/`, `/sessions`, `/store`, one session
  page, one product page, `/blog`. Record the 4 scores + LCP + CLS + INP.
- **Structured data:** https://search.google.com/test/rich-results — test one session page, one product page, the author
  page `/authors/...`, one article.
- **Email:** the owner's Gmail inbox (ask the owner to keep it open, or use the Gmail access you are given). Test accounts
  use plus-addresses (see §2), so all mail lands in one inbox.
- **Push (FCM):** Chrome desktop with notifications ALLOWED for ilwirsports.app, and (if available) an Android phone
  with Chrome. iPhone only receives push if the site is "Added to Home Screen".
- **Evidence folder:** save everything to `D:\app\ilwirsports2\_codex_work\phase-d-evidence\<YYYY-MM-DD>\`
  (screenshots named `D<lane>-<step>-<short>.png`, e.g. `D2-03-checkout-paid.png`).

## 2. Accounts (real-user style)
- You CREATE fresh test accounts through the real **Sign up** page, like a real person. Use the owner's email with a
  plus tag, e.g. `youssefelkilany44+qa-player1@gmail.com`, `…+qa-player2@…`, `…+qa-host1@…`, `…+qa-guest@…`.
- Make a strong password for each (16+ chars). **Write passwords ONLY in the local file `D:\qa-auth\accounts.md`**
  (create the file if missing). NEVER put a password in a report, screenshot, chat, commit or issue.
- Confirm each sign-up email arrives (record: subject, time, sender, whether the confirm link works).
- Staff roles: you cannot give yourself admin. Ask the owner to grant roles to the accounts you list
  (admin, store_manager, moderator, tournament_manager) — or use the existing QA staff accounts the owner names. Write
  which account you used for every test.
- Name every test object you create with the prefix **`[QA]`** (sessions, products, leagues, campaigns) so they can be
  cleaned up. Never touch real users' data. Never message real users — campaigns go ONLY to your own `+qa` accounts.

## 3. Before you start (D0)
1. Open `https://ilwirsports.app/version.json` → write the `build` value. The coordinator tells you the expected commit.
   If it does not match → STOP and report `WRONG BUILD`.
2. Open `/`, `/sessions`, `/store`, `/about` 10 times each (hard refresh). Write each load time and status. Any non-200
   or > 5 s → report.

## 4. Test lanes (do them in order; each step = action → what you expect → what you saw → screenshot)

### D1 — Sign up, log in, profile (player1, player2, host1)
Sign up → confirm email → log in → log out → log in again → "forgot password" email arrives and reset works → edit
profile (name, sport, city, gender category) → profile page shows it → Profile tab "Help & Legal" opens all 9 pages
(About, Contact, FAQ, Privacy, Cookies, Terms, Disclaimer, Editorial policy, About the author). Language switch to
Arabic: layout flips right-to-left with nothing overlapping.

### D2 — Sessions (MOST IMPORTANT — the owner shares these links)
As host1: create a session (free) through all 5 steps; then create a paid one (needs a DuitNow QR screenshot — use the
owner-provided test QR or note `NOT RUN`). Copy the share link.
Open the share link: (a) logged out on desktop, (b) logged out on phone size, (c) pasted into WhatsApp Web — the
preview card shows title, date, place and image. As a logged-out guest tap Join → sign-in → you land BACK on the same
session → join succeeds. Player2 joins too. Check: spot counter, roster updates live for host1 without refresh,
waitlist when full, leave, re-join, host removes a player, host locks joins, host cancels. Past session and cancelled
session links show a clear state (not an error). Check-in: host shows QR, player scans/enters code within the window;
attendance shows as verified. After the session ends: review link works for a member (and the guest link); the recap
page shows reviews; a PRIVATE session's reviews are not visible to a logged-out user.

### D3 — Store, every product type
Visit `/store`. For EACH type present (physical, digital download, power-up/boost, bundle/package, free claim,
membership): open product page → photos zoom/swipe → add to bag → bag shows it after navigating away and back →
checkout as guest and as member (member discount shown for Pro/Elite if the account has it) → HitPay SANDBOX payment →
return page → order appears in `/orders`. Digital order: shows "Ready to download" and NO courier/tracking card;
download works from `/orders` and `/library`. Physical order: tracking card appears only after admin adds tracking; the
Track button opens an https link. Request a refund on one order. Promo code: valid code reduces total, invalid code
shows a clear message. Every outbound link (WhatsApp, maps, share, download photo) opens correctly on phone size.

### D4 — Admin panel (admin account) — CLICKS ONLY, never type an admin URL
From `/admin`, open every section (Overview, Store, Payments, Content, Community, Members, Growth, Ops) and every
sub-tab by clicking. For each page record: loads? numbers look real (not 0 everywhere unless truly empty, no "lorem",
no placeholder)? buttons do what the label says? any Console error? phone-size usable? Then non-admin account: opening
`/admin` is refused cleanly (no data flash).
Store admin: create a `[QA]` product (each type), add photos, publish, edit price, unpublish, archive; orders: mark
packed → shipped (add tracking https URL) → delivered; refund within the paid amount; try a refund ABOVE the paid amount
→ must be refused.
Payments: `/admin/payments` HitPay settings — mode shows SANDBOX; key fields never show a saved key (only "ends in
••••1234"); the "GO LIVE" switch must REFUSE without live keys (do NOT add live keys). Webhook URL shown with copy button.
- **D4-07 HitPay panel (spec 026 T090).** `/admin/payments` → HitPay settings: the mode reads SANDBOX; all four fields are password fields; a saved key reads `Saved · ends in ••••xxxx · updated <date> · by <name>` and the value is never shown; "Switch to live…" is disabled while the live key or live salt is unsaved; opening it and typing `go live` keeps "Switch to live" disabled, and only the exact `GO LIVE` enables it. **Do not press it.** Evidence: one screenshot of the disabled button with the phrase typed. Pass: no switch happens, no key is visible, no Console error.

### D5 — Messaging & campaigns (admin + host)
Admin: create a campaign to a segment containing ONLY your `+qa` accounts → choose push + email → preview → send test to
self → send. Check: push arrives on Chrome desktop/Android (screenshot the notification), email arrives in Gmail
(subject, body, images, unsubscribe link works). Store promo: from a `[QA]` product use "Create promo campaign" → the
email contains the product link and it opens the product. Custom message to ONE user (push + email). Host1: message the
players of their own session → arrives; host1 must NOT be able to message users outside their session. A user who
unsubscribed/opted out must NOT receive the next marketing message.

### D6 — Leagues (Flex + Team)
Staff: create a `[QA]` league + season, set entry price, set playoff size, open registration. Player1/2 join (conduct
code accept step appears). Edit the price → players who already paid keep their old price. Report a match result,
confirm, dispute one, staff resolves; staff reschedules a flex match; staff removes a player (paid → asks about refund);
staff messages the season. Try to close a season with unplayed matches → refused with the reason; staff override only
for disputes, with a reason. Delete a season that has payments → refused and offers Archive.

### D7 — Content, SEO, AdSense trust
`/blog` and 2 articles: byline shows "Yusuf Hatem" and links to the author page; author page shows title/bio, no phone
or email. Footer links to all trust pages work. `/robots.txt`, `/sitemap.xml` load; sitemap URLs return 200 (sample 20).
Rich Results test passes for article (Article), author (Person), product (Product), session (Event/SportsEvent).

### D8 — MCP connector (if you have an MCP client connected to the ILWIR SPORTS connector)
Connect as admin. Call a read tool (e.g. list products) → works. Call a write tool → it returns a preview + confirm
token first; confirm once → done; confirm the SAME token again → refused as "used". Disconnect/expire the session → you
get a clear "sign in again" error, not a crash. Leave the client idle 30 min → it still answers.

### D9 — Run the special checks list
Do every row in `specs/022-launch-exit-control-and-growth/PHASE_D_ADDENDUM.md` (in the repo
`D:\app\ilwirsports2\_codex_work\workspace-move-recovery\phase-c-release`) that is marked for live testing. Rows marked
"coordinator" (database checks) — write `FOR COORDINATOR` and skip.

## 5. What to report for EVERY problem (one block each)
```
ID: D<lane>-<number>
Severity: P0 (money/data/security/crash) | P1 (main flow blocked) | P2 (wrong/ugly but usable) | P3 (polish)
Where: full URL + screen size + account used
Steps: 1. … 2. … 3. …
Expected: …
Actual: … (exact error text from screen/Console/Network: status code + URL)
Evidence: file names of screenshots
```
Broken UI counts: overlapping text, cut-off buttons at 375px, buttons smaller than a finger, unreadable contrast, layout
jumping (CLS), spinners that never end, empty pages without an explanation, English text inside the Arabic layout.

## 6. Final report (exact headings)
- **BUILD** (version.json value) and date/time (Malaysia time)
- **LANES** table: lane → steps run → passed → failed → not run
- **PROBLEMS** sorted P0 → P3 (the blocks from §5)
- **WORKS (with proof)**: list of what passed, each with its screenshot file
- **NOT RUN**: every step you skipped and why
- **FOR COORDINATOR**: database checks you could not do
- **CLEANUP LIST**: every `[QA]` object and `+qa` account you created
Never claim 100%. If any step is NOT RUN, the phase is not finished.

---

## Addendum 2026-10-26 — spec 023 + store (cloud)

This addendum adds live checks for spec 023 (lineup, ended-session clarity, review link, session articles) and for the store. Run it after §3 (D0) passes. It follows every rule in §0–§6. Where this addendum and the rules above differ, the stricter rule wins.

### How to run this addendum

- **Base URL**: `https://ilwirsports.app`. Phone checks at 375 × 812 (DevTools device toolbar). Desktop checks at 1440 × 900 only where a check says so.
- **Accounts by role only**: `player-A`, `player-B`, `player-C` (signed in as normal players), `host-QA` (a host of a `[QA]` session), `admin-QA` (admin), `guest` (signed out). Use the accounts the owner has created. Never type a password into a chat, a report, or a screenshot.
- **Signed-in states**: create each storage state with `node scripts/qa/capture-auth-state.mjs`. The owner sets the environment variables named in that script's header on the test PC. Never paste credentials. If the variables are not set, write `NOT RUN: auth state not provided` for every signed-in step.
- **Evidence folder**: `phase-d-evidence\<YYYY-MM-DD>\` (as in §1). Screenshot names: `DA-<check-id>-<step>-<short>.png`, for example `DA-S23-03-2-ended-375.png`.
- **Console and network**: keep DevTools Console and Network open for every check. Any red console error or any request returning 4xx or 5xx on the page under test is a FAIL, unless the check says otherwise.
- **Database checks**: run them with the Lovable `query_database` tool (SELECT only). Record the exact SQL and the row count. Never run a write. If a check needs a write, it is `FOR COORDINATOR`.
- **Naming**: every object you create starts with `[QA]`. Every session or article you create goes in the cleanup list (§6).
- **Pass/fail rule**: a check PASSES only when every expected result is seen and each has its evidence. Any deviation is FAIL, and you copy the exact text. If you did not run a step, write `NOT RUN` and the reason. `UNCLEAR:` means you saw something you cannot explain: write what you saw.

### A0 — Build check (run first)

- **A0-01 Build matches.** Precondition: none. Steps: open `https://ilwirsports.app/version.json`. Expected: the `build` value equals the commit SHA the coordinator names for spec 023 and store (`WRONG BUILD` if it differs). Evidence: screenshot of the JSON. Pass: match. Fail: `WRONG BUILD`, stop this addendum and report it. If `build` is `unknown`, the SHA cannot be checked: write `UNVERIFIED — build unknown` and run the checks by behaviour.

### Spec 023 — session pages, lineup, articles

- **S23-01 Every link opens its own screen (SC-1, FR-001).** Precondition: one live session with a host, and one ended session. Steps (375 px): (1) as `guest`, open `/sessions`, open the live session card; (2) from the session page, tap every link and button that goes to a sub-screen (review, check-in, lineup, share); (3) repeat (2) as `player-A` (signed in). Expected: each link opens its own screen, the URL is the one the button names, no 404, no blank screen. Evidence: one screenshot per screen, the console text "0 errors" per screen. Pass: every link opens its own screen with zero red console errors, as `guest` and as `player-A`.
- **S23-02 Review link is the slug URL (SC-2, FR-002, FR-024).** Precondition: an ended `[QA]` session with a known slug (the host-QA created it). Steps: (1) call the MCP tool `get_session_review_link` for that session (as `host-QA`); (2) open the URL it returns at 375 px; (3) paste the same URL into WhatsApp Web and look at the preview card. Expected: the returned URL equals `https://ilwirsports.app/session/<slug>/review` exactly; the page renders; the WhatsApp preview title matches the session's join link title. Evidence: the MCP output text (no tokens), screenshot of the page, screenshot of the WhatsApp preview. Pass: exact string match and the title matches. Fail: any other URL, or a generic title. If the MCP tool is not connected in this session, write `NOT RUN: MCP not connected`.
- **S23-03 Ended session has no pre-kickoff copy (SC-3, FR-006).** Precondition: the ended `[QA]` session from S23-02. Steps: (1) as `guest`, open `/session/<slug>` at 375 px; (2) in DevTools Console run `document.body.innerText` and check it for the strings `°C`, `coming soon`, `starts in`, `kickoff in`, `countdown` (case-insensitive). Expected: none of the strings appear; no card that says coming soon; the status says ended or the equivalent wording the page uses. Evidence: screenshot; the search result (which strings, count 0). Pass: zero matches for all five strings. Fail: any match, quote the context around it.
- **S23-04 Futsal pitch count, 5-a-side (SC-4b, FR-010, FR-016).** Precondition: two `[QA]` futsal 5v5 free sessions, one set to 3 teams and one to 4 teams (created by host-QA with the lineup on). Steps: open the lineup view of each at 375 px. Expected: 3 pitches × 5 slots, and 4 pitches × 5 slots. Each pitch shows one goalkeeper and 1-2-1 (5 slots in total). Count the pitches and slots visually and in the DOM if the markup exposes them. Evidence: screenshot of each lineup, the count written as `pitches=<n> slots-per-pitch=<n>`. Pass: exact counts. Fail: any other count.
- **S23-05 Football shows 7 a side with 3 teams (SC-4b, FR-010).** Precondition: a `[QA]` football 7v7 session with 3 teams. Steps: open its lineup view at 375 px. Expected: 3 pitches of 7 slots. Evidence: screenshot and count. Pass: exact counts.
- **S23-06 Lineup offered only for football and futsal, 2 to 4 teams (FR-011).** Precondition: host-QA. Steps: (1) open `/sessions/new` and go to step 2 "Format" for a football session; (2) open the "Teams & lineup" block; (3) check the team-count choices; (4) repeat for futsal; (5) repeat for one other sport in the list. Expected: football and futsal show the block with choices 2, 3 and 4 only; the other sport does not show the block. Evidence: screenshot of each. Pass: exactly as described. Do not save any session in this check.
- **S23-07 Taken spots show to other players (SC-4, FR-013).** Precondition: S23-04's futsal 2-team free session (create one `[QA]` session with 2 teams for this check). Steps: (1) `player-A` picks a spot; (2) `player-B` opens the same session (no refresh needed, or refresh once and note it); (3) `player-C` opens it. Expected: the spot `player-A` picked shows as taken for `player-B` and `player-C`; `player-C` cannot pick it. The WhatsApp list (copy text if shown) shows both players with ✅. Evidence: three screenshots (one per account), the WhatsApp text. Pass: the same spot shows as taken for all three. Fail: any difference.
- **S23-08 Simultaneous pick: exactly one winner (SC-6, FR-013).** Precondition: a free `[QA]` futsal session with a free slot. Steps: (1) `player-A` and `player-B` open the same slot in two browser windows; (2) both tap the slot within the same second. Expected: one player sees the slot as theirs; the other sees "Just taken — pick another" (the exact text). Then run `select session_id, slot_key, count(*) from session_lineup_spots where session_id = '<id>' group by 1,2 having count(*) > 1;` (check the column names first with `information_schema.columns` for `session_lineup_spots`). Expected SQL: zero rows. Evidence: screenshots of both windows, the SQL result. Pass: one winner, the exact message for the loser, zero duplicate rows.
- **S23-09 Paid tick: pending, then paid (SC-5, FR-014).** Precondition: a paid `[QA]` futsal session with a DuitNow QR set by the host (owner-provided test QR). If there is no test QR, write `NOT RUN: no test QR`. Steps: (1) `player-A` joins and submits a receipt; (2) confirm the tick reads "Pending host approval" after the AI check passes; (3) `host-QA` approves the payment in the host view; (4) `player-A` reloads. Expected: the tick shows "Pending host approval", then "Paid". For a rejected receipt the spot is freed (repeat with a second receipt if time allows). Evidence: screenshots at each step. Pass: the exact words in both states. Fail: any other word or no change. Sandbox only; no real money.
- **S23-10 WhatsApp: copy first, then open (FR-012, FR-015).** Precondition: `player-A` has joined a session with a WhatsApp group link. Steps: (1) open the "You're in" screen; (2) tap the WhatsApp button; (3) paste into a note field on the same device before the WhatsApp page opens (or immediately after returning). Expected: the invitation text is on the clipboard before the WhatsApp link opens. Evidence: screenshot of the pasted text, the URL that opened (`https://wa.me/...` or the group link). Pass: the pasted text matches the on-screen copy. Fail: nothing copied, or copy after open.
- **S23-11 Only the host can read payer names and the receipt link (SC-7, FR-017).** Precondition: a paid `[QA]` session with at least one payment. Steps: (1) call MCP `host_list_payments` as `host-QA`; (2) call it as `player-A` (non-host); (3) open the receipt link returned for `host-QA` as `player-A` in a new private window. Expected: host sees payer names and the receipt link; `player-A` is refused with a clear message; the receipt link does not open for `player-A`. Evidence: the MCP outputs (no tokens), the refusal text, screenshot. Pass: host sees both; non-host refused for each action. Fail: any non-host access.
- **S23-12 Every host MCP action refused for a non-host (SC-7, FR-017).** Precondition: the `[QA]` session from S23-07. Steps: as `player-A`, call each host tool once: `host_get_roster`, `host_get_checkin_code`, `host_edit_session`, `host_message_players`, `host_remove_player`. Expected: every call refused with a clear "not the host" style message; no change to the session. Evidence: the refusal text for each call, and a read of the session afterwards. Pass: five refusals, no change. Fail: any call succeeds.
- **S23-13 One article per new session, no duplicate on re-run (SC-9, FR-020).** Precondition: host-QA. Steps: (1) create one new `[QA]` session through the wizard; (2) note the session id; (3) run `select count(*) from articles where session_id = '<id>';` (check the column name `session_id` first with `information_schema.columns`); (4) if the create can be repeated safely, repeat the MCP create once and check the count again. Expected: exactly one row. Evidence: the SQL and the count. Pass: count = 1 after the first create and still 1 after any re-run. Note: the create must not fail or slow down because of the article; record the time to show the session page.
- **S23-14 Thin session article is `noindex,follow` and not in the sitemap (SC-11, FR-020, FR-022).** Precondition: the article from S23-13 (a thin, new session). Steps: (1) open its article page as `guest`; (2) DevTools: View Source; search for `robots`; (3) open `https://ilwirsports.app/sitemap-articles.xml` and search for the article's URL. Expected: the page has `<meta name="robots" content="noindex,follow">` (or the equivalent); the article URL is absent from the sitemap. Evidence: the matched source line, the search result on the sitemap. Pass: both as expected. Fail: `index` or the URL in the sitemap while the article is thin. Then (only if the article has since passed the gate, FR-022): expect `index` and the URL in the sitemap. If it has not passed, write `NOT RUN: article not yet indexable` for that half.
- **S23-15 Reviews show as the article's comments (SC-11, FR-023).** Precondition: an ended `[QA]` session with a review posted by `player-A`. Steps: open the session's article page at 375 px as `guest`; find the comment section. Expected: the review appears under the article as a comment, and the review is not shown anywhere else as a separate list. Evidence: screenshot. Pass: the review text appears under the article. Fail: missing, or shown in a second place.
- **S23-16 Article numbers match the database (SC-10 and FR-021).** Precondition: the article from S23-13 (a session with at least one player). Steps: (1) read the attendance and spot numbers the article states; (2) run a SELECT for the same count from the session's participant data (check table and column names with `information_schema` first; a SELECT only). Expected: every number in the article matches the database count. Evidence: the article text (the numbers), the SQL result. Pass: every number matches. Fail: any number that does not match or is not in the database.
- **S23-17 Review nudges: at most two reminders, one push (FR-025).** Precondition: a `[QA]` session that has ended and where `player-A` attended but did not review. Steps: over 48 hours, note each push and in-app prompt `player-A` receives about the review. SELECT the notification rows for `player-A` for that session (check the table `notifications` and its columns first). Expected: one push and one in-app prompt, and at most two reminders in total; none in quiet hours. Evidence: the notification list (no tokens), the SQL. Pass: counts within the limit. Fail: more than two reminders, or a reminder during quiet hours. If the window is not reached, write `NOT RUN: 48-hour window not reached`.
- **S23-18 Spec 023 gates are repo tests, not live (SC-8).** Precondition: none. Steps: none live. Expected: the owner or coordinator confirms in the build log that `tsc` is 0, `review-diff` has 0 blocking findings, and the pre-push guard printed OK. Evidence: the log lines. Pass: all three present. This is not a live check; mark it `NOT LIVE — CI evidence` in the report.
- **S23-19 Session article gate rejects bad drafts (SC-10, FR-022).** Precondition: none live (the gate is pure code with tests). Steps: none live. Expected: the repo gate tests (`src/lib/session-article/gates.ts`) pass for a number not in the facts and for a banned phrase. Evidence: the test names and results from CI. Pass: CI green. Mark `NOT LIVE — repo test`. Do not create a bad article on purpose on the live site.

### Spec 023 — MCP article tools (names as they exist in the repo)

- **MCP-01 Article read, host and staff only.** Precondition: the session from S23-13. Steps: call `get_session_article` (repo file `src/lib/mcp/tools/get-session-article.ts`) as `host-QA`, then as `player-A`. Expected: `host-QA` sees the article status and draft; `player-A` is refused. If the tool is not listed in this MCP session, write `NOT RUN: tool not connected` (do not assume it exists). Evidence: outputs. Pass: host sees it, player refused.
- **MCP-02 Regenerate keeps one article (SC-9).** Precondition: admin-QA and the session from S23-13. Steps: call `admin_regenerate_session_article` as `admin-QA`; check the `articles` count for the session with the SELECT from S23-13; then call it as `host-QA`. Expected: admin call succeeds and the count stays 1; host call refused (admin only). Evidence: outputs and SQL. Pass: count stays 1 and the host is refused. If the tool is not connected, write `NOT RUN`.
- **MCP-03 Review link tool (FR-005).** Precondition: the ended session from S23-02. Steps: call `get_session_review_link` as `host-QA` and as `player-A`. Expected: `host-QA` gets the slug URL (S23-02); `player-A` gets the same URL only if the tool allows members, otherwise a clear refusal. Record which. Evidence: outputs. Pass: as the tool's own rule states; UNCLEAR if the rule is not clear, write what you saw.

### Store — products, imports, orders, feed

- **ST-01 Shopee link imports as a draft (spec 025 D01).** Precondition: the owner gives one real Shopee product link (a `[QA]` test listing if possible). Steps: call `import_product_url_as_draft` with that link as `admin-QA`; then `store_get_import_status` for the returned job. Expected: either a draft product with the adapter that worked named, and the image count; or a recovery message. The recovery message must be copied word for word. Record which adapter succeeded. Evidence: tool outputs (no secrets), screenshot of the draft in admin. Pass: a draft with an adapter name and at least one image, or the exact recovery message. Fail: a silent success with an empty product, or any error with no message.
- **ST-02 AliExpress link imports as a draft (spec 025 D02).** Same steps as ST-01 with one AliExpress listing. Pass rule as ST-01.
- **ST-03 Create, edit, archive and delete a `[QA]` product (spec 025 D04).** Precondition: admin-QA. Steps (each write uses the preview → confirm token flow; confirm each once): (1) `store_create_product_from_json` with a `[QA]` name and a draft price; (2) `store_update_live_product` to change the price; (3) `store_set_product_active` to unpublish (archive); (4) `store_delete_product`. After each step open the product page on `/store` at 375 px. Expected: each state is visible on the site after the step; after the delete the product page is gone. Evidence: tool outputs, one screenshot per state. Pass: every step as expected. Fail: a state on the tool that does not match the site.
- **ST-04 Sandbox order through admin (spec 025 D05).** Precondition: a `[QA]` product in the store and a HitPay SANDBOX test payment (never a live payment). Steps: (1) place the order as `player-A` with the sandbox method; (2) as admin-QA, `store_list_orders` then `store_get_order`; (3) `store_update_order_status` to packed, then shipped with an https tracking link, then delivered. Expected: the order page for `player-A` at `/orders` shows each status; the tracking card appears only after the tracking link is added. Evidence: screenshots, tool outputs. Pass: every status visible on `/orders`. If the page shows a real or live payment at any point, STOP and write `LIVE PAYMENT SEEN` (§0 rule 6).
- **ST-05 Refund cannot exceed the paid amount (spec 025 D05).** Precondition: the sandbox order from ST-04. Steps: `store_refund_order` with an amount above the amount paid (sandbox only). Expected: refused with a clear message; no refund record. Evidence: tool output, `store_get_order` after. Pass: refused and unchanged.
- **ST-06 Promo and marketing stay draft (spec 025 D06).** Precondition: admin-QA. Steps: (1) `store_manage_promo_code` create a `[QA]` code in draft; (2) `store_manage_marketing` preview only. Expected: nothing is live; the code and the marketing item are visible to staff only; the public `/store` does not show them. Evidence: tool outputs, `/store` screenshot at 375 px. Pass: nothing public. Fail: anything public without an owner confirmation.
- **ST-07 Feed preview shows zero price mismatches.** Precondition: admin-QA. Steps: call `feed_preview_diff`. Expected: zero price mismatches. Evidence: the output count and the first lines. Pass: 0. Fail: any mismatch: list the product identifiers exactly as the tool returns them, do not invent any.
- **ST-08 Post-publish live check after any store change (spec 025 D07).** Precondition: any store write in ST-01 to ST-07. Steps: `https://ilwirsports.app/version.json` shows the build; open `/`, `/store`, `/sessions`, `/about` 10 times each (hard refresh); run `node scripts/live-smoke.mjs` with the owner's storage state if provided. Expected: all 200 under 5 s; the smoke script passes. Evidence: the timing list, the smoke output. Pass: all 40 loads 200 under 5 s, smoke passes. Fail: any slower or non-200 load, quote it.

### Pass and fail rules for this addendum

| Result | Meaning |
|---|---|
| PASS | every expected result seen, evidence saved, no red console error on the page under test |
| FAIL | any expected result not seen; quote the exact text and the URL and the status code |
| NOT RUN | step not run; state the reason (for example `auth state not provided`, `MCP not connected`, `no test QR`, `window not reached`) |
| NOT LIVE | a repo or CI check; not a live claim; say where its evidence is |
| UNCLEAR | you saw something you cannot explain; write what you saw |

Never write PASS for a check you only partly ran. A `NOT RUN` in any SC row means the spec 023 row is not proven.

### Report for this addendum (add to the §6 headings)

- **ADDENDUM A0**: build value and the result of A0-01.
- **SPEC 023 CHECKS**: one row per S23 and MCP check: ID, result, evidence file names.
- **STORE CHECKS**: one row per ST check: ID, result, adapter name (ST-01, ST-02), evidence file names.
- **NOT LIVE**: S23-18 and S23-19 (CI evidence only).
- **FOR COORDINATOR**: every database SELECT you could not run and every write that needs a coordinator.
- **CLEANUP LIST**: every `[QA]` session, article, product, promo code and `+qa` account created in this addendum.
