# Agentic prompt template v2: Phase 0 → A → B → C → D → loop (Spec Kit 1.2.x) for any project

v1 backup: `PROMPT_TEMPLATE_PHASE_ABCD_SPECKIT_1.1.v1-backup.md`. v2 written 2026-10-24.

Copy this file into a project and fill the `{{…}}` slots once, in §1. After that, **one prompt fits every agent**:  
the UNIVERSAL PROMPT in §3. Paste it into any agent, any model, any time. The agent reads the shared state, works  
out the phase and its lane, and resumes exactly where the last agent stopped.

## What v2 fixes (learned from real use, ILWIR spec 022)

| Problem seen                                                                             | v2 fix                                                                                                               |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Lane status lived on each lane's own git branch, so other agents saw stale "not started" | **One shared bus folder outside every branch and worktree** (§2). Git branches hold code, the bus holds coordination |
| Two agents worked the same lane without knowing it, giving divergent work                | **Claim + heartbeat lock** per lane (§2.3)                                                                           |
| An agent hit its limit, and the next agent restarted the lane                            | **Resume rule:** first unticked task + `git log --grep T###` (§2.4)                                                  |
| Cheap models ran builds and full suites, so Phase B was slow                             | **Phase B command allow-list:** focused test only; no build, no full suite, no E2E (§6)                              |
| `/speckit-implement` says "validate tests pass and coverage", so weak models over-test   | The Phase B prompt overrides it explicitly                                                                           |
| Converge done by the cheap model was weak                                                | **Converge moves to Phase C**, where the frontier model also reviews line by line                                    |
| The owner's idea in natural language turned into a vague spec                            | **Phase 0: PRD + PIP** before Phase A (§4)                                                                           |
| Phase D findings were dropped or repeated                                                | **Loop:** D writes defects as tasks and re-opens only those lanes (§8)                                               |

## 0. The system

```
 owner idea (natural language, any order, any language)
        │
        ▼
 PHASE 0  Discovery ── PRD.md + PIP.md ── owner OK ─┐            (frontier)
        ▼                                            │
 PHASE A  Plan ── spec/plan/tasks/lanes ─────────────┤            (frontier, thinks once)
        ▼                                            │
 PHASE B  Build ── N lanes in parallel, cheap models │ ◄── re-open failed lanes
        ▼                                            │        ▲
 PHASE C  Converge + review + gate + migrate + push  │        │   (frontier reviewer)
        ▼                                            │        │
 PHASE D  Live real-user QA ── % score ── GO? ── NO ─┴────────┘   (QA team, cheap lanes + frontier judge)
        │ YES
        ▼
 OCCASION prompts (payment live flip, launches) → E weekly health → next idea → PHASE 0
```

| Phase       | Model                     | Job                                                                           | Last line                                                                      |
| ----------- | ------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 0 Discovery | frontier                  | owner words → research → PRD.md + PIP.md                                      | `PRD+PIP READY — APPROVE TO START PHASE A.`                                    |
| A Plan      | frontier                  | specify → clarify → plan → checklist → tasks → analyze; lanes; bus init       | `READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.`                                 |
| B Build     | cheap / fast              | implement the tasks exactly; focused test; commit per task                    | `LANE <x> DONE — <n> left in Phase B.` / `BUILD CONVERGED — READY FOR REVIEW.` |
| C Review    | frontier                  | converge, line-by-line review, fix, full gate once, migrations, push, publish | `PUSHED <sha> — READY FOR PHASE D.`                                            |
| D Verify    | QA lanes + frontier judge | live real-user testing on the URL, scored %                                   | `GO` or `NO-GO → re-opened lanes <list>`                                       |

## 1. Fill once

```
PROJECT={{name}}  REPO={{absolute repo path}}  MAIN_BRANCH={{main}}  LIVE_URL={{https://…}}
SPEC_DIR={{specs/NNN-slug}}   (set by Phase A)
BUS={{absolute path OUTSIDE the repo and every worktree}}\.agentic\{{project}}\{{NNN}}\
PLATFORM={{e.g. Lovable / Vercel / none}}  DB_TOOL={{e.g. Lovable connector query_database}}
OWNER_RULES={{AGENTS.md, constitution, brain PREFERENCES.md}}
```

## 2. The shared bus (how agents know each other)

### 2.1 Files (in `BUS`, never in git; Phase C snapshots them into `SPEC_DIR/bus-snapshot/`)

| File              | Who writes                                            | What                                                                                                                         |
| ----------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `STATE.md`        | every phase (only its own section) + the orchestrator | the current phase, SHAs, remaining tasks per lane, blockers, NEXT                                                            |
| `lanes/<lane>.md` | **only the agent holding the claim**                  | `claimed_by`, `heartbeat`, `status`, tasks done/total, last commit SHA, REQUESTS out, REQUESTS in, TIER/PERK ideas, blockers |
| `JOURNAL.md`      | everyone, append-only, one line                       | `<MYT time> · <agent-id> · <phase/lane> · <event>`                                                                           |
| `REQUESTS.md`     | anyone                                                | a cross-lane request: `[open/done] from <lane> to <lane>: <file>: <change>`                                                  |

### 2.2 Agent id

`<model>-<yyyymmdd-hhmm>-<4 random chars>`, e.g. `haiku55-20261024-0912-k3p9`. Print it on the first line of  
every reply.

### 2.3 Claim + heartbeat (no two agents on one lane)

1. Read every `lanes/*.md`. A lane is **free** when `claimed_by: none`, or when its `heartbeat` is older than  
   **45 min**.
2. To take a lane, write `claimed_by: <your id>` and `heartbeat: <now>`. Wait 10 s, then re-read the file. If the id  
   is not yours, someone else won; pick another lane.
3. Update `heartbeat` after every task (and at least every 20 min while working).
4. Taking over a stale lane: write `TOOK OVER from <old id>` in the JOURNAL, then follow the resume rule.
5. When done, `status: done`, `claimed_by: none`.

### 2.4 Resume rule (an agent hit its limit; any agent continues)

- Resume at the **first unticked task** of the lane in `SPEC_DIR/tasks.md`.
- First check `git log --all --oneline --grep "T###"` for that task. If a commit exists but the box is unticked,  
  verify the focused test and tick it, rather than redoing the work.
- Uncommitted changes in the lane worktree from a dead agent: run `git diff`, review, and keep them if they match  
  the task; otherwise `git stash`, and note it in the JOURNAL.

### 2.5 Branches and worktrees

- One worktree + one branch per lane: `{{lane-branch-prefix}}/<lane>`. A lane edits only the files it owns  
  (plan.md lane table).
- Lane files and coordination **never** go on lane branches; they go to the bus. This was the v1 bug.

## 3. UNIVERSAL PROMPT (paste into any agent, any time; it routes itself)

```text
You are an agent in the {{PROJECT}} agentic workflow. Repo {{REPO}}. Bus {{BUS}}.
1. Print your agent id (template §2.2).
2. Read: {{OWNER_RULES}}; {{BUS}}STATE.md, lanes/*.md, REQUESTS.md and JOURNAL.md (last 30 lines); then
   {{REPO}}\docs\agentic\PROMPT_TEMPLATE.md (this template).
   brain_search / memory: "{{PROJECT}} current phase".
3. Ground truth, quickly:
   - git fetch;
   - git log origin/{{MAIN_BRANCH}} -1;
   - the live /version.json SHA (if a live URL exists);
   - do the bus claims match the git commits? If not, correct the bus and JOURNAL the correction.
4. Route by STATE.md "phase":
   - 0 or empty → run PHASE 0 (only if you are a frontier model; otherwise stop and print "needs a frontier model").
   - A → PHASE A (frontier only).
   - B → claim a free lane (§2.3) and run PHASE B for it. All lanes claimed → print who holds which, then stop.
     All lanes done → set phase C, and print "NEXT: paste this prompt into a frontier model".
   - C → PHASE C (frontier only).
   - D → claim a free QA lane and run PHASE D for it; the frontier judge merges the scores.
   - OCCASION / E → run that prompt file.
5. Before stopping (finished, blocked, or near your limit), always:
   - update your lane file + STATE.md;
   - write a JOURNAL line;
   - commit your code with explicit paths;
   - print `NEXT: <what the next agent should do>`.
   A limit-hit agent that does this lets the next one resume losslessly.
```

## 4. PHASE 0: Discovery → PRD.md + PIP.md (before any spec)

The owner talks naturally: mixed languages, random order, partial ideas. Phase 0 turns that into a precise brief, so  
Phase A plans the right thing.

```text
PHASE 0 for {{PROJECT}}. You are a senior product manager + staff engineer. Do NOT write code or the spec yet.
1. CAPTURE: save the owner's words verbatim to {{SPEC_DIR or docs/discovery}}/OWNER_INPUT.md
   (timestamped; never paraphrase the source).
2. UNDERSTAND (search before you ask):
   - repo truth (what exists: routes, tables, functions);
   - the brain / memory (past decisions and preferences);
   - live data (read-only SELECTs);
   - the web (competitors, official docs, current best practice).
   Tag every claim: VERIFIED (source) / ASSUMED / UNKNOWN.
   Correct the owner when evidence disagrees: politely, with the source.
3. ASK: at most 5 questions, only real product decisions, each with your recommended default and why.
   If the owner says "go", use the defaults.
4. WRITE PRD.md:
   - Problem & why now; target users / personas (real data where possible); jobs-to-be-done;
   - Goals, non-goals and success metrics (numbers);
   - User journeys screen by screen (entry → states: empty / loading / error / restricted / success → exit);
   - Features with MoSCoW priority; tier/plan perks proposed for each new feature (owner approves);
   - UX/UI direction (references, brand rules, 375 px first, RTL/i18n, a11y);
   - Data & integrations, privacy & security, money rules;
   - Risks, assumptions (with source), open questions, out of scope.
5. WRITE PIP.md (Project Implementation Plan):
   - milestones in dependency order;
   - for each: deliverable, the files/areas touched (from the repo), data migrations, test strategy (focused vs
     live), definition of done;
   - a lane preview (disjoint file sets) for parallel cheap agents;
   - migration list with order;
   - risk → mitigation → rollback;
   - the Phase D acceptance checklist draft;
   - estimated effort per lane (S/M/L, not dates).
6. Update {{BUS}}STATE.md: phase 0 done. JOURNAL.
Last line exactly: PRD+PIP READY — APPROVE TO START PHASE A.
```

Spec Kit fit: PRD.md becomes the `/speckit-specify` input. For raw ideas you can also run the assess extension  
(`/speckit-assess-intake … -decide`) inside step 2.

## 5. PHASE A: Frontier planner

```text
PHASE A for {{PROJECT}}. Do not implement. Inputs: PRD.md, PIP.md, OWNER_INPUT.md, open findings.
0. Spec Kit currency: run `specify self check` (or compare against github.com/github/spec-kit/releases). If newer,
   REPORT the upgrade command; never auto-install (owner approves). Use the newest commands available.
1. Ground truth: git status; origin..HEAD both ways; the live SHA; verify every finding by opening the file
   (file:line) with a negative control for each absence.
2. /speckit-specify from the PRD: every FR has a source (PRD section or finding id) and a severity; out of scope is
   explicit.
3. /speckit-clarify: answer from repo, live data or brain; ask the owner only real product decisions (with
   defaults).
4. /speckit-plan:
   - architecture (reuse first: name the existing functions and files);
   - data/contract changes;
   - migrations (forward-only, idempotent, **timestamps pre-assigned per lane**);
   - risks;
   - **the lane table: each lane owns a disjoint file set, with hand-over rules for shared files.**
5. /speckit-checklist: requirement quality (security, money, i18n, a11y, 375 px, SSR, privacy).
6. /speckit-tasks: EXECUTION-GRADE (Task contract below), grouped by lane.
7. /speckit-analyze until there are 0 CRITICAL/HIGH and every FR maps to ≥ 1 task (add a traceability table).
8. Initialize the bus:
   - STATE.md (phase B, lanes, remaining counts);
   - one lanes/<lane>.md per lane (claimed_by: none);
   - JOURNAL;
   - commit the spec.
Output: the spec path, FR count, task count, the lane→files map, the universal prompt to paste. Then exactly:
READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.
```


### Task contract (for /speckit-tasks)

Canonical form `- [ ] T### [P?] [US?] [Lane] Action — exact/path.ts`, plus:

- **Purpose:** the root cause.
- **Surface:** the files to change (exact), and what each change is.
- **Keep:** the invariants (money idempotent, server-side auth, SSR deterministic, privacy).
- **Wrong:** the tempting bad implementation to avoid.
- **UI spec** (when UI): the component to reuse, tokens, states, copy (exact strings), 375 px behaviour. A cheap  
  model must not invent design.
- **Test:** ONE focused test file name + what it asserts (Phase B runs only this).
- **Skill/expert:** the skill name(s) to load first.
- **Done when:** the observable result.

A lane's last task is a self-audit: no TODOs, no stale callers, no duplicate systems, every box honest.

## 6. PHASE B: Fast implementer (cheap model; the same prompt works for every lane)

```text
PHASE B for {{PROJECT}} {{SPEC_DIR}}. You implement; you do not plan, redesign or review.
Follow the UNIVERSAL PROMPT steps 1–3, then claim a lane (§2.3) or resume yours (§2.4).
In your lane worktree (create it if missing: git worktree add <path> -b {{prefix}}/<lane> {{MAIN_BRANCH}}):
FOR EACH unticked task of your lane, in order:
  a. Load the skill named in the task.
  b. Read only the files named (+ their direct callers).
  c. Implement EXACTLY what the task + plan say. UI: follow the task's UI spec and the existing components; never
     invent a new design. Stay inside your lane's owned files; anything else → REQUESTS.md.
  d. Write the ONE focused test named in the task. Run ONLY that file.
  e. Green → commit "<type>(<spec>-<lane>): T### <what>" (explicit paths) → tick the box in tasks.md
     → lane file: tasks n/N, last commit, heartbeat → one JOURNAL line.
  f. Red after 2 honest attempts → mark the task BLOCKED with the exact error, then move to the next task.
SPEED CONTRACT (overrides /speckit-implement's "validate tests and coverage"):
  ALLOWED per task:
    - the one focused test file (e.g. vitest run <file>);
    - a type check of the touched files only if it is fast (< 60 s); otherwise once at lane end.
  BANNED in Phase B: production builds (vite/next/npm run build), full test suites, E2E/Playwright/Lighthouse,
    dev servers, live/production writes, migrations against prod, package installs, pushes, messages to platform
    bots.
  Phase C runs the full gate ONCE (the build itself runs on the platform/CI after push); Phase D tests live like a real user.
At lane end:
  - one type-check run;
  - the lane self-audit task;
  - lane file status: done;
  - claimed_by: none;
  - JOURNAL.
  If every lane is done, set STATE phase = C.
Never: stubs, TODOs, weakened tests, new dependencies, secrets, editing another lane's files.
Last line:
  "LANE <x> DONE — <n> tasks left in Phase B", or
  "BUILD CONVERGED — READY FOR REVIEW" when it was the last lane.
```

**Why B still writes one focused test:**

- Google's practice is that a change ships with its tests, and fast tests run on every change while slow suites  
  run later.
- A unit test is seconds and catches a wrong implementation before review. The heavy work (build, suites, E2E) is  
  batched into C and D.

## 7. PHASE C: Converge, review, gate, migrate, push, publish (frontier)

```text
PHASE C for {{PROJECT}} {{SPEC_DIR}}. Refuse unless STATE phase = C. All lanes done, or deferred with a reason.
Load: code review (multi-reviewer), security-review, receiving-code-review, the code-reviewer agent.
1. RECONCILE the bus with git:
   - every ticked task has its T### commit;
   - divergent duplicate lane work (two agents, one lane): keep the best, cherry-pick unique extras, and record it.
2. /speckit-converge on the merged result: spec ↔ plan ↔ tasks ↔ code. Append the missing tasks; the frontier model
   implements small ones itself; large ones re-open a lane (phase B).
3. Merge the lanes in the plan order into the release branch (resolve by lane ownership).
4. Line-by-line review of origin..HEAD: Critical/Major/Minor with file:line + fix. Fix Critical/Major now.
   Check: auth server-side, money idempotency, privacy, SSR, i18n, a11y, dead code, and duplicate systems.
5. FULL GATE ONCE:
   - lint, type check, the whole test suite;
   - the frozen lockfile;
   - the diff rules (undeclared deps, server import in client, stripped guards, edited applied migrations);
   - a secret scan of `git log -p origin..HEAD`;
   - the production build: on the platform/CI after push (Lovable builds on Publish; CI twin), NEVER locally unless the owner asks for that build (local builds crashed the owner's PC).
6. Platform bot sync: fetch; if the bot pushed, ff/clean-merge; keep its migrations (mirror non-standard ones into
   the main migrations folder); restore any guard it stripped.
7. MIGRATIONS via {{DB_TOOL}}. Ask the owner "apply migrations? yes/no" (production write) and apply only on yes.
   Each one:
   - preflight (not already tracked; 0 idle-in-transaction);
   - dry run ending in a forced rollback;
   - apply in one implicit transaction with lock_timeout ≤ 8 s + the tracking row;
   - verify the objects + one behavioural probe;
   - record it in STATE.
8. Push through the repo guard (never --no-verify, never force). Ask the owner to Publish. A push is not a deploy.
9. Snapshot the bus into {{SPEC_DIR}}/bus-snapshot/, set STATE phase = D (pushed_sha), JOURNAL.
Last line exactly: PUSHED <sha> — READY FOR PHASE D.
```

## 8. PHASE D: Live real-user verification + loop

```text
PHASE D on {{LIVE_URL}}. Refuse unless the live /version.json = STATE pushed_sha (otherwise BLOCKED-ON-PUBLISH).
QA lanes (claim like Phase B; at most 4 at once):
  AUTH, ROLES, each core journey, PAY (sandbox), MCP/API, EMAIL (inbox), SECURITY, DESIGN/I18N/PERF/A11Y, SEO.
Act like real people: personas, 375 px first, every click, every state, every email, the wrong moves (double tap,
  back, refresh mid-payment, offline, switch language).
Evidence for every check:
  - a screenshot at 375 px;
  - the DB row (read-only);
  - network;
  - the console;
  - the error-log diff vs the baseline.
Every finding: where / observed / expected / why (principle) / severity P0–P3 / fix / how to verify.
SCORE:
  - lane % = passed ÷ (all − owner-only);
  - overall %;
  - UX auditor 0–100;
  - error gate (new errors = 0).
  EXIT = 100% non-owner AND 0 P0/P1 AND error gate 0 AND UX ≥ 80.
LOOP:
  - NO-GO → append each finding as a task (Task contract) in a "Phase R" block of tasks.md; re-open only the owning
    lanes in the bus (claimed_by: none, status: re-opened); set phase B; print the universal prompt.
  - GO → set phase OCCASION / E; print the next prompt file.
Retro (2 minutes, always): what slowed us down → one line in this template's "Lessons" section.
Report: DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / scores.
```

Tooling: Playwright (scripted) · Playwright MCP / CLI (agent-driven) · `@axe-core/playwright` · Lighthouse ·  
browser-use (exploratory) · Gmail read-only for emails · read-only DB SELECTs.

## 9. Speed map: what runs where

| Check                          | 0 | A | B        | C          | D |
| ------------------------------ | - | - | -------- | ---------- | - |
| web/repo/brain research        | ✅ | ✅ | —        | as needed  | — |
| one focused unit test per task | — | — | ✅        | —          | — |
| type check                     | — | — | lane end | ✅ full     | — |
| full suite + lint (build: platform/CI after push) | — | — | ❌ | ✅ once | — |
| migrations on production       | — | — | ❌        | ✅ owner OK | — |
| live browser / E2E / emails    | — | — | ❌        | —          | ✅ |

## 10. Experts and skills per phase (load with the Skill tool; list them in the SKILLS TABLE)

| Phase | Skills / experts                                                                                                                                         |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | `deep-research`, `product-manager`, `design-ux-researcher`, `wb-expert-product-management-expert`, `wb-expert-user-experience-researcher`, brain search  |
| A     | `speckit-*` chain, `architect` / `planner` agents, `database-migrations`, `security-review`                                                              |
| B     | the skill named per task (e.g. `react-patterns`, `engineering-payments-billing-engineer`, `accessibility`, `mcp-server-patterns`), `caveman` for reports |
| C     | `code-review`, `security-review`, `receiving-code-review`, the `code-reviewer` and `silent-failure-hunter` agents, `speckit-converge`                    |
| D     | `webapp-testing`, `e2e-testing`, `testing-accessibility-auditor`, `frontend-lighthouse`, `wb-expert-webapp-testing-expert`, `design-persona-walkthrough` |

## 11. How senior teams do it (sources read 2026-10-24)

- **Small, reviewable changes; tests ship with the change.** That is why each B task is one commit with its test.  
  Google Engineering Practices, "Small CLs" (google.github.io/eng-practices/review/developer/small-cls.html).
- **Explore → plan → code → commit, and run parallel sessions** in separate worktrees, with one agent writing and  
  another reviewing. Claude Code best practices (code.claude.com/docs/en/best-practices).
- **Orchestrator-workers and evaluator-optimizer patterns.** A frontier orchestrator (A, C) with cheap workers (B)  
  and an evaluator loop (D → B).

## 12. Spec Kit currency

- Checked 2026-10-24: the latest release is **v1.2.3** (github.com/github/spec-kit/releases). The ILWIR repo was  
  initialised with 1.1.2; the local `specify` CLI reports 0.16.4.
- **Upgrade (owner runs; detect-and-report, no auto-install):**  
  `uv tool install --force specify-cli --from git+https://github.com/github/spec-kit.git@v1.2.3`, then in the repo  
  `specify init --here --force --non-interactive --integration claude`. Re-check custom templates afterwards.
- Every Phase 0/A run: `specify self check`. Note new commands (1.2.x adds workflow MCP inventory, `.presetignore`  
  and a `none` integration) and use them if they help.

## 13. Lessons (append one line per sprint)

- 2026-10-24 (ILWIR 022): lane state on branches caused stale views and duplicate lane work. Bus + claim lock added.  
  The cheap model over-tested, so the B speed contract was added. Converge moved to C.
