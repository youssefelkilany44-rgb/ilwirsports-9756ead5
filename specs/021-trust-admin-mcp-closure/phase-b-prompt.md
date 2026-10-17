# PROMPT B: Fast Implementer, Spec 021 v2

```text
PHASE B. Do not re-plan or rewrite the spec. Feature: specs/021-trust-admin-mcp-closure.
Repo: D:/app/ilwirsports2/_codex_work/phase-c-0929. Branch: fix/017-launch-blockers (do not switch).
First read HANDOFF.md (top section), then tasks.md "How to read a task", plan.md §Lanes, and contracts/*.

Run /speckit-implement. For EACH task:
  1. Open the PIP row named in the task ("PIP: NN:item"). It gives the change shape, the test file and the skill.
  2. Load that skill (Skill tool) BEFORE editing. Record it in the lane SKILLS TABLE.
  3. Follow the cycle UNDERSTAND → TRACE → RED test → minimal change → GREEN → tsc → tick the box.
Lanes run in parallel with one agent per lane and disjoint files:
  PUB T011–T021 · SES T022–T025 · ADM T026–T037 · COM T038–T055 · OPS T056–T059 · VER T060–T064.
  Setup T001–T005 and Foundations T006–T010 come first, done by a single agent.
  Cross-lane order: T013→T018, T050→T019, T039→T046, T011→T012.
Tests: one vitest process at a time per machine:
  C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe node_modules/vitest/vitest.mjs run <file> --maxWorkers=1
Types: NODE_OPTIONS=--max-old-space-size=4096 node_modules/.bin/tsc --noEmit
Commit per lane, staging explicit paths only. Do NOT push.
Then run /speckit-converge, implement any appended tasks, and converge again until it reports "Converged".

NEVER: npm run typecheck/build or vite build (they rewrite public/version.json); git add -A; stage src/routeTree.gen.ts
or public/version.json; edit applied migrations or src/integrations/supabase/types.ts; stubs, TODOs or weakened tests;
new dependencies; reading or writing secrets; HitPay LIVE; messaging or prompting the Lovable agent; applying migrations to
production; Publish. VER-lane failures are recorded as defects, not fixed. OD-5 (worship aggregate) is NOT implemented.

End with: lane table (tasks done / files / focused tests + exit codes), DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT,
SKILLS TABLE (only skills actually loaded), self-score /10, then exactly:
BUILD CONVERGED — READY FOR REVIEW.
```
