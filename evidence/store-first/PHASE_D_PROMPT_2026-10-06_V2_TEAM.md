# PHASE D v2 — Team live acceptance of ILWIR SPORTS (Spec 015 + 016) — self-contained prompt

> Paste this whole file into WorkBuddy (Software Workshop / GStack expert) or any capable lead agent.
> It needs no other context. The lead **creates a team, dispatches lanes in parallel, relays results,
> and writes one report**. Work like a real user, and like an attacker.

---

## 0. Mission and "done"

**ILWIR SPORTS** (`https://ilwirsports.app`) is a Muslim-values sports community PWA covering sessions, clubs, Flex League, Team League, Store, memberships and the Deen tab. Stack: TanStack Start, Supabase via Lovable Cloud, and HitPay (sandbox).

Prove every money and community journey end to end on the live URL, then give a **GO / NO-GO for flipping HitPay to live** (runbook: `specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md`).

**Done** means all of these:
- `evidence/store-first/PHASE_D_REPORT_2026-10-0X_TEAM.md` exists.
- Every row has evidence: screenshot path, URL, and a DB row id or response.
- Every lane reports `DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score`.

A claim without evidence is a **FAIL**. "Probably works" is a FAIL.

## 1. Hard rules (every lane)

1. **HitPay stays SANDBOX.** Never touch keys, `HITPAY_MODE` or Lovable secrets.
2. **Never message the Lovable agent.** Never click "Fix error" or "Try to fix" in Lovable.
3. Use **QA accounts only** (`qa+<role>-<n>@ilwirsports.app`). Never log into a real member's account. Never print passwords.
4. Never edit or delete a real product's name, photos or price. Create `[QA]`-prefixed products and archive them at the end.
5. SQL is **SELECT only** (Lovable MCP `query_database`, project `30f83fcd-12f5-4c50-9ee3-df47d5332543`). Never call secret-returning functions (`get_cron_secret`).
6. **Negative control before every reported absence.** A grep or SELECT returning 0 is usually a naming mismatch.
7. No secrets in the report, screenshots or commits. Mark untestable items **BLOCKED** with the reason.
8. Lanes do not talk to each other. Everything goes through the lead (team rule).

## 2. Step 0: preflight (lead, 5 min; stop if any fails)

1. `GET https://ilwirsports.app/version.json?t=<epoch>` → `build` must be the **merged Spec 016 tip or newer** (check `git log origin/main -1`; Spec 016 final commits `233fc1710`/`df9c86430`). Older means the owner hasn't published yet: stop and report.
2. Bundle proof:
   - the live PDP chunk contains `trust-strip` and `sign-in-to-buy`
   - the live Checkout chunk contains `checkout-restricted-guest`
3. Outbox drain is alive (SC-1):
   ```sql
   select 'store',status,count(*) from store_paid_delivery_jobs where created_at>now()-interval '30 days' group by 2
   union all select 'support',status,count(*) from support_delivery_jobs where created_at>now()-interval '30 days' group by 2;
   ```
   Expect no `queued` rows older than 5 min.
4. `/`, `/store`, `/sessions`, `/clubs`, `/deen` at 375×812 and 1440×900: no error boundary, no raw i18n keys.
5. If a lane needs an admin or organizer account the owner hasn't provided, mark it **BLOCKED (owner)**. Do not self-grant.

## 3. Team: create it, then dispatch these lanes in parallel

Lead = **gstack-lead**. Create the team (TeamCreate `gstack-phase-d-v2`), then spawn the lanes with the Agent tool.
**Usage saver:** run the read-only and analysis lanes (L1, L9, L10) with `model: "lite"`. Use the default model for lanes that drive a browser or judge money paths.

| Lane | Agent (`subagent_type`) | Skills to load (Skill tool; record in the SKILLS TABLE) | Plugins/tools |
|---|---|---|---|
| L1 Security & RLS | `gstack-security-officer` | `security-review`, `security-sweep` | Lovable MCP SELECT |
| L2 Store shopper journeys | `gstack-qa-lead` | `qa`, `browser-qa`, `webapp-testing`, `e2e-testing` | repo Playwright (`bunx playwright`), chrome-devtools MCP |
| L3 Admin store + MCP edit-to-live | `gstack-qa-lead` (2nd instance) | `qa`, `ilwir-product-importer`, `ilwir-product-media-standard` | ilwirsports MCP (`store_*` tools) |
| L4 Memberships + HitPay sandbox + refund | `gstack-qa-lead` (3rd) | `hitpay`, `engineering-payments-billing-engineer` | Playwright |
| L5 Flex League (DEUCE parity) | `gstack-product-reviewer` | `review`, `browser-qa` | 2 browser contexts plus mocked geolocation |
| L6 Team League | `gstack-product-reviewer` (2nd) | `review` | Playwright |
| L7 Sessions + host ops + share links + MCP | `gstack-investigator` | `ilwir-session-broadcaster`, `webapp-testing` | ilwirsports MCP (`find_sessions`, `get_session_brief`, …) |
| L8 FCM push + email | `gstack-qa-lead` (4th) | `unified-notifications-ops`, `email-ops` | real devices (owner), Lovable MCP |
| L9 Design, i18n, a11y, performance | `gstack-designer` | `accessibility`, `better-accessibility`, `benchmark`, `design-html` (only for proposals) | axe-core Playwright |
| L10 SEO / AEO / GEO | `gstack-investigator` (2nd) | `seo`, `marketing-aeo-foundations`, `marketing-seo-specialist` | curl, Rich Results test |

Every lane prompt must include sections 1, 2 and 4 of this file, plus its own block from section 5.

## 4. Accounts

| Handle | Purpose |
|---|---|
| QA-Admin (owner-provided) | admin journeys (L3, L4 refund, L6 organizer if approved) |
| QA-Free-1 | buyer and session joiner |
| QA-Plus / QA-Pro / QA-Elite | memberships |
| QA-Flex-A..D | Flex singles + doubles |
| QA-Team-Cap-1/2 + 2 players each | Team League |
| Guest (no account) | guest checkout and free claim |

Use a separate Playwright `browser.newContext()` per account.

## 5. Lanes: cases (each case is PASS / FAIL / BLOCKED with evidence)

### L1 Security & RLS (read-only)
- S1: list public SECURITY DEFINER functions executable by `anon`/`authenticated` that have no `auth.uid()`/`has_role` check → expect **0** (F-010 regression check).
- S2: `pg_default_acl` grants nothing to PUBLIC on functions.
- S3: admin role holders. `QA Admin` and `E2E Accept Peer User` should be gone (F-006). Report emails masked.
- S4: RLS on `orders`, `order_items`, `notification_history`, `fcm_tokens`, `profiles` (PII) and product drafts (anon must not read drafts).
- S5: IDOR. Another user's download id returns 404. Tampered `?user_id=` is ignored. Guest token X used on order Y is refused. Cart price tampering makes the server recompute. Non-admin server-fn calls are refused. XSS in product title, chat and team name is escaped.
- S6: HitPay webhook. New `webhook_events` after publish: header deliveries `http_status=200` once `HITPAY_SANDBOX_WEBHOOK_SALT` is set; no "Invalid signature" spike.

### L2 Store shopper journeys
- B1 `/store`: grid, filters, search; honest badges (no fake stock, urgency or reviews).
- B2 PDP for each kind (physical, digital, power-up, external):
  - **3 trust icons above Buy** on 375 and 1440
  - sticky bar ≤ 80px
  - signed out on a power-up → price plus **Sign in to buy**, no error card
- B3 Physical, signed in → HitPay sandbox card `4242 4242 4242 4242` → `/checkout/success` "Payment confirmed". Expect:
  - `orders.status='paid'`, `payment_mode='sandbox'`
  - **buyer receipt email AND merchant email delivered within 2 min** (Spec 016 outbox fix): `store_paid_delivery_jobs.status` → accepted/sent
- B4 Digital, signed in → library lists it → Download works → limit reached message at the cap.
- B5 Digital, guest → receipt "Your downloads" → magic link → library.
- B6/B7 Free digital, signed in and as guest; repeating the claim is idempotent.
- B8 Mixed cart: shipping is charged only on the physical line.
- B9 **Signed-out `/checkout`** → Sign in **and** "Continue as guest — back to the store" link (FR-016-03).
- B10 Abandoned payment → order stays pending, no entitlement, retry works, no double charge.
- B11 TrustRow resilience: block the `getStoreTrustSettings` request in devtools → the PDP still renders with fallback copy (FR-016-02).

### L3 Admin store + MCP edit-to-live (Shopify/Shopee bar)
- A1 Create `[QA] Training Tee`: physical, MYR 59, S/M variants with stock, 3 photos **with alt text** → Publish. Blank SKU must not crash.
- A2 **Edit-to-live timing:** change the title of a published `[QA]` product → Save → open `/product/<slug>` in a fresh incognito context.
  - Time it. Target **≤ 60 s** (SC-4).
  - Also check the editor's own tab updates immediately.
- A3 Digital PDF upload: `product_digital_assets.is_current=true`; the storage URL is not public (400/403).
- A4 External link product: `https://` is accepted; `http://` and `javascript:` are refused.
- A5 Refused save (e.g. duplicate SKU) → friendly toast, the form stays open, no error page.
- A6 **MCP via ChatGPT or any MCP client** (ilwirsports connector):
  - `store_create_product_draft` from JSON
  - `store_import_marketplace_product` from a Shopee or Shopify URL (record which marketplaces work)
  - `store_update_product_draft` edits any field
  - `store_set_variants`, `attach_product_media_with_confirmation`, `store_publish_product_with_confirmation`
  - Spec 016 additions: `store_create_product_from_json` (always a draft), `store_update_live_product` (refused if it breaks catalog truth), `store_set_product_active` (unpublish or archive; needs confirm)
  - **The result appears on the live store.** A non-admin token is refused.
- A7 Admin tabs: orders (filter, detail, slip, refund), collections, offers, analytics (numbers match SQL), users → Free users filter.
- A8 Preview / "See as customer" links open the real PDP or a working preview. No dead or confusing preview.

### L4 Memberships + HitPay sandbox + refund
- M1 Plus, Pro and Elite: `/membership` → sandbox → success → tier ring → Store member price (Pro 5%, Elite 10%; record Plus).
- M2 Click the same tier twice → same payable HitPay page both times; never cancels (F-008).
- M3 **Sandbox refund** of a paid store order via Admin → Orders → Refund. Expect:
  - HitPay refund id
  - order refunded
  - digital entitlement revoked
  - this is **the first refund ever**; mandatory before the live flip
- M4 Cancel and resubscribe one tier.
- M5 Membership receipt email arrives.

### L5 Flex League (must feel like DEUCE: Flex League)
Study first: https://deuceleague.com/#howitworks.
- F1: A..D join the KL Tennis Singles and Selangor Padel Doubles leagues → placed in divisions.
- F2 Singles:
  - propose → DM → accept
  - QR check-in with location on
  - report → **B confirms** in the app. Expect:
    - ratings and standings move
    - **`xp_events` rows with source `flex_honours` for both players** (FR-016-04)
    - B's notification and A's "report confirmed" inbox row
- F3 Doubles: partner picker (C partner, B and D opponents) → all four ratings move.
- F4 Guards: same person twice; partner missing; anti-grind cap message; outsider refused.
- F5 Dispute path → organizer resolves (needs an organizer: BLOCKED (owner) if none).
- F6 DEUCE gap scorecard: placement, finding opponents, chat, score entry, confirmation, rating visibility, leaderboard, H2H, feed, mobile feel. Score 1–5 each.
- F7 **Invite-readiness:**
  - a shareable league link opens for a signed-out visitor
  - sign-up returns them to the league
  - the join CTA works

### L6 Team League
Research first (5 min): Playtomic and LeagueApps leagues.
- G0: organizer exists? Live had **0 organizers** → BLOCKED (owner) until one is approved.
- G1: create the league and season → registration open.
- G2: captains register teams, add players, transfer captaincy.
- G3: fixtures → both captains submit team sheets → result. **Only sheet-confirmed fixtures move the table.**
- G4: season close → playoff; staff postpone or cancel.
- G5: a non-captain cannot edit the roster; the other captain cannot submit your sheet.

### L7 Sessions, host operations, share links, MCP
- E1: sign up → email confirm → onboarding → profile.
- E2: host creates 2 sessions (open and locked) → join errors map to friendly copy: PHONE_REQUIRED, SESSION_LOCKED, CATEGORY_RESTRICTED, SESSION_CLOSED.
- E3: QR check-in. Location on → accepted. Location off → review → host resolves. **A host alone never validates attendance.**
- E4: **Edit after share:**
  - copy the share link
  - the host edits title, time and venue
  - the old link still opens the session
  - the OG card (`/api/public/og/session/...`) shows the new title within ≤ 5 min
  - check the WhatsApp/Telegram preview with a link debugger
- E5: chat, waitlist, leave/rejoin, recap, prayer-time awareness on the detail page.
- E6 MCP host tools (Spec 016): `host_list_my_sessions`, `host_get_roster` (no phone or email in output), `host_edit_session` (dry_run first; started sessions refuse time, capacity and fee changes), `host_cancel_session`, `host_set_join_lock`, `host_message_players`, `host_get_checkin_code`, `host_get_share_links`. Confirm a non-host is refused, and that no tool can mark attendance verified.

### L8 FCM push + email
Protocol from `deliverables/gstack/raw-1005/qa-fcm-email-hitpay.md` §A–B.
- P1: desktop Chrome QA user → allow notifications → Settings → Notifications → **Send test**. Expect:
  - `push_dispatch_attempts` ok=true, source `settings.test_push`
  - `notification_history` row with dedupe_key `push_test:%` (**proves F-011 live**)
  - OS toast; `delivered_at` set by the service worker; `clicked_at` after a click
- P2: Android Chrome **installed PWA** → same → platform `android-pwa`.
- P3: iOS 16.4+ Home-Screen PWA → platform `ios-pwa` (never seen before; BLOCKED if no device).
- P4: Android APK. **Native push is not implemented** → record as BLOCKED (product decision).
- P5: business flows: a Flex propose produces a push for B; a support-chat message produces a push (outbox).
- P6 Email:
  - order receipt, membership receipt and event notification: `email_send_log` sent plus inbox screenshot
  - password reset and magic link arrive in under 60 s; the link works once
  - no new `409 run_failed`

### L9 Design, i18n, accessibility, performance
- D1: 375 / 414 / 768 / 1440 on Store, PDP, Cart, Checkout, Library, Membership, Sessions, Session detail, Clubs, Deen, Profile, Settings, Leagues and Admin store. Check for overflow, clipping, 44px touch targets and contrast.
- D2: Arabic and Urdu RTL plus Malay: no raw keys and no English leaks on the buy path (`checkout.guest.tsx`, `ProductPersonalization.tsx`). Known: 12 `membership.*` strings untranslated.
- D3: axe scan on `/store`, PDP, `/checkout`, `/library`, `/leagues/:id`, `/profile`, `/settings`: 0 serious or critical issues.
- D4: Web Vitals on 4G throttle. LCP < 2.5 s on `/` and PDP (known 4.7–5.7 s, F-005). Report the top 3 culprits.
- D5: Profile and Settings discoverability.
  - The first quick-link row is **Settings & privacy**.
  - The one-time gear hint shows once, then never again.
  - The Membership row opens /membership.
  - A first-time user finds Settings in ≤ 2 taps.
- D6: Premium bar. Score each screen 1–5 against Nike, Strava and Shopify, with no "AI slop" (generic gradients, emoji soup, lorem-like copy).

### L10 SEO / AEO / GEO
- O1: `/`, `/sessions`, `/clubs`, `/deen`, a session page and a club page each have title, description, canonical, og/twitter tags and hreflang (curl the SSR HTML, signed out).
- O2: JSON-LD:
  - Organization/SportsOrganization site-wide
  - `Event` on session pages
  - club entity on club pages
  - `FAQPage` on hubs
  - Google Rich Results test passes
- O3: `robots.txt` allows the public tabs and AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended); `llms.txt` exists; the sitemap lists hubs, sessions and clubs.
- O4: Signed-out `/deen` shows the public library and FAQ (`data-testid="deen-public"`), with no `noindex`. **No user worship data in HTML.** Grep the SSR HTML for prayer-log, streak and dhikr values.
- O5: Lighthouse SEO ≥ 95 on the four hubs.
- O6 AI answer test: ask ChatGPT, Perplexity and Gemini "futsal sessions Kuala Lumpur for Muslims" and "prayer-aware sports app Malaysia". Record whether ILWIR is cited (baseline only).

## 6. Read-only SQL you may use
```sql
select id,status,payment_mode,total_cents,created_at from orders order by created_at desc limit 10;
select kind,status,attempts,last_error from store_paid_delivery_jobs order by created_at desc limit 10;
select ok,status_code,source,created_at from push_dispatch_attempts order by created_at desc limit 10;
select template_name,status,created_at from email_send_log order by created_at desc limit 20;
select event_type,http_status,signature_valid,left(error,80) from webhook_events where provider='hitpay' order by created_at desc limit 20;
select user_id,source,amount,created_at from xp_events where source='flex_honours' order by created_at desc limit 10;
select id,status from flex_match_results order by created_at desc limit 10;
```

## 7. Cleanup
- Archive every `[QA]` product.
- List QA orders, memberships (cancel sandbox auto-renewals) and accounts.
- Void QA Flex matches that pollute public standings.

## 8. Report: `evidence/store-first/PHASE_D_REPORT_2026-10-0X_TEAM.md`
1. Verdict and build SHA tested.
2. Lane × case table: PASS / FAIL / BLOCKED with evidence.
3. Defect ledger: id, severity (P0 money/security · P1 journey broken · P2 polish), repro, suspected file:line.
4. Shopify 16-row scorecard (five-star = every row ≥ 4), DEUCE gap list, premium-UI scores.
5. Owner walkthrough: one paragraph and a screenshot per key screen.
6. **HitPay live GO / NO-GO.** GO only if all of these hold:
   - 0 open P0/P1 in L1–L4
   - B3, B4, M1×3 and **M3 refund** PASS with DB proof
   - receipts delivered (outbox)
   - no IDOR
   - webhook header deliveries verify
7. SKILLS TABLE per lane (`| Skill | Invoked how | What it changed |`; rows only for skills actually loaded) and self-score /10.
