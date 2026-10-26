# Working from a cloud session (Claude Code on the web)

A cloud session gets a fresh copy of this GitHub repo and nothing else. Anything that exists only on the owner's PC
is missing there. This file lists what is in GitHub, what is not, and the rules that keep the PC and the cloud from
clashing.

## 1. What a cloud session has (all in GitHub)
- The code, all specs (`specs/`), and the worker prompt: `specs/023-session-lineup-and-clarity/WORKER_PROMPT.md`.
- The progress board: `specs/023-session-lineup-and-clarity/PROGRESS.md` (shared by PC and cloud workers).
- The skills the worker needs, in `.claude/skills/`: tdd, postgres-patterns, database-migrations, security-review,
  mcp-server-patterns, impeccable (without its detector scripts), make-interfaces-feel-better, design-ux-architect,
  humanizer, no-ai-slop, article-writing, brand-voice, seo, code-review, verification-loop, diagnosing-bugs,
  react-patterns, react-testing, frontend-a11y, motion-ui, emil-design-eng, engineering-i18n-engineer, email-ops,
  search-first, plus the ILWIR skills (ilwir-article-engine, ilwir-session-broadcaster, ilwir-admin-orders,
  ilwir-product-importer, ilwir-product-media-standard, hitpay, testsprite-*).
- The route-tree generator: `docs/agentic/tools/gen-route-tree.mjs.txt`.
- Expert agents in `.claude/agents/` (worker, code-reviewer, security-reviewer, database-reviewer, typescript-reviewer,
  react-reviewer, silent-failure-hunter, tdd-guide, planner, architect, researcher, e2e-runner, ilwir-*), plus ~30
  more skills (spec-kit chain, testing, accessibility, product) — full list in `docs/agentic/CLOUD_SWITCH_PROMPT.md` §5.
- PC memory copy: `docs/agentic/memory/`; owner preferences: `docs/agentic/OWNER_PREFERENCES.md`.
- The shared agent bus: `docs/agentic/AGENT_BUS.md`; the spec 022 coordination files: `docs/agentic/bus/`.
- The owner's screenshots: `docs/agentic/screenshots/`. Open-task counts: `docs/agentic/OPEN_TASKS_INVENTORY.md`.
- The cloud start prompt: `docs/agentic/CLOUD_SWITCH_PROMPT.md`.
- The project rules: `AGENTS.md` (loaded through `CLAUDE.md`).

## 2. What a cloud session does NOT have
- The owner's brain (`Second_Brain`), the PC memory files and the other 1,700+ skills on the PC.
- The live database tools (Lovable `query_database`). The cloud worker never runs live SQL anyway; the PC
  coordinator applies migrations.
- Test-account passwords and saved logins (`D:\qa-auth`). Phase D live testing stays on the PC.
- The owner's screenshots on `D:\`.
- The PC's node path. In cloud use `npm ci`, `npx vitest run <file>`, `npx tsc --noEmit` (see the prompt §3).

## 3. Memory digest (the PC memory that matters for building; no secrets)
- `main` is pushed only by the PC coordinator, after `node scripts/pre-push-main-guard.cjs` prints OK. Never
  force-push. A push is not a deploy: only the owner's Lovable Publish reaches ilwirsports.app.
- Lovable's bot commits to `main` and keeps stripping the A-B-A guard in
  `src/integrations/supabase/previewAuthStorage.ts`. Never remove it; the coordinator restores it after bot merges.
- `session_participants` has live column-level grants (since 2026-10-26). Never ALTER it; new data goes in new tables.
- Live DDL is applied by the coordinator only: dry-run first, `lock_timeout` ≤ 8 s, no TRUNCATE.
- HitPay stays SANDBOX until the owner says live. Never message the Lovable agent.
- No local/cloud production builds (`vite build`). Tests and tsc only.
- Never invent users, prices, reviews, XP, attendance or mosque/prayer claims. Review XP = 10, only with a verified
  check-in (existing trigger).
- AdSense: every session gets an article page, but only pages with real unique content are indexed (spec 023
  FR-022, spec 022 FR-087/FR-088). Never mass-publish thin pages; never fake traffic.
- Formations count outfield players; the GK is extra (futsal 1-2-1 = 5 players). Football and futsal allow 2–4
  teams.
- Phase D (live testing) has NOT started; it runs after the build work, from the PC.

## 4. One writer at a time (this is how nothing clashes)
- Only ONE worker builds at a time: either the PC worker OR the cloud worker, never both.
- Before starting a cloud worker, stop the PC worker and make sure its last work is committed and pushed (the
  coordinator does this).
- The cloud worker works on branch `cloud/023` only and pushes only that branch. It never pushes `main`.
- When the cloud worker reports, the PC coordinator fetches `cloud/023`, reviews every line, re-runs the tests,
  merges into `main` through the guard, and applies the migrations live. After that, the cloud branch is done.
- If you switch back to the PC, the PC worker continues from `PROGRESS.md` (same file, same rows).

## 5. Owner steps to start a cloud worker
1. Tell the coordinator (PC session) "switching to cloud". It stops the PC worker, commits, pushes `main`, and
   confirms the SHA.
2. Open claude.ai/code, pick the repo `youssefelkilany44-rgb/ilwirsports-9756ead5`, and allow network access to
   the npm registry (needed for `npm ci`).
3. Paste everything below the `---` line of `docs/agentic/CLOUD_SWITCH_PROMPT.md` (the coordinator prompt; it
   spawns Haiku workers with `WORKER_PROMPT.md`).
4. When it reports, paste the report into the PC session. The coordinator reviews and merges.

Credits: the cloud session's free credits and their expiry are shown in the owner's claude.ai account. The
coordinator cannot see them; check the amount there before a long run.
