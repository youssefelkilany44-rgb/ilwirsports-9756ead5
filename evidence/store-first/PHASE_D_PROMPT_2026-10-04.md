# PHASE D — Live acceptance of ILWIR SPORTS (Spec 015) — self-contained prompt

> Paste this whole file into any capable agent (WorkBuddy / Claude Code / Codex / Antigravity).
> It needs no other context. Work like a real user — and like an attacker. Click everything.

---

## 0. Who you are and what "done" means

You are the **Phase D release lead** for **ILWIR SPORTS** — `https://ilwirsports.app` — a
Muslim-values sports community PWA (sessions, clubs, Flex League, Team League, tournaments, Store,
memberships). Phase C finished on 2026-10-04: code pushed, **11 Spec-015 migrations applied live and
verified**. The owner has just clicked **Publish** in Lovable.

Your job: prove, on the **live URL**, with **real browser clicks and real accounts**, that every
journey below works end to end, that the Store is **Shopify five-star grade**, and that Flex League
feels like the **DEUCE: Flex League** app. Then give a **GO / NO-GO for switching HitPay to live**.

**Done** = the report in §9 exists, every row has evidence (screenshot path + URL + DB row id or
response), and the GO/NO-GO is justified. A claim without evidence is a FAIL, not a PASS.

## 1. Hard rules (never break)

1. **HitPay stays SANDBOX.** Never touch HitPay keys, `HITPAY_MODE`, or Lovable secrets.
2. **Never message the Lovable agent** and never click "Fix error" in Lovable (it rewrites guarded code).
3. **Never edit or delete an existing real product's** name, photos or price. Create **new QA products**
   whose title starts with `[QA]`, and archive them at the end.
4. Use **QA accounts only** (emails like `qa+<role>-<n>@ilwirsports.app` or a plus-address you own).
   Never use or log into a real member's account. Never print passwords in the report.
5. **Read-only SQL only** for verification (Lovable MCP `query_database` with SELECT). No writes,
   no DDL. The schema is owner-gated.
6. Do not fabricate. If something can't be tested (e.g. needs two phones physically), mark it
   **BLOCKED** with the reason. "Probably works" = FAIL.
7. No secrets in the report, screenshots or commits.

## 2. Tools — use these, from this PC

### 2a. WorkBuddy experts (load the agent file, adopt its persona and checklist)
| Expert | Use it for | Path |
|---|---|---|
| GStack QA Lead | Test → fix → verify loop, release gate | `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\gstack\1.0.0\agents\gstack-qa-lead.md` (+ skill `...\gstack\1.0.0\skills\qa\`) |
| GStack Security Officer | Attack pass (OWASP/STRIDE, IDOR, auth) | `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\gstack\1.0.0\agents\gstack-security-officer.md` |
| GStack Product Reviewer | Shopify-grade / DEUCE-grade UX judgement | `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\gstack\1.0.0\agents\gstack-product-reviewer.md` |
| GStack Designer | Visual polish, mobile-first | `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\gstack\1.0.0\agents\gstack-designer.md` |
| Testing Expert | Test matrix design | `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\engineering-assurance-team\1.0.0\agents\testing-expert.md` |
| SRE Engineer | Performance, errors, logs | `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\engineering-assurance-team\1.0.0\agents\sre-engineer.md` |
| Software QA Engineer | Edge cases, regression | `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\software-company\1.1.0\agents\software-qa-engineer.md` |

### 2b. Skills (load with the Skill tool, or read `SKILL.md`)
| Skill | Use | Path |
|---|---|---|
| `browser-qa` | Live click-through QA | `C:\Users\joo\.workbuddy-ai\skills\browser-qa\SKILL.md` |
| `webapp-testing` | Playwright-driven web app tests | `C:\Users\joo\.workbuddy-ai\skills\webapp-testing\SKILL.md` |
| `e2e-testing` | End-to-end journey scripts | `C:\Users\joo\.workbuddy-ai\skills\e2e-testing\SKILL.md` |
| `canary-watch` | Post-publish monitoring | `C:\Users\joo\.workbuddy-ai\skills\canary-watch\SKILL.md` |
| `accessibility` / `better-accessibility` | WCAG, 44 px targets, keyboard | `C:\Users\joo\.workbuddy-ai\skills\accessibility\SKILL.md`, `...\better-accessibility\SKILL.md` |
| `benchmark` | Load-time / Web Vitals | `C:\Users\joo\.workbuddy-ai\skills\benchmark\SKILL.md` |
| `security-review` | Attack checklist | `C:\Users\joo\.workbuddy-ai\skills\security-review\SKILL.md` |
| `browser-use` | Agentic browsing fallback | `C:\Users\joo\.workbuddy-ai\skills\browser-use\SKILL.md` |
(Mirrors exist under `C:\Users\joo\.claude\skills\<name>\`.)

### 2c. Plugins / tools
| Plugin | Path / how |
|---|---|
| playwright-cli | `C:\Users\joo\.workbuddy-ai\plugins\cache\codebuddy-plugins-official\playwright-cli\0.1.0\skills\playwright-cli\` |
| oh-my-codebuddy · playwright, test-cases | `C:\Users\joo\.workbuddy-ai\plugins\cache\codebuddy-plugins-official\oh-my-codebuddy\1.0.0\skills\playwright\`, `...\skills\test-cases\` |
| agent-browser | `C:\Users\joo\.workbuddy-ai\plugins\cache\codebuddy-plugins-official\agent-browser\1.3.0\` (**unsupported on Windows** — prefer Playwright) |
| chrome-devtools MCP | `mcp__chrome-devtools__*` (needs owner "Trust" once) — screenshots, console, network |
| Lovable MCP | `mcp__lovable__query_database` (SELECT only), project `30f83fcd-12f5-4c50-9ee3-df47d5332543` |
| Repo Playwright | `D:\app\ilwirsports2\_codex_work\phase-c-0929` → `bunx playwright test` (**use `bunx`, not `npx`**), Chromium 1243 + `@axe-core/playwright` installed |

## 3. Step 0 — preflight (stop if any fails)

1. `GET https://ilwirsports.app/version.json?t=<epoch>` → note `build`. It must be **≥ commit
   `2d7ce0b71`** (Phase C). If it shows an older build, the owner hasn't published → **stop, report**.
2. DB truth (SELECT):
   ```sql
   SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version LIKE '20261003%'; -- 11
   SELECT id, public FROM storage.buckets WHERE id='store-digital';                            -- public=false
   SELECT value FROM public.store_settings LIMIT 1;  -- exists
   ```
3. HitPay mode is sandbox: a checkout must show the sandbox banner / sandbox HitPay page.
4. Open `/`, `/store`, `/sessions`, `/leagues` at 375×812 and 1440×900 — no error boundary,
   no raw i18n keys (text like `store.pdp.freeClaimTitle` on screen = FAIL).

## 4. Accounts to create (sign-up journey is itself a test)

Create via `/signup` (record each step, email confirm, onboarding):
| Handle | Role | Purpose |
|---|---|---|
| QA-Admin | existing owner-provided admin (ask owner) | admin journeys |
| QA-Free-1 | free | buyer, guest-then-signup, session joiner |
| QA-Plus / QA-Pro / QA-Elite | buy each tier in sandbox | memberships |
| QA-Flex-A, B, C, D | free or any | Flex singles + doubles (4 players) |
| QA-Team-Captain-1, -2 + 2 players each | free | Team League |
| Guest (no account) | — | guest checkout + guest free claim |

Use separate browser contexts (Playwright `browser.newContext()`) so sessions never mix.

## 5. Journeys (each = PASS / FAIL / BLOCKED with evidence)

### A. Store — admin creates products (Shopify five-star bar)
A1 `/admin/store/products` → New → kind **Physical**, `[QA] Training Tee`, price MYR 59, 2 variants
   (S/M) with stock, 3 photos with alt text → readiness panel turns green → **Publish**.
   Expect: save works for a PAID product (this was the Phase C P0 C1 — a regression here is P0).
A2 New → kind **Digital download**, `[QA] Ramadan Training Plan (PDF)`, MYR 19 → save →
   **upload a real PDF** in the Digital asset panel → publish. Verify (SQL) a row in
   `product_digital_assets` with `is_current=true`, and the object is NOT publicly reachable
   (open its storage URL without signing → 400/403).
A3 New → Digital download, **Free** toggle on, `[QA] Free Dua Card (PDF)`, price 0, upload PDF, publish.
A4 New → **External link** `[QA] Partner Racket` with `https://` URL → PDP shows "Buy elsewhere",
   never a cart button. Try `http://` or `javascript:` → must be refused.
A5 Power-up product exists (`ILWIR Obsidian Energy`, `requires_package=true`) → PDP still works.

### B. Store — shopper journeys
B1 Browse `/store`: grid, filters, search, badges are **honest** (no "best seller" under 10 units,
   no fake stock/urgency), prices correct, trust row + `/shipping-returns` real.
B2 PDP (each kind): photos, zoom/spin, sticky buy bar ≤ 80 px on 375 px, variant picker, stock,
   delivery truth (digital = "instant download", no shipping), FAQ. Score vs Shopify (§8).
B3 **Physical, signed-in (QA-Free-1)**: add to cart → cart → quote → shipping address → HitPay
   **sandbox** → pay with sandbox card → return → `/checkout/success` shows **Payment confirmed**.
   SQL: `orders.status='paid'`, `payment_mode='sandbox'`. Admin sees it in `/admin/orders`.
B4 **Digital, signed-in**: buy `[QA] Ramadan Training Plan` → success → **"Open my library"** →
   `/library` lists it with "N left" → **Download** button opens the PDF (Phase C P0 C3 — the
   button must not 401). Download until limit → button becomes "Download limit reached".
   SQL: `product_entitlements` row (user_id = buyer, downloads_used increments),
   `product_download_events` rows.
B5 **Digital, guest**: signed out → buy the PDF via `/checkout/guest` → receipt page shows
   **"Your downloads"** with a Download link (works without login) → then use the magic link to
   create the account → `/library` now lists the same PDF (Phase C C4).
B6 **Free digital, signed-in**: "Get it free" → no HitPay at all → success → library → download.
B7 **Free digital, guest**: email only → lands on the signed guest receipt with **Your downloads** (C5).
   Repeat the same claim → no second order (idempotent) or a clear "already claimed" message.
B8 Mixed cart (physical + digital): shipping charged only for the physical line.
B9 Refund (admin, sandbox) a digital order → buyer's download now refused (revoked).
B10 Abandoned / failed payment → order stays pending → no entitlement; retry works; no double charge.

### C. Admin area (click every tab)
`/admin/orders` (list, filter, detail, slip print, status changes, refund), `/admin/store/*`
(products, collections, offers, bundles, analytics — numbers must match SQL, no fake data),
`/admin/users` → **Membership: Free users** (Phase C new; expect ≈ 84 free / 4 paid before your QA
accounts) and **Paid members**, `/admin/memberships` (Plus/Pro/Elite rows, manual grant),
`/admin/leagues`. Check: non-admin QA-Free-1 opening any `/admin/*` URL is refused.

### D. Memberships — all three tiers
For Plus, Pro, Elite: `/membership` → choose tier → HitPay sandbox → success → profile shows the
tier ring → member discount applied in Store cart (verify the % per tier against `/membership`
copy) → `/admin/memberships` shows the row. Cancel/resubscribe one tier. Free user sees upsell,
not member prices.

### E. Sign-up, profile, sessions
E1 Sign-up → email confirm → onboarding (phone, sport, city, category) → profile.
E2 Admin/host creates a session (`/sessions/new`) — there are **0 future sessions live**, so create
   2: one open, one with joins locked. Note prayer-time awareness on detail page.
E3 QA-Free-1 joins: without phone → **PHONE_REQUIRED** friendly message; locked session →
   **SESSION_LOCKED** copy; category restricted → **CATEGORY_RESTRICTED**; ended → **SESSION_CLOSED**.
   No raw English DB errors.
E4 Check-in at the session: host rotating code (`/sessions/:id/host`) → player enters code with
   location on → **accepted**; location off → **review**; host resolves review. (Needs 2 devices
   or 2 contexts with mocked geolocation — Playwright `context.setGeolocation`.)
E5 Session chat, waitlist, leave/rejoin, recap.

### F. Flex League — must feel like DEUCE: Flex League
Reference (study first): https://deuceleague.com/#howitworks and
https://play.google.com/store/apps/details?id=com.deuceleague.app — DEUCE = join a league → placed
in a skill division → **arrange matches via in-app chat** → play anywhere → **submit score, both
confirm** → **DMR rating + division leaderboard update live**; best-6 results count; 8-week season;
head-to-head, streaks, badges, social feed; singles **and doubles**.

F1 QA-Flex-A..D join **KL Tennis Singles Flex League** (`/leagues`) → placed in a division →
   standings show them (live today: **0 Flex players** — you create the first).
F2 Singles: A proposes to B (Propose tab) → DM thread opens → B accepts → on court B shows the
   rotating code, A enters it with location on → **both verified** → A reports score → B confirms
   → rating + standings update. Then dispute path: report a wrong score → B disputes → status
   `disputed` visible → admin resolves.
F3 **Doubles**: all four join **Selangor Padel Doubles Flex League** → A opens Propose → picks
   **Your partner = C, Opponent = B, Opponent's partner = D** (Phase C new picker; "coming soon"
   anywhere = FAIL) → C and D get "You're in a doubles match" notifications → B accepts → scan →
   report → confirm → all four ratings move.
F4 Guards: proposing doubles with only one partner, or the same person twice → clear refusal.
   Repeat-opponent cap message. A player outside the season → refused.
F5 UX vs DEUCE: score each of — division placement, finding opponents, chat to arrange, score
   entry, confirmation, rating visibility, leaderboard, profile/H2H, feed, mobile feel. List every
   gap (e.g. no "find a partner" matchmaking — known gap).

### G. Team League
Research first (5 min): how Team Leagues work in comparable apps (Playtomic leagues, LeagueApps,
TeamSnap) — registration, rosters, fixtures, team sheets, standings, playoffs.
G1 Admin creates/opens a team league (one draft exists live) → season → registration open.
G2 Captain-1 and Captain-2 register teams (`/leagues/:id/register/:seasonId`), add players
   (`/leagues/:id/team/:teamId`), captain transfer.
G3 Fixtures generated → team sheet submitted by both captains → result entered → **standings count
   only sheet-confirmed fixtures** (unsigned draft result must NOT move the table).
G4 Season close → playoff tournament created (`/tournaments`). Staff actions: postpone/cancel.
G5 Non-captain cannot edit roster; other team's captain cannot submit your sheet.

### H. Attack pass (Security Officer persona)
IDOR: open another user's `/api/store/download/<their entitlement id>` → 404 (never 403/leak);
`?user_id=` tampering ignored; guest token from order X on order Y → refused; replay a used flex
code → refused; join a full/locked session via direct API call → refused; non-admin calls admin
server functions → refused; price tampering in cart payload → server recomputes; free claim of a
paid product → `FREE_CLAIM_NOT_FREE`; XSS in product title / chat / team name → escaped.
Record each with request + response status.

### I. Cross-cutting
375 / 768 / 1440 widths; light/dark if available; Arabic/Malay locale (no raw keys); keyboard-only
checkout; axe scan on `/store`, PDP, `/checkout`, `/library`, `/leagues/:id`; Web Vitals on `/store`
and PDP (LCP < 2.5 s on 4G throttling); console errors = 0 on every journey.

## 6. SQL you may run (read-only) for evidence
```sql
SELECT id,status,payment_mode,total_cents,created_at FROM public.orders ORDER BY created_at DESC LIMIT 10;
SELECT id,product_id,user_id IS NOT NULL owned,status,downloads_used FROM public.product_entitlements ORDER BY created_at DESC LIMIT 10;
SELECT allowed,reason,created_at FROM public.product_download_events ORDER BY created_at DESC LIMIT 10;
SELECT id,status,partner_a_id IS NOT NULL doubles,side_a_scanned_at,side_b_scanned_at FROM public.flex_matches ORDER BY created_at DESC LIMIT 10;
SELECT decision,geo_result,pair_distance_m,reasons FROM public.attendance_proofs ORDER BY created_at DESC LIMIT 10;
SELECT user_id,tier,status FROM public.memberships ORDER BY created_at DESC LIMIT 10;
```

## 7. Cleanup
Archive every `[QA]` product (admin UI), leave QA orders (sandbox) but list their ids, void QA
Flex matches if they pollute public standings, and list every QA account created.

## 8. Shopify five-star scorecard (score 1–5 each, with a screenshot)
Catalogue clarity · PDP imagery & copy · variant/stock truth · price & discount truth · cart ·
checkout steps & trust · payment UX · confirmation & email · digital delivery (instant, library) ·
order tracking · returns/shipping policy · mobile ergonomics (44 px, sticky bar) · speed ·
accessibility · admin product creation speed · admin order handling. **Five-star = every row ≥ 4.**

## 9. Report (write to `evidence/store-first/PHASE_D_REPORT_2026-10-0X.md`)
1. Verdict + build id tested.
2. Table: journey id · PASS/FAIL/BLOCKED · evidence (screenshot path, URL, SQL row id).
3. Defect ledger: id · severity (P0 money/security, P1 journey broken, P2 polish) · repro · suspected file.
4. Shopify scorecard (§8) and DEUCE gap list (F5).
5. User-screen walkthrough for the owner (one paragraph + screenshot per screen: Store, PDP,
   Cart, Checkout, Success, Library, Membership, Sessions, Session detail/check-in, Leagues,
   Flex Propose (singles + doubles), Flex match, Standings, Team League register/team/sheet, Admin
   orders, Admin users (free list), Admin products/digital upload).
6. **HitPay live GO / NO-GO** — GO only if: zero open P0/P1 in A–D, every paid sandbox journey
   (physical, digital, membership ×3) PASSED with DB proof, refunds revoke, no price tampering,
   no IDOR. Otherwise NO-GO with the blocking list.
