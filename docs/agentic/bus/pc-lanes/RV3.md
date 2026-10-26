# WORKER PROMPT — lane RV3: Review UI cards and wiring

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

## YOUR LANE: RV3 — Review UI cards and wiring

Cards (check whether they exist: `src/components/sessions/review/{ReviewHeadsUpCard,HostReviewShareCard,PlayerReviewCta,review-nudge-utils}.tsx`, domain file `src/lib/i18n/domains/sessions-review-nudge.ts`, test `src/test/023-review-nudge-components.test.tsx`; the RN-1b report in PC_SWITCH_PROMPT §3 says what is finished). Props contracts: `ReviewHeadsUpCard({audience:'host'|'player', startsAt, reviewsOpenAt})`, `HostReviewShareCard({sessionTitle, reviewUrl, joinedCount, reviewedCount, windowEndsAt})` with pure `buildReviewShareMessage({title,url,t})`, `PlayerReviewCta({reviewUrl, windowEndsAt, alreadyReviewed})`.
YOUR TASKS: finish whatever is incomplete; then WIRE them into `src/routes/sessions.$sessionId.tsx` (hot file ~2000 lines: ONE writer, surgical edits): before the session ends → host sees `ReviewHeadsUpCard audience=host`, joined players see `audience=player`; after end (window open) → host sees `HostReviewShareCard` (real counts only: joined/attended players vs reviews), a joined/attended non-reviewer sees `PlayerReviewCta`; never for waitlist/guests/cancelled. Do not duplicate the existing `SessionReviewCard` (keep it; the new cards sit above/around it as designed). Add a behaviour test of the page order/visibility (`src/test/023-session-page-order.test.tsx` shows the pattern). CONTRACT: CONSERVATIVE.

---

**Report format (final message):** `DID / EVIDENCE (red-first proofs, negative controls with counts, exact test lines) / FAILED /
BLOCKED / NOT DONE / NEXT / FILES (absolute paths) / SKILLS TABLE (only skills really loaded with the Skill tool) / self-score /10`.
