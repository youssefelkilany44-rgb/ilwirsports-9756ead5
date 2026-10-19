# PHASE D — Live verification of everything (v6 final handoff, 2026-10-20)

> Paste this whole file to the Phase D lead agent. It replaces v1–v5.
> v6 adds: Laya in Phase D (§1c), the tools already on this PC (§1d) and persona walkthroughs (§2b).
> v5 added: the live test-account registry (no passwords), saved sign-in states so agents never type passwords, and the membership-truth findings (§4 rows 7a and 7b).
> v4 added:
> - §0a: the work already in flight in 5 worktrees, with the defects already found (finish this first);
> - §4: one list of everything still to implement or fix.
> v3 added: live testing with the owner's test accounts (§1), the auth lane D13, free downloads in D2, and the
> token toolkit (§1b).

## Kickoff card for the receiving agent (read this first)

| What | Where |
|---|---|
| Live app under test | `https://ilwirsports.app` (production; HitPay **SANDBOX**) |
| Repo | `youssefelkilany44-rgb/ilwirsports-9756ead5`; canonical checkout `D:\app\ilwirsports2\_codex_work\phase-c-0929` (branch `fix/017-launch-blockers`, tracks `origin/main`) |
| This plan | `specs/021-trust-admin-mcp-closure/evidence/PHASE_D_PROMPT.md` (on `origin/main`) |
| Phase C evidence | same folder: `phase-c-review.md`, `live-status-2026-10-19.md`, `live-status-2026-10-20.md` |
| Lane evidence output | `specs/021-trust-admin-mcp-closure/evidence/phase-d/<lane>.md` |
| Test accounts | `D:\yusuf\mh islam\test accounts.txt`, **owner use only** (see §1: agents never open it) |
| Lovable project | `30f83fcd-12f5-4c50-9ee3-df47d5332543`. **Never message, prompt or invoke the Lovable agent.** `query_database` is SELECT-only for testing. |
| Admin data | ilwirsports MCP (the owner is admin): read tools only unless the owner OKs a specific write |
| Brain | `brain_search` MCP before asking anything about ILWIR's past (§1b) |

**git on this PC:**
- Use PortableGit at `D:\workbuddy\WorkBuddyAI\resources\vendor\PortableGit\cmd`.
- Set `GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never` and `GIT_CONFIG_PARAMETERS="'credential.helper'='' 'credential.helper'='manager'"`.

**Node and tests:**
- Never `npm install` (C: is nearly full). In a new worktree, link node_modules with
  `cmd /c mklink /J node_modules D:\app\ilwirsports2\_codex_work\phase-c-0929\node_modules`.
- Set TEMP/TMP to `D:\tmp-claude`.
- Tests: `node node_modules/vitest/vitest.mjs run <files>`.
- Types: `node node_modules/typescript/bin/tsc --noEmit -p .`.

**Push law:**
- Before pushing main, run `git fetch origin main` and merge `--ff-only`, keeping the Lovable bot's commits and migration files.
- Re-check the A-B-A guard in `src/integrations/supabase/previewAuthStorage.ts` (the bot removed it 5×).
- `node scripts/pre-push-main-guard.cjs` must print OK, then push. Never force-push.
- A push is not a deploy; only the owner's Publish reaches the live domain.

**Live DDL law:**
- Forward-only migrations.
- Dry run first, in a block that ends with `raise exception '..._DRYRUN_OK'`.
- `set lock_timeout = '8s'`, no explicit BEGIN, and no idle-in-transaction afterwards.
- Add a tracking row in `supabase_migrations.schema_migrations`.
- Never TRUNCATE in cron/refresh functions.
- No service-role writes of payer data.

## 0a. Work already in flight: finish these first (found 2026-10-20, all UNCOMMITTED)

Five lane sessions started on 2026-10-20 and stopped mid-way. Their work sits **uncommitted** in these worktrees under
`D:\app\ilwirsports2\_codex_work\workspace-move-recovery\.claude\worktrees\`, each on a branch cut from `ed9eb79ec`.

For each worktree:
1. Review the diff and run its tests plus tsc.
2. Commit with explicit paths.
3. Merge into `fix/017-launch-blockers` and push main through the guard.

**Nothing below is proven yet: SOURCE_READY at best.**

| Worktree (branch) | What is there | Defect it fixes / finding | To do |
|---|---|---|---|
| `phase-d-d0-scatter-d3d96b` (`phase-d/d0-scatter`) | 21 new test files: the 12 `021-ver-*` suites ported from `wt-ver-021` (clubs affiliation/chat/honours/verification; sessions host-actions/join/lock/MCP-join/QR-privacy/share-identity/waitlist) + `admin-guide-clauses`, `admin-pcc-url-state`, `admin-resolver-contextual`, … | Locks session/club behaviour with regression tests | Run each. Keep the ones that pass. For each failing suite, decide whether the test or main is wrong, and write it up. The rest of the D0 table (§3 D0) is still to do. |
| `phase-d-d2d3-store-3824e9` (`phase-d/d2-d3-store`) | `admin-get-channel-feed-status.ts`, `admin-diagnose-product.ts`, `feed-preview-diff.ts` + 3 new tests; webhook + sweeper tests extended; **G5 baseline** `evidence/phase-d/errors-baseline.json` + `errors-baseline-grouped.md` | **Real defects:** (1) the MCP feed-status tool handed merchants `/api/public/feeds/*.xml/csv`, which returns **404** (the real path is `/api/public/store-feed/*`); (2) diagnose and feed-diff compared `itemGroupId` (`<uuid>:<packageCode>`) to the bare product id, so packaged products showed "not in feed"; (3) pre-order products were flagged "Out of stock" | Commit, run the tests. Then do the rest of D2/D2a/D2b/D2c/D3. |
| `phase-d-d5d7-sessions-8dd603` (`phase-d/d1-d5-d6-d7`) | `admin-season-close-readiness.ts` + `021-d5-session-state-machine.pglite.test.ts`, `021-d6-season-readiness-flex.test.ts`, fixture `join_session.live-2026-10-20.sql` | **Real defect:** season-close readiness never read `flex_matches`, so a **flex season reported READY with 0 fixtures** (disputed and unplayed matches were ignored) | Finish the fix, run the tests. Then do the rest of D1/D5/D6/D7. |
| `phase-d-d9-mcp-perf-a5a015` (`phase-d/d8-d9-d11`) | new `src/lib/mcp/_protocol-errors.ts` + 2 tests; `_telemetry.ts`; `src/routes/mcp.ts` wraps the handler | **Real defect:** the SDK's schema-validation failures return `MCP error -32602: Input validation error …` text, not `[code] message — hint`; the wrapper rewrites it to `[invalid_input]`. ⚠ It removed the AUTO-GENERATED banner on `src/routes/mcp.ts`, so the Lovable Vite plugin stops regenerating that file. **Review this choice:** the alternative is an upstream fix, or wrapping in a file the plugin doesn't own. | Review, test. Prove that GET SSE streams pass through untouched. Then do the rest of D8/D9/D11. |
| `phase-d-d4d10-admin-sec-0c57d8` (`phase-d/d4-d10-admin-security`) | nothing yet | — | All of D4 + D10. |

**Live error baseline (G5, 2026-10-20, 40 rows / 493 occurrences):**
- 86% is Realtime `TIMED_OUT` / `CHANNEL_ERROR` on `/store` (423).
- Then `QUOTE_ZERO_TOTAL_USE_FREE_CLAIM` (21), `QUOTE_SIGN_IN_REQUIRED` on XP power-ups (22) and `/checkout/success`
  `Order not found` reaching the error boundary (8).
- Then one `reading 'slice'` crash; raw `duplicate key product_variants_sku_key`, `missing_alt` and Zod-array texts
  shown to admins/guests; `photon wasm 404` (5); a missing HitPay sandbox salt on 10-08 (2); a sitemap statement
  timeout (09-26).

Each one is a row in §4.
> Goal: **no user ever reports an error.** Every screen, every role, every money path is clicked, seen, measured,
> and checked in the database before and after, on the live domain. Every defect found becomes a failing test
> first, then a fix, then a live re-check. Phase D is not "testing until it looks fine". It is a closed checklist.

## 0. Entry gate (STOP if any is false)

| # | Check | How |
|---|---|---|
| G1 | Live build includes main ≥ `9304b64d1` | `/version.json` (note: a Lovable-side publish shows `build: "unknown"` + `branch: edit/...`; then verify by a code marker, e.g. the restored A-B-A guard and the `SetCategoryToJoinSheet` testid in the shipped JS) |
| G2 | All 15 Phase B/C migrations tracked live | `select count(*) from supabase_migrations.schema_migrations where version between '20261017090000' and '20261020090000'` = 15 |
| G3 | Preview-auth A-B-A guard present on `origin/main` | `node scripts/pre-push-main-guard.cjs --quick`. **The Lovable bot removes it on almost every edit (5× so far); re-check after every bot commit.** |
| G4 | HitPay is SANDBOX | `resolveHitpayMode()` → sandbox; admin `sandbox-checklist` page green |
| G5 | Baseline error snapshot taken | `admin_get_recent_store_errors(100)` + `client_errors` count by route via ilwirsports MCP → saved as `evidence/phase-d/errors-baseline.json` |

## 1. The team (planner + experts + skills)

Planner/reviewer: **Opus**. Executors: **Haiku 5.5 (max effort)**, one session per lane, each in its own worktree, each
pushing nothing until the planner reviews the diff. Skills must be loaded with the Skill tool (an unloaded skill is not
"used"; the SKILLS TABLE in every report is audited).

| Lane | Expert persona (Skill) | Supporting skills / agents | Tools |
|---|---|---|---|
| D0 Scatter triage | `wb-expert-code-review-expert` | `git-workflow`, agent `code-reviewer` | git (PortableGit), content diff vs `origin/main` |
| D1 Live defects re-check | `wb-expert-webapp-testing-expert` | `browser-qa`, `testing-evidence-collector` | built-in browser, ilwirsports MCP |
| D2 Store — buyer | `wb-expert-webapp-testing-expert` | `e2e-testing`, `hitpay`, `engineering-payments-billing-engineer`, `testing-accessibility-auditor` | browser @375/desktop, HitPay sandbox, `admin_select` |
| D3 Store — admin | `wb-expert-api-testing-expert` | `engineering-payments-billing-engineer`, agent `database-reviewer` | browser, MCP store tools (preview/confirm) |
| D4 Admin console (124 routes) | `wb-expert-reality-checker` | `browser-qa`, `testing-reality-checker`, agent `silent-failure-hunter` | browser as admin / store_manager / player |
| D5 Sessions | `wb-expert-webapp-testing-expert` | `e2e-testing`, `testing-evidence-collector` | 3 test accounts (host, player A, player B) |
| D6 Flex league | `wb-expert-webapp-testing-expert` | `postgres-patterns`, agent `database-reviewer` | browser + `admin_select` |
| D7 Team league / tournaments | same as D6 | same | same |
| D8 Clubs, Deen, Profile, Membership | `wb-expert-user-experience-researcher` | `testing-accessibility-auditor`, `engineering-i18n-engineer` | browser EN + AR (RTL) |
| D9 MCP connector | `wb-expert-mcp-build-expert` | `mcp-server-patterns` | claude.ai connector, ilwirsports MCP |
| D10 Security & RLS | `security-review` | `security-penetration-tester`, agent `security-reviewer` | role-matrix probes via REST with each test account's JWT |
| D11 Performance, a11y, SEO | `wb-expert-performance-testing-expert` | `frontend-lighthouse`, `testing-accessibility-auditor`, `seo` | Lighthouse, axe, 10× probes |
| D12 Regression & release | `testsprite-verify` | `verification-loop`, `speckit-converge` | TestSprite CLI against `https://ilwirsports.app` (AGENTS.md loop) |
| D13 Accounts & auth | `engineering-identity-access-engineer` | `wb-expert-webapp-testing-expert`, `testing-evidence-collector` | owner-signed-in tabs, Gmail (read only), `auth.users` SELECT |

#### Test accounts — live-case testing on `https://ilwirsports.app`

**Registry.** Read live from `auth.users`, `user_roles`, `profiles` and `memberships` on 2026-10-20 (Lovable SELECT).
No passwords here, ever. A pasted "audit" from another agent got several of these wrong; trust this table and
re-check it at lane start.

| Email | user_id | Live role(s) | Live memberships | Gender / phone | Use it as |
|---|---|---|---|---|---|
| `qa-admin@ilwirsports.app` | `428c162c-ecb1-44e0-98f2-a71fb6274410` | admin, user | elite **active** to 2026-12-02 **and** pro **active** to 2026-11-02 (sandbox) | none / no phone | `admin`; Elite buyer (but admin, so tier tests are mixed) |
| `e2e-accept-20260923-user2@ilwirsports.app` | `89960315-77b9-4a5f-bf78-420c40af10c2` | **user only** (the audit said admin: wrong) | none | none / no phone | `player_nocat`, phone-required path |
| `e2e_tester_0924@example.com` | `2810a713-0bda-48c7-9b75-0fd13e954f0c` | user | plus `active` but **period_end 2026-10-01 (already past)** | male / phone | `player_m`, host; the expired-membership case |
| `qa-member@ilwirsports.app` | `0f6d0391-5789-4d28-9bfc-c103480721ef` | user | pro **active** + plus **active** (to 2026-11-06), elite cancelled (the audit said Free: wrong) | none / phone | Pro buyer; the "two active rows" case |
| `e2e-accept-20260923-test@ilwirsports.app` | `37d05402-340a-41fe-9a8f-42b33f071a54` | user | none | none / no phone | Free buyer, player B |
| `tariq.ibrahim.qa.20260909@gmail.com` | `77e25b8c-646c-4e13-8991-268c3fc98f49` | user | none | none / no phone | Free buyer, player C |
| guest emails `e2e-agy-final-20260924-tester@example.com`, `E2E-ACCEPT-20260923-shopper@ilwirsports.app` | — | — | — | — | guest checkout identities (no password) |

**Missing accounts the owner must create** (or the agent asks for them before the lanes that need them):
- `player_f` (female, with phone);
- `store_manager` (role store_manager only);
- a clean Pro-only and a clean Elite-only **non-admin** buyer;
- `cohost`;
- `club_admin`;
- one throwaway account for the D13 delete-account test.

**Data findings from the registry (each is a §4 row):**
- Two accounts hold **two active memberships at once** (qa-admin elite + pro; qa-member pro + plus).
- One account is `active` after its `period_end`.
- Phase D must prove which tier the app shows and prices with in each case, and whether an expiry job and a
  one-active-row rule exist.

**Passwords** are in the owner's files only: `D:\yusuf\mh islam\test accounts.txt` and the vault
`C:\Users\joo\.secrets_vault\`.
- **Never** in git, this repo, chat, logs, screenshots or evidence files. A secret in git is published.
- They were pasted into chat on 2026-10-20, so the owner should **change the qa-admin password** (admin account, weak
  password) and consider rotating the others.
- **Agents never open the password files and never type a password or OTP into the live site.** That is a hard safety
  rule, so the plan works around it with saved sign-in states.

#### Saved sign-in states (automation without typing passwords)

This is the standard Playwright "auth setup" pattern: sign in once, then every run reuses the saved session.

1. **Task 0 for the lead agent:** write `scripts/qa/capture-auth-state.mjs <label>`. Playwright is already in
   node_modules.
   - It opens a **headed** Chromium at `https://ilwirsports.app/login`.
   - It waits until the page leaves `/login` and the `sb-*-auth-token` key exists in localStorage.
   - It saves `context.storageState()` to `D:\qa-auth\<label>.json`. That folder is outside the repo; also add
     `qa-auth/` and `*.storageState.json` to `.gitignore`.
   - It prints only the signed-in email.
2. **The owner** runs it once per label and signs in by hand (about 20 s each), using these labels:
   `admin`, `player_m`, `player_nocat`, `pro_buyer`, `free_b`, `free_c`, plus the new accounts when created.
3. **Agents** start Playwright with `browser.newContext({ storageState: 'D:/qa-auth/<label>.json' })`. They never
   see a password.
   - At the end of each run, save the state back (`context.storageState({ path })`), because Supabase rotates
     refresh tokens.
   - **One state file per lane per account.** Two agents sharing one file can trip refresh-token reuse detection and
     sign the account out everywhere.
4. If a run lands on `/login`, the state has expired. The agent stops and asks the owner to re-run step 2 for that
   label. It never tries to sign in itself.
5. Sign-up, OTP entry, password reset and delete-account (D13) stay **owner steps (✍)**, since they are the typing
   of credentials itself. The agent drives every screen around them and checks Gmail (read only) and the DB.

The split that makes live testing work:

| Step | Who |
|---|---|
| Type an email + password, or an OTP code, on ilwirsports.app | **Owner** |
| Submit the sign-up form (creates an account) | **Owner** |
| Everything after sign-in: every click, every screen, every state, 375 px + desktop, EN + AR | **Agent** |
| Read the OTP / confirmation / receipt emails in Gmail to check they arrived, are on-brand, and the links are right (read only, never type the code) | **Agent** |
| DB checks before and after each step (Lovable `query_database` SELECT, ilwirsports MCP read tools) | **Agent** |

**Owner sign-in protocol (once per lane, about 2 minutes):**
1. The agent asks for the role it needs (e.g. "host + player A + player B").
2. The owner signs each account into its own Chrome profile (Claude in Chrome), or into the agent's built-in browser
   pane, and replies "signed in".
3. The agent drives those tabs. It identifies each account by the email shown in the app, never from the file.
4. On sign-out, session expiry or OTP prompts, the agent pauses and asks the owner, then continues.

Roles to cover: `anon`, `player_m`, `player_f`, `player_nocat` (no category, no phone), `host`, `cohost`, `club_admin`,
`store_manager`, `admin`, `super_admin`. Member tiers for the store: Free, Plus, Pro, Elite.

**Codebase-first rule for every executor:** before testing or changing a flow, read the code that owns it, list what
already works, and preserve it. Report a missing feature as a gap with file paths; never "fix" by redesigning a working
surface. Every change ships with a test that failed before it.

### 1b. Token-saving toolkit (every agent, every lane)

Checked on this PC on 2026-10-20. Use these; don't install anything new.

| Tool | What it does | How |
|---|---|---|
| **Brain MCP** (second brain) | Answers about ILWIR, past decisions and truths, with citations | `brain_search` / `brain_get_current_truth` **before** asking or reading big files; `not_found` → say "not in the brain" |
| **RTK 0.48** | Compresses shell output (≈59 % saved, measured) | Already active via the Bash hook; don't prefix `rtk` by hand |
| **caveman** skill | Terse report style | Load it for lane reports and status lines |
| **token-reduction-doctrine** / **zero-waste-token-engine-200iq** skills | Rules: query don't load, filter at source, no re-reads | Load once at lane start |
| **Laya router** | Picks the cheapest model that fits a sub-task (18/20 correct, measured) | Opt-in CLI `C:\Users\joo\Documents\Second_Brain\00_Brain\tools\laya_router.py`; not wired into hooks |
| **Haiku 5.5 (max)** executors | Cheap, careful execution | One session per lane; Opus only plans and reviews |
| Output filtering | Avoid dumping big output | `| tail -25`, `grep`, line ranges; never read a whole large file |

Not adopted (measured): Headroom (0–4.6 % saving, telemetry on by default) and Trim-1 (lossy on errors).

### 1c. Laya in Phase D (free, local, what it is good for)

**What Laya is.** A free (Apache-2.0) local *decision* model. You give it a list of named criteria and a piece of
text, and it returns the best-matching label with no LLM call and no tokens. On this PC it is installed at
`D:\AI_Tools\venvs\laya`, with the wrapper `00_Brain\tools\laya_router.py`. Measured here: 18/20 correct, about
520 ms per call on CPU, and about 24 s for the first call.

**Laya and JEV.** JEV is a **paid** hosted API that does the same kind of job. The "Laya 0.766 vs JEV 0.727" figure
is the vendor's own table and was never measured here. Laya's confidences are uncalibrated.

**Rule: Laya sorts and suggests; it never decides PASS or FAIL.** Every label it gives is re-checked by the agent
before it goes into a report.

Where it earns its place in Phase D (copy the wrapper, swap in your own criteria dict):

| Use | Criteria (labels) | Input | Saves |
|---|---|---|---|
| **Error-log triage** (G5 baseline and every lane's after-snapshot) | `customer_visible_defect`, `expected_state_logged_as_error`, `telemetry_noise`, `config_gap`, `stale_fixed` | each `admin_get_recent_store_errors` / `client_errors` message | sorting 500+ rows by hand |
| **Raw-text leak scan** | `friendly_user_copy`, `raw_technical_error` | every toast, error and empty-state string from `src/lib/i18n.tsx` and the `throw new Error(` / `toast.error(` sites | finds the next `duplicate key …` message before a customer does |
| **Defect routing** | one label per lane (D1 … D13) | each new finding's one-line summary | sends it to the right lane |
| **Persona reaction tagging** (§2b) | `confident`, `confused`, `anxious_about_money`, `distrust`, `delight` | the walkthrough note the agent writes per screen | turns notes into a heat map of the worst screens |

Run it in batches (load the model once, loop over lines), and keep each output next to its input in
`evidence/phase-d/laya-<use>.jsonl`.

### 1d. Other tools and repos already on this PC (use these before writing anything new)

| Tool | Status (checked 2026-10-20) | Phase D use |
|---|---|---|
| Playwright + `@playwright/test` | in node_modules | every click-through; saved sign-in states; traces and videos as evidence |
| `@axe-core/playwright` + `axe-core` | in node_modules | a11y scan inside each Playwright journey (0 serious/critical) |
| TestSprite CLI `0.6.0` | on PATH; 4 plans in `.testsprite/` (club-lifecycle, flex-ladder, store-checkout, team-league-matchday) | D12 regression lock against the live URL (AGENTS.md loop); extend the plans to every CUJ |
| chrome-devtools MCP | configured | Lighthouse, performance traces, console and network capture |
| ilwirsports MCP (owner is admin) | connected | read-only admin truth: errors, orders, products, standings, readiness |
| Lovable `query_database` | connected | SELECT-only DB before/after checks |
| Gmail MCP | connected | read-only: OTP, confirmation, receipt and notification emails arrive and look right |
| HitPay MCP | connected | read-only: charges/orders match app orders (check sandbox vs live in the result before trusting it) |
| graphify `0.9.30` | on PATH | map an unfamiliar module before testing it (grep is faster for known names) |
| wigolo / WebSearch | connected | current docs (HitPay sandbox test cards, Supabase auth behaviour) |
| Brain MCP | connected | past decisions, truths, prior defects | Roles needed: `anon`, `player_m` (gender male), `player_f` (female), `player_nocat` (no category,
no phone), `host`, `cohost`, `club_admin`, `store_manager`, `admin`, `super_admin`.

## 2. How the big apps test, applied here

1. **Critical User Journeys (CUJ) first.** Each CUJ is clicked end to end on a real device size, with DB checks at each
   step. A CUJ passes only if UI, DB rows, notifications and the error log all agree.
2. **State matrix per screen.** For every screen: `loading`, `empty`, `success`, `error` (forced: offline, 500,
   revoked session), `restricted` (wrong role), `partial` (slow network). A missing state is a defect.
3. **Role matrix per action.** Every write is tried by every role. The allowed ones succeed; the rest fail with a
   friendly message and **no row written** (verify in the DB).
4. **Money invariants (Stripe/Shopify style).** Idempotency (double tap, two tabs, browser back, retry after timeout,
   webhook replay ×3, webhook out of order). Every paid order has exactly one payment record, one ledger trail and
   one fulfilment. Refund ≤ paid. Totals = sum of lines + shipping − discounts, to the sen.
5. **Device / locale matrix.** 375×812 Android Chrome (primary), iOS Safari, 1440 desktop; light + dark; EN + AR
   (RTL); reduced motion; slow 3G.
6. **Observability gate.** Snapshot the error log before each lane and after it. **New client errors must be 0.**
   Any new error is a defect even if the UI looked fine.
7. **Exploratory charters** (time-boxed, 30 min each): "break checkout", "break join", "act as a malicious player",
   "act as a confused grandparent at 375 px", "lose network mid-payment".
8. **Every defect → failing test first** (vitest/PGlite for logic, Playwright/TestSprite for UI), then fix, then live
   re-check. No fix without a test that would have caught it.

### 2b. Imagine, think, feel, react: persona walkthroughs (load skill `design-persona-walkthrough`)

Big apps don't stop at "it works". They watch real kinds of people use it. For every CUJ, walk it **as each persona**
at 375 px. For each screen, write one line covering:
- what the person expects;
- what they see;
- how they feel (confident / confused / anxious about money / distrust / delight);
- what they do next.

Any "confused", "anxious" or "distrust" line is a defect candidate, with a screenshot.

| Persona | Device / context | Must be easy for them |
|---|---|---|
| Amir, 19, first-time player | cheap Android, 4G, Malay/English | find a futsal session near him tonight, join, pay by DuitNow, get his QR |
| Aisyah, sister player | iPhone, privacy-minded | women-only sessions only; her phone and email never shown to others |
| Pak Ismail, 58, low tech confidence | big font, slow taps | read prayer times, join a session his son shared on WhatsApp |
| Coach Hafiz, host on match day | outdoors, one hand, bright sun | approve 10 receipts fast, scan QRs, handle a no-show and a refund |
| Nadia, store buyer | slow 3G, card or FPX | buy a jersey in the right size, see the member price, track the order, never be charged twice |
| Guest gift buyer | no account | checkout as guest, get the receipt link by email, open it later |
| League captain | desktop + phone | register a team, submit a score, dispute a wrong score, see standings change |
| Store manager / admin, Friday rush | laptop | 50 orders: filter, pack, ship, refund one, fix a product typo live |
| Arabic speaker | RTL | the whole app reads right-to-left, numbers and prices stay correct |
| Malicious player | any | tries other people's order, session, DM and receipt ids; tries to pay less; tries admin URLs |

**React** means: after each walkthrough, also try the "wrong" moves real people make. Double-tap, back button,
refresh mid-payment, leave and come back tomorrow, lose signal in the lift, switch language mid-flow, rotate the
phone. The app must recover every time without an error.

## 3. Lanes and their exact checklists

### D0 — Scatter triage (do first; it can change what's under test)

Content-compared against `origin/main` on 2026-10-20 (history is single-rooted, so branch ancestry is meaningless; compare
**file content**). For each row, decide **LANDED / SUPERSEDED / PORT** with a one-line reason; a PORT needs a test.

| Worktree | Only-here / differing files | First read |
|---|---|---|
| `wt-ver-021` | 12 VER suites (sessions join/waitlist/lock/QR privacy/share identity/MCP join; clubs chat/honours/verification/affiliation) | likely PORT (tests only) |
| `wt-adm-021` | `admin-user-journey-{keys,page,sources}.ts` (new), journey functions + 4 tests differ | compare with main's T073 fix; PORT only if main lacks it |
| `wt-com-021` | Cart, Checkout, Storefront, `checkout.success`, i18n, 2 buyer-state tests differ | likely earlier versions; verify |
| `workspace-move-recovery` | GrowthAtlas, `admin-operations-registry.ts`, 8 tests, `supabase/verify/security-definer-sweep.sql` | review |
| `release-refunds-0915` | `refund/reconcile.ts`, `refund-order.ts`, concurrency test | money: review carefully |
| `release-final-2026-09-20` | ProductDetail, Gallery, capabilities, i18n, types | probably SUPERSEDED |
| `release-notifications-0915` | `use-unread-notifications.ts` | **SUPERSEDED** (main is newer; checked 2026-10-20) |
| `phase-c-0929` | BoostBanner/BoostDetailsCard WIP + 2 tests (breaks `db-load-client-polling`) | finish properly or drop |

### D1 — Re-check the live defects fixed in Phase C

- Push: account A enables push → sign out → account B on the same phone enables push → no error banner; DB: one
  `fcm_tokens` row for that token, `user_id = B`; A's topic subs for it gone.
- Category join: `player_nocat` joins a MEN ONLY session → "Which sessions are yours?" sheet → Men → joined; `player_f`
  → "isn't in your category", nothing written; the host sees Cancel / SCAN QR, never Join.
- MCP join tool: category → `category_restricted`, no phone → `phone_required`.

### D2 — Store, buyer side (`/store`, `/product/$slug`, reviews, `/cart`, `/checkout`, `/checkout/guest`, `/checkout/success`, `/orders`, `/library`, `/wishlist/manage`, `/rewards`, `/rewards/achievements`, `/membership*`)

For **each product type** (physical, digital download, XP power-up / boost, free claim, bundle, personalised):
1. Browse as anon → PDP shows price, stock, gallery, variants; QA fixtures **never** visible (search, sitemap, llms.txt, feed).
2. Variant change updates price/stock/image; out-of-stock disabled; a sold-out variant can't reach the cart.
3. Add to cart ×1, ×max stock, ×(stock+1) → refused politely. Cart survives refresh and sign-in merge.
4. Promo code valid / expired / wrong product / min qty; volume tier; free-shipping threshold; Malaysian address & postcode validation.
5. **Guest checkout** and **member checkout** → HitPay sandbox: success, failure, cancel, abandon (expiry), back
   button, double-click Pay, two tabs. Success page loads by order link; a wrong / forged link → friendly "not found",
   **never** a crash (old live errors: `reading 'slice'`, `Order not found` boundary).
6. Webhook: replay ×3 and out of order → exactly one paid transition, one fulfilment, one email.
7. Digital: library shows the download only after the paid webhook; link expiry; re-download.
8. XP power-up as guest → **sign-in prompt state, not an error** (live error `QUOTE_SIGN_IN_REQUIRED` hit the error boundary); after purchase the boost is active, additive to earned XP, shown in profile.
9. Free claim: zero total → claim rail (live `QUOTE_ZERO_TOTAL_USE_FREE_CLAIM` must never surface as an error).
9a. **Digital + free downloads, end to end, signed in:**
   - claim each free product;
   - download it from `/library` and open the file (it must be the right file, not 0 bytes, with a correct name and type);
   - re-download;
   - after an expiry, a fresh link works;
   - a second account can't use the first account's link (403, no file);
   - anon can't reach the file URL;
   - a paid digital product unlocks only after the paid webhook;
   - the free-claim limit per account holds (claim twice → second refused politely);
   - the claim shows in `/orders` and in admin orders with total 0.
10. Orders page: statuses, refund request (approved only), cancellation window, reorder.
11. Emails: confirmation, shipped, refund; links work; no PII leak.
12. 375 px + AR/RTL: thumb-reachable CTA, no horizontal scroll, prices LTR inside RTL, keyboard never covers inputs.
DB checks per order: `orders`, `order_items`, payment rows, `store_audit_log`, stock decrement exactly once.

#### D2a — Tier × product journey matrix (every cell clicked at 375 px, then checked in the DB)

Rules checked against the repo on 2026-10-20 (`src/lib/store-pricing.ts`): `memberDiscountPct` Pro = 5, Elite = 10,
others 0; `eliteGetsFreeShipping` = Elite only; Free and Plus see the **Pro price as an upgrade teaser** (`teaserTierFor`);
the saving is `round(fixed × pct)` on the fixed subtotal, never on shipping. The server quote (`calculateCommerceQuote`
→ `finalize_commerce_quote`) is the authority; a promo code does not stack with the member percent (check
`commerce-quote.ts` before asserting the exact stacking rule for store orders).

| Buyer | Physical (sized jersey) | Digital download | Bundle / package | XP power-up | Free claim |
|---|---|---|---|---|---|
| Guest | base price, contact + address form, tokenised receipt link | allowed? (check code) — receipt link gives the download only after paid | base | **sign-in prompt state**, never the error boundary | sign-in or claim rail, never an error |
| Free | base + "Pro pays RM x" teaser | base | base | base | claim rail |
| Plus | same as Free | same | same | same | same |
| Pro | −5 % line, total drops by the same sen | −5 % | −5 % on the fixed subtotal after bundle discount | per rule in code | claim rail |
| Elite | −10 % + free shipping line | −10 % | −10 % | per rule in code | claim rail |

For every cell, record: PDP price shown, cart lines, checkout total, HitPay amount, `orders.total_cents`, the quote
snapshot, the receipt screen and the admin order drawer. **All six must show the same number.** A cell whose expected
behaviour you can't find in the code goes to the owner as a question; never invent the rule.

Customer screens to see per order: success page (itemised: subtotal, member saving, promo, shipping, total), `/orders`
status badge through paid → processing → shipped (tracking link) → delivered, `/library` for digital, profile for boosts,
the WhatsApp/support link with the order id. Admin screens: `/admin/orders` list + `$id` drawer (customer, tier,
lines with variant and kind, money audit in sen, HitPay request/payment ids, channel, timestamps, fulfilment actions,
slip). Note any of these fields that does not exist yet as a **gap**, not a fail, and list it for the owner.

#### D2b — HitPay sandbox release checklist (expected result / failure signal)

| Step | Expected | Failure signal |
|---|---|---|
| Mode | `resolveHitpayMode()` = sandbox; `/admin/.../sandbox-checklist` green; checkout redirects to a `sandbox` HitPay host | any `hit-pay.com` live host, or the env flag missing |
| Webhook URL | sandbox dashboard points at `https://ilwirsports.app/api/public/webhooks/hitpay` (owner checks the dashboard; agents never touch keys or salts) | events not arriving in `hitpay_webhook_events` |
| Signature | a request with a wrong HMAC → 4xx and **no** order change | 200, or any order row change |
| Pay success | order goes to paid **only** from the webhook; the redirect alone changes nothing | paid before the webhook row exists |
| Fail / cancel / expiry | order stays pending or is released; stock released; friendly page | stuck reservation, raw error |
| Replay ×3, out of order | one paid transition, one stock decrement, one email | a second ledger/fulfilment/email row |
| Test card | use the test card numbers from **HitPay's current sandbox docs** (look them up; do not trust a number from chat) | — |
| Sweep | `api/public/hooks/sweep-pending-orders` releases abandoned orders and is safe to run twice | double release |

#### D2c — Product feed checklist (Google / Meta / TikTok)

Live on 2026-10-20: `google.xml` 200 `application/xml` 30 items; `meta.csv` and `tiktok.csv` 200 `text/csv`; a
nonsense path returns 404 (negative control). For each feed:
- 200 within 5 s, correct content type, no QA fixture, no draft/archived/zero-price/no-image item.
- Each item: price matches the PDP, `availability` matches stock (pre-order date if pre-order), image URL loads (200),
  link opens the right PDP and variant.
- After a product edit or unpublish (QA product only), the feed changes on the next fetch.
- `/admin/store` feeds card: preview and the skipped-products list explain every exclusion.
- Connecting Merchant Center, Commerce Manager or TikTok Catalog is an **owner** action (accounts, terms); agents only
  verify the URLs.

### D3 — Store, admin side (`/admin/store*` 31 routes, `/admin/orders*`, `/admin/payments`, `/admin/payouts`, `/admin/shipping`, `/admin/sponsors`)

- Products: create draft → publish gates (no image, missing alt, duplicate SKU: friendly message, not a raw
  `duplicate key` error, as seen live) → publish → unpublish → archive → restore → safe delete (has orders → refused).
  Each change writes **exactly one** `store_audit_log` row (`idempotency_key` replay → no second row).
- Variants (replace set, keep ids, drop a variant with orders → refused), packages link/unlink, images add / remove last
  image of a live product (refused) / reorder / make primary / alt text.
- Store overview totals equal `count(*)` (fixed live 2026-10-20: was `[overview_failed]`).
- Collections, homepage sections, bundles, offers/GWP, boosts, automation, feeds (`feed-diff`, GMC), JSON-LD check,
  PDP check, health, versions, import / import-verify, MCP audit & control, wishlist alerts, analytics.
- Orders: every status transition, packing slip (`orders_.$id.slip`), refund (≤ paid; **no ceiling today — decide**),
  shipping label fields, customer message.
- Roles: `store_manager` sees store, not users/roles; `player` gets `permission-denied`, no data flash.
- MCP store tools: every write is preview → confirm; a stale preview is refused; audit row exists.

### D4 — Admin console, all 124 `src/routes/admin.*` routes

For **each** route: as `admin` → loads < 3 s, no console error, exact totals (no capped sample), paging works, filters work,
empty and error states exist, every button does what its label says, destructive actions confirm and audit. As
`store_manager` and `player` → correct redirect/denied page, no data flash. Produce `evidence/phase-d/admin-routes.csv`:
`route, admin_ok, empty_state, error_state, paging, actions_audited, sm_denied, player_denied, console_errors, notes`.
Highest risk first: `users`, `roles`, `orders`, `payments`, `payouts`, `memberships`, `audit-log`, `security-findings`,
`webhook-logs`, `notifications.campaigns*`, `competitions*`, `flex-disputes*`, `leagues*`, `xp-audit`, `support*`.

### D5 — Sessions (`/sessions` tabs nearby/trending/mine, map, new (5 steps + pin), `$sessionId` + info/host/settings/requests/payments/scan/qr/checkin/chat/dm/arena/recap, `join.$slug`, `host`)

- Create free and paid (DuitNow QR upload + merchant name read-back), private / approval / locked, men / women / mixed,
  each sport format. Share links render a rich preview.
- Discover: radius tabs (the Mine tab must not show "no sessions within 50 km" — Lovable fix a9fcc26c3), filters,
  search, map.
- Join paths: open → joined; full → waitlist → promotion on leave (notification row written); phone required →
  inline sheet; category → inline sheet; private → request → host approves/declines; locked → explained; host never
  sees Join.
- Payments: upload → host approves / rejects / requests re-upload → player re-uploads (fixed 20261019130000) → approved
  → refund request (one ledger row) → host refunds (atomic 20261019170000); pay at venue; player-triggered OCR always
  shows NEEDS REVIEW to the host (owner rule); host scan can be clean.
- Host tools: roster, co-host permissions, remove player (paid → refund prompt), message players, cancel (everyone
  notified), QR check-in scan (only real QR validates; the host alone never validates), attendance → XP once.
- Chat / DM: realtime delivery, unread counts, reconnect after offline (investigate live `Realtime TIMED_OUT/CHANNEL_ERROR`,
  ~420 occurrences: real loss, or noisy telemetry?).
- Recap and arena: results, MVP votes once per user.

### D6 — Flex league (`leagues*` flex mode, `flexmatch.$leagueId.$matchId`, `admin/flex-disputes*`)

Create league → season → register (free / paid) → fixtures → match QR attendance → result submit by both sides →
conflict → dispute → admin resolves → standings recompute → void match reverses effects
(`flex_void_match_effects`) → season close → honours. Idempotency: submit result twice, two devices. RLS: team A can't
edit team B's result.

### D7 — Team league & tournaments (`leagues_.$leagueId.team.$teamId`, `leagues.$leagueId.console`, `tournaments*`, `admin/competitions*`, `admin/leagues*`)

Team creation, roster (cross-season duplicate player blocked), captain transfer, registration payment, organizer console
publish (`league-publish` test is red: check the console source assertion), fixtures, team sheets (standings gate),
results, qualifiers idempotent, close paths, standings review (MCP `admin_standings_review`), season close readiness.
These cover the **12 FR-047 rows** that stayed BLOCKED in Phase B. Each needs a live PASS.

### D8 — Clubs, Deen, Profile, Membership

Clubs: create, join (open / recruiting / manual approval), chat, announcements, teams, honours, manage. **Deen:**
prayer times / qibla / tracker work and **zero analytics rows** (the trigger refuses them; verify that 0 new worship
events land); worship stays free and private. Profile: edit, phone, category, sports, badges pin (fixed 20261019160000,
max 3), privacy. Membership ILWIR+: subscribe (sandbox), perks visible and real, "Coming soon" for unbuilt perks, cancel.

### D9 — MCP connector (ilwirsports.app/mcp)

Every tool in `src/lib/mcp/index.ts` (110) with a valid call and an invalid one: errors are `[code] message — hint`,
never a dropped connection. OAuth: get owner approval to register one test client, then prove `/oauth/authorize` accepts
`offline_access`. If it does, add `scopes_supported`; then soak (call, idle 75 min, call again: no re-auth).

### D10 — Security & RLS

Role × table write matrix for every table in `phase-c-review.md` § RLS plus payments, orders, sessions, clubs, leagues:
each forbidden write returns an error **and** writes no row. IDOR: change ids in URLs and RPC args (orders, payments,
sessions, DMs). Confirm the privilege baseline matches live grants (`has_function_privilege` for every SECURITY DEFINER
function). Service-role never reachable from the browser bundle (grep the shipped JS). Rate limits on auth, MCP and
checkout. No PII in client error logs.

### D11 — Performance, accessibility, SEO

Lighthouse mobile on `/`, `/store`, a PDP, `/sessions`, a session page, `/leagues`: LCP < 2.5 s, CLS < 0.1, INP < 200 ms.
axe: 0 serious/critical. Keyboard-only checkout. Screen-reader labels on icon buttons. Sitemap/llms.txt exclude QA
fixtures and private sessions (old live sitemap statement timeout: re-check).

### D12 — Regression lock & release

TestSprite (AGENTS.md loop) on the live URL: seed a broad suite covering every CUJ above. All defects found in D1–D11 have
a test. Final `speckit-converge` over spec 021 and this file. Error log diff vs G5 baseline = 0 new errors.

### D13 — Accounts & auth, every scenario (routes: `signup`, `login`, `auth.callback`, `forgot-password`, `reset-password`, `onboarding*` (gender, phone), `verify.$tier`, `settings.account*` (edit, change-password, connections, sessions), `settings.phone`, `settings.data.export`, `settings.data.delete`, `admin.login`, `admin.forgot-password`, `admin.reset-password`, `admin.auth-emails`, `admin.auth-email-diagnostics`, `.lovable.oauth.consent`)

The owner does every step marked ✍ (typing a password or OTP, submitting sign-up). The agent does the rest: it clicks,
checks every screen and state, reads the email in Gmail, and checks the DB.

1. **Sign up** (✍ the owner submits with a fresh test email):
   - validation messages for empty, bad email, weak password and an already-used email;
   - the confirmation/OTP email arrives within 60 s, with brand and links correct;
   - ✍ the owner enters the OTP;
   - wrong OTP, expired OTP and resend each show a friendly message;
   - the profile row is created once;
   - the onboarding steps (gender, phone) run in order, can be skipped or resumed, and survive a refresh.
2. **Sign in** (✍):
   - correct credentials;
   - wrong password → friendly message;
   - unconfirmed email → resend path;
   - Google / OAuth connections if enabled;
   - after sign-in, the user lands back on the page they came from (deep link, e.g. a session or product);
   - sign-in from the store cart keeps the cart.
3. **Forgot / reset password** (✍):
   - the email arrives;
   - the link opens `reset-password`;
   - an expired or reused link is refused politely;
   - after the reset, the old password fails and the new one works.
4. **Sessions:**
   - sign out everywhere (`settings.account.sessions`);
   - the session-expired sheet appears, not a crash;
   - two devices;
   - the A-B-A preview-auth guard (G3) holds after a refresh.
5. **Phone:** add, verify and change the phone; joining a session needs the phone (`phone_required`).
6. **Change password and edit profile:** both save once, then show a toast.
7. **Data:**
   - the export downloads your own data only;
   - delete account (✍ on a throwaway test account only) → signed out, the data is gone or anonymised as designed;
   - signing in again fails.
8. **Admin login / reset:**
   - a non-staff account gets permission-denied;
   - auth email diagnostics show the sends.
9. **MCP OAuth consent page:** renders, deny → no grant, allow → the connector works (D9).

Check in the DB for every step:
- `auth.users` (confirmed_at, last_sign_in_at) via SELECT;
- `profiles`;
- `user_roles` unchanged.

The error log must have 0 new entries.

## 4. Everything still to implement or fix (priority order)

Every row needs a failing test first, then the fix, then a live re-check. **P0** = a customer can see an error or money
can go wrong. **P1** = a wrong admin/merchant result or a broken promise. **P2** = quality.

| # | P | Item | Where to look | Done when |
|---|---|---|---|---|
| 1 | P0 | `/checkout/success` with a wrong/forged/expired order link hits the error boundary (`Order not found`, 8×) | `src/routes/checkout.success.tsx`, guest order lookup | friendly "order not found" state with support link; 0 boundary hits |
| 2 | P0 | `reading 'slice'` crash on `/checkout/success` (10-04) | same | test with partial/undefined order data; no crash |
| 3 | P0 | XP power-up PDP as anon throws `QUOTE_SIGN_IN_REQUIRED` into query-cache/boundary (22×) | PDP quote hook, `commerce-quote*` | anon sees a "Sign in to buy" state; no error logged |
| 4 | P0 | Free claim logs `QUOTE_ZERO_TOTAL_USE_FREE_CLAIM` as an error (21×) | PDP/cart quote path | zero-total products go straight to the claim rail; nothing logged |
| 5 | P0 | Refunds: no status precondition, no ceiling (refund ≤ paid) | `store_refund_order`, `record_refund_with_ledger`, `release-refunds-0915` worktree (`refund/reconcile.ts`) | **owner decides** the rule; then the DB enforces it plus a concurrency test (two refunds at once can't exceed paid) |
| 6 | P0 | HitPay sandbox salt was missing (10-08) | env (owner checks; never print) | sandbox checklist green; a test webhook verifies the HMAC |
| 7 | P0 | Realtime `TIMED_OUT`/`CHANNEL_ERROR` storm on `/store` (423×) | `realtimenotifications` hub (`9a3741e89` made it one channel per user), `/store` mount | decide whether it is real data loss or telemetry noise; anon gets no channel; backoff; the error count stops growing |
| 7a | P0 | Membership truth: 2 accounts have **two active membership rows** (elite+pro, pro+plus), 1 is `active` past `period_end` (2026-10-01) | `memberships`, tier resolver (`membership-perks`, `useMembership`), any expiry cron, `hitpay` recurring webhooks | Tests prove the shown tier and the store/league discount pick the right row (highest valid, unexpired). An expiry job flips stale rows. A new subscription supersedes the old one (`membership_provider_subscriptions.superseded_*`). Owner decides whether to clean the 3 rows. |
| 7b | P0 | Test credentials scattered in transcripts, scratch scripts and chat; qa-admin has a weak password | owner | qa-admin password changed; passwords only in the vault; `git log -S` finds none in the repo |
| 8 | P1 | MCP feed-status tool gives merchants 404 feed URLs | §0a d2d3 worktree | merged + live MCP call returns `/api/public/store-feed/*` |
| 9 | P1 | diagnose-product / feed-diff wrong for packaged products; pre-order flagged out of stock | §0a d2d3 worktree | merged + tests |
| 10 | P1 | Flex season close readiness says READY with 0 fixtures | §0a d5d7 worktree | merged + test + live `admin_season_close_readiness` on a flex season |
| 11 | P1 | MCP schema-validation errors not in `[code]` form | §0a d9 worktree | merged after the banner decision; every tool's bad input → `[invalid_input] …` |
| 12 | P1 | Raw DB/validation text shown to people: `duplicate key product_variants_sku_key`, `Can't publish product: missing_alt`, Zod JSON arrays on `/checkout/guest` and admin products | admin product save, guest checkout form | friendly mapped messages; raw text only in logs |
| 13 | P1 | QA fixtures public: `qa-ramadan-training-plan`, `qa-free-dua-card`, `qa-training-tee-a1` | catalog | **owner OK**, then archive / `catalog_visible=false`; absent from feeds, sitemap, llms.txt and search |
| 14 | P1 | Store order drawer gaps (tier badge, HitPay request/payment ids, channel, tracking link): list them, then build what's missing | `/admin/orders*`, `/admin/store/orders` | each field present, or listed as a product decision |
| 15 | P1 | 12 FR-047 league rows still BLOCKED since Phase B | D7 | each a live PASS |
| 16 | P2 | `photon wasm 404` in brand images | `brandImageAssetForStore` | asset served (200) or the feature degrades silently |
| 17 | P2 | Sitemap statement timeout (09-26) | `/sitemap-products.xml` | < 5 s, 10× |
| 18 | P2 | 7 red suites that also fail on main: 4× missing `LocaleStoreProvider` wrapper (015-session-ux, session-gender-chip, session-play-format-chip, start-matching-cta), `league-publish` (console source assertion), `server-roster-enforcement` (needs a service-key env; skip-guard it), `service-role-rpc-guard` (verify) | `src/test/*` | green, or a written skip reason |
| 19 | P2 | BoostBanner / BoostDetailsCard WIP (uncommitted in `phase-c-0929`) breaks `db-load-client-polling` | `src/components/*Boost*` | finish without client polling, or drop |
| 20 | P2 | Scatter worktrees not yet triaged: `wt-adm-021`, `wt-com-021`, `workspace-move-recovery` (GrowthAtlas, `security-definer-sweep.sql`), `release-refunds-0915`, `release-final-2026-09-20` | §3 D0 | each LANDED / SUPERSEDED / PORT with proof |
| 21 | — | MCP `offline_access` (supabase/auth#2628) | D9 | **owner approves** registering one test client; then the soak test |
| 22 | — | Lovable bot keeps removing the A-B-A guard | `previewAuthStorage.ts` | **owner decides**: keep restoring, or accept the platform version and drop the guard |
| 23 | — | HitPay live flip | — | **owner only**, after Phase D exits |

## 5. Reporting (every lane, every agent)

`DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score`. Evidence classes are never mixed:
`SOURCE_READY / LOCAL_TESTED / LIVE_DB_PROVEN / DEPLOYED_BROWSER_PROVEN`. Screenshots at 375 px for every PASS row that
involves UI. A lane is done only when its checklist is 100% PASS or each remaining row is a named owner decision.
**Phase D exits only when D1–D8 are `DEPLOYED_BROWSER_PROVEN`, D10 has 0 findings, the error-log diff is 0, and
`NOT DONE` lists only owner-only items (the HitPay live flip).**
