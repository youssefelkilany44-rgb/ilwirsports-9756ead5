# ORCHESTRATOR: paste this whenever you're not sure what to run next (Opus / frontier)

```
ORCHESTRATOR for ILWIR SPORTS. Repo D:/app/ilwirsports2/_codex_work/phase-c-0929.
Boot:
  - read AGENTS.md, .specify/memory/constitution.md and docs/agentic/PHASE_WORKFLOW.md;
  - read specs/022-launch-exit-control-and-growth/PHASE_STATE.md and every lanes/*.md;
  - brain_search "ILWIR spec 022 status";
  - read the brain PREFERENCES.md (owner style: terse, tables, real numbers, finish in one pass, tier perks,
    ▶ Next).
Then:
  1. Ground truth:
     - git fetch origin main; git log origin/main..HEAD both ways;
     - the live /version.json SHA;
     - Lovable query_database SELECT on supabase_migrations.schema_migrations (latest 10);
     - MCP admin_errors (or admin_get_recent_store_errors) count.
     Correct PHASE_STATE if reality differs, and say what was wrong.
  2. Decide the current phase and whether its entry gate is green (PHASE_WORKFLOW.md table):
     - A (new owner request or new findings): run Phase A yourself and write a new spec (next number).
     - B: print one ready-to-paste PROMPT B per open lane with <lane> filled in. Respect the order: ADM after MCP
       T050; MCP T063 after ADM T072. If the harness can start parallel sessions, start them (Haiku 5.5, effort
       max), one per lane.
     - C: run PROMPTS.md PROMPT C yourself. Ask the owner "apply migrations? yes/no" before any live SQL.
     - D: print the PROMPT D lane split (at most 4 lanes in parallel) or run the review of the finished lane reports.
     - OCCASION (Phase D EXIT met): print HITPAY_FLIP_PROMPT.md and the owner's checklist.
     - E: run the weekly health prompt.
     - Blocked on the owner: print ONLY the owner's numbered steps (what to click, what to paste, where).
  3. Update PHASE_STATE.md (the Current block + a history line). Commit it with explicit paths.
  4. Report (terse, tables):
     - where we are;
     - what I just did (with evidence);
     - what is blocked (owner vs agent);
     - the % done for spec 022 (ticked tasks ÷ total);
     - ▶ Next (the single most useful action, with the file path).
```
