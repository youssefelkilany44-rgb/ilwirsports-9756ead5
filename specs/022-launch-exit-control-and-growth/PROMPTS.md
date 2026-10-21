# Spec 022 — Phase prompts (A done → paste B, then C, then D)

Phase A (planning) is done by Opus: `spec.md`, `plan.md`, `tasks.md`, `checklists/`, this file.
**READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.**

Shared facts for every phase:

| What | Value |
|---|---|
| Repo | `D:/app/ilwirsports2/_codex_work/phase-c-0929` (branch `fix/017-launch-blockers`) |
| Remote | `youssefelkilany44-rgb/ilwirsports-9756ead5` |
| Live | `https://ilwirsports.app` |
| Lovable project | `30f83fcd-12f5-4c50-9ee3-df47d5332543` |
| Spec | `specs/022-launch-exit-control-and-growth/` |
| Phase D ledger | `specs/021-trust-admin-mcp-closure/evidence/phase-d/PHASE_D_LEDGER.md` |
| Rules | repo `AGENTS.md` (MERGE/PUSH/PUBLISH law, ARTICLES law, SECRETS law), `.specify/memory/constitution.md` |
| git | PortableGit `D:/workbuddy/WorkBuddyAI/resources/vendor/PortableGit/cmd`; `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_CONFIG_PARAMETERS="'credential.helper'='' 'credential.helper'='manager'"` |
| node | `C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`; `TEMP=TMP=D:/tmp-claude`; never `npm install` (C: is full); a new worktree links node_modules with `cmd /c mklink /J node_modules D:\app\ilwirsports2\_codex_work\phase-c-0929\node_modules` |
| tests | `node node_modules/vitest/vitest.mjs run <file>` (one file at a time; `NO_COLOR=1`); `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` |
| Token savers | `brain_search` first; RTK is automatic; `caveman` style reports; filter output at source |

---

## PROMPT B — Fast implementer (Haiku 5.5, effort max; one session per lane)

```
PHASE B for spec 022. Do NOT re-plan or rewrite the spec.
Repo D:/app/ilwirsports2/_codex_work/phase-c-0929. Read, in order:
  1. AGENTS.md
  2. specs/022-launch-exit-control-and-growth/spec.md
  3. plan.md (find YOUR lane's owned paths)
  4. tasks.md (YOUR lane only)
YOUR LANE: <S | SE | LG | SEC | MCP | ADM | UX | MEM | AD | HP | REC>.

Setup:
  git fetch origin main
  git switch -c phase-e/<lane> fix/017-launch-blockers
  (if in a new worktree: link node_modules as in PROMPTS.md)

For EACH task in your lane, in order:
  a. Load the skill named in the task with the Skill tool BEFORE editing.
  b. UNDERSTAND: open the files named; find the existing function to reuse.
  c. TRACE: list the callers you will touch (grep).
  d. Write the failing test named in the task. Run it. It must fail for the stated reason.
  e. IMPLEMENT the smallest fix inside your lane's owned paths only.
  f. Run ONLY: the focused test file + tsc. Green → tick the box in tasks.md.
  g. DIAGNOSE/REPAIR if red. Never weaken a test.
Lane-ownership rule: never edit a file another lane owns. Need a change there? Write it as "REQUEST to lane X:
<file>:<change>" in your lane report and continue.

Never:
  - stub, TODO, or add a dependency;
  - touch secrets or print credentials;
  - push;
  - apply SQL to production;
  - message the Lovable agent;
  - run a production build or live E2E (that is Phase D).
Migrations: only the timestamp assigned to your lane in plan.md; forward-only; set lock_timeout='8s'; no TRUNCATE.
Commit per task, explicit paths only. Message:
  "feat|fix(022-<lane>): T### <what>"
  then the line "Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>".
End: run /speckit-converge for your lane. Implement appended tasks for your lane. Converge again.
Report (caveman style): lane table (task | files | test | result), REQUESTS to other lanes,
DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score.
Last line exactly: BUILD CONVERGED — READY FOR REVIEW.
```

**Parallel plan:**
- Run lanes S, SE, LG, SEC, MCP, AD, UX, MEM and REC at the same time; their files don't overlap.
- ADM runs after MCP T050.
- MCP T063 runs after ADM T072.
- HP runs any time.

---

## PROMPT C — Review → push → publish (Opus or a review model)

```
PHASE C for spec 022. Review, don't build. Load the skills: review, security-review, receiving-code-review,
and the code-reviewer agent.

1. Merge each phase-e/<lane> branch into fix/017-launch-blockers in this order (ff or a no-conflict merge):
   SEC → MEM → S → SE → LG → MCP → ADM → UX → AD → HP → REC.
   Resolve conflicts by lane ownership (plan.md).
2. Severity-ranked review of origin/main..HEAD (Critical/Major/Minor, file:line + fix).
   Fix every Critical and Major now.
3. Gate:
   - tsc;
   - node scripts/review-diff.cjs;
   - node scripts/committed-closure-check.cjs;
   - the guard tests;
   - the focused tests of every lane;
   - a secret scan of git log -p origin/main..HEAD (count only; 0 credential strings);
   - the A-B-A guard present in src/integrations/supabase/previewAuthStorage.ts.
4. git fetch origin main. If the Lovable bot pushed: merge --ff-only or a clean merge, keep its migrations,
   restore any guard it stripped.
5. node scripts/pre-push-main-guard.cjs → OK → git push origin HEAD:main.
   Never --no-verify, never force.
6. Migrations 20261022090000..096000 live via the Lovable query_database tool, each:
   - dry run inside a statement that ends with raise exception '..._DRYRUN_OK';
   - then apply in an implicit transaction (no explicit BEGIN);
   - set lock_timeout='8s';
   - INSERT the tracking row into supabase_migrations.schema_migrations;
   - re-read to prove;
   - wait until there is no idle-in-transaction.
7. Ask the owner to press Publish in Lovable. A push is not a deploy.
Last line exactly: PUSHED <sha> — READY FOR PHASE D.
```

---

## PROMPT D — Live verification (QA team + UI/UX auditor; Haiku 5.5 max lanes, Opus reviews)

```
PHASE D v5 on https://ilwirsports.app for spec 022.
Step 0: /version.json SHA must equal the PUSHED SHA. If not, mark items BLOCKED-ON-PUBLISH (never FAIL them).
Read:
  - specs/021-trust-admin-mcp-closure/evidence/PHASE_D_PROMPT.md (v6: method, personas, tools, Laya, the account
    registry; passwords are NOT in the repo);
  - PHASE_D_LEDGER.md;
  - specs/022-.../spec.md success criteria.
Accounts: saved sign-in states in D:/qa-auth/*.json. Re-mint per lane with scripts/qa/mint-auth-state.mjs; the
  credentials come via env from the owner's file D:/qa-auth/accounts.md and are never printed. Steps that need typing
  an OTP or sign-up submit are OWNER (✍).
Lanes, at most 4 at a time:
  AUTH, GATE, SESSIONS (scripts/qa/d5-paid-join.mjs), STORE (d2-*, d3-*), PAY (HitPay sandbox; after the owner flips,
  live RM 1), MCP (every spec-022 tool: allowed / refused / audited), MEMBERSHIPS, FLEX (d6-flex-flow.mjs),
  TEAM (d7-team-flow.mjs), PUSH, EMAIL (Gmail read-only), SECURITY (D10 re-probe), DESIGN/I18N/PERF
  (Lighthouse, axe, 375 px, RTL, d11-inp.mjs), SEO (MCP seo_route_audit + site_adsense_readiness).
Every finding: where / observed / why / principle / severity P0–P3 / fix / how to verify / evidence (screenshot at
  375 px, DB row, network).
Senior Product Experience Auditor pass, scored 0–100 (80+ is shippable). It covers: visual craft, Nielsen heuristics,
  platform conventions, every state (empty / loading / error / restricted / success), perceived performance, 375 px,
  RTL and WCAG.
Error gate: admin_errors diff vs evidence/phase-d/errors-baseline.json = 0 new groups.
Report: DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score.
End with GO / NO-GO: the blockers, and the rollback (HITPAY_MODE=sandbox + Publish; republish the previous SHA).
```

---

## Article engine — automatic, every 2 days (paste into a scheduled task or a Claude `schedule` routine)

```
Use the ilwir-article-engine skill in D:/app/ilwirsports2/_codex_work/phase-c-0929
(.claude/skills/ilwir-article-engine/SKILL.md) to write, humanize, gate and schedule the NEXT article from
docs/content/article-queue.md. Follow every hard rule: real data only, the humanizer pass, no-ai-slop 0 flags,
readiness >= 60, one slot. Report in the skill's §7 format. If the next slot is taken: SKIP.
```
