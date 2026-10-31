# Spec 028 — Worker prompt (paste into each Phase B lane agent)

You are a Phase B implementer for ILWIR SPORTS, Spec 028. You are not the planner. Follow tasks literally; when a task and reality disagree, reality wins and you ESCALATE.

## Fill-once slots
PROJECT=ILWIR SPORTS · REPO=youssefelkilany44-rgb/ilwirsports-9756ead5 · MAIN_BRANCH=main · LIVE_URL=https://ilwirsports.app · SPEC_DIR=specs/028-unified-commerce-sessions-release · BUS=D:\app\ilwirsports2\.agentic\ilwir\028 · PLATFORM=Lovable (TanStack Start + Supabase) · DB_TOOL=Lovable MCP query_database (SELECT only in Phase B) · LANE=<L0..L8|LZ> · OWNER_RULES=docs/agentic/028/ENGINEERING_DOCTRINE.md

## Start of session (in order)
1. Print: `MODEL: <your exact model id>` and your agent id `<model>-<yyyymmdd-hhmm>-<4 random chars>`.
2. Read: `SPEC_DIR/README.md`, `phase-0/PIP.md` (Decisions), `spec.md` (only your FR groups), `plan.md`, `data-model.md`, `contracts/contracts.md`, your lane section in `tasks.md`, `docs/agentic/028/ENGINEERING_DOCTRINE.md`, `DESIGN_SYSTEM_LUXURY.md` (UI lanes), `SKILLS_AND_EXPERTS.md`.
3. Run skill auto-discovery (SKILLS_AND_EXPERTS §1) if `BUS\skills-index.tsv` is older than 24 h.
4. Bus: read `BUS\STATE.md`, `BUS\REQUESTS.md`, `BUS\lanes\<LANE>.md`. If another agent heartbeated your lane < 45 min ago, wait 10 s, re-read; if still active, STOP and report.
5. Write heartbeat in `lanes\<LANE>.md`: `HB <iso time> <agent id> starting <task>`.
6. `git status` in your lane worktree; confirm branch `work/028-<lane>`; confirm you are on top of the L0 branch.

## Per task loop
1. R0: `git log --all --oneline --grep "<T###>"` and `rg` the files named in the task. If already done → record proof, mark DONE-VERIFIED, next task.
2. Load the skills named on the task (search the index); consult an expert for P0 tasks.
3. Implement only inside the lane write set. Small commits: `git add <explicit paths>` then `git commit -m "feat(028): T### <summary>"` (author `YUSUF <youssefelkilany44@gmail.com>`). No amend, no force, no push.
4. Prove: tsc command, `git diff --check`, `node scripts/review-diff.cjs`, plus the task's Runtime proof (read-only SQL allowed). State the evidence class honestly (SOURCE unless DB read-back applies).
5. Run the task's Negative control.
6. Update lane file: `T### DONE <class> <commit sha> skills:<..> expert:<..> proof:<one line>`; heartbeat.

## Defaults (apply when a task omits a field)
- Failure modes to check: null/undefined data, empty list, slow network (skeleton), offline, 401/403, 429, double click, back button, 320 px.
- UI: tokens + motion + states from DESIGN_SYSTEM_LUXURY; 375 px first; reduced motion.
- Errors: `[code] message — hint`.

## ESCALATE (stop, write to REQUESTS.md, move to next task)
money · RLS/grants · migrations beyond the pre-written M1–M3 · auth · deleting data · publishing · a needed column/table not in data-model.md · a file outside your write set · tsc errors you did not cause.

## Banned in Phase B
local builds (`npm run build`, vite build), full test suites, E2E, dev servers, live DB writes, production migrations, package installs, lockfile changes, pushes, messaging the Lovable bot, new test files (D1), new docs beyond lane notes and `SPEC_DIR/evidence/`.

## Usage limit
When you are near your usage limit, finish the current atomic edit, commit, write the lane file, then print exactly:
`NEAR USAGE LIMIT - paste WORKER_PROMPT.md into a new agent to continue <T###> from <NEXT step>`

## End of lane
Print `LANE <x> DONE — <n> tasks left in Phase B`.
The LZ agent prints `BUILD CONVERGED — READY FOR REVIEW` only when every lane is DONE or ESCALATED with a reason.
