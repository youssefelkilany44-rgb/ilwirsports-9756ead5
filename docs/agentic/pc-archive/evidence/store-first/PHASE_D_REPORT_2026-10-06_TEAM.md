# PHASE D v2 — Team live acceptance of ILWIR SPORTS (Spec 015 + 016)

**Date**: 2026-10-06
**Scenario**: Pre-launch acceptance + money-path GO/NO-GO for the HitPay live flip
**Team**: `gstack-phase-d-v2` (lead = gstack-lead) — 10 lanes
**Target**: https://ilwirsports.app (production)
**Status**: ✅ **COMPLETE — 10/10 lanes reported.** Verdict: 🔴 **NO-GO for the HitPay live flip.**

---

## 0. Step 0 preflight (lead, verified)

| # | Gate | Result | Evidence |
|---|------|--------|----------|
| 0.1 | Live build = merged Spec 016 tip | ✅ **PASS** | `GET /version.json?t=…` → `build = 57b536b9c3f717966dc7ad432025f5560cff9c18`; `git log origin/main -1` = `57b536b9c` (docs(handoff): Spec 016 pushed). Spec 016 code commits `233fc1710` + `df9c86430` are ancestors. Owner **has** published. |
| 0.2 | Bundle proof | ✅ **PASS** | Live PDP chunk `/assets/ProductDetail-Bht7mz8X.js` contains `pdp-buy-trust-strip` ×2 and `sign-in-to-buy` ×2. Live `/assets/Checkout-Cq4S_DJT.js` contains `checkout-restricted-guest` ×1. (SSR HTML of `/checkout` also renders "Continue as guest" + "Sign in to".) |
| 0.3 | Outbox drain alive (SC-1) | ✅ **PASS** / ⚠️ **flag** | `store_paid_delivery_jobs` + `support_delivery_jobs` over 30 d: **0 `queued`**. But `store` = **8 `failed`**, `support` = **16 `suppressed`** → money-path signal handed to L2 (B3). |
| 0.4 | 5 public pages @ 375/1440 | ✅ **PASS** | `/`, `/store`, `/sessions`, `/clubs`, `/deen` (and `/checkout`) all HTTP 200, 0 error-boundary strings, 0 raw i18n keys in SSR HTML. |
| 0.5 | Admin/organizer account | ⚠️ **PARTIAL** | QA admin supplied by owner (`qa-admin@ilwirsports.app`). **Organizer: `organizer_applications` is EMPTY → L6 G0 BLOCKED (owner).** |

### Environment / tooling facts (lead)

- Playwright 1.61 + `chromium-1243` installed; Node 22.22.2; bun 1.3.14.
- ILWIR MCP reachable (`echo` ok); Lovable MCP reachable (`query_database` ok, project `30f83fcd-12f5-4c50-9ee3-df47d5332543`).
- Live DB: `orders` 84 total / **18 paid**; `user_roles` 94 user / **3 admin** / 1 moderator; `products` uses `product_kind` (not `kind`).
- Live catalog — only **ACTIVE + published** items: `ilwir-obsidian-energy` (physical RM79), `relentless-3x-xp-30-days` (RM79), `momentum-2x-xp-24h` (RM9), `ascend-2x-xp-7-days` (RM29). `[QA]` items exist but are `is_active=false`.
- ⚠️ **F-006 appears un-remediated**: `qa-admin@ilwirsports.app` **and** `e2e-accept-20260923-user2@ilwirsports.app` still hold `admin`. Runbook gate **G4 fails** → contributes to NO-GO until removed.

---

## 1. Verdict and build SHA tested

- **Build SHA tested**: `57b536b9c3f717966dc7ad432025f5560cff9c18` (live production; == `origin/main -1`).
- **Verdict**: 🔴 **NO-GO for the HitPay live flip.**

**Why (each proven with DB / HTTP evidence):**
1. 🔴 **M3 refund FAIL (P0)** — Admin → Orders → Refund errors `ORDER_PAYMENT_NOT_FOUND`; root cause **verified independently**: the refund filter uses `payment_status` labels `"paid"`/`"partially_refunded"` that **do not exist** in the enum. `refund_requests = 0` → **runbook gate G5 unmet**.
2. 🔴 **F-006 un-remediated (P0)** — 3 admins remain, incl. "QA Admin" and "E2E Accept Peer User" on test accounts → **gate G4 unmet**.
3. 🟠 **D-037 (P1)** — the media/asset publish pipeline is broken (Photon wasm relative URL + no server egress) → **no image/asset-bearing product can be published**.
4. 🟠 **S6 webhook (P1)** — all HitPay header deliveries 401 / `signature_valid=false`; salt unset; 221 invalid-signature events / 3 d.
5. 🔴 **D-042 (P0, L5)** — `division_code` enum rejects `CHALLENGER` → Selangor Padel Doubles unjoinable.
6. 🟠 **D-043 (P1, L5)** — any signed-in non-participant can read any flex match by id.

**What IS proven and good:** sandbox mode confirmed 3 ways; **B3 physical purchase paid** (order `9383d36c`, `payment_mode=sandbox`, MYR71.10); **M1 all three membership tiers active with DB proof**; **M2 double-click dedup (F-008)**; **edit-to-live 15.7 s**; host-alone-never-validates invariant; roster PII clean; Lighthouse SEO **100** on all four hubs; **0 horizontal overflow** across 56 responsive runs.

---

## 2. Lane × case table

| Lane | Cases | Result | Evidence |
|------|-------|--------|----------|
| L1 Security & RLS | S1–S6 | ⚠️ S2/S4/S5 **PASS**; S1 FAIL(P2), S3 FAIL(**P0 F-006**), S6 FAIL(**P1**) | `evidence/store-first/lane-L1-security.md` — self-score 7.5/10 |
| L2 Store shopper | B1–B11 | ✅ **B1/B2/B3/B9/B10 PASS** (B3 = order `9383d36c` **paid**, sandbox); B4–B8 🚫 BLOCKED (D-037); B11 INCONCLUSIVE | `evidence/store-first/lane-L2-store.md` — self-score 8/10 |
| L3 Admin store + MCP | A1–A8 | ⚠️ A1–A4 **PASS** (A2 **15.7 s** ≤ 60 s SC-4); A5/A6/A8 PARTIAL → 3 P1 defects; **A6 root-caused: media/asset pipeline broken (D-037)** | `evidence/store-first/lane-L3-admin.md` (+ADDENDUM) — self-score 7.5/10 |
| L4 Memberships + HitPay | M1–M5 | ⚠️ **Sandbox confirmed** (3 ways); M1×3 **PASS**, M2 **PASS** (F-008); **M3 refund FAIL → P0 (runbook G5 unmet)**; M4 PARTIAL; M5 FAIL (P1) | `evidence/store-first/lane-L4-memberships.md` — self-score 7/10 |
| L5 Flex League | F1–F7 | ⚠️ F2 **PASS ×2** (results + `flex_honours` XP); F1 singles PASS / doubles **FAIL (P0)**; F3/F5 🚫 BLOCKED (owner); F4 outsider **FAIL**; F7 PARTIAL | `evidence/store-first/lane-L5-flex.md` — self-score 8/10 |
| L6 Team League | G0–G5 | 🚫 G0–G5 **BLOCKED (owner)** — no organizer program participant; + independent **P1 defect** found | `evidence/store-first/lane-L6-team.md` — self-score 7.5/10 |
| L7 Sessions + host ops | E1–E6 | ⚠️ E4/E6 **PASS**; E3 invariant PASS (**host alone never validates attendance**); E1/E2/E5 PARTIAL; E3 live loop BLOCKED | `evidence/store-first/lane-L7-sessions.md` — self-score 6.5/10 |
| L8 FCM push + email | P1–P6 | ✅ P1 PASS (desktop Chrome), P5b PASS, P6 PARTIAL; P2/P3/P4 🚫 BLOCKED (no device) | `evidence/store-first/lane-L8-push-email.md` — self-score 7/10 |
| L9 Design/i18n/a11y/perf | D1–D6 | ⚠️ D1 **PASS** (0 overflow, 56 runs), D5 mostly PASS; D2/D3 **FAIL**; D4 **FAIL (LCP)**; D6 🚫 BLOCKED (pixels) | `evidence/store-first/lane-L9-design.md` |
| L10 SEO/AEO/GEO | O1–O6 | ⚠️ O3/O4/O5 **PASS**; O1 FAIL (3/6 hreflang), O2 FAIL (partial); O6 🚫 BLOCKED | `evidence/store-first/lane-L10-seo.md` |

---

## 3. Defect ledger

| id | severity | area | repro | suspected file:line |
|----|----------|------|-------|---------------------|
| D-001 | 🔴 P0 (pre-flip gate) | Security / F-006 | `user_roles` still grants `admin` to `qa-admin@` and `e2e-accept-20260923-user2@`; runbook G4 requires removal | `user_roles` (live ACL, not repo migration) |
| D-002 | 🟡 P2 (**reclassified** — was P1) | Outbox | **Outbox is NOT stale** (L2 proved it): fresh order `9383d36c` created jobs at settle — `merchant_email=accepted`, `buyer_receipt=suppressed` (the QA mailbox is suppressed/bounced → **test-account artifact, not a product bug**). The 8 `failed` rows are 2–4 d old `store_paid_payment_unavailable` (orders `fcbcbedc`/`26624c92`) — hygiene only. | receipt outbox |
| D-003 | 🔴 P0 (pre-flip gate) | Security / F-006 | Live `user_roles` still grants `admin` to **`q***n@ilwirsports.app` ("QA Admin")** and **`e***2@ilwirsports.app` ("E2E Accept Peer User")**; QA admin **signed in 2026-10-06 10:22 UTC** (minutes before probe). Runbook G4 requires removal. (L1/S3) | `user_roles` live ACL |
| D-004 | 🟠 P1 (money path) | HitPay webhook | **All HitPay header deliveries = 401 / `signature_valid=false`**; `HITPAY_<MODE>_WEBHOOK_SALT` unset; **221 "Invalid signature" events / 3 d** → paid orders not webhook-confirmed. HMAC code is timing-safe (code-level PASS). (L1/S6) | `src/routes/api.public.webhooks.hitpay.ts` |
| D-005 | 🟡 P2 | Security / ACL | 8 anon-callable + 38 auth-callable non-trigger SECURITY DEFINER fns with no inline auth check (of 128). F-010 **P0 core remediated** (`get_cron_secret`, `award_golden_session_tier_bonus` now anon=false/auth=false); residual = info oracles (`has_role`, `get_active_membership_tier`, `get_player_no_show_count`, `get_user_no_show_participant_ids`, `store_recent_aov_cents`). (L1/S1) | live function ACLs |
| D-006 | 🟠 P1 | Routing / Organizer | `/leagues/$leagueId/console` **and** `/leagues/$leagueId/register/$seasonId` render the **public** league page (h1 = league name, no "Organizer console") — confirmed after 6 s wait, even for QA-Admin who owns the flex league. Cause: `src/routes/leagues.$leagueId.tsx` has **no `<Outlet/>`** (only `admin.leagues.tsx` does), so routeTree nests the children under a parent that renders nothing. Hides the organizer console + season registration on the live build. (L6) | `src/routes/leagues.$leagueId.tsx` |
| D-007 | ⚪ INFO | Team League data | `leagues`=5 (4 flex ACTIVE owned by QA-Admin; 1 team DRAFT owned by the founder, **0 seasons**). `league_seasons`=4 (all flex). `league_teams`/`team_players`/`fixtures`/`fixture_squads`/`standings`/`match_events`/`season_close_jobs` = **0**. Negative control: flex leagues DO have 4 seasons → schema/query valid; team league genuinely empty. (L6) | live DB |
| D-008 | 🟡 P2 | Push tracking | `delivered_at` stamp is unreachable for `notify.server` rows — push-track guards `.is("delivered_at", null)` but notify inserts get `DEFAULT now()`. Today: 27 rows `eq_created`, 3 `null`, 1 stamped. Only `support_msg` rows (null) can be stamped. (L8) | `push-track` handler + notify insert |
| D-009 | 🟡 P2 | Push tracking | `clicked_at` = **0 / 50 rows ever** — the SW `notificationclick → token` path is unproven. (L8) | service worker |
| D-010 | 🟡 P2 | Push UX | Foreground push shows only an in-app sonner toast, **never an OS notification**. (L8) | SW foreground handler |
| D-011 | ⚪ INFO | Environment | Local worktree HEAD (`8bc6043f`) is **stale vs prod `57b536b9c`** → all code-level claims must be read from `git show 57b536b9c:<path>`, not the working tree. (L8) | n/a |
| D-012 | 🟠 P1 | SEO / crawlability | Hubs are **internal-link dead ends** — 0 SSR `href` to `/session/…` or `/club/…`; `/sessions` + `/clubs` bodies are **client-only**, so crawlers see no links to leaf pages. (L10/O1) | `/sessions`, `/clubs` route SSR |
| D-013 | 🟡 P2 | i18n / SEO | `/sessions`, `/clubs`, `/deen` emit **no hreflang** (0 `hrefLang`, 0 `rel=alternate`; negative control checked). Root + session + club pages each have 3 (`en-MY`/`ms-MY`/`x-default`). Root cause: locale tab routes 404 (`/en-my/sessions`, `/ms-my/clubs`, `/en-my/deen`). (L10/O1) | locale routing |
| D-014 | 🟡 P2 | SEO / AEO | `/` has **no FAQPage / BreadcrumbList / SearchAction** JSON-LD (hubs `/sessions`,`/clubs`,`/deen` do); `/deen` + session pages emit **empty `og:locale`**; session `description` is thin. (L10/O2) | `/` head, `/deen` |
| D-015 | 🟡 P2 | SEO / schema | Session JSON-LD uses generic `Event` (should be `SportsEvent`) and its `Place` lacks `address`/`geo`; `areaServed` lists 4 vs `llms.txt` claims 16+. (L10/O2) | session JSON-LD |
| D-016 | 🟠 P1 | One-link import | `store_import_marketplace_product` fails for **ALL** public marketplace URLs — every URL "resolved to a private address". **Root cause (L3 addendum): no working server-side DNS/egress** for known-public hosts. One-link import is **dead**. (L3/A6) | import normalizer / server egress |
| D-017 | 🟠 P1 | Media attach | `attach_product_media_with_confirmation` returns `media_processing_failed` on valid images. **Root cause (L3 addendum): Photon wasm relative-URL bug** — the UI upload PUTs to storage fine, then persist throws `Invalid URL: /assets/photon_rs_bg-4LzusDCM.wasm` (a relative URL where an absolute one is required); the file **is** served (GET → 200) but resolves wrong at runtime. (L3/A6) | media persist / Photon loader |
| D-018 | 🟠 P1 | Admin boot | Cold hard-reload of `/admin/store*` **hangs on "Loading admin"** (AuthBootGate). (L3/A8) | `AuthBootGate` / `admin.store` |
| D-019 | 🟡 P2 | Admin preview | `/admin/store/preview/product/<slug>` renders **empty**. (L3/A8) | admin preview route |
| D-020 | 🟡 P2 | Store create | Duplicate SKU is refused with a warning, but the product row is **still created with 0 variants** — non-atomic partial save. (L3/A5) | store create fn |
| D-021 | 🟡 P2 | Admin UX | Raw Zod error toasts shown to staff. (L3) | store editor |
| D-022 | 🟡 P2 | Admin analytics | Product counts don't reconcile: UI shows 17/12/4 vs SQL 5 live / 10 non-archived. (L3/A7) | admin analytics |
| D-023 | 🟡 P2 | Catalog data | Pre-existing `qa-training-tee` images all have `alt=null` and `position=1`. (L3) | live catalog |
| D-024 | 🟠 P1 | AuthZ / MCP | The **MCP identity is a real member holding the `admin` role**, so **every `host_*` tool operates org-wide** — any roster, any live check-in code, any edit/cancel. Needs scoping to actual hosts / a non-human admin principal. (L7/E6) | MCP host_* tools + admin role |
| D-025 | 🟡 P2 | Content leak | Internal ops overlay text ("HOST OPERATOR / SOURCE PENDING / DO NEXT: populate the registry entry") leaks onto **user-facing** chat / recap / info surfaces. (L7) | session chat/recap |
| D-026 | 🟡 P2 | OG cards | `/session` OG uses static `og-default.jpg` and `og:title` **omits the session title**; SVG OG shows "12:00 UTC" vs page "8:00 pm MYT". (L7/E4) | OG route |
| D-027 | 🟡 P2 | Stale data | July sessions still carry status `"live"`. (L7) | `sessions` table |
| D-028 | 🟡 P2 | Missing RPC | `get_my_profile_sensitive_fields` returns **404** (rpc not found). (L7) | profile RPC |
| D-029 | ⚪ INFO | Auth UX | Signup auto-confirms the email in ~0.2 s with **no verification gate** (POST `/auth/v1/signup` 200 → straight to `/onboarding`). (L7/E1) | auth config |
| D-030 | 🔴 **P0** | Money / Refund | **Admin → Orders → Refund is broken.** Paid order `7a897884-…` errors `ORDER_PAYMENT_NOT_FOUND: No payment row found`; reproduced on a 2nd order → systemic. **No HitPay refund id, no `refund_requests` row, order stays paid.** Cause (deployed `57b536b9c`): the filter `.in("status",["paid","succeeded","partially_refunded","refunded"])` uses **enum labels absent from `payment_status`** → query errors. The workspace copy is broken differently (adapter reads `hitpay_payment_id`/`payment_ref`; only `provider_ref` exists). **Runbook gate G5 NOT met → blocks the live flip.** (L4/M3) | refund adapter + `payment_status` enum |
| D-031 | 🟠 P1 | Money / Email | 3 membership-receipt emails logged **`suppressed`** (not delivered); Pro/Elite duplicate sends **409'd**. (L4/M5) | membership receipt outbox |
| D-032 | 🟡 P2 | Membership UX | **No re-subscribe / resume path** — an active tier's CTA is disabled ("Current plan"). (Correction from L4's cleanup addendum: a *cancel* path **does** exist at `/membership/billing` → `cancelMyMembershipAtPeriodEnd`, provider-first and fail-closed; only **resume** is missing.) (L4/M4) | `/membership` |
| D-033 | 🟠 P1 | A11y | `/profile` (signed-in) axe = **87 serious/critical nodes** (84 `aria-prohibited-attr` heatmap divs + 3 unnamed toggle buttons). All other scanned routes = 0. (L9/D3) | profile page |
| D-034 | 🟠 P1 | i18n / RTL | Buy path stays **English in `ar`/`ur`**: PDP configurator ("Make it yours"/"YOUR KIT"/"Kit price"/"Choose your printing"), `/checkout/guest` ("Nothing selected"), `/membership` ~95% English. **12 `membership.*` keys are en-only → 72 strings**. (L9/D2) | PDP + checkout.guest + membership locale files |
| D-035 | 🟠 P1 | Performance | LCP ≫ 2.5 s on Slow-4G + 4× CPU cold: Home 11.8–12.1 s, PDP 13.6–16.5 s, Store 14.3–16.5 s (worse than F-005's 4.7–5.7 s). Top culprits: **1019 KB main JS bundle** (`/assets/index-BE2XnPJd.js`), render-blocking Google Fonts + 70 KB CSS, GTM `gtag.js` + `flock.js`. CLS fine (<0.05). (L9/D4) | bundle / font loading |
| D-036 | 🟡 P2 | A11y / UI polish | Deen contrast **1.85:1** (`#f6f5f1` on `#deaf56`); sub-44px house-rule targets (footer chips 32px, Notifications 36px, support 153×20, Settings buttons 23px); gear hint shows on **5/5 visits** (dismiss-once, not show-once); duplicate H1s. (L9/D1/D5) | Deen, footer, settings |
| D-037 | 🟠 **P1 (launch-blocking)** | Store publish | **The media/asset pipeline is broken in production → ANY product needing an image or a digital asset is unpublishable.** All 3 `[QA]` digital products are stuck `is_active=false`; the publish gate returns `missing_image`/`missing_asset`; **9 activation paths were tried and all refused** (publish-preview, `attach_product_media`, `store_attach_digital_asset`, patch `images`, patch `thumb_url`, `admin_insert→product_images`, `draft_edit_product_fields`, admin-UI upload, `store_set_product_active`). Combined root causes: **D-016 (no server egress)** + **D-017 (Photon wasm URL)**. Consequence: L2's B4/B5/B6/B7 are permanently BLOCKED, not a test-data gap. (L3 addendum) | media pipeline |
| D-038 | ⚪ INFO | Housekeeping | Orphan `store-assets/products/img-0966aafb-….webp` (uploaded, unreferenced — safe to delete). `qa-free-dua-card.thumb_url` was set (no name/price/photos changed). (L3 addendum) | storage |
| D-039 | 🟡 P2 | PDP layout | `pdp-sticky-bar` measures **81 px @375** (> 80 spec). (L2/B2) | `ProductDetail.tsx` |
| D-040 | 🟡 P2 | Console noise | Signed-out power-up PDP logs `QUOTE_SIGN_IN_REQUIRED`. (L2/B2) | commerce quote call |
| D-041 | 🟡 P2 | Checkout UX | HitPay card form does not prefill **ZIP from the shipping postcode**. (L2/B3) | checkout → HitPay |
| D-042 | 🔴 **P0** | Flex / enum | `division_code` enum **rejects `CHALLENGER`** → "Selangor Padel Doubles" is unjoinable (`invalid_enum_value`). **No reliable join path exists**: all 4 QA accounts' padel attempts are `abandoned` on **both** the explicit-division path **and** the `smart_placement` retry (orders `a923905e`/`b0a6f8c0`/`631eae27`/`d17d938d`; **0 `flex_players` rows**). Honest caveat: `smart_placement` is **not** universally broken — 4 prior-run accounts enrolled that way on 2026-10-04 (paid MYR60) — so the explicit path is *definitively* broken and the smart path failed this run for unisolated reasons (404 + no enrolment row). **No working workaround → F3 doubles parity is blocked; do not schedule it assuming smart_placement covers it.** (L5/F1 + addendum) | division enum / flex entry |
| D-043 | 🟠 P1 | Access control | **Any signed-in non-participant can read any flex match by URL id**, including a confirmed result. (L5/F4) | flex match read policy |
| D-044 | 🟠 P1 | Flex UX | Division selector **defaults to an empty division**; "My Matches" and "Players" are **always empty** even at division C. (L5/F6) | league UI |
| D-045 | 🟠 P1 | Flex copy | Activity feed shows the literal template **"Player def. Player"**. (L5/F6) | activity feed |
| D-046 | 🟠 P1 | Flex invite | Signed-out league page has **0 join CTA and 0 sign-in prompt** (the link renders, but nothing converts). (L5/F7) | league public page |
| D-047 | 🟡 P2 | Flex ops | Disputes unresolvable (0 organizers; `/admin/flex-disputes` redirects members); non-member "Propose" is a silent no-op; no per-match rating delta; `/admin` blank for non-admins. (L5) | flex admin |
| D-048 | 🟡 P2 | Flex lifecycle | **No member-facing void / withdraw / leave path** for a Flex match — the only void path is staff-only (`canVoidMatch`), so a member cannot cancel a match, and a QA match cannot be cleaned up without staff. `flex_players` membership also cannot be removed from the UI. (L5 cleanup) | staff-surfaces / flex UI |
| D-049 | 🟡 P2 | Membership ledger | **Stale provider ledger after a user cancel**: `cancelMyMembershipAtPeriodEnd` does **not** call `retire_membership_provider_subscription`, so Elite's `membership_provider_subscriptions` row is still `status='active'` even though the membership is `cancelled` and the provider DELETE succeeded. Only the tier-switch path retires the ledger. A future checkout would see `switch_required` and self-heal, but ledger-driven views over-count live subs meanwhile. (L4 cleanup addendum) | `membership-billing.functions.ts` |
| D-050 | 🟠 P1 | Flex / void | **`voidFlexMatch` cannot recompute standings** (`src/lib/staff-surfaces.functions.ts:159+`). It calls `rpc("recompute_flex_standings", { _league_id })` — but **verified by lead against the live DB**: that RPC **does not exist** (only `recompute_league_standings(_season_id uuid)` and `league_fixture_recompute_standings()`), and `flex_matches` has **no `league_id` column** (only `season_id`/`division_id`), so the arg is `undefined`. Nothing reverses `flex_players.rating` either (ratings are applied by `trg_flex_on_confirm_*` with no reverse path). The failure is invisible because it is wrapped in `try { … } catch { /* optional */ }`. **Net effect: a voided match keeps its standings + rating** — proven live (voided `2711ffb2`/`00b6c6e6` still show qa-member 2-0 / 1720.16). (L3, lead-verified) | `staff-surfaces.functions.ts` |
| D-051 | 🟡 P2 | Flex UI | After a void, the match page still renders the **"CONFIRMED"** result badge (stale React Query cache; the DB is correctly `void`). (L3) | match page cache |
| D-052 | ⚪ INFO | Staff Lens | The "Void match" chip sits inside `<StaffOnly>`, requiring `isStaff && killSwitchEnabled && localStorage["ilwir.staff_lens"]==="1"` — so "sign in as admin" alone is **not** sufficient; Staff Lens must be toggled on. (L3) | TopBar / StaffOnly |

---

### Lead independent verification (SPEC KIT LAW — checked against the live DB, not the lane report)

| Claim | Method | Result |
|---|---|---|
| D-030 refund root cause | `pg_enum` on `payment_status` | ✅ **CONFIRMED** — valid labels are `pending, succeeded, failed, refunded, pending_review`. The refund filter's `"paid"` and `"partially_refunded"` are **NOT** enum labels → the query errors. (`orders.status` is the separate `order_status` enum, which *does* contain `paid`/`refunded`.) |
| D-030 "no refund ever" | `count(*) from refund_requests` / `orders where status='refunded'` | ✅ **CONFIRMED** — `refund_requests = 0`, `refunded_orders = 0` → runbook **G5 never satisfied**. |
| D-003 F-006 | `count(*) from user_roles where role='admin'` | ✅ **CONFIRMED** — **3 admins** still present. |
| Live activity during test | `count(*) from orders where status='paid'` | 18 → **23** (B3 order `9383d36c` + L4 membership orders). |

---

## 4. Scorecards

### 4.1 Shopify 16-row store parity (L2)

Bar: five-star = **every** row ≥ 4.

| # | Surface | ★ | # | Surface | ★ |
|---|---|---|---|---|---|
| 1 | Catalogue/grid | 4 | 9 | Guest checkout | 4 |
| 2 | PDP | 4 | 10 | Payments | 4 |
| 3 | Variants | 4 | 11 | Order confirmation | 4 |
| 4 | **Media** | **2** | 12 | **Receipts** | **3** |
| 5 | Pricing/discounts | 4 | 13 | **Library/downloads** | **1** |
| 6 | Cart | 4 | 14 | **Refunds** | **3** |
| 7 | Shipping | 4 | 15 | **Admin order ops** | **3** |
| 8 | Checkout | 4 | 16 | Edit-to-live | 4 |

**Verdict: ❌ NOT five-star — 5 of 16 rows < 4.** The two worst (**Media 2**, **Library/downloads 1**) share one root cause: the broken store media/asset publish pipeline (**D-037**) — no image/asset-bearing product, including any digital product, can be published. Parity requires fixing that pipeline first, then receipts hygiene (**D-002/D-031**) and exercising refunds (**D-030**) + admin order-ops sub-flows (unverified → 3).

### 4.2 Premium-UI scores (L9, D6)

🚫 Pixel-level scoring **BLOCKED** — the lane's model cannot read screenshot pixels. DOM/copy proxy average **3.8/5**; no lorem/AI-slop detected; duplicate H1s noted (**D-036**).

### 4.3 DEUCE gap scorecard (L5, F6)

Average **3.5/5** — below the DEUCE bar. placement **3** · opponents **3** · chat **4** · score entry **5** · confirmation **4** · rating visibility **3** · leaderboard **4** · **H2H 2** · feed **3** · mobile **4**. Weakest: **H2H (2)**, then placement / opponents / rating-visibility / feed at 3 (empty "My Matches" + "Players", literal "Player def. Player" feed, no per-match rating delta).

---

## 5. Owner walkthrough

The public site loads cleanly at 375 and 1440 — no error boundaries, no raw i18n keys, Lighthouse SEO **100** on all four hubs, and **zero horizontal overflow** across 56 responsive runs. The shopper path that works is convincing: `/store` → PDP with three trust icons above Buy → signed-out power-up shows "Sign in to buy" → sign in as QA → add to cart → HitPay **sandbox** → "Payment confirmed" (order `9383d36c`, `payment_mode=sandbox`, MYR71.10). Membership checkout is equally solid — all three tiers activate in sandbox and the Elite 10% member price renders on the PDP.

Where it breaks for a real customer: (1) **an admin cannot refund a paid order at all** — the refund query dies on a bad enum filter, so this must be fixed before any live money; (2) **no product with an image or a digital asset can be published**, so the catalogue can't grow and the digital-library journey can't run; (3) **the Flex doubles season is unjoinable** (enum rejects the division) and **any signed-in stranger can open any match by URL**; (4) `/profile` fails an axe scan with **87 serious nodes** and the buy path is still **English in Arabic/Urdu**.

Screenshots per key screen: `evidence/store-first/lane-L2/`, `lane-L3/`, `lane-L4/`, `lane-L5/`, `lane-L9/`.

---

## 6. HitPay live GO / NO-GO

**Preliminary: 🔴 NO-GO** until the gate conditions below are met. Final call after L1–L4 report.

| GO condition | Status |
|---|---|
| 0 open P0/P1 in L1–L4 | ⏳ |
| B3, B4, M1×3 and M3 refund PASS with DB proof | ✅ **B3 PASS** (order `9383d36c` paid / sandbox / MYR71.10) + ✅ **M1×3 PASS**; ❌ **M3 refund FAIL (P0)**; ❌ **B4 BLOCKED** (D-037 media pipeline) |
| Receipts delivered (outbox) | ⚠️ merchant receipt **accepted**; buyer receipt `suppressed` = **QA-mailbox bounce (test artifact)**; membership receipts `suppressed` (L4/M5) |
| No IDOR | ⏳ |
| Webhook header deliveries verify | ❌ **FAIL** — 401/`signature_valid=false`, salt unset, 221 invalid-signature events/3d (L1/S6) |
| Runbook G4 (QA admin roles removed) | ❌ **FAIL** — F-006 un-remediated: 2 live admins on test accounts (L1/S3) |

---

## 7. SKILLS TABLE (per lane)

| Lane | Skill | Invoked how | What it changed |
|------|-------|-------------|-----------------|
| L1 | `security-review` | Skill tool, loaded before S1–S6 | Drove the ACL/SECDEF audit method (anon/authenticated EXECUTE + `proacl`) |
| L1 | `security-sweep` | Skill tool, loaded before S1–S6 | Drove RLS + column-privilege sweep across orders/profiles/drafts |
| L6 | `review` | Skill tool, loaded before G0–G5 | Drove the organizer-capability + roster-guard code review |
| L8 | `unified-notifications-ops` | Skill tool, loaded before P1–P6 | Drove the push dispatch/attempt + `notification_history` evidence method |
| L8 | `email-ops` | Skill tool, loaded before P1–P6 | Drove the `email_send_log` / 409 `run_failed` email checks |
| L10 | `seo` | Skill tool, loaded before O1–O6 | Drove head-meta / canonical / hreflang audit |
| L10 | `marketing-aeo-foundations` | Skill tool, loaded before O1–O6 | Drove the AEO/llms.txt + AI-crawler robots checks |
| L10 | `marketing-seo-specialist` | Skill tool, loaded before O1–O6 | Drove JSON-LD entity + sitemap coverage review |
| L3 | `qa` | Skill tool, loaded before A1–A8 | Drove the admin QA case structure + evidence capture |
| L3 | `ilwir-product-importer` | Skill tool (workspace-local copy, read) | Drove the A6 MCP import/draft tool verification |
| L3 | `ilwir-product-media-standard` | 🚫 **NOT FOUND** (Skill tool failed) | Logged BLOCKED-skill — no fabricated row |
| L7 | `webapp-testing` | Skill tool, loaded before E1–E6 | Drove the host-ops Playwright/MCP verification |
| L7 | `ilwir-session-broadcaster` | 🚫 **NOT FOUND** (Skill tool failed) | Logged BLOCKED-skill — no fabricated row |
| L4 | `hitpay` | Skill tool, loaded before M1–M5 | Drove sandbox-mode verification + HitPay reference capture |
| L4 | `engineering-payments-billing-engineer` | Skill tool, loaded before M1–M5 | Drove the refund-path + tier/pricing verification |
| L9 | `accessibility` | Skill tool, loaded before D1–D6 | Drove the axe serious/critical scan |
| L9 | `better-accessibility` | Skill tool, loaded before D1–D6 | Drove touch-target + contrast + RTL checks |
| L9 | `benchmark` | Skill tool, loaded before D1–D6 | Drove the LCP/Web-Vitals measurement |
| L9 | `design-html` | Skill tool (proposals only) | Reference for D6 premium-bar proposals |
| L2 | `qa` | Skill tool, loaded before B1–B11 | Drove the shopper-case structure + evidence capture |
| L2 | `browser-qa` | Skill tool, loaded before B1–B11 | Drove the browser walk of `/store` + PDP |
| L2 | `webapp-testing` | Skill tool, loaded before B1–B11 | Drove the Playwright harness for the sandbox purchase |
| L2 | `e2e-testing` | Skill tool, loaded before B1–B11 | Drove the end-to-end order verification |
| L5 | `review` | Skill tool, loaded before F1–F7 | Drove the roster/guard code review |
| L5 | `browser-qa` | Skill tool, loaded before F1–F7 | Drove the 2-context + mocked-geolocation Flex walk |

**Self-score (lead, /10)**: **8/10** — preflight verified independently; 10/10 lanes delivered evidence; the two flip blockers re-verified against the live DB. Deductions: the 10-way concurrent dispatch tripped the account's per-minute 429 limit (L6 died terminally and was re-dispatched), and the local worktree is stale vs prod so code-level claims had to be read via `git show 57b536b9c:<path>`.

---

## 8. Cleanup status (task §7)

| Item | Status |
|---|---|
| `[QA]` products created this run | ✅ **5 archived** by L3 — `qa-mcp-draft-probe`, `qa-dup-sku-probe`, `qa-training-tee-a1`, `qa-ext-probe-1791285511527`, `qa-digital-test-card` (all `status=archived`, `is_active=false`, invisible to shoppers) |
| Pre-existing `[QA]` fixtures | ✅ Untouched — `qa-free-dua-card` / `qa-ramadan-training-plan` / `qa-partner-racket` left published-but-inactive; L3 reverted the `thumb_url` it had set (exact original state) |
| Orphan storage object | ⚠️ **NOT cleaned** — `store-assets/products/img-0966aafb-….webp` (0 references; no MCP tool deletes storage objects) → flagged for manual deletion |
| QA orders / memberships | ✅ **All sandbox auto-renewals OFF** (L4, provider-verified) — Plus `a8c90f8d` + Pro `c7293e18` are `active` but `cancel_at_period_end=true` (auto-retired at HitPay by the deployed tier-switch flow); Elite `72e71337` is `cancelled`. All end 2026-11-06; **none will renew**. A cancel path *does* exist at `/membership/billing` → `cancelMyMembershipAtPeriodEnd`. |
| QA Flex matches / standings | ⚠️ **PARTIALLY cleaned** — L3 voided both matches via the staff chip: `flex_matches.status='void'` ✅ and `flex_rating_history` cleared (2 → 0 rows) ✅. **But the public standings are still polluted** — `flex_standings` and `flex_players.rating` are **unchanged** (qa-member still 2-0 / 1720.16). Root cause **D-050** (verified by lead). **Owner action:** recompute with `recompute_league_standings({_season_id})`, reverse the 4 Glicko ratings, then staff-remove the 4 `flex_players` + 4 `xp_events` rows. |
| QA accounts | None created beyond the owner-supplied QA set; no passwords recorded |
