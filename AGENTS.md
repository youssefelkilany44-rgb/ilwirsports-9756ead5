# ILWIR SPORTS Agent Rules

- Read `HANDOFF.md` before editing and update it before stopping. Use one active writer in this worktree; other agents inspect or work in isolated worktrees. Never force-push or combine unrelated changes.
- Preserve the existing TanStack Start, React, Supabase, Cloudflare, Capacitor, and Lovable architecture. Inspect the owning boundary first; make the smallest evidence-backed change.
- Build heap is set in package.json build scripts; raise it on nitro OOM.
- Venue basemap lifetime is independent of pin coordinates; recreate only on retry or venue removal.
- Brand name is **ILWIR SPORTS**. Product tone is disciplined, premium, energetic, respectful, and grounded in Iman, Leadership, Workrate, Ikhlas, and Respect.
- Never invent users, sessions, attendance, venues, mosque or prayer-space claims, stock, prices, reviews, rewards, results, analytics, or product identifiers.
- Keep RLS and least privilege intact. Never expose PII, banking, payment, worship, or private profile data. Use forward-only migrations and never commit secrets.
- Attendance and session validation distinguish real QR proof from legitimate joined non-host review-attested attendance; a host alone never validates a session. Existing XP truth stays authoritative; paid boosts are additive and activate only after confirmed payment.
- Keep HitPay in sandbox until the user explicitly authorizes live mode. Product drafts and previews never charge or auto-publish; publication and channel feeds require complete catalog truth.
- Worship features remain free and private. Faith content must be sincere and respectful. Generative sports visuals must include compression bottoms that fully cover the knees.
- Build mobile-first, accessible, reduced-motion-safe interfaces. Run focused regressions, TypeScript, and relevant lint; run a production build only when shared boundaries change, and never claim success without evidence.
- A successful GitHub push is not deployment proof. Verify Lovable's reported commit separately, and verify the custom production domain separately again.
- Any change touching sessions, session_participants, join_session, check-in or QR must keep session-core-contract green. Run `node scripts/verify-session-core-contract.cjs` and the focused `src/test/session-core-contract.test.ts` suite; local PGlite evidence never substitutes for target database or deployed-browser proof.
- Never message, prompt, or invoke the Lovable agent unless Yusuf explicitly authorizes that exact action in the current request. General instructions such as "tell all agents", "continue", or "fix and push" are not authorization; use the file-based agent bus instead, and ask before any ambiguous Lovable-agent action that could spend credits.

## MERGE / PUSH / PUBLISH LAW (incidents 2026-09-30, 10-02, 10-04 — do not remove)

Every time `main` was pushed or published without these steps, the live app broke.
These rules bind every agent (Codex, Claude, Gemini, WorkBuddy, Antigravity, Lovable handoffs):

1. **Before any push to `main`, run `node scripts/pre-push-main-guard.cjs`.** It must print
   `PRE-PUSH GUARD: OK`. If it fails, do not push. Never `--force` / `--force-with-lease` main.
2. **Lovable's bot commits straight to `main`** (`gpt-engineer-app[bot]`: "Changes", "Work in
   progress", "Fixed RLS…", "Refreshed Supabase keys") whenever the owner clicks *Publish*,
   *Fix error*, *Try to fix* or the security scanner. Always `git fetch origin main` and
   `git log HEAD..origin/main` first; merge with `--ff-only` (or rebase your work on top). Keep the
   bot's migration files — they are already applied to the live DB.
3. **The bot strips guarded code.** Three times it removed the A-B-A guard in
   `src/integrations/supabase/previewAuthStorage.ts`. After every merge of bot commits, diff that
   file against the last good commit and restore the guard; the guard test in
   `src/test/phase-c-hotfix-1004.test.tsx` fails if it is gone.
4. **Never apply migrations during traffic without a lock plan.** Platform schema-dump sessions
   (`Supavisor`, `dumpFunc`, idle in transaction) run for ~3–4 min after every DDL and hold share
   locks. Apply with `SET lock_timeout` (≤8 s), dry-run first in a rolled-back block, batch the
   remaining files in one call once `pg_stat_activity` shows no idle-in-transaction sessions.
5. **No `TRUNCATE` inside cron/refresh functions on tables the app reads.** TRUNCATE takes ACCESS
   EXCLUSIVE; behind a long reader it queues and every page read queues behind it. On 2026-10-04
   `refresh_leaderboards()` did exactly this → 83–120 s stalls → ~100 cancelled SSR page requests
   after publish. Use `DELETE` + `pg_try_advisory_xact_lock` skip + `SET lock_timeout`. The guard
   script enforces this.
6. **After publish, verify the live domain**, not only Lovable: `curl https://ilwirsports.app/version.json`
   must show the pushed SHA, and probe `/`, `/store`, `/sessions`, `/about` — 10 tries each, all
   200 under 5 s. Check `cron.job_run_details` for slow/failed jobs in the last hour.
   **Then run `node scripts/live-smoke.mjs` (owner rule 2026-10-11).** It drives the critical
   journeys on the LIVE URL with real in-app navigation (store → every product → CTA, guest
   private pages, page errors, 375px). Add `--signed-in` with an owner-exported storageState
   (`ILWIR_STORAGE_STATE`, never a password) for the add-to-bag → bag journey. Both 2026-10-11
   store bugs (stale bag after "added to bag", "Piece unavailable") appeared ONLY on in-app
   navigation: no unit test and no fresh page load caught them. If `/version.json` says
   `build: unknown`, the SHA is unverifiable: fingerprint the release by behaviour instead.
7. **Lovable must be able to build what you push (incident 2026-10-07).** An import of
   `@capacitor/push-notifications`, which wasn't in `package.json`, passed tsc but failed
   Lovable's clean `bun install --frozen-lockfile` + `vite build` → Publish blocked ("Build errors
   need fixing"). The guard now runs, and you must never bypass:
   - `scripts/review-diff.cjs` — CodeRabbit-style severity review of the unpushed diff. Its rules
     cover undeclared deps, server imports in client code, eval/wasm on Workers, secrets, unguarded
     service role in MCP tools, swallowed errors on money paths, invented enum labels, edited
     migrations, and a stripped A-B-A guard. Critical/Major blocks the push.
   - the `bun.lock` frozen-lockfile check — add packages with `bun add`, commit `bun.lock`;
   - **NO LOCAL BUILDS (owner rule 2026-10-11).** Never run `vite build` / `npm run build` /
     `--build` locally unless the owner asks for that specific build. It needs ~8 GB of free
     commit memory and crashed this PC twice. The workflow is: push → Lovable builds → Publish →
     test on the live URL (`/version.json` = pushed SHA, then real journeys). The guard reports
     "production build NOT run locally" for boundary changes; the CI twin builds off-machine.
   One-time per clone: `node scripts/install-git-hooks.cjs` (a real `pre-push` hook for every
   agent). CI twin: `.github/workflows/push-gate.yml`. `--no-verify` on main is forbidden.

## Portable boot order

For a new agent or Lovable handoff, read these in order: `AGENT_RESUME_GUIDE.md`, `HANDOFF.md`,
`.specify/memory/constitution.md`, the relevant spec under `specs/`,
`docs/ai/RELEASE_STATE.md`, `docs/ai/QA_RELEASE_MATRIX.md`, and
`docs/ai/ARCHITECTURE.md`. Read the canonical marketing brain only for marketing or conversion
work. For marketing, conversion, creative, brand, or content work, use
`docs/ai/marketing/ILWIR_MARKETING_BRAIN.md`. For historical project decisions, use
`docs/ai/memory/INDEX.md` and only the relevant curated file. ILWIR-specific reusable workflows
are under `skills-source/`. Git/source, database, provider, deployed, and Lovable evidence are
separate claims.

---

<!-- BEGIN SPEC KIT LAW (owner-stated 2026-09-04, do not remove) -->
# ⚖️ SPEC KIT LAW — every agent in this folder

Canonical copy: `C:\Users\joo\.claude\rules\ecc\common\speckit-law.md` (loads globally).

## The full chain, never a subset
`/spec-specify → /spec-clarify → /spec-plan → /spec-tasks → /spec-analyze → /spec-implement → /spec-converge`

Skipping a stage is the most common failure here. `specify + tasks` with no `plan` and no
`analyze` is the shortcut that already shipped stale checkboxes and unreferenced requirements.
`/spec-converge` runs **after** an implementing agent reports — never instead of reading its diff.

## Proof of skill invocation is mandatory
Naming a skill is not using it. Every report carries a **SKILLS TABLE**:

| Skill | Invoked how | What it changed |
|---|---|---|

A row is valid only if the skill was actually loaded. An unbacked row is a fabricated claim.

## Verify against the repository, never the report
Open the file. Count the rows. Run the gate yourself. **Negative control before every reported
absence** — a grep returning zero is usually a naming mismatch (customer order notifications go
through `rpc("create_notification")`, so `from("notifications").insert` finds nothing and the
wrong conclusion nearly got recorded).

## "Documented" ≠ "installed" — and "not in the destination" ≠ "not on this machine"
The 67 ECC agents sat in `C:\Users\joo\ecc\agents` while every session reported them missing.
Look on disk before declaring a capability unavailable.

## The finishing bar
No customer ever reports an error. Every tab acts. Every control does what its label says. UI
parity with the apps people already use. 375px is a first-class target. Empty / loading /
restricted / failed / success states exist for every surface. Green gates do not prove a screen —
open it and measure the DOM.

## Reporting format
`DID: / EVIDENCE: / FAILED: / BLOCKED: / NOT DONE: / NEXT: / SKILLS TABLE / self-score /10`

`NOT DONE:` is mandatory. Unprovable claims are prefixed `UNVERIFIED —`. Git sync, HTTP 200, a
passing build and data presence are not production proof. A push to `main` is not a deploy.
<!-- END SPEC KIT LAW -->

## ARTICLES & SITE CONTENT LAW (2026-10-21 — every agent)
- Any blog post, guide, article or SEO page copy for ilwirsports.app MUST go through the repo skill
  `.claude/skills/ilwir-article-engine/SKILL.md`. No exceptions, no shortcuts.
- The `humanizer` skill pass is mandatory, then `no-ai-slop` detect = 0 flags. The readiness gate must score ≥ 60.
- Real facts only (DB / brain / cited source). Never invent specs, features, prices, reviews or attendance.
- Each article needs real information gain: a live-data table, a real flow walk, or an owner note from
  `docs/content/owner-notes.md`.
- Editorial publishing (owner revision 2026-11-25; `specs/038-omnicommerce/round10-owner-requirements.json`, R10-ARTICLE10): the target is at least ten distinct, first-time, quality-approved editorial publications with successful canonical public receipts per complete Asia/Kuala_Lumpur calendar day. This expressly supersedes the former five-per-UTC-day limit and the historical one-time launch exception. Update the existing publisher, review capacity, bounded stage budgets and schedule coherently; retain factual provenance, manual-draft protections and spent failed/uncertain paid claims. Do not count republications, noindex session stories, attempts or failed public receipts. Never move a selected publication date silently or produce quota filler. Report an actual daily shortfall with cause and corrective action. Policy authorization is not proof that the new source, migration or schedule has been deployed.
- **Session story pages (owner rule 2026-10-26, spec 023 FR-020..FR-024).** Every session gets an automatic article
  built from its own DB facts (the AI writes prose from those facts only; numbers are checked against them). These are
  NOT editorial drip articles: they are `noindex,follow` and left out of the blog index and sitemap until
  `sessionArticleIndexable` says they have real unique content. Private sessions → draft; QA sessions → none. The
  editorial drip rules above still apply to every other article.

## SECRETS LAW (2026-10-21)
- Test-account passwords, session tokens (`storage_*.json`, `D:/qa-auth/*.json`) and the `outputs/` package are never
  committed. `.gitignore` enforces it; do not weaken it.
- Scripts read credentials from env at run time and never print them.
- Before any push, scan `git log -p origin/main..HEAD` for credential strings. If one is found, stop and rebuild the
  unpushed commits.

## DRIZZLE MIRROR LAW (2026-10-22)
- The Lovable bot now also writes SQL to `drizzle/migrations/*.sql` (platform-applied live).
- After every bot merge, mirror each new drizzle migration into `supabase/migrations/<ts>_mirror_drizzle_<name>.sql`:
  idempotent, `lock_timeout 8s`, with a header naming the source file and the live verification query.
- Then add the tracking row in Phase C.
- Never delete the drizzle files; they are the platform's record.
