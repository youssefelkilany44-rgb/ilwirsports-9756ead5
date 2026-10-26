# WORKER PROMPT — lane SB-C: Co-host grant/revoke UI (SB-03 = 022 T219 = 004 T113)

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

## YOUR LANE: SB-C — Co-host grant/revoke UI (SB-03 = 022 T219 = 004 T113)

Recon done: server fns exist in `src/lib/sessions.functions.ts` (`grantSessionCoHost` ~:3110, `revokeSessionCoHost` ~:3121; inputs `{sessionId, targetUserId}` uuid; cores ~:3036/:3082; host-only; target ≠ host; grant upserts `session_co_hosts` with `onConflict "session_id,user_id"`; both write `admin_audit_log` fail-closed; NO notification is sent; revoke does not check the target was active). No list endpoint exists; table `session_co_hosts` (migration `20260904030200`, columns id, session_id, user_id, granted_by, created_at, revoked_at; `UNIQUE NULLS NOT DISTINCT (session_id,user_id,revoked_at)`; RLS read for host/co-host/admin). **RISK to settle first (UNVERIFIED):** the upsert conflict target `(session_id,user_id)` has no matching unique index in that migration — grep `supabase/migrations` for a later unique index; if none, the live grant fails (the mocked test cannot catch it) → a forward-only migration or a core fix is needed (sessions.functions.ts then becomes allowed for this one fix). Also T115 is ticked but no notification exists.
Settings route `src/routes/sessions_.$sessionId.settings.tsx` (137 lines): `beforeLoad` redirects non-hosts; the no-sport branch replaces the panel → mount outside it. Co-host abilities VERIFIED in code: check-in with the scanner (`isAuthorizedScanner`); cannot grant/revoke. `CO_HOST_ALLOWED/FORBIDDEN` in `src/lib/sessions/co-host-authority.ts` — only check_in is enforced; keep other abilities OUT of UI copy. Draft empty-state: "Co-hosts can check in players with the attendance scanner." Build `CoHostSection({sessionId,isHost})` (+ new read fn `src/lib/session-cohosts.functions.ts`, host-only, returns user_id/display_name/avatar_url for active rows), participant picker from joined/attended participants excluding the host (no email/phone), revoke with confirmation, states loading/empty/error-retry/success (aria-live), refusal message shown; PlayerChip pattern in `SessionAccessRequestsSection.tsx`; test pattern `src/test/session-cohost.test.ts`. i18n in a new domain file. CONTRACT: YES.

---

**Report format (final message):** `DID / EVIDENCE (red-first proofs, negative controls with counts, exact test lines) / FAILED /
BLOCKED / NOT DONE / NEXT / FILES (absolute paths) / SKILLS TABLE (only skills really loaded with the Skill tool) / self-score /10`.
