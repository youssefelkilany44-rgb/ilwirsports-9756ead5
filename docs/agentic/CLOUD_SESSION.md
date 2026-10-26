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

- NOT uploaded yet (waiting for the owner OK): older PC-only reports (Phase D v2–v4 lanes, gstack audits, security
  evidence) that would go in `docs/agentic/pc-archive/`. The 731 MB of screenshots and browser profiles are never uploaded (browser profiles
  hold login cookies).

## 2. What a cloud session does NOT have
- The owner's brain (`Second_Brain`), the PC memory files and the other 1,700+ skills on the PC.
- Test-account passwords and saved logins (`D:\qa-auth`). For Phase D in the cloud the owner adds them as
  environment variables in the cloud environment settings (see §6). Never ask for them in chat.
- The PC's node path. In cloud use `npm ci`, `npx vitest run <file>`, `npx tsc --noEmit` (see the prompt §3).
- Maybe the MCP connectors (`ilwirsports`, `lovable`). Check on day one: if the tool list has
  `mcp__…query_database` / `ilwirsports` tools, live DB and MCP tests work; if not, those steps are BLOCKED —
  tell the owner, never fake them.

## 3. Memory digest (the PC memory that matters for building; no secrets)
- `main` is pushed only by the coordinator (now the cloud one, §4), after `node scripts/pre-push-main-guard.cjs` prints OK. Never
  force-push. A push is not a deploy: only the owner's Lovable Publish reaches ilwirsports.app.
- Lovable's bot commits to `main` and keeps stripping the A-B-A guard in
  `src/integrations/supabase/previewAuthStorage.ts`. Never remove it; the coordinator restores it after bot merges.
- `session_participants` has live column-level grants (since 2026-10-26). Never ALTER it; new data goes in new tables.
- Live DDL is applied by the coordinator only (§4): dry-run first, `lock_timeout` ≤ 8 s, no TRUNCATE.
- HitPay stays SANDBOX until the owner says live. Never message the Lovable agent.
- No local/cloud production builds (`vite build`). Tests and tsc only.
- Never invent users, prices, reviews, XP, attendance or mosque/prayer claims. Review XP = 10, only with a verified
  check-in (existing trigger).
- AdSense: every session gets an article page, but only pages with real unique content are indexed (spec 023
  FR-022, spec 022 FR-087/FR-088). Never mass-publish thin pages; never fake traffic.
- Formations count outfield players; the GK is extra (futsal 1-2-1 = 5 players). Football and futsal allow 2–4
  teams.
- Phase D (live testing) has NOT started; it runs after the build work (now from the cloud, §6).

## 4. The cloud is the main workplace (owner decision 2026-10-26)
- From 2026-10-26 the owner works **only from the cloud**: the rest of spec 023, Phase C leftovers (C5 marketing
  email = T27), spec 024 Phase A, the store audit, and Phase D. The PC is a mirror that pulls GitHub every 15 min.
- Only ONE writer at a time: the cloud coordinator and its Haiku workers. No PC worker runs while the cloud works.
- Workers commit on `cloud/023`. The cloud coordinator reviews every diff, then pushes `cloud/023`.
- Merging into `main` (the cloud coordinator does it, following AGENTS.md MERGE / PUSH / PUBLISH LAW):
  `git fetch origin main` → merge bot commits `--ff-only` → check the A-B-A guard in
  `src/integrations/supabase/previewAuthStorage.ts` → `node scripts/pre-push-main-guard.cjs` prints
  `PRE-PUSH GUARD: OK` → push `main` (never force, never `--no-verify`) → ask the owner to Publish → verify the live
  domain (`/version.json` SHA + 10× probes of `/`, `/store`, `/sessions`, `/about`).
- **Spec 023 must not reach `main` before T25** (session articles noindex + out of sitemap/blog index).
- Live DDL (migrations): only with the Lovable `query_database` connector, dry-run in a rolled-back block first,
  `SET lock_timeout = '8s'`, wait for no `idle in transaction`, never TRUNCATE. If the connector is missing, stop
  and tell the owner. Pending: `20261026130000`, `130100`, `130200` + the pg_cron job for
  `/api/public/hooks/session-articles` (every 10 min).
- Lovable's agent is never messaged. Only the owner clicks Publish.

## 5. Owner steps to start the cloud session
1. Open claude.ai/code → New session → repo `youssefelkilany44-rgb/ilwirsports-9756ead5`, branch `cloud/023`.
2. Environment: network access **Full** (needs npm, ilwirsports.app, supabase.co, Playwright downloads).
3. Model Opus 5.5. Paste everything below the `---` line of `docs/agentic/CLOUD_SWITCH_PROMPT.md`.
4. It reports in the chat. Say "continue" for the next block; say "merge" when it asks to merge into `main`;
   click Publish in Lovable when it asks.

## 6. Phase D from the cloud (live testing)
- The owner adds, once, in the cloud environment's **environment variables** (never in chat, never in git):
  `QA_BASE=https://ilwirsports.app` and, for each test account, the email/password pairs the Phase D scripts read
  (`QA_EMAIL` / `QA_PASSWORD`, or per-role names the coordinator lists from `scripts/qa/*.mjs` before starting).
  The values are in `D:\qa-auth\accounts.md` on the PC; the owner copies them, no agent reads that file.
- Scripts mint fresh logins with `scripts/qa/capture-auth-state.mjs` into a temp `QA_AUTH_DIR` (never committed).
- `npx playwright install chromium` once per session. Prompt: `docs/agentic/bus/PHASE_D_PROMPT_WEAK_MODEL.md`.
- Never print a password or token; never commit `storage_*.json`.

Credits: the cloud session's free credits and their expiry are shown in the owner's claude.ai account. The
coordinator cannot see them; check the amount there before a long run.
