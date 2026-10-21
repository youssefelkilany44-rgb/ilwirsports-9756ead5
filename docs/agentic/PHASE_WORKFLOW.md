# Agentic phase workflow A → B → C → D (Spec Kit 1.1.x): any project

The owner's template, upgraded so the phases **know each other**:
- every phase reads one shared state file first;
- it checks that the previous phase's gate passed;
- it does its own work;
- it writes its result back;
- it prints the exact next prompt.

Nobody has to remember where things stand, and any model (frontier or cheap) can pick up at any point.

```
            ┌───────────────────────── PHASE_STATE.md (single source of truth) ─────────────────────────┐
            │ phase · gate results · SHAs · lanes · migrations · Phase D % · blockers · NEXT prompt      │
            └───────▲──────────────▲────────────────▲───────────────▲───────────────▲───────────────────┘
                    │ read/write   │                │               │               │
   A Plan (frontier) ──► B Build (cheap, lanes ∥) ──► C Review+Push+Migrate ──► D Verify live (QA team)
         ▲                     ▲          │                                              │
         │                     └──────────┴──── D says NO-GO: re-open only the failed lanes ┘
         └──── new owner request / new findings → A again (a new spec number) ──────────────────────────┘
                                         D says GO → OCCASION prompts (e.g. payment live flip) → E weekly health
```

## The state file contract (`specs/<NNN>/PHASE_STATE.md`)

| Field | Written by | Read by |
|---|---|---|
| `phase:` A / B / C / D / OCCASION / E, plus `status:` running / done / blocked | every phase, at start and end | every phase, first thing |
| `spec_dir`, `branch`, `base_sha`, `pushed_sha`, `live_sha` | A, C, D | B, C, D |
| Lane table: lane · owner model · branch · tasks done/total · focused tests · status · requests to other lanes | B lanes | C (merge order), the orchestrator |
| Migrations table: file · dry-run · applied · tracked · verified | C | D (schema truth) |
| Phase D score: overall %, lane %, UX score, error gate, open P0/P1 | D | the orchestrator, OCCASION |
| Blockers: id · owner? · fix task · lane | anyone | the orchestrator |
| `NEXT:` the file path of the prompt to paste next, plus the lane list | every phase, last line | the owner, the orchestrator |

**Write rules:**
- Append-only for the history section.
- Overwrite only the "Current" block.
- Never put secrets in it.
- Commit it with each phase's commit.

## Gates (a phase refuses to start if its gate is red)

| Phase | Entry gate | Exit gate (its last printed line) |
|---|---|---|
| A | an owner request or findings exist; brain searched | `READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.` + spec analyze clean + every FR has a task |
| B | `PHASE_STATE.phase == B`; the lane listed; spec files exist | per lane: `BUILD CONVERGED — READY FOR REVIEW.` + tasks ticked + focused tests green |
| C | every lane converged, or listed as deferred | `PUSHED <sha> — READY FOR PHASE D.` + migrations applied and verified + owner Publish requested |
| D | `/version.json` == `pushed_sha` (otherwise BLOCKED-ON-PUBLISH) | a GO/NO-GO report with %; NO-GO re-opens the lanes in PHASE_STATE |
| OCCASION | D reported EXIT (100% non-owner, 0 P0/P1, error gate 0, UX ≥ 80) | LIVE YES/NO + rollback state |
| E | after launch | weekly deltas + top 3 actions |

## Rules every phase inherits

1. **Boot:**
   - read `AGENTS.md` and the constitution;
   - `brain_search` the topic;
   - read `PHASE_STATE.md`;
   - append a CHECK-IN to the agent bus.
2. **Evidence classes are never mixed:** SOURCE_READY / LOCAL_TESTED / LIVE_DB_PROVEN / DEPLOYED_BROWSER_PROVEN.
3. **Skills:** load the skill named in each task before editing; the SKILLS TABLE in each report is audited.
4. **Safety:**
   - no secrets in files or chat;
   - production writes only in C (migrations) or OCCASION, each with an owner OK;
   - payments stay sandbox until the OCCASION;
   - never message platform bots;
   - never force-push.
5. **Token savers:**
   - brain first;
   - RTK automatic;
   - caveman-style reports;
   - filter output at the source;
   - cheap models for B and D lanes, frontier for A and C.
6. **Report:** `DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score`, then update
   `PHASE_STATE.md`, then print `NEXT: <prompt path>`.
7. **Owner preferences** (brain `PREFERENCES.md`):
   - terse; tables; real numbers only;
   - finish in one pass;
   - for every new feature, propose tier-linked perks (Free/Plus/Pro/Elite) as owner-approval items;
   - end with `▶ Next`.

## The prompts (fill in the `{{…}}`; ILWIR's filled copies live in its spec folder)

### ORCHESTRATOR (frontier; paste whenever unsure where things stand)

```
ORCHESTRATOR for {{project}}. Read {{spec_dir}}/PHASE_STATE.md, AGENTS.md and the constitution, and brain_search
"{{project}} status".
Determine the current phase and whether its entry gate is green (table in docs/agentic/PHASE_WORKFLOW.md).
- If a phase can run now and it is yours (A, C, OCCASION or the D review): run it per its prompt file.
- If it is B or D lanes: print the exact lane prompts to paste (one per lane, cheap model), or start them as
  parallel sessions when the harness allows.
- If it is blocked on the owner: print ONLY the owner's steps, as a numbered checklist.
Finally update PHASE_STATE.md and print NEXT.
```

The phase prompts A, B, C, D, OCCASION and E are the owner's template with these additions, which every one of them
carries:
- **First line:** "Read PHASE_STATE.md; refuse unless the entry gate is green."
- **Last lines:** "Update PHASE_STATE.md (current block + history line); print the exit line; print NEXT."

For ILWIR they are filled in `specs/022-launch-exit-control-and-growth/PROMPTS.md`.
