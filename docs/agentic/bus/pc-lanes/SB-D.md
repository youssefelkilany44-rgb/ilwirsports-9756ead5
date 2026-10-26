# WORKER PROMPT — lane SB-D: Host Move UI on the pitch (SB-23)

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

## YOUR LANE: SB-D — Host Move UI on the pitch (SB-23)

Recon done: server `hostMoveLineupSpot` in `src/lib/lineup/lineup.functions.ts:111-127` (strict input `{session_id uuid, user_id uuid, team_index 0..3, slot /^[A-Z][A-Z0-9]{0,7}$/}`; client must call via dynamic import like `releaseMyLineupSpot` at `SessionLineupBlock.tsx:197`) → `lineup.server.ts` `hostMoveSpot` (~618-655): order readSession → requireHostOrAdmin → TEAM_OUT_OF_RANGE → SLOT_UNKNOWN → service-role RPC `host_move_lineup_spot(p_session_id,p_user_id,p_team_index,p_slot_key,p_actor)` → audit → `notifyMoved` (player already notified; add NO second notification). Success reply `{ok,userId,teamIndex,slot}` has NO swapped-player field: a swap preview must come from `LineupView.spots`. Refusal copy map `MESSAGES` in `lineup.server.ts` ~66-90 (SLOT_TAKEN, SUB_CAP_FULL, SESSION_ENDED, NOT_HOST, NOT_PARTICIPANT, JOINS_LOCKED, LINEUP_DISABLED, SLOT_UNKNOWN, TEAM_OUT_OF_RANGE); map codes to i18n keys. Migration body `20261026130000_session_lineup.sql:415-446` NOT yet read: read it to know whether an occupied target is a swap or SLOT_TAKEN. `LineupView.canEdit` (lineup-types.ts:35) semantic = host OR admin: verify in `loadSessionLineup`. `LineupView` has NO ended/status field → decide: add a prop from the page (route file) or rely on the server `SESSION_ENDED` refusal. `SessionLineupBlock.tsx` (366 lines): only the viewer's own spot opens the "mine" sheet (297-353); no host branch. Build `src/components/lineup/HostMoveSheet.tsx` (real dialog: focus trap, Escape, labelled, aria-live), host-only "Move" on each token, keep player flow and tier rings/photos unchanged; i18n: `sessions-lineup.ts` has 52 lines of headroom, else new `sessions-lineup-host.ts`. Tests `src/test/023-host-move-ui.test.tsx`. Read first: `PickSpotSheet.tsx`, `LineupPitch.tsx`, `formations.ts`, `PremiumSheet` (focus trap/Escape), `sessions.lineup.*` keys. CONTRACT: YES + lineup suites (`023-*lineup*`, `023-session-lineup*`, `023-mcp-lineup*`).

---

**Report format (final message):** `DID / EVIDENCE (red-first proofs, negative controls with counts, exact test lines) / FAILED /
BLOCKED / NOT DONE / NEXT / FILES (absolute paths) / SKILLS TABLE (only skills really loaded with the Skill tool) / self-score /10`.
