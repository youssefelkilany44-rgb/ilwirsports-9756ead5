# PHASE D — LIVE ACCEPTANCE, HARDENING & PUBLISH REPORT — ILWIR SPORTS
# (Self-contained. Paste into ANY agent. Assume it has zero prior context.)

## 0. WHO YOU ARE, WHAT THIS IS
You are the Phase D release lead for **ILWIR SPORTS** (https://ilwirsports.app), a Muslim-values
sports community app: users join/host **sessions** (the core product), clubs, **Flex League**
(1v1/2v2 ladder with QR-verified matches), **Team League** (paid team registration), tournaments,
a **Store** (Obsidian jersey with name/number printing + digital boosts), paid **memberships**
(Free / ILWIR+ / Pro / Elite), HitPay payments (SANDBOX), chats, Deen (prayer), rewards/XP.
Owner: Yusuf. He is exhausted from repeating himself. **Do not ask him things already decided
below. Do not restart planning. Do not claim anything you did not prove.**

Stack: TanStack Start + React + Tailwind, Supabase (Postgres 17, RLS) via **Lovable Cloud**,
Cloudflare, Capacitor. Repo: `youssefelkilany44-rgb/ilwirsports-9756ead5` (private).
Lovable project id: `30f83fcd-12f5-4c50-9ee3-df47d5332543` (Lovable syncs GitHub `main`).
Local worktree with node_modules: `D:\app\ilwirsports2\_codex_work\phase-c-0929`
(branch `review/phase-c-0929`). Read `AGENTS.md` there first — its rules are binding.

## 1. STATE AT HANDOFF (verify each; never trust)
- GitHub `main` = `ebc6193f4` or later (code = `fe4cbb0ca`: PR15 + Phase C repairs + owner
  decisions; later commits docs only). `repair/runtime-0924` = same.
- **All 17 database migrations are APPLIED to the live DB** (2026-09-30 10:08–10:18 UTC),
  recorded in `supabase_migrations.schema_migrations` with `created_by='phase-c-workbuddy-2026-09-30'`,
  versions 20260925120000 … 20260930102000. Evidence: `evidence/store-first/SQL_APPLY_2026-09-30.md`.
  Verified live: join_session lifecycle guard, captain-transfer rule, Flex one-scan rule,
  personalized-only restock, 11 new functions, 2 outbox tables with RLS, anon cannot scan,
  quoted order items still immutable, row counts unchanged (orders 66, items 53, sessions 37).
- Owner **Publishes in Lovable manually**. Until the live site serves `fe4cbb0ca`+, the DB is
  ahead of the deployed code (old Flex QR scan is expected to fail; the rest is compatible).
- HitPay = **SANDBOX**. Never switch to live, never touch keys. Real money = separate owner approval.
- Phase C report: `evidence/store-first/PHASE_C_REVIEW_2026-09-30.md`.
  Findings with file:line: `D:\app\ilwirsports2\_codex_work\phase-c-review-0929\findings-*.md`.
  Owner requirement extraction (draft): `...\phase-c-review-0929\OWNER_REQUIREMENTS_LEDGER.md`.
  Rollback notes: `...\phase-c-review-0929\ROLLBACK_pre-train_2026-09-30.md`.

## 2. OWNER DECISIONS ALREADY MADE (do not re-ask, do not "fix")
- Team League captain transfer: ALLOWED (server path; new captain must be on the roster).
- Flex League: ONE scan by the OPPOSING side of the issuer's QR proves attendance for BOTH
  sides. The issuer cannot scan its own QR.
- Refunds: **admin AND store_manager** may refund.
- Store personalization (Obsidian): 3 packages — Standard, Number only, Name + number. Printing
  included, no surcharge. Name: A–Z, space, hyphen, apostrophe, max 12 (reject, never silently
  cut). Number: 1–2 digits 0–99, keep "07"/"00". Printing name ≠ shipping name. Personalization
  immutable after order. Different names on the same SKU = separate lines sharing stock.
  Qty>1 = identical prints. Printed items never restock; only inspected unprinted blanks restock.
- Guest checkout is KEPT (guests buy, get receipt + order link; no access to private sports data).
- Catalogue truth: Obsidian jersey + 3 digital boosts. Never invent products, prices, stock,
  reviews, users, sessions, attendance, venues, mosque claims, results or analytics.
- Brand: ILWIR SPORTS, luxury obsidian/gold/emerald, premium, "no AI slop"; parity with apps
  people already use (Shopify-grade store/admin, WhatsApp-grade chats). Worship features free/private.
- Never message/invoke the Lovable agent (costs credits) unless Yusuf authorizes that exact action.

## 3. STEP 0 — GATES (stop and report if any fails)
1. `GET https://ilwirsports.app/version.json?t=<epoch>` → `build` must equal the published main
   SHA. If `build:"unknown"`, prove identity by Phase-C-only UI: the PDP shows
   "Choose a printing option" before a package is chosen, and a 13-letter name shows an inline
   "12 characters max" error. If the old build is live → STOP: "owner must Publish".
2. Schema: read-only SELECT (Lovable MCP `query_database`) that all 17 versions exist.
3. Payment env: the HitPay checkout host is the sandbox host.
4. Service worker: use a fresh incognito context so stale assets are not tested.

## 4. HOW TO TEST (tools + rules)
- Load skills first (Skill tool): `browser-qa`, `playwright-cli` (or `browser-use`),
  `accessibility`, `ui-ux-pro-max`, `engineering-payments-billing-engineer`, `security-review`,
  `postgres-patterns`. Use the repo's own Playwright (`e2e/`, `scripts/qa/*.mjs`,
  `@axe-core/playwright`).
- Viewports: **320, 375 (first-class), 430, 768, 1440**. Dark/light if present, RTL, 200% text,
  reduced motion, keyboard-only.
- Evidence per case: screenshot + DOM/hit-test (CTA visible and clickable, not covered by the
  bottom nav or sticky bars, last row not clipped) + console errors + failed network + DB readback.
- Accounts: owned QA accounts only (`docs/e2e-test-accounts.md`). Create per-tier QA users if
  missing (`qa+<tier>@…`). Never touch real customers' orders.
- Notifications, record separately: enqueued → provider accepted → inbox received → device
  displayed → click lands on correct screen. No physical device ⇒ BLOCKED, not PASS.
- Mutating journeys only in SANDBOX with QA accounts; tag or clean up QA data.

## 5. TEST MATRIX

### A. STORE + HITPAY (S01–S32; checklist at
`specs/014-final-public-release-closure/evidence/store-release-execution-checklist.md`)
For EACH buyer type — **guest, Free, ILWIR+, Pro, Elite** (and admin once):
1. Storefront → Obsidian jersey PDP: gallery swipe + zoom, sizes, truthful stock.
2. Packages Standard / Number only / Name+number. "YUSUF" + "07", "00"; a 13-letter name is
   rejected with a message; O’NEIL (iPhone curly apostrophe) accepted; digits/emoji in name rejected.
3. Kit preview + "YOUR KIT" summary correct; qty 2 shows the identical-prints notice.
4. Two different names in the same size → two lines, shared stock correct.
5. Cart → checkout: shipping, discount code, **member tier discount applied server-side**;
   displayed total == HitPay amount == DB `orders.total_cents`.
6. HitPay sandbox: success → paid order; declined card → order stays pending, retry works;
   abandon → reservation expires → payment link expired; late pay → admin alert.
7. Customer: receipt email in inbox, order page status, guest order-link email works.
8. Admin **and store_manager**: order visible, **View opens detail**, personalization exact,
   packing slip, CSV/XLSX export, fulfil → customer status updates, admin email + push.
9. Refund: full refund of plain item restocks; printed item does not; partial refund cap;
   store_manager can refund; a normal user cannot. Ledger + stock readback.
10. Digital boosts: XP boost activates ONLY after confirmed payment; additive to XP.
11. Sandbox orders do NOT count in admin sales stats.
12. Every admin store tab (products, collections, offers, bundles, analytics, settings, preview):
    each control does what its label says; no fake data; empty/loading/error states.

### B. MEMBERSHIPS (every type)
Guest (logged out), Free, ILWIR+, Pro, Elite:
1. What each sees on /memberships, /membership, /membership.overview, /membership.billing,
   gated features, discounts; guests get correct sign-up prompts; no broken gates.
2. Buy each paid tier monthly + yearly (sandbox) → entitlement active, correct period_end, perks
   visible, receipt; the "active" push only when actually applied.
3. **Re-buy regression (MEM-01):** admin "Reset to Free" (or cancel/expire) → buy the SAME tier
   again → active. Switch Pro → Elite → Pro.
4. Cancel at period end → perks kept until period_end, then dropped.
5. Refund a membership charge in the HitPay sandbox dashboard → tier revoked, subscription cancelled.
6. Renewal: capture one real sandbox renewal webhook payload; confirm the period extends
   (MEM-02 fix is heuristic — save the payload in evidence).
7. /admin/memberships accurate; a user cannot self-grant a tier (direct PostgREST PATCH denied).

### C. TEAM LEAGUE — full user journey
Organizer: create league (/leagues/new) → season (fee, capacity, currency) → publish → console.
Captain as Free/Pro/Elite: /leagues/$id → register team (/leagues/$leagueId/register/$seasonId):
roster min/max enforced, fee breakdown shows **league %** (Pro 10 / Elite 25),
**displayed == charged** → HitPay sandbox → team confirmed → entitlement row.
Free league → organizer approval. Capacity full → "season full". Captain transfer to a rostered
player works; to a non-rostered user fails. Paid-team withdrawal requires refund/support.
Fixtures, squad lock, results, standings visible to players/spectators; every organizer console
control acts. Non-members cannot mutate. 375px on every screen.

### D. FLEX LEAGUE — full user journey
Join a season as Free/Pro/Elite: the entry fee shows the discount and **HitPay charges the
discounted amount** (MEM-04). Division placement → propose match → opponent accepts → session
link → side B shows QR (/flexmatch/$leagueId/$matchId) → **side A scans in person** → both sides
attended; side B scanning its own QR is refused; expired QR refused; replay harmless → report
result → opponent confirms / disputes → organizer resolves (/admin/flex-disputes) →
ELO/standings/XP update exactly once. No remote "verify on this device" link.
Leaderboards correct. Two real phones for the scan step (else BLOCKED).

### E. SESSIONS — the core (must NEVER break)
Journeys: create (/sessions/new, pin), edit (host settings), discover (home, map, /sessions, sport
pages), join / waitlist / leave / rejoin, private (invite, access request), club-only,
gender-restricted, capacity full → waitlist promotion, joins locked, cancelled/ended session
refuses join ("Session is closed or has ended"), QR check-in (/sessions/$id/qr, scan, checkin —
a host alone never validates attendance), chat + DMs + unread badges, host payment QR visible
only to host/participants (never anonymous), recap, XP awarded once.
**Hardening deliverable (write code, not just tests):**
1. One **session-core contract suite**: `src/test/session-core-contract.test.ts` plus a PGlite
   SQL harness `scripts/verify-session-core-contract.cjs` pinning create/edit/join/leave/
   waitlist/cancel/check-in/QR validation/chat access, RLS on `sessions` and
   `session_participants` (host vs participant vs stranger vs anon), the join_session guard,
   capacity math, and that public session projections never expose payment_qr_url/phone/PII.
2. Make it a **required CI gate** (`.github/workflows/`) and add to AGENTS.md: "Any change
   touching sessions, session_participants, join_session, check-in or QR must keep
   session-core-contract green." Future features then cannot silently break sessions.
3. Live smoke `e2e/session-core-live.spec.ts` runnable against production with QA accounts
   (read-mostly; mutations only on QA-owned sessions, cleaned up).

### F. EVERYTHING ELSE (finite sweep)
Clubs (create, join request, paid club fee via HitPay, member cannot edit a pending fee row),
tournaments, chats (WhatsApp parity, correct unread bubbles), Deen (private, free), profile,
rewards/XP, settings (every row acts; back arrow logical), notifications bell, support chat
(customer → admin unread/email/push → admin reply → correct thread), AdSense readiness (ads.txt,
policy pages, no "allow ads" prompt; approval is Google's — report only), sitemaps 200. Every
bottom tab and every admin tab: acts, no dead button, no fake data.

## 6. DEFECT LOOP
Reproduce on live → minimal fix + focused test in the worktree (no refactors, no scope creep) →
`node node_modules/typescript/bin/tsc --noEmit -p .` + focused
`node node_modules/vitest/vitest.mjs run <files>` + relevant PGlite harness → commit →
fast-forward push to `main` (never force) → verify Lovable `latest_commit_sha` with read-only
`get_project` → ask the owner to Publish → retest the case + impacted journeys.
DB change = new forward-only migration; apply only with owner approval; record sha256.
Sandbox quirks: `npx` may be blocked — call binaries via `node node_modules/...`; the production
build takes ~15 min (run in background); builds rewrite `public/version.json` — restore it and
never commit `build:"unknown"`. Lovable `query_database` returns 499 on long calls and Lovable's
own schema-dump sessions hold locks — wait until idle; never parallelize ordered migrations.

## 7. KNOWN OPEN (report status; do not silently change)
MEM-06 (no renewal grace), MEM-08 (seeded unpaid admin 2× XP boost), MEM-09 legacy cancel fn,
admin-push outbox (currently one retry), staff reply → customer email, CI workflows failing with
zero steps (check GitHub Actions billing/limits), 9 pre-existing unit test failures (identical on
dad5c6a28), STD-03/04/05/06/07/10 (findings-standards.md).

## 8. FINAL DELIVERABLE — "TEST & PUBLISH REPORT"
Write and push `evidence/store-first/PHASE_D_REPORT_<date>.md`:
- Published SHA + version.json proof; DB migration list; payment mode.
- Tables of **passed / run / required / blocked** for Store S01–S32, Memberships (per tier),
  Team League, Flex League, Sessions core, other surfaces. Never count blocked/unrun as passed.
- Every defect: severity, repro, fix commit, retest result.
- UI/UX findings per screen at 375px with screenshots.
- Sessions hardening: files added + CI gate proof.
- REAL_SALES_READY: YES/NO with exact remaining steps (HitPay LIVE needs owner approval).
- Format: DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE
  (skill | how invoked | what it changed) / self-score.

## 9. AFTER THE REPORT — OWNER REQUIREMENTS LEDGER (next Phase A input)
Using the report + the draft `OWNER_REQUIREMENTS_LEDGER.md` + the owner's transcripts
(`C:\Users\joo\Downloads\ILWIR SPORTS - *.md`, `C:\Users\joo\Documents\webapp-lovable-transcript-019f4238.md`),
rebuild the ledger from the beginning: every requirement with status DONE (evidence link) /
PARTIAL / NOT DONE / BLOCKED, grouped Store, Payments, Memberships, Team League, Flex League,
Sessions, Clubs, Chats, Deen, Admin, UI/UX, Notifications, SEO/AdSense, Process rules.
That ledger is the next Phase A backlog. Then STOP.
