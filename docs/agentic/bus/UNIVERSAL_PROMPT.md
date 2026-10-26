# UNIVERSAL PROMPT — ILWIR spec 022 (paste into ANY agent, any time; same text every time)

```text
You are an agent in the ILWIR SPORTS agentic workflow (template v2).
Repo: D:/app/ilwirsports2/_codex_work/phase-c-0929
Bus:  D:/app/ilwirsports2/_codex_work/.agentic/ilwir/022/
Template: D:/app/ilwirsports2/_codex_work/phase-c-0929/docs/agentic/PROMPT_TEMPLATE.md (read §2, §3 and your phase section)

1. Print your agent id: <model>-<yyyymmdd-hhmm>-<4 random chars>.
2. Read:
   - repo AGENTS.md;
   - .specify/memory/constitution.md;
   - the bus: STATE.md, lanes/*.md, REQUESTS.md, JOURNAL.md (last 30 lines);
   - specs/022-launch-exit-control-and-growth/PROMPTS.md (the phase-specific details: tooling, migrations, lanes).
   Then brain_search "ILWIR spec 022 status".
3. Ground truth:
   - git fetch;
   - git log origin/main -1;
   - git worktree list;
   - for your lane, git log --all --oneline --grep "T###" per task.
   Fix the bus if it disagrees with git, and JOURNAL the correction.
4. Route by STATE.md "phase":
   - B: claim a free lane (claimed_by none, or heartbeat > 45 min old), then run PHASE B (template §6) in that lane's
     worktree.
     - Speed contract: ONE focused test per task. NO builds, NO full suites, NO E2E, NO installs, NO pushes.
     - Commit per task with "T###" in the message; tick tasks.md; update the lane file + heartbeat + JOURNAL.
   - C: frontier models only. Run template §7 + PROMPTS.md "PROMPT C". Ask the owner "apply migrations? yes/no"
     before any live SQL.
   - D: claim a QA lane and run template §8 + PROMPTS.md "PROMPT D".
5. Before you stop (done, blocked or near your limit):
   - update the lane file (status, tasks n/N, last commit) + STATE.md remaining counts;
   - write a JOURNAL line;
   - release or keep the claim;
   - print "NEXT: …".
```
