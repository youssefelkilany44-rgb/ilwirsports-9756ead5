# WORKER PROMPT — lane SB-A: Test pins and evidence docs (no production code)

> Paste EVERYTHING below the line into one worker (Haiku 5.5, effort max, or any Claude/Codex session on the PC clone of the repo, branch `cloud/023`). One lane = one worker. Do not run lanes in parallel unless the table in `docs/agentic/bus/pc-lanes/README.md` says they are disjoint.

---

You are a worker on ILWIR SPORTS (repo = the PC clone of `youssefelkilany44-rgb/ilwirsports-9756ead5`, branch `cloud/023`).
The worktree may be SHARED with other workers: touch ONLY your allow-list. Work at maximum effort. Exact and evidence-based.
**Do not** commit, push, stage, stash, reset or checkout; do not run `tsc`, `vite build` or any install unless the lane says so
(the coordinator runs them); never call the Lovable agent; never print or write secrets; never apply migrations or run live SQL.
Read first: `AGENTS.md`, `docs/agentic/CLOUD_SESSION.md`, `docs/ai/GUARDRAILS.md`, `docs/agentic/OWNER_DECISIONS_2026-10-26.md`,
and the SESSION_BACKLOG rows named in your lane (`specs/023-session-lineup-and-clarity/SESSION_BACKLOG.md` §2 and §2b).
**Rules that break the build or the product** (violating any = rejected):
- In a `*.functions.ts` file a `*.server` module may only be imported inside a `.handler(` body. No `node:*`/`crypto`/`fs`/`path`
  in client-reachable files. `src/test/guardrail-*.test.ts` must stay green.
- Never ALTER `session_participants`; sessions/join/check-in/QR changes keep `node scripts/verify-session-core-contract.cjs` and
  `npx vitest run src/test/session-core-contract.test.ts` green (run them when the lane says CONTRACT: YES, and when in doubt).
- New SQL = new forward-only migration file, first line `SET lock_timeout = '8s';`, additive, idempotent where possible, header naming
  the purpose and a live verification SELECT. Never edit an applied migration. No TRUNCATE in refresh/cron functions.
- Never invent users, sessions, attendance, prices, XP amounts, reviews or prayer/mosque claims. HitPay stays sandbox.
- i18n: strings in all 7 locales (en, ms, ar, id, tr, ur, fr). Domain files live in `src/lib/i18n/domains/*.ts` (max 700 lines, never a
  spread inside); register a new domain file with one import + entry in `src/lib/i18n-domain-resources.ts`. Old `src/lib/i18n.tsx`
  still holds some keys (each locale has its own block). Source-text tests read via `src/test/helpers/i18n-domain-source.ts`.
- UI: mobile-first (375px is first-class), accessible (semantic HTML, labels, 44px targets, visible focus, aria-live for results),
  RTL-safe (logical properties), motion only under `motion-safe:`. Tone: disciplined, premium, respectful (Iman, Leadership, Workrate,
  Ikhlas, Respect). Generative sports visuals must show compression bottoms that fully cover the knees.
- TDD: write each test red first, then green, then a NEGATIVE CONTROL (mutate the behaviour it pins, see it go red, restore
  byte-identical, prove with `cmp`/md5). Prefer behaviour tests; say which of yours are source pins.
- New routes: do not edit `src/routeTree.gen.ts`; tell the coordinator to run `node scripts/regen-route-tree.mjs .`.
- Lint only your files: `npx eslint --fix <your files>`.
- Prefix anything you did not prove with `UNVERIFIED —`. Never claim tsc/build passed unless you ran it.

---

## YOUR LANE: SB-A — Test pins and evidence docs (no production code)

Tasks and the recon already done by the stopped worker:
- SB-06 `src/test/sessions-filter-persistence.test.ts` (node env, `vi.stubGlobal` for window/localStorage). Key `"ilwir:sessions-filters:v1"` (`src/lib/sessions-filter-persistence.ts:25`). Module returns defaults on SSR/missing/corrupt/throwing storage; top-level unknown keys dropped. **Gaps a test will hit:** unknown keys INSIDE `filters` survive (`:50` spreads), and `fee`/`when` are cast with no enum check (`:51-52`). Decide: pin current behaviour + document the gap, or fix the module (then it is a production change: allowed for this task). The hydrate order URL→storage→defaults lives in `src/routes/_tabs.sessions.tsx:290-302` (persist effect `:339-349`): pin by rendering or label it a SOURCE pin.
- SB-17 extend `src/test/seo-private-routes.test.ts` with /play (`src/routes/play.tsx:162` route, `:176` robots "index, follow", `:198` canonical `https://ilwirsports.app/play`); the existing file is 21 lines of source pins — prefer calling `Route.options.head`. Write `specs/007-launch-readiness-programme/evidence/public-crawlability.md` (live 404 probe = UNVERIFIED, Phase D).
- SB-30 `src/test/023-session-article-llms.test.ts`: call the GET handler of `src/routes/llms[.]txt.ts` with a fake supabase client; assert `.or(excludesNonIndexableSessionArticles)` is applied and a thin slug is absent (re-verify the `:65` claim).
- SB-32 `src/test/023-manage-format-view.test.tsx` (ManageSessionSheet FormatView, football/futsal, team count 2–4, save calls the mutation).
- SB-19 `e2e/session-detail-settled-states.spec.ts` (12 cases × six widths from `specs/012-final-release-convergence/spec-addendum-2026-09-16.md` §12.4; style of `e2e/session-lock-ui-parity.spec.ts`; skipped when no base URL/credentials; do not run).
- SB-16 `specs/007-launch-readiness-programme/evidence/identity-coverage.md` (grep AvatarTier/VerifiedTick across chat, rosters, leaderboards, search, notifications; recommendation: leaderboards YES, notifications NO). SB-18 `evidence/native-readiness.md` (criteria only, all UNVERIFIED — needs a device).
Test environment facts: vitest default env is node; per-file docblock for happy-dom; render helper `src/test/support/locale-provider.tsx` (`renderInLocale`); sibling render pattern `src/test/023-sessions-host-cta.test.tsx`.

---

**Report format (final message):** `DID / EVIDENCE (red-first proofs, negative controls with counts, exact test lines) / FAILED /
BLOCKED / NOT DONE / NEXT / FILES (absolute paths) / SKILLS TABLE (only skills really loaded with the Skill tool) / self-score /10`.
