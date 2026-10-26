---
name: ilwir-feature-pipeline
description: The full ILWIR feature pipeline in one command — constitution check, specify, clarify, plan, tasks, analyze, converge, then implement under the two-agent ownership model with evidence gates. Use whenever a new ILWIR feature, module, or major change is proposed, instead of running the seven spec-kit commands by hand. Triggers on /ilwir-feature, new ILWIR feature, add a feature to ILWIR, spec this feature.
---

# 🏗️ ILWIR FEATURE PIPELINE

One command that runs the whole Spec Kit sequence in ILWIR's house style, then
hands the work to the right agent under the ownership model. Replaces running
`/spec-specify` → `/spec-clarify` → `/spec-plan` → `/spec-tasks` →
`/spec-analyze` → `/spec-converge` by hand and forgetting two of them.

**Why this exists**: on 001/004/005 the sequence was run partially — 004 and 005
reached tasks with no named clarify artifact, and 005 had no plan at all. The
gaps were invisible until someone audited the directory.

## The pipeline

Run these in order. **Do not skip a stage because it "seems obvious"** — the
skipped stage is the one that costs a rebuild.

| # | Stage | Artifact | Skip when |
|---|---|---|---|
| 0 | Constitution check | amendment, if needed | never |
| 1 | Specify | `spec.md` | never |
| 2 | Clarify | `clarify.md` | never |
| 3 | Plan | `plan.md` | never |
| 4 | Tasks | `tasks.md` | never |
| 5 | Analyze | report | never |
| 6 | Converge | report | after implementation only |

### Stage 0 — Constitution

Read `.specify/memory/constitution.md`. Ask: does this feature introduce a rule
future features must follow? If yes, amend **before** writing the spec and bump
the version. A principle discovered mid-implementation is a principle that will
be violated by everything already built.

### Stage 1 — Specify

`specs/NNN-kebab-name/spec.md`. ILWIR house requirements:

- **Audit before you design.** Section 2 classifies the existing state six ways:
  already implemented / partial / missing / broken / future candidate / rejected.
  Every claim carries `file:line`. A feature that rebuilds something already
  shipped is the most expensive mistake available.
- **Eleven fields per requirement**: user journey · screen/route · input ·
  output · permission · database dependency · payment dependency · notification
  dependency · acceptance criteria · verification command · browser evidence.
- **Separate UNVERIFIED from BROKEN.** If you cannot prove it from the repo, it
  is `UNVERIFIED` and it says what query or run would settle it.
- **Owner actions in their own section** — anything needing production access,
  a credential, or a business decision.

### Stage 2 — Clarify

`specs/NNN-*/clarify.md`. Max 5 questions, each one that **changes what gets
built**. For each: why it matters in one plain sentence, options as a table, and
a PROPOSED recommendation with reasoning. Mark every answer `PROPOSED` until the
owner confirms — never record your own recommendation as their decision.

Say which questions are **blocking** and which are not. Most are not; work
proceeds under the proposal.

### Stage 3 — Plan

`specs/NNN-*/plan.md`: technical context, architecture (what is extended vs
replaced), numbered moves with explicit `depends on` / `blocks`, a dependency
graph, a risk table, out-of-scope, and the verification gates.

Name the **MVP move** — the one with no dependencies that delivers real value
alone. Ship it first.

### Stage 4 — Tasks

`specs/NNN-*/tasks.md`, written so a cheaper model can execute without
inference:

- Strict format: `- [ ] T001 [P] [US1] Description with exact file path`
- A "Rules for whoever implements this" block at the top — the traps specific to
  this feature.
- Every task names its **verification command**.
- Blocked and owner-gated tasks in their own sections, saying what they wait on.
- Validate mechanically before shipping the file: no malformed rows, no duplicate
  ids, contiguous numbering.

### Stage 5 — Analyze

Read-only cross-artifact check: every requirement has ≥1 task, every task maps to
a requirement, no constitution conflict, no terminology drift. Report; change
nothing.

### Stage 6 — Converge

**After** implementation. Does the code match the spec? Report drift as new
requirements, not silent edits.

## Ownership model (mandatory during implementation)

| Agent | Territory | May not |
|---|---|---|
| **Agent 1** — implementation owner | all of `src/**` | touch specs/migrations |
| **Agent 2 / coordinator** — support | `supabase/migrations/**`, `specs/**`, `docs/**` | touch `src/**`, apply migrations, modify `.env`, commit or push unless told |

Separate file territories or separate worktrees. **No overlapping edits.**

The coordinator verifies every handoff **against the repository**, not against
the agent's report — an agent has silently skipped a task and reported success,
and only a filesystem check caught it.

## Standing gates

Before any completion claim:

```bash
npx vitest run --project unit
```

```bash
./node_modules/.bin/tsc --noEmit --pretty false
```

```bash
npm run build
```

Plain `npx vitest run` is hijacked by the storybook workspace — always
`--project unit`.

## ILWIR invariants — check every feature against these

1. **Four scores stay separate**: XP (engagement) · Honours Points (Flex) · Team
   League standings points · Reward Points (store currency). None is ever
   written as another, or minted as a side effect of another.
2. **No fabrication.** No invented count, no "Live" badge over a table that does
   not exist, no control that accepts input it cannot persist. A `motion.button`
   with `whileTap` and no `onClick` is the exact shipped-mockup pattern.
3. **Shipped means reachable.** A built feature behind an unrouted link is not
   shipped.
4. **RLS is the boundary**, not client code. Silent RLS filtering returns
   `{data: [], error: null}` — an error-based taxonomy misreads that as "empty".
5. **Fail closed.** A permission check that errors refuses; it never passes.
6. **Money paths never fire-and-forget.** Every write on a payment path captures
   its error.
7. **Malaysia-first time.** Server-side `getHours()`/`getUTCDay()` is UTC and
   wrong for local semantics. Use the `*InTz` helpers.
8. **`tasks.md` is the ledger.** Tick the box in the same commit as the work.

## Verification discipline

- **Run a control before reporting a negative.** On this repo a probe that
  "proved" something was missing has twice proved only that the probe was blind
  (RLS denying the read; a function existing but with no zero-arg overload).
- **Schema questions do not need a service-role key.** PostgREST resolves schema
  before RLS, so the anon key distinguishes: `42703` column missing · `42P01`/
  `PGRST205` table missing · `PGRST200` no FK declared · `42501` exists, RLS
  denies · `200` exists and readable.
- "Documented" ≠ "installed". Git sync, HTTP 200, and a green build are not
  production proof.
- `NOT DONE:` is mandatory in every check-out. Real work has friction.

## Invocation

```
/ilwir-feature <what the feature is>
```

Runs stages 0→5, reports the proposed task count and dependency changes, and
**stops for approval before merging into an existing task file**. Never silently
folds a new feature into another feature's tasks.

---

## STAGE → SKILL (binding, added 2026-09-02)

Never do a stage by hand. Invoke the skill:

| File produced | Skill |
|---|---|
| `constitution.md` | `/spec-constitution` |
| `spec.md` | `/spec-specify` |
| `clarify.md` | `/spec-clarify` |
| `plan.md` | `/spec-plan` |
| `tasks.md` | `/spec-tasks` |
| `analyze.md` | `/spec-analyze` |
| the code | `/spec-implement T### T###` |
| drift check | `/spec-converge` |

Order (confirmed from github/spec-kit):
`constitution → specify → clarify → plan → tasks → ANALYZE → implement → CONVERGE`,
looping implement↔converge. **Analyze is the pre-flight, converge is the
post-mortem — never swap them.**

`tasks.md` is the ledger: tick the box in the same commit as the work.

Implementer loadout: `/opus-5-intelligence` + `/spec-implement` + `/ponytail`
+ `/goal` / `/wrap-up`, plus surface-specific skills.
