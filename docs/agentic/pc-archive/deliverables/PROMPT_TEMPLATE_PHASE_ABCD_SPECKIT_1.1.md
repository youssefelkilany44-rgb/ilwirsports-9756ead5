# Prompt template: Phase A → B → C → D (Spec Kit 1.1.x) for any project

Copy this file into a project and fill the `{{…}}` slots. Each phase is a separate prompt and can use a separate model.

| Phase | Model | Job | Ends with |
|---|---|---|---|
| **A — Plan** | frontier (thinks once) | Inspect the repo; run `specify → clarify → plan → checklist → tasks → analyze` | `READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.` |
| **B — Build** | fast/cheap | Run `implement → converge` in a loop. One task = one skill/expert. Focused tests only. | `BUILD CONVERGED — READY FOR REVIEW.` |
| **C — Review & push** | review experts | CodeRabbit-style review, gate, push, publish | `PUSHED <sha> — READY FOR PHASE D.` |
| **D — Verify** | QA team | Live E2E plus UI/UX audit on the published build | GO / NO-GO report |

Spec Kit 1.1.x skills (invoke in the agent chat, one at a time):
- **Feature work:** `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`, `/speckit-checklist`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-implement`, `/speckit-converge`.
- **Bugs:** `/speckit-bug-assess`, `/speckit-bug-fix`, `/speckit-bug-test`.
- **Ideas:** `/speckit-assess-intake … -decide`.
- **Install or upgrade:** `uv tool install --force specify-cli --from git+https://github.com/github/spec-kit.git@vX.Y.Z`, then `specify init --here --force --non-interactive --integration claude`.
- **Extras:** `specify bundle install bugfix|assess`. `specify self check` reports newer releases.

---

## PROMPT A: Frontier Planner

```text
First run `rtk init -g`.
PROJECT: {{name}}  REPO: {{path}}  BRANCH: {{branch}}  LIVE URL: {{url}}
INPUTS: {{reports / bug list / owner requests, with paths}}

You are the senior architect. PHASE A ONLY. Do not implement.
0. Ground truth: git status, `git log origin/main..HEAD` both ways, the live /version.json SHA, and the open findings
   with a file:line each. Verify each finding in the repo (open the file) and keep a negative control for every absence.
1. /speckit-specify. List each FR with its source finding ID and severity. Mark out-of-scope items explicitly.
2. /speckit-clarify. Answer every question you can from the repo or live data. Ask the owner only real product decisions.
3. /speckit-plan. Write down the architecture, data/contract changes, migrations (forward-only, idempotent) and the risk list.
4. /speckit-checklist. Requirement-quality checklist (security, money, i18n, a11y, 375px, SSR).
5. /speckit-tasks. Make them EXECUTION-GRADE for a cheaper model (see "Task contract" below).
6. /speckit-analyze. Fix every CRITICAL/HIGH inconsistency, then re-run until clean.
Output ONLY: the spec folder path, FR count, task count, and the lane→files map. Then exactly:
READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.
```

### Task contract (paste into /speckit-tasks)
Every task follows the canonical form `- [ ] T### [P?] [US?] Action — exact/file/path.ts`, plus:
- **Purpose:** the root cause, not the symptom.
- **Change surface:** caller, implementation, shared type, schema, UI and test.
- **Invariants:** for example, money is idempotent, authorization is server-side, and SSR stays deterministic.
- **Likely wrong implementation:** what to avoid, for example read-then-write, a client-only check, or weakening a test.
- **Verification:** the exact existing test command and the new test file name.
- **Skill / expert / plugin for this task:** for example `engineering-payments-billing-engineer`, `security-review`, `react-patterns`, `database-migrations`, `accessibility`, `e2e-testing`.
- **[P] only for disjoint files.** Group tasks into lanes with no shared files so they can run in parallel.

Each lane's last task is a self-audit against spec.md, plan.md and tasks.md. It must have no TODOs, no stale callers and no duplicate systems.

---

## PROMPT B: Fast Implementer (same conversation, switched model)

```text
PHASE B. Do not re-plan or rewrite the spec. Feature: {{specs/NNN-…}}.
Run /speckit-implement. For EACH task, load the skill/expert named in the task before editing.
Speed rules: lanes run in parallel (one agent per lane, disjoint files); after each task run ONLY the focused
test + tsc for touched files; no full suites, no production build, no live E2E (that is Phase D).
Cycle per task: UNDERSTAND → TRACE → IMPLEMENT → focused TEST → DIAGNOSE/REPAIR → tick the box.
Commit per lane (no push). Then /speckit-converge; implement any appended tasks; converge again until "Converged".
Never: stub, TODO, weaken a test, add a dependency without lockfile, touch secrets, message the platform bot.
End with the lane table (tasks done / files / focused tests) and exactly: BUILD CONVERGED — READY FOR REVIEW.
```

---

## PROMPT C: CodeRabbit-style review → push → publish

```text
PHASE C. Review, don't build. Load: `review` (7 sub-reviewers), `security-review`, `code-reviewer` agent,
`receiving-code-review`. For the diff origin/main..HEAD:
1. Severity-ranked review (Critical/Major/Minor) with file:line + fix. Fix Critical/Major immediately.
2. Gate: diff review rules (undeclared deps, server import in client, invented enum labels, edited applied
   migrations, stripped guards), frozen lockfile, tsc, guard tests, production build when shared boundaries change.
3. fetch → if the platform bot pushed, ff-merge or rebase (keep its migrations; re-apply any guard it stripped).
4. Push main through the gate (never --no-verify, never force). Apply migrations live (dry-run, lock_timeout ≤8s,
   BEGIN/COMMIT, re-read to prove).
5. Ask the owner to press Publish (or publish via API if authorized). A push is not a deploy.
End with exactly: PUSHED <sha> — READY FOR PHASE D.
```

---

## PROMPT D: Live verification (QA team + UI/UX auditor)

```text
PHASE D vN on {{url}}. Step 0: /version.json SHA must equal the pushed SHA, else mark items
BLOCKED-ON-PUBLISH (never FAIL them). Lanes ≤4 at a time: AUTH, GATE, SESSIONS, STORE, PAY, MCP, MEMBERSHIPS,
FLEX, TEAM, PUSH, EMAIL, SECURITY, DESIGN/I18N/PERF, SEO. Real browser (Playwright), real emulator, real DB reads.
Every finding: where / observed / why / principle / severity P0–P3 / fix / how to verify, with evidence.
Include the Senior Product Experience Auditor pass (visual craft, Nielsen heuristics, platform conventions,
states, perceived performance, 375px, RTL, WCAG) and score 0–100 (80+ = shippable).
Report: DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score. GO / NO-GO with blockers + rollback.
```

E2E tooling to prefer:
- **Playwright 1.5x** for scripted flows.
- **Playwright MCP / `@playwright/cli`** for agent-driven checks.
- **`@axe-core/playwright`** for accessibility.
- **Lighthouse CI** for performance.
- **`browser-use`** for natural-language exploratory passes.Build this app now using the guidelines below: [TYPE YOUR APP IDEA HERE].
The 7-Part Build Instruction
1. What you're building
2. Who uses it
3. What problem it solves
4. What screens it needs
5. What happens on each screen
6. What information needs to be stored
7. How simple you want the experience
BUILD MY APP USING THE 7-PART BUILD PROCESS
I want you to build an application based on the idea below.
Before building, use my idea to intelligently determine the best structure for the application using the following 7-part framework.
1. WHAT YOU'RE BUILDING
Clearly define what the application is and its primary purpose.
Take my basic idea and expand it into a useful, focused application.
Do not unnecessarily overcomplicate the original idea.
2. WHO USES IT
Determine the primary user for this application.
Design the application specifically around that user's knowledge, needs, workflow, and expectations.
3. WHAT PROBLEM IT SOLVES
Clearly identify the main problem the application solves.
Every important feature should contribute to solving that problem.
Avoid adding features simply because they are possible.
4. WHAT SCREENS IT NEEDS
Determine the minimum number of screens/pages necessary to make the application useful.
Examples might include:
Dashboard
Main tool/calculator
Projects/items
Detail screen
Settings
Login/account
Only include screens that make sense for this specific application.
5. WHAT HAPPENS ON EACH SCREEN
Define the purpose and functionality of every screen.
For each screen determine:
What the user sees
What the user can enter
What buttons/actions are available
What calculations or processing occur
What results are displayed
Where the user goes next
Make the workflow obvious and intuitive.
6. WHAT INFORMATION NEEDS TO BE STORED
Determine what information needs to persist between sessions.
Create an appropriate data structure for things such as:
Users
Projects
Entries
Settings
Results
History
Only create a database when persistent information is actually necessary.
Do not store information unnecessarily.
If calculations can be derived from stored information, calculate them dynamically instead of unnecessarily duplicating data.
7. HOW SIMPLE THE EXPERIENCE SHOULD BE
Make the application extremely easy to understand and use.
A first-time user should be able to understand the application's main purpose within approximately 30 seconds.
Prioritize:
Simple navigation
Clear buttons
Large, readable results
Minimal clicks
Mobile responsiveness
Helpful empty states
Clear error messages
Fast data entry
Consistent design
Avoid:
Unnecessary features
Complicated menus
Technical terminology when plain language works
Excessive dashboards or charts
Clutter
Features that distract from the application's main purpose
IMPORTANT BUILD INSTRUCTIONS
Before writing or modifying the application, briefly determine the 7 parts above internally and use them as the blueprint for the build.
Then build the application.
Use sensible defaults when my idea does not specify something.
Do not stop the build just because a minor detail is missing. Make a reasonable decision that fits the intended user and application.
However, do not invent important business rules, prices, legal claims, medical claims, credentials, or other information that should come from the user.
Build the simplest useful version first.
The application should feel like a real product, not a generic AI-generated demo.
Use realistic sample data when it helps demonstrate functionality, but clearly label sample information as demo data.
Make the design polished, modern, responsive, and appropriate for the intended audience.
Make all primary functionality actually work rather than creating buttons or interface elements that do nothing.
Where appropriate, include:
Input validation
Loading states
Empty states
Success messages
Error handling
Mobile layouts
Search/filtering
Editing and deleting
Confirmation before destructive actions
Do not add these simply to make the application larger. Include them only when appropriate.
FINAL TEST
Before considering the first version complete, verify:
The application's main purpose works.
The primary user can complete the main task from beginning to end.
Navigation works.
Forms and buttons work.
Calculations are correct.
Stored information persists correctly when storage is required.
The application works on desktop and mobile.
There are no obvious dead ends or placeholder features.
Remember:
The goal is not to build the biggest application possible.
The goal is to build the simplest useful application that solves the user's problem well.
Reminder: build the app itself, not a tool that displays this prompt.


