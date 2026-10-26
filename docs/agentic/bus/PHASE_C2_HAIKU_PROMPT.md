# PHASE C.2 — ILWIR SPORTS final store / HitPay settings / links / MCP / authorship (one Haiku 5.5 worker, effort max)

You are the ONLY worker for this phase. Do NOT spawn sub-agents. Work alone, top to bottom, commit as you go.
Worktree (run everything from here): `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/phase-c-release`, branch `release/022`.
Owner: Yusuf. App: ILWIR SPORTS (TanStack Start + React + Supabase + Cloudflare Workers, built/published by Lovable).
Live: https://ilwirsports.app (currently build 465bb9d44; main = ed69fed18 not yet published).

## 0. Read first (cheap, targeted)
- `AGENTS.md` (repo root of this worktree) — MERGE/PUSH/PUBLISH LAW, SECRETS LAW, ARTICLES LAW, DRIZZLE MIRROR LAW.
- `specs/022-launch-exit-control-and-growth/PHASE_STATE.md` — Current block only.
- `docs/hitpay-latest.md`, `docs/HITPAY_GO_LIVE.md`, skill `.claude/skills/hitpay/SKILL.md`.
- Skills you SHOULD load with the Skill tool when you reach that task (proof of invocation is mandatory in your report):
  `phase-c-release:hitpay` (HitPay), `ilwir-product-media-standard` + `phase-c-release:ilwir-admin-orders` (store),
  `mcp-server-patterns` or `agent-mcp-builder` (MCP), `seo` / `marketing-aeo-foundations` (authorship + AdSense pages),
  `humanizer` (any visible copy you write), `security-review` (HitPay key storage), `tdd` (test-first).

## Hard rules (break one = the phase fails)
- Tooling: node `C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`. One vitest FILE per invocation:
  `NO_COLOR=1 TEMP=/d/tmp-claude TMP=/d/tmp-claude "<node>" node_modules/vitest/vitest.mjs run src/test/<file>`.
  Type check: `"<node>" --max-old-space-size=6144 node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`.
  NEVER run `vite build` / `npm run build` (owner rule: no local builds). No npm/bun install.
- Git: PortableGit at `/d/workbuddy/WorkBuddyAI/resources/vendor/PortableGit/cmd` (prepend to PATH). Commit with
  `git -c user.name="Autopilot Bot" commit -F <msgfile>`, EXPLICIT paths only, message ends with
  `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`. Do NOT push. Do NOT stash/reset/checkout others' work.
- No SQL against any live DB, no network calls to production APIs, never message the Lovable agent.
- Secrets: never print, commit or log a key, token or password. Never read `D:\yusuf\mh islam\test accounts.txt`,
  `D:\qa-auth\*`, `C:\Users\joo\.secrets_vault\*`. Test fixtures build fake keys by concatenation (`["sk","test","x"].join("_")`).
- HitPay stays SANDBOX. You may build the admin toggle, but nothing you ship may switch live on by itself.
- Migrations: forward-only NEW files `supabase/migrations/20261024HHMMSS_<name>.sql`, idempotent, `SET lock_timeout = '8s'`,
  no TRUNCATE, no explicit BEGIN/COMMIT. Never edit a file dated <= 20261022099300 (those are applied or being applied live).
  Every new SECURITY DEFINER function reachable by anon/authenticated needs a reviewed entry in
  `src/test/privilege-exposure-baseline.json` with its reason. Prove each migration with a PGlite test.
- Route files: `createFileRoute("/literal/path")` ONLY — a variable or `as any` route id broke Lovable's build on 2026-10-24.
- Never invent facts, prices, reviews, attendance, legal claims or credentials. Copy that adds a new legal claim gets a
  `{/* OWNER REVIEW: ... */}` code comment (not visible text).
- TDD: failing test first, then the fix, then a negative control (revert locally, see it fail, restore). Never delete or
  weaken an existing assertion; if a stale pin must move, keep the behaviour check and explain it in the commit.
- 375px mobile, 44px touch targets, RTL (ar/ur), all 7 locales (en, ms, ar, id, tr, ur, fr) for any new key in `src/lib/i18n.tsx`.

## Tasks (do in this order; one commit per task; record each in `specs/022-launch-exit-control-and-growth/tasks.md`
## under a new heading "## Phase C.2 (2026-10-24)" as `- [x] C2-NN ...` with files + test names)

### C2-01 Build safety guard (do first)
Add `src/test/022-c2-route-literal-ids.test.ts`: every `src/routes/**/*.tsx|ts` calling `createFileRoute(` passes a string
literal as the first argument, and no route id uses `as any`. Must pass on current HEAD (the bot fixed 10 files in f6eb9a58b).

### C2-02 Orders page: tracking only for physical items, truthful timeline (owner screenshot)
Live symptom: a DIGITAL order ("[QA] Free Dua Card (PDF)", status Ready to download) shows a courier card
"QA COURIER (SANDBOX) · QAD3TRACK0001" with a TRACK button to tracking.example.com, and its timeline lists Packed/Shipped/
Delivered/Refund requested/Packed/Shipped with the tracking number.
Fix in the orders UI (`src/routes/orders.tsx` and the order card/timeline components it renders; find with grep):
- The courier/tracking card renders ONLY when the order contains at least one PHYSICAL line AND a tracking number exists.
  The TRACK button renders only when a tracking URL exists and is a valid `https:` URL (never `http:`, `javascript:`, empty,
  `#`, localhost, 0.0.0.0, example.com/test hosts in production builds). A missing URL shows the number with a copy button.
- Digital-only orders show the download stepper (Placed → Paid → Ready to download) and no shipping steps/tracking numbers
  in the timeline. Mixed orders show both, each line in its own section.
- The admin side (`/admin/store/orders`, tools `store_update_order_status`): refuse setting a carrier/tracking on a digital-only
  order (clear error), and validate tracking URL https. Add server + MCP tests.
- Find and report any QA data rows that would still show this (do NOT mutate data; list them for the owner).

### C2-03 /library and every download
Owner screenshot: Lovable preview of `/library` shows "This page has been blocked by Microsoft Edge". Find the cause (a
top-level navigation to a blob:/data:/file: URL, a cross-origin iframe, an auto-download on load, or a redirect to a signed
storage URL). Fix so `/library` renders a normal page and downloads start only on a user tap via a same-origin server route
or an `<a download>` to a short-lived signed URL opened in the same tab — never an iframe, never auto-navigation. Error,
empty, loading and expired-link states must be human-readable with a retry. Test it.

### C2-04 External links audit — professional standard, zero dead links
Inventory every outbound link the app renders: WhatsApp (`wa.me`/`api.whatsapp.com`), maps (Google/Apple/Waze), share
links (WhatsApp, X, Facebook, Telegram, copy-link, Web Share API), Instagram/TikTok/social profiles, tracking links,
downloads (photos, PDFs, receipts, QR images), mailto/tel. Write `src/test/022-c2-external-links.test.ts` that scans source
and fails on: empty/`#`/`javascript:`/`http:` (non-https) hrefs, localhost/0.0.0.0/127.0.0.1/example.com in shipped code,
`target="_blank"` without `rel` containing `noopener`, share URLs built without `encodeURIComponent`, map links without
coordinates OR an encoded address, `tel:`/`wa.me` numbers not normalised to E.164 digits. Fix every offender. Rules:
- Native Web Share API when available, fallback to copy-link with a toast; never a dead button.
- "Download photo" saves the actual image file (correct filename + extension), works on iOS Safari/Android Chrome
  (blob + `<a download>`, fallback open-in-new-tab with instructions), and shows a toast on failure.
- Maps: `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>` (or encoded name+address). Waze/Apple optional.
- Note: `src/test/whatsapp-no-inapp-rendering-regression.test.ts` already fails on origin/main because
  `src/lib/mcp/index.ts` mentions `wa.me`. Resolve it truthfully (the MCP instruction text may describe wa.me links for
  admins; if the rule is "no in-app rendering", adjust only what is rendered, and explain).

### C2-05 HitPay admin payment settings (owner request) — secure toggle + key entry
Goal: the owner switches HitPay sandbox ↔ live and enters keys from `/admin/payments` (or `/admin/store/settings`)
instead of asking an agent. Load `phase-c-release:hitpay` + `security-review` first; read how `src/lib/hitpay-mode.ts`,
`src/lib/entry-checkout.server.ts`, webhook handlers and `docs/hitpay-latest.md` resolve mode/key/salt today (env vars).
Design (implement exactly; deviations need a reason in the commit):
- Storage: secrets go to Supabase Vault (`vault.create_secret` / `vault.update_secret`) through SECURITY DEFINER functions
  callable by service_role ONLY, invoked from an admin-guarded server function (admin/super_admin; reuse the existing staff
  guard). Keys are WRITE-ONLY: the UI never receives a stored key back — it shows "set ✓ · ends in ••••1234 · updated <date>
  by <admin>". No key in any table column, log, error message, analytics event, MCP output or client bundle.
- Separate slots: sandbox API key, sandbox salt, live API key, live salt. Mode row (`sandbox`|`live`) in a small settings
  table with RLS (admin read, service_role write) + audit row in `admin_audit_log` for every change (never the key value).
- Resolution order in server code: settings mode + vault secret → fall back to the current env vars (so nothing breaks
  before the owner enters keys). One resolver function used by every HitPay call site; tests prove each call site uses it.
- Switching to LIVE requires: both live key and live salt present, a server-side HitPay connectivity check against the live
  API with that key returning OK (mock it in tests; never call HitPay from tests), the admin typing `GO LIVE` to confirm, and a
  second admin action within 10 minutes is NOT required (owner is solo) — but the UI must show a red LIVE banner sitewide for
  admins and log the switch. Switching back to sandbox is one tap.
- Webhooks: show the exact webhook URL to paste in the HitPay dashboard (`https://ilwirsports.app/api/public/webhooks/hitpay`)
  with copy button, and the last 5 webhook deliveries (status only, no payload secrets).
- Tests: key never returned by any server function (assert response shape), non-admin refused, audit written, resolver
  precedence, live switch refused without key/salt/check/confirmation, env fallback.
- Owner decision already made: HitPay webhooks are set in the SANDBOX dashboard; live is not set yet. So re-pin
  `src/test/hitpay-live-preflight.test.ts` LIVE-3 to the current truth: payment requests do NOT send the deprecated
  `webhook` param, and the docs name the dashboard endpoint. Keep every other LIVE assertion.

### C2-06 Store final pass — every scenario, no customer-visible error
Owner: "this is the last thing for the store". Walk the code paths (read + tests; no live mutations) for: browse → PDP
(physical / digital / power-up / bundle-package / free claim) → add to bag → bag → checkout (guest, free member, plus, pro,
elite discounts; promo code; shipping region) → HitPay sandbox return + webhook → order states → download / tracking →
refund request → admin refund (ceiling) → cancellation + stock release → product unpublish/archive/delete (articles + feeds).
For each, confirm empty/loading/error/success states exist and no raw error text reaches the user. Fix what is missing with
tests. Write the scenario list + result to `specs/022-launch-exit-control-and-growth/evidence/phase-c2/store-scenarios.md`
(class: SOURCE_READY / LOCAL_TESTED — never claim live). Also add the owner-pending policy decision as implemented:
`auditProductMutation` audit failures must be SURFACED (return `audit_failed: true` + trace id to the caller and the MCP
response, never silent), not block the mutation. Re-pin `src/test/mcp-boundary-audit.test.ts` S-M04 to where the audit
lives now (`publishProduct` in `src/lib/store/product-authority.server.ts` writes `store.product_publish`), keeping a
behaviour test that the publish path writes exactly one audit row.

### C2-07 MCP full store control
Owner: "full control for all products from the MCP: add photos, edit any product, add any type of product". Inventory the
store MCP tools in `src/lib/mcp/tools/store-*` and `src/lib/mcp/index.ts` against: create product of EVERY kind the store
supports (physical, digital download, power-up/boost, bundle/package, free claim, gift-with-purchase — read the product
`kind` enum/schema), edit any field incl. variants/stock/price/SEO, add/replace/reorder/remove photos (from URL and from an
upload), attach digital files, publish/unpublish/archive/delete with preview→confirm, orders + refunds, promo codes,
marketing. Fill real gaps only, using the existing authority (`product-authority.server.ts`) and the bound confirm token
(`_confirm-token.ts`). Every new tool: staff guard, preview → confirm_token, audit, registered in `src/lib/mcp/index.ts`,
row in `specs/005-mcp-staff-operations/capability-matrix.md`, registry counts updated (`all-mcp-tools-registered`,
`mcp-boundary-audit` S-M01, `s019-article-tools`, `mcp-tool-error-contract-d9`), tests incl. replay + other-actor refusal.
Update the server-instructions string in `src/lib/mcp/index.ts` STORE section so an assistant knows the full flow.

### C2-08 Authorship, E-E-A-T and AdSense trust pages
Owner: "My name is Yusuf Hatim, mechatronics engineer; CV at `D:\yusuf\cv\Yusuf_Hatem_CV_MIDA_Updated.pdf`".
- Read the CV with the Read tool. Use ONLY: full name (note: owner typed "Hatim", the CV file says "Hatem" — use the CV
  spelling if the CV shows it, and record the discrepancy for the owner), professional title, a 2–4 sentence professional
  summary, education/field, and public professional links if the CV lists them. NEVER publish phone, address, ID numbers,
  date of birth, personal email or anything private.
- Author profile: the existing `src/routes/authors.$slug.tsx` system — add/complete the owner's author record (where authors
  are defined; find with grep), `Person` JSON-LD (name, jobTitle, description, url, sameAs only for real public links),
  headshot placeholder (no invented photo), link from every article byline and from `/about`.
- Trust pages check against the AdSense set: `/privacy` (cookies + Google advertising cookies clause: Google and partners
  use cookies to serve ads based on prior visits; link to https://adssettings.google.com and https://www.aboutads.info;
  mark new legal text with OWNER REVIEW comments), `/about` (mission, who runs it — the author), `/contact` (working
  channel: existing contact form or mailto/WhatsApp that actually works; response time), `/disclaimer`, `/editorial-policy`,
  `/cookies`, `/terms`, `/faq`. All indexable, canonical via `brandedUrl`, in sitemap, linked in footer AND the mobile drawer.
  Existing tests: `022-ad-trust-pages.test.tsx` — keep green.
- Humanizer pass on any visible copy you write. No fabricated credentials.

### C2-09 Migration probe for the 122 older untracked SQL files
Owner: "make sure no SQL file on the whole app is unapplied". The live DB tracks Lovable-applied migrations under different
version numbers, so filename matching is unreliable. Write `scripts/migration-probe.mjs` that reads every file in
`supabase/migrations/` dated 20260801–20261011 (list: `D:/tmp-claude/untracked-recent.txt`, first 122 lines) and, per file,
extracts its durable objects (CREATE TABLE / ADD COLUMN / CREATE [OR REPLACE] FUNCTION name(arg types) / CREATE POLICY name
ON table / CREATE INDEX name / CREATE TRIGGER name / cron.schedule job names / CREATE TYPE / ADD VALUE enum labels) and
emits ONE read-only SQL file `scripts/out/migration-probe.sql` (SELECT only, no DDL) returning
`(file, object_kind, object_name, present boolean)` rows via to_regclass / to_regprocedure / pg_policies / pg_indexes /
pg_trigger / cron.job / pg_enum / information_schema.columns. Keep it under ~60 KB (chunk into probe-1.sql, probe-2.sql if
needed). Add a unit test for the extractor on 3 real files. Do NOT run it (the coordinator runs it on the live DB).

### C2-10 Phase D addendum
Append to `specs/022-launch-exit-control-and-growth/PHASE_STATE.md` (History) and create
`specs/022-launch-exit-control-and-growth/PHASE_D_ADDENDUM.md` listing the NEW live checks Phase D must run in addition to
its existing lanes: conduct-hash parity live (DB hash == app hash), Realtime on `session_participants` after 095000
(roster live update), review submit (member/guest/verified) + recap JSON-LD + private-session refusal, MCP confirm tokens
live (ledger table, replay refused), orders page digital vs physical tracking, /library downloads, every external link
type on a real phone (iOS Safari + Android Chrome), HitPay settings page (sandbox keys entered, mode toggle, webhook list),
store scenario list from C2-06, author page + Person JSON-LD in Rich Results Test, AdSense trust pages reachable from
footer + drawer. Each with: route, account role (no passwords — storageState only), steps, expected, evidence class.

## Final gate (run yourself, paste real numbers)
1. tsc → 0 errors. 2. Every test file you added or touched + these: `022-ad-trust-pages`, `phase-c-hotfix-1004`,
`all-mcp-tools-registered`, `mcp-boundary-audit`, `mcp-capability-matrix`, `privilege-least-privilege-invariant`,
`i18n-no-missing-keys`, `notify-events-registered`, `hitpay-live-preflight`, `015-security-negatives`, `022-sm-store-mcp-matrix`,
`whatsapp-no-inapp-rendering-regression`. 3. `"<node>" scripts/review-diff.cjs` → 0 blocking.
4. `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_CONFIG_PARAMETERS="'credential.helper'='' 'credential.helper'='manager'" "<node>" scripts/pre-push-main-guard.cjs` → must print OK (do not push).
5. `git status --porcelain -- src supabase specs scripts docs` → empty (everything committed).

## Report format (terse, real numbers only)
`DID / EVIDENCE (commands + pass counts) / FAILED / BLOCKED / NOT DONE (mandatory) / OWNER QUESTIONS / NEW MIGRATIONS (file list, what each does) / SKILLS TABLE (skill | invoked how | what it changed) / self-score /10`.
Unprovable claims start with `UNVERIFIED —`. A push is not a deploy; you do not push.
