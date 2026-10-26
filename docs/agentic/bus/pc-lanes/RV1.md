# WORKER PROMPT — lane RV1: Review-attendance leftovers (claims migration `20261026160000`)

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

## YOUR LANE: RV1 — Review-attendance leftovers (claims migration `20261026160000`)

Already built (do NOT redo): migration `supabase/migrations/20261026160000_session_attendance_claims.sql` (table `session_attendance_claims`, `apply_review_attendance(p_review_id)` service_role-only, triggers on `session_reviews` insert/status and `participant_payments`, reason `review_attendance` = 40 XP, reversal rows, restore re-grant), `src/lib/session-reviews.functions.ts` (reviewEligibility kind verified|member, reviewRpcFor, getSessionReviewState kind+claimedAttendance), `src/lib/session-attendance-claims.functions.ts`, `SessionReviewCard` member note, host roster pill "Played (review)", tests `023-review-attendance-claim.pglite` (37), `023-review-attendance-leaderboard.pglite` (9), `023-review-eligibility-member`, `023-review-claim-server`, `023-review-card-member`, `023-review-claim-wiring`, `022-rv-review-ui` (1 assertion changed). Owner rule: joined (not waitlist) + review → played + attendance XP; XP waits for staff pass (review status `visible`); paid sessions need `participant_payments.status='approved'`.
Fixed by the coordinator already: B1 (deep-link route no longer shows the verified tick to members).
YOUR TASKS:
1. **B2** `src/components/reviews/SessionReviewForm.tsx` + `src/lib/review-i18n.ts`: copy "Honest feedback earns {xpAmount} XP" / "Review saved. You earned {xpAmount} XP" is shown for every non-guest kind, including member. Make it member-aware and honest: member success = "Review saved. It counts you as played and earns attendance XP once it passes the check." Do not promise XP amounts that are not granted immediately. 7 locales (`review-i18n.ts` has its own table; check its structure).
2. **B3** `src/routes/_tabs.profile.tsx`: add `review_attendance` to `REASON_META` (label) and to the `attendance` entry of `FEED_FILTERS`. **B5** `src/components/xp/XpRealtimeWatcher.tsx` `reasonLabel`: add a `review_attendance` case. Add i18n keys.
3. **B4 (owner decision pending; default NO):** `src/routes/api/public/hooks/streak-maintenance.ts` `QUALIFYING_REASONS` — leave unchanged and add a code comment + a test that pins "review_attendance does not keep a streak".
4. **B6** after the migration is applied live: regenerate `src/integrations/supabase/types.ts` (xp_reason enum) — coordinator task; leave a TODO test? No: just list it in the report.
5. Re-run the PGlite files and `022-rv-*`; re-check `022-rv-nudges` and `leaderboards-period-override` at a clean HEAD to say if they are pre-existing red.
Allow-list: the files above + their tests. CONTRACT: YES.

---

**Report format (final message):** `DID / EVIDENCE (red-first proofs, negative controls with counts, exact test lines) / FAILED /
BLOCKED / NOT DONE / NEXT / FILES (absolute paths) / SKILLS TABLE (only skills really loaded with the Skill tool) / self-score /10`.
