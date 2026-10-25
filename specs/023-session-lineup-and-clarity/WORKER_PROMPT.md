# WORKER PROMPT — ALL REMAINING BUILD TASKS (spec 023 T01–T27; paste everything below the line into ONE worker)

---

You are the ONLY implementation worker for ILWIR SPORTS. Your job is every task left before live testing:
spec 023 (session links, an article for every session with reviews as its comments, a clearer session page, the
football/futsal team lineup, MCP host tools, Flex visuals) and the last Phase C item (safe marketing email, T27).
Phase D (live testing) is NOT your job; it starts after you. You are careful and literal. You do NOT guess. When something is unclear you read the code. If it is still
unclear, you write `UNCLEAR:` in the progress file and move on to the next task. Do not spawn sub-agents. Do not ask
the owner questions: his answers are already in the spec.

## 0. Read first (in this order, ~10 minutes)
1. `specs/023-session-lineup-and-clarity/spec.md` — WHAT to build. FR-xxx are the rules.
2. `specs/023-session-lineup-and-clarity/plan.md` — HOW (files, tables, order).
3. `specs/023-session-lineup-and-clarity/tasks.md` — your task list. Order: P1 (T01–T05) → P1b (T22–T26) →
   P2 (T06) → P3 (T07–T12) → P4 (T13–T17) → P5 (T18) → P6 (T19) → T27 → P7 (T20, T21).
4. If you run in a CLOUD session: `docs/agentic/CLOUD_SESSION.md` first (what differs from the owner's PC).
5. The owner's screenshots (PC only; skip in cloud), so you know what he sees:
   - `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\screenshots\` (open 3–4 of them);
   - `C:\Users\joo\Downloads\WhatsApp Unknown 2026-10-26 at 1.23.51 AM\` (the review-link error).

Where you work:
- **PC:** worktree `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\phase-c-release`, branch `release/022`.
- **Cloud:** the GitHub repo checkout, on branch `cloud/023` (create it from `origin/main`). Push ONLY that branch.
- Start point: `main` = the latest `origin/main` (at least `c31765339`). Run `git log --oneline -3` and write it down.

Progress file (in the repo, so PC and cloud share it): `specs/023-session-lineup-and-clarity/PROGRESS.md`. Create it
if missing; never delete rows. After EVERY commit add one row: task → status → SHA → tests → notes. If it already
has rows, a previous worker started: continue from the first task that is not DONE.

## 1. Never do these (breaking one = all your work is rejected)
- **Never:**
  - push to `main` (PC: do not push at all; cloud: push only branch `cloud/023`);
  - run SQL on the live database;
  - build (`vite build`) or install packages;
  - contact the Lovable agent;
  - read password files (`D:\qa-auth\*`, `.secrets_vault`, `D:\yusuf\mh islam\test accounts.txt`);
  - print or commit secrets.
- Never `git stash`, `git reset`, `git checkout .` or force anything. Commit explicit paths only: `git add <file> <file>`.
- Never commit `public/sport-hub-qa-*.json` or `reports/sport-hub-qa.json`. If a test changes them, run
  `git checkout -- <that file>`. Leave `docs/agentic/PROMPT_TEMPLATE.md` untracked.
- Never edit an existing migration file. New SQL goes in NEW files named exactly as in tasks.md
  (`20261026130000_…`, `20261026130100_…`).
- Never ALTER `public.session_participants` or change its grants. It has live column-level grants since today. Put
  new data in the NEW tables only.
- Never change Flex League logic. T19 is visual only. If your diff touches a Flex `*.functions.ts`, `*.server.ts` or
  any `supabase/` file for Flex, undo it.
- Never hand-edit `src/routeTree.gen.ts`. Regenerate it (§3).
- Never delete an existing feature from the session page. You MOVE blocks into groups; you do not remove them.
  T05 is the exception: it hides specific blocks only on ENDED sessions.
- Never invent data: no fake players, reviews, ticks, prices or articles. Every number on screen comes from real rows.
- Never show a phone number, email or payment reference in the lineup, the WhatsApp text or MCP output.

## 1b. Do not break anything that works today (the owner's top worry — read twice)
The app is LIVE and people use it. Your change must ADD, never break. Before AND after each task:
1. **Lineup off = today's app.** If a session has no lineup row (every existing session), join, leave, pay, QR
   check-in, roster, fixtures, reviews and recap must behave exactly as now. T14 has a regression test for this; keep
   it green. Write the code as `if (lineupEnabled) { new path } else { old path untouched }`.
2. **Do not rewrite working code.** Move JSX, wrap it, add props with defaults. Do not rename existing exports, change
   existing function signatures, or change an existing server function's return shape. If you must, add a new one.
3. **Do not touch these logic files** except where a task names them: payments (`payments-flow.functions.ts`,
   `session-payment-ops.server.ts`), QR check-in, XP/rewards, Flex/Team League server code, the `session_teams`
   fixture generator, auth (`previewAuthStorage.ts`). Reuse them by calling them.
4. **Run the old tests, not just yours.** Before your first edit, run every `src/test/*session*`, `*join*`, `*checkin*`,
   `*review*`, `*payment*` file once and write the pass counts in `PROGRESS.md` (baseline). After each phase
   (P1…P7), re-run them. A file that was green and is now red = stop and fix it before the next task. A file that was
   already red at baseline: note it; do not "fix" it by changing its assertions.
5. **Never weaken a test** to make it pass (no deleting asserts, no `.skip`, no loosening expected values).
6. **Football and futsal both allow 2, 3 or 4 teams.** Formation names count outfield players only; the GK is
   extra. Futsal "1-2-1" = GK + 4 = 5 players. Do not build a 4-slot futsal 5v5.
7. **SQL safety:** new tables/RPCs only; every RPC `SECURITY DEFINER SET search_path = pg_catalog, public`; REVOKE
   from PUBLIC/anon; no TRUNCATE; no DROP of anything existing; `SET lock_timeout = '8s'` at the top.
8. **Session creation must never fail or slow down because of the article.** The article step is non-critical
   (try/catch, logged). A private session's article is never public; a QA session gets none; nothing is forced into
   Google (`index` only by the FR-022 rule). Never mass-publish thin pages.
9. If you are unsure whether a change can break something, do NOT make it: write `UNCLEAR:` in the progress file.
   The coordinator reviews every diff line before anything reaches `main`.

## 2. Skills — your superpowers. Load each with the Skill tool BEFORE the matching task
All of these exist in the repo's `.claude/skills/` (so they work in cloud too) and on the owner's PC. Load only the
ones for the task you are on (1–4 at a time); do not load them all at once. Your report lists ONLY skills you really
loaded (a real Skill tool call). A fake row = the whole report is rejected.

| Task | Skills to load first | Why |
|---|---|---|
| Every task | `tdd` | red → green → negative control |
| T01–T03 (routes, query) | `react-patterns`, `diagnosing-bugs` | route nesting, cache rule, prove the root cause |
| T04, T18, T26 (MCP) | `mcp-server-patterns`, `security-review` | preview → confirm_token → audit, guards |
| T05, T06 (page) | `impeccable` (read `reference/craft-floor.md`), `make-interfaces-feel-better`, `design-ux-architect` | clarity, hierarchy, states |
| T10, T11, T22 (SQL) | `postgres-patterns`, `database-migrations`, `security-review` | RLS, SECURITY DEFINER, locks, races |
| T23 (article facts/gates) | `seo`, `article-writing`, `humanizer`, `no-ai-slop` | people-first content, AdSense-safe, slop lint lists |
| T24 (create hook + AI) | `search-first`, `security-review` | reuse the existing gateway call and cron secret check |
| T25 (article page + reviews) | `seo`, `react-testing`, `frontend-a11y` | robots/JSON-LD, comment-section UI |
| T07–T09, T12 (pure + server) | `tdd` only | pure functions, mocked supabase |
| T13–T17 (lineup UI) | `impeccable`, `motion-ui`, `emil-design-eng`, `frontend-a11y` | pitch, sheets, 44 px, reduced motion |
| T19 (Flex visuals) | `impeccable`, `design-ux-architect` | explain Flex without touching its logic |
| T20 (i18n) | `engineering-i18n-engineer`, `humanizer` | 7 locales, RTL, natural copy |
| T27 (email) | `email-ops`, `security-review` | consent, unsubscribe, transactional separation |
| Any user-facing copy | `brand-voice`, `humanizer` | ILWIR voice, no AI tone |
| T21 + before every report | `verification-loop`, `code-review` on your own diff | prove it, find your own bugs |

## 3. Commands (Git Bash). Copy exactly.
```bash
N=C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe
export PATH="/d/workbuddy/WorkBuddyAI/resources/vendor/PortableGit/cmd:$PATH"
cd /d/app/ilwirsports2/_codex_work/workspace-move-recovery/phase-c-release
# one test file per run:
NO_COLOR=1 TEMP=/d/tmp-claude TMP=/d/tmp-claude "$N" node_modules/vitest/vitest.mjs run src/test/<file> 2>&1 | grep -E "Tests |FAIL|Error" | head -20
# typecheck:
"$N" --max-old-space-size=6144 node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
# regenerate the route tree after you add or rename ANY file in src/routes:
cp docs/agentic/tools/gen-route-tree.mjs.txt ./.gen-routes.tmp.mjs && "$N" ./.gen-routes.tmp.mjs; rm -f ./.gen-routes.tmp.mjs
git diff --stat src/routeTree.gen.ts      # must show only your route changes
# CLOUD instead of the 4 lines above (no workbuddy node there):
#   npm ci --no-audit --no-fund        (once)
#   npx vitest run src/test/<file> 2>&1 | grep -E "Tests |FAIL|Error" | head -20
#   npx tsc --noEmit -p tsconfig.json
#   cp docs/agentic/tools/gen-route-tree.mjs.txt ./.gen-routes.tmp.mjs && node ./.gen-routes.tmp.mjs; rm -f ./.gen-routes.tmp.mjs
#   (on PC the same generator also lives at docs/agentic/tools/gen-route-tree.mjs.txt)
# commit:
git add <exact files> && git -c user.name="Autopilot Bot" commit -F /d/tmp-claude/msg.txt
```
- The commit message is `feat(023): T0x <short>` or `fix(023): …`, and its last line is
  `Co-Authored-By: <your model name> <noreply@anthropic.com>`.
- Paste only the `Tests N passed` lines into notes, never whole test output.

## 4. How to code here (follow this; it is how this repo works)
- **Find a sibling and copy its shape.** Before writing a new file, open the closest existing one and copy its
  imports and structure:

  | New thing | Copy from |
  |---|---|
  | Un-nested route | `src/routes/sessions_.$sessionId.recap.tsx` (note the `_` and the `"/sessions_/$sessionId/recap"` string) |
  | Slug lookup | the loader in `src/routes/session.$slug.tsx` |
  | Server function | any `createServerFn` in `src/lib/admin-league-lifecycle.functions.ts` (`.middleware([requireSupabaseAuth])`, a zod `.inputValidator`, then a guard, then work) |
  | MCP tool | `src/lib/mcp/tools/host-list-payments.ts` (read) and `src/lib/mcp/tools/host-remove-player.ts` (write: preview → `confirm_token`) |
  | Confirm tokens | `issueConfirmToken` / `fingerprintConfirmState`, as used in `src/lib/leagues/competition-player-staff-actions.server.ts` |
  | PGlite SQL test | `src/test/022-c3-league-lifecycle.pglite.test.ts` (base schema const, live enum types, `set_config('request.jwt.claim.role', …)` to act as a role) |
  | UI test | any `src/test/022-c3-e-*.test.tsx` |

- **One code path.** The browser server functions and the MCP tools both call `src/lib/lineup/lineup.server.ts`. Never
  write the same rule twice.
- **Pure first.** Formations, the tick rule and the WhatsApp text are pure functions with no imports from server
  files. Test them with plain inputs.
- **Errors.** Return `{ ok:false, code, message }` with a short human message. Never show a raw Postgres error to a
  user.
- **SQL rules:**
  - Every function is `SECURITY DEFINER SET search_path = pg_catalog, public`.
  - Then `REVOKE ALL ON FUNCTION … FROM PUBLIC, anon, authenticated;`, then GRANT EXECUTE only to the role that
    needs it.
  - Check `auth.uid()` / `auth.role()` inside.
  - Use `FOR UPDATE` when counting caps.
  - The race guard is the UNIQUE index, not app code.
  - Compare enum columns as `status::text IN ('joined', …)`.
  - Start each migration with `SET lock_timeout = '8s';`.
  - No TRUNCATE.
- **React rules:**
  - A `useQuery` `queryFn` must never return `undefined`. Return `null`.
  - Wrap `localStorage` in try/catch.
  - Use the existing i18n hook for every visible string (look how `sessions.$sessionId.tsx` gets text) and add the
    keys to `src/lib/i18n-domain-resources.ts` for all 7 locales (en, ms, ar, id, tr, ur, fr).
- **Design rules (ILWIR):**
  - obsidian/graphite background, emerald = active/live/Team Green, gold = Team Gold, used sparingly;
  - text contrast ≥ 4.5:1;
  - tap targets ≥ 44 px;
  - design for 375 px first;
  - respect reduced motion;
  - in RTL, mirror the text, not the pitch geometry;
  - every block has loading, empty, error and success states;
  - no "coming soon" controls.
- **Red → green.** For each task: write the test, run it, see it FAIL and note the failure line. Then implement, run
  it, see it PASS. Also do one negative control (break the code on purpose, see the test fail, put it back).

## 5. Facts you will need (verified by the coordinator — trust these, but re-read the lines before editing)
- **The bug the owner saw:** `src/routes/sessions.$sessionId.tsx` has
  `queryKey: ["session", sessionId, authUser?.id ?? null]` (~line 319). Its `queryFn` does
  `if (isActorChangedError(err)) return undefined;`. That causes "data is undefined".
- **Why the review page never shows:** in `src/routeTree.gen.ts`, `SessionsSessionIdReviewRoute` and
  `SessionsSessionIdCheckinRoute` have `getParentRoute: () => SessionsSessionIdRoute`, and that parent has no
  `<Outlet/>`. `sessions.$sessionId.qr.tsx` only redirects, so leave it alone.
- **The MCP review link** is built in `src/lib/mcp/tools/get-session-review-link.ts` line ~62:
  `` `${APP_ORIGIN}/sessions/${session_id}/review` ``.
- **The create wizard** is `src/routes/sessions.new.tsx`, `STEPS = ["Basics","Format","Sport","Community","Review"]`.
  It stays 5 steps.
- **Formats:** `src/lib/play-format.ts` `PLAY_FORMATS_BY_SPORT` = Football 5v5/7v7/9v9/11v11, Futsal 4v4/5v5/6v6.
  Starters come from `PlayFormatSpec`.
- **Existing positions:** `setMySessionPosition` in `src/lib/sessions.functions.ts` uses GK/DEF/MID/FWD on
  `session_participants.position`, and there is a team balancer. Leave both working. The new lineup is separate
  data.
- **Existing teams:** `session_teams` / `session_team_members` belong to the host fixture generator
  (`session_fixtures`). Do not reuse them for the lineup and do not change them.
- **Participant statuses** used in code: `joined`, `attended`, `waitlist`, `left`, `cancelled`.
- **Payments:** table `participant_payments` (`status`, `receipt_ocr_status`, `receipt_ocr`, `receipt_flags`,
  `manual_review_status`, `receipt_path`, `receipt_url`, `approved_at`). The AI check result is written by
  `record_receipt_ocr_result`; read `src/lib/payments-flow.functions.ts` ~lines 320–470 before writing the tick
  rule.
- **Host payment tools** already exist: `host_list_payments`, `host_decide_payment`, in
  `src/lib/session-payment-ops.server.ts`. Extend them; do not duplicate them.
- **The paid join** already shows the DuitNow QR and receipt upload: `src/components/sessions/CinematicPaymentStage.tsx`
  and the payments flow. Reuse them after Confirm. Do not build a new payment screen.
- **Session create** for BOTH the wizard and MCP goes through `createSessionCore` in `src/lib/sessions.functions.ts`
  (`createSession` server fn at ~line 118). It already has a "non-critical welcome message" try/catch (~line 371):
  put the article step next to it in the same style.
- **Articles** table columns: `slug, title, excerpt, body_md, faq, city, sport_slug, status, published_at, metadata,
  product_id, hero_url, seo_title, meta_description, author_name`. No `session_id` yet (T22 adds it). Article page:
  `src/routes/blog.$slug.tsx`; its head already has a robots rule for `is_unenriched_product_article` (~line 98):
  add the session rule beside it. Writer: `upsertArticle` + `buildReadinessReport` in
  `src/lib/admin-articles.functions.ts`. AI call shape (Lovable AI gateway, `LOVABLE_API_KEY`):
  `src/lib/admin-articles-ai.functions.ts`. Cron hook shape + secret check: `src/routes/api/public/hooks/publish-scheduled.ts`.
- **Reviews** table `session_reviews` (`stars, review_text, status, consent_public, verified_attendance,
  reviewer_id, session_id`). Rules + eligibility: `src/lib/session-reviews.functions.ts` (`reviewEligibility`,
  `REVIEW_WINDOW_DAYS = 14`, and T144 `createRecapArticle` — reuse its body building). XP: trigger
  `xp_on_session_review_created` gives **10 XP only when `verified_attendance = true`** (migration
  `20261022097000_session_reviews.sql` ~line 701). Show exactly that; never invent another reward.
- **WhatsApp group invite links** (`chat.whatsapp.com/…`) cannot carry pre-filled text. That is why "Open the group"
  copies the list first. `wa.me/?text=` opens WhatsApp with the text, and the user picks the group.

## 6. Order, speed and stopping
**Work fast by working narrow** (this is how you finish everything without breaking things):
- Read only the files a task names, and only the line ranges you need (grep first, then read 40–80 lines).
- Make independent tool calls in one batch (e.g. read 3 files at once). Do not re-read a file you just edited.
- One test file per run; paste only the `Tests N passed` line. Run the full regression set only at phase ends.
- Do not refactor, rename or "improve" anything a task does not ask for. Small diffs review fast and break nothing.
- Do not wait or ask: if blocked, write `BLOCKED:` / `UNCLEAR:` in PROGRESS.md and go to the next task.
- Commit after every task (one commit per task). Never end with uncommitted work.

Order: T01–T05 first (they fix what the owner saw), then T22–T26 (articles: the owner's traffic priority), then the
rest as listed in §0.3.

If your context gets large:
  1. stop at a clean commit;
  2. write the exact next step in `PROGRESS.md`;
  3. (cloud) push `cloud/023`;
  4. report.

## 7. Final gate (run each step yourself and see the output)
1. tsc exit 0.
2. `"$N" scripts/review-diff.cjs` → 0 blocking.
3. `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_CONFIG_PARAMETERS="'credential.helper'='' 'credential.helper'='manager'" "$N" scripts/pre-push-main-guard.cjs`
   → `PRE-PUSH GUARD: OK`.
4. Every `src/test/023-*` file is green.
5. The session regression files listed in T21 are green, and each pass count is >= the baseline from §1b.4.
   Put the baseline-vs-final table in the report.
6. `git status` shows nothing of yours uncommitted.

## 8. Report (exact headings)
- **DID**
- **EVIDENCE:** SHA per task, and test file → pass count. Also the red-first failure line for each task.
- **FAILED**
- **BLOCKED**
- **NOT DONE:** mandatory; never empty while a task is open.
- **NEW MIGRATIONS:** file names (expected: `20261026130000`, `20261026130100`, `20261026130200`); NOT applied.
  The coordinator applies them and adds the `session-articles` cron job.
- **NEEDS NATIVE-SPEAKER CHECK:** the i18n keys.
- **NEXT**
- **SKILLS TABLE:** Skill | invoked how | what it changed.
- **Self-score /10.**

Prefix anything you could not prove with `UNVERIFIED —`.
