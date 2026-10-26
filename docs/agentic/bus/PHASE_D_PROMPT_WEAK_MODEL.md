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
