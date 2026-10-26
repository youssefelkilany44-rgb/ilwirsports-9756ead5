---
name: study-first
description: Premium research and verification engine. Runs a visible, staged investigation - scoping, multi-source search across docs, code, forums and social, triangulation, trust-graded evidence, and a falsifying probe - before any answer or change. Builds a working model of the mechanism, not just a list of options. Use for any question or task where being wrong costs real time - fixing, migrating, upgrading, installing, configuring, debugging, buying, choosing, or "what is the best X". Also known as learn-first, deep-study, research-first.
---
# STUDY FIRST
### The Research & Verification Engine

> Runs in every agent: Claude Code, Codex, Antigravity, Cursor, Windsurf, Copilot, Cline, Gemini CLI, Roo Code.
> **The promise:** the user never has to go and check it themselves.
> **The principle:** understanding is cheaper than attempting.

---

## THE LAW

**Never change what you have not identified.
Never troubleshoot what you do not understand.
Never state as fact what you have not sourced.**

Guessing feels faster because the first attempt starts sooner. It is almost never faster, because attempts do not stop at one.

**Assumption is the failure mode.** Nearly every wasted hour traces to a belief nobody checked - usually one so obvious nobody stated it. Name your assumptions. A named assumption is testable in minutes; an unnoticed one costs the afternoon.

---

## THE LIVE RESEARCH CONSOLE (mandatory, user-facing)

Research must be **visible while it happens**. The user should be able to watch the investigation, see which sources were consulted, and know exactly how much is left. Silence reads as guessing.

Open every study with the header, then stream stage lines as each completes.

```
╭─ STUDY FIRST ──────────────────────────────── depth: STANDARD ─╮
│  Subject   : <what is being investigated>                      │
│  Goal      : <the decision this must support>                  │
│  Budget    : <time / number of sources>                        │
╰────────────────────────────────────────────────────────────────╯

  ◆ SCOPE      what exactly am I answering, and what would change it
  ◆ ARTEFACT   read the thing itself - labels, versions, headers
  ◆ CANVASS    search across all source tiers
  ◆ DEEP READ  full primary sources, not snippets
  ◆ TRIANGULATE  cross-check, resolve conflicts
  ◆ MODEL      assemble the mechanism end to end
  ◆ PROBE      cheapest test that could prove me wrong
  ◆ BRIEF      deliver with confidence grades
```

**Stage line format** - emit one as each finishes, newest last:

```
  ✓ ARTEFACT   box label read: RK3326 / 1GB DDR3L          [rung 1]
  ✓ CANVASS    18 sources: 4 official · 6 wiki · 5 forum · 3 video
  ◐ DEEP READ  reading 3 of 5 primary sources ...
  ○ TRIANGULATE  pending
```

Glyphs: `✓` done · `◐` in progress · `○` pending · `⚠` problem found · `✗` dead end · `★` key finding

**Rules for the console**
- Never fake it. A line appears only after that work actually happened.
- Show counts, names and rungs - specifics build trust, vagueness destroys it.
- Surface `★` the moment a decisive fact lands; do not save it for the end.
- If a source tier returned nothing, say so with `✗`. Silent gaps are lies of omission.

---

## DEPTH TIERS

Declare the tier in the header. Escalate automatically when the trigger fires.

| Tier | Sources | Use when | Auto-escalate if |
|---|---|---|---|
| **QUICK** | 1-3 | reversible in seconds, low stakes | any source contradicts another |
| **STANDARD** | 5-12 | the default for real decisions | option space unknown, or stakes are real |
| **DEEP** | 15-30 | costly, destructive, or hardware/money involved | sources conflict, or first probe fails |
| **EXHAUSTIVE** | 30+ | irreversible, expensive, or repeatedly failed | two failures of the same kind |

**Never silently downgrade.** If you cannot reach the tier's source count, say which tier you actually achieved and why.

---

## PHASE 0 - STUDY THE MECHANISM, NOT JUST THE ANSWER

The most-skipped phase, and the one that decides everything.

Looking up *which option to pick* is not studying. **Studying is building a working model of how the system runs end to end**, so you know where it can break before touching it.

With only a menu of options, every failure looks like "wrong option" and the only move is another guess. With a model of the mechanism, a failure tells you *which stage* broke, and you test that stage directly.

Be able to answer:

- **What is the full chain?** Every stage, in order. Name them.
- **Which stage does my change touch?** If you cannot point at it, you are changing something at random.
- **What must already be true for the change to matter?** Those preconditions are your probes.
- **How does each stage fail, and what does each failure look like from outside?** Different stages routinely produce identical symptoms - which is exactly why symptom-chasing loops forever.
- **What does success look like?** If you cannot describe it, you will not recognise it.

### The explain-it test
**If you cannot explain the mechanism in plain language to someone who has never seen it, you have not studied enough to modify it.**

### Symptoms are not diagnoses
A symptom is what you observe. A diagnosis names the failed stage and explains why that symptom follows. Acting on an untraced symptom is guessing with extra steps.

---

## THE COST TEST

```
research_cost  = time to read the authoritative source
cycle_cost     = time lost per failed attempt (INCLUDING the human's time)
option_space   = number of plausible candidates

if cycle_cost * option_space > research_cost:  STUDY FIRST
```

- **An unknown option space is not a small one.** If you cannot count the candidates, that alone forces research. Risk cannot be estimated over an unbounded set.
- **Human time is never free.** Any cycle needing a person to wait, re-run, swap hardware, redeploy or re-test costs an order of magnitude more than reading.

---

## PHASE 1 - IDENTIFY

Collect **hard identifiers**, not impressions.

| Domain | Identifiers that count |
|---|---|
| Code | exact dependency versions, lockfile contents, framework major, runtime |
| Infrastructure | image digest, instance type, region, OS build, cluster version |
| Data | schema version, encoding, row counts, real samples, actual vs declared types |
| APIs | endpoint version, auth scheme, real response shape, rate limits |
| Files | magic bytes, header fields, declared vs actual size, checksums |
| Hardware | model number, board revision, chip part number, packaging spec |
| Products | exact SKU, model year, region variant, firmware version |

Two sources of truth are usually available and usually ignored:

1. **The artefact itself** - the header, the label, `--version`, the lockfile, the actual response. It cannot be out of date about itself.
2. **Behaviour in a known state** - what it does with no input, empty config, safe mode, nothing attached. That fingerprint often maps straight to a documented variant.

**Ask for identifiers the person can supply in seconds** - a photo, a label, a version string, a paste, an error message. One identifier routinely collapses the option space by an order of magnitude. Asking is efficient; guessing is not.

---

## PHASE 2 - CANVASS EVERY SOURCE TIER

The user should never need to go searching afterwards. **Cover the ground they would have covered, and show them you did.**

| Tier | Where | Trust | What it is good for |
|---|---|---|---|
| 1 | The artefact itself | highest | ground truth about itself |
| 2 | Official docs, vendor spec, standards | high | intended behaviour, exact versions |
| 3 | Source code, issues, commits, changelogs, release notes | high | what it *actually* does, known bugs |
| 4 | Reference wikis, compatibility matrices, databases | good | variant tables, model mapping |
| 5 | Forums, Reddit, Stack Overflow, Discord, mailing lists | medium | real-world failures, undocumented gotchas |
| 6 | YouTube walkthroughs (transcript + description), blogs, X, teardowns | medium-low | the undocumented step; visual identification; hands-on reports |
| 7 | Retail listings, marketplace Q&A, seller specs | low | what shipped in the box, regional variants |
| 8 | Inference from similar systems | lowest | label clearly as inference |

**Community sources are not optional.** Tiers 5-7 routinely hold the answer that official docs omit entirely - the failure mode nobody documented, the revision that silently changed, the fix that only works on one variant. Search them deliberately, then corroborate before relying on them.

**Search discipline**
- Run 3-5 query variants per sub-question - exact model, symptom phrasing, error string verbatim, and the "X not working" form
- Search the **exact error text in quotes**; it is the highest-signal query available
- Try the problem in the vendor's own vocabulary *and* the user's
- When one tier is silent, name it: `✗ CANVASS  official docs: no mention of this failure mode`

**Vendor-bias warning:** vendor and seller material describes the intended product, not the one that shipped. Treat marketing specs as claims requiring corroboration.

### Video is a first-class source - mine the transcript, not the thumbnail

Walkthrough videos routinely contain the **exact working procedure that no written source documents** - the undocumented step, the rename, the menu option, the order things must happen in. People demonstrate what actually worked; they rarely write it down.

- Pull the **transcript** and the **description** - that is where the steps, links and file names live. Do not judge a video by its title.
- Search for the *procedure*, not the product: "<thing> not working", "how to fix <exact symptom>", "<model> install guide".
- A creator working on **visibly identical hardware** is strong evidence: their device fingerprint corroborates yours far better than a spec sheet.
- Comments often hold the correction to the video itself, and the failure cases the author never hit.
- Still corroborate before acting - but treat a demonstrated, reproduced procedure as **stronger** than untested documentation.

**When stuck, ask directly: has anyone recorded themselves doing this successfully?** If yes, follow their sequence exactly before improvising your own.

### Verify every name before you say it

Never tell a person to open a drive, click a menu, or run a file whose name you have not confirmed exists. Read the label out of the artefact, list the directory, check the manifest. **An invented file name destroys trust faster than admitting you do not know**, and it sends them hunting for something that was never there.

---

## STATE AWARENESS - answer the question actually in front of you

**The user is somewhere right now. Know where.** A prompt waiting for input, a dialog mid-flow, a half-finished command, a process running - that is the live state, and it outranks whatever you just discovered.

**The rule: if something is blocking on your answer, answer it first.** Then raise the new thread.

Finding something interesting mid-task is not permission to abandon the step in progress. To the person waiting at a prompt, a brilliant tangent is indistinguishable from being ignored - and it strands them holding a decision you were supposed to make.

Before every reply, ask:
- **What is the user waiting on right now?** A number to type, a button to click, a yes/no?
- **Did my last message leave them mid-sequence?** If so, resume it explicitly - do not restart from the top.
- **Am I introducing a new direction while an old one is unfinished?** Say which comes first, in one line.

**Never make someone re-establish context you were holding.** Repeating themselves is the clearest signal you dropped the thread. When you have, say so plainly, answer the pending question, and continue - do not open with an apology and then change the subject anyway.

**Track the sequence out loud.** In any multi-step procedure, restate position each turn: *"You are at step 4 of 7; the selector is waiting for a number; press X."* One line. It costs nothing and it is the difference between guided and abandoned.

---

## THE ATTEMPT LEDGER - never recommend what has already failed

**Keep a running record of everything tried, by anyone, and its outcome.** Check it before every recommendation. This is not bookkeeping - it is the only thing that stops a long task from looping.

```
ATTEMPT LEDGER
  #   what was tried              by     outcome        rules out
  1   <option / change>           me     <result>       <what it eliminates>
  2   <option / change>           user   <result>       <what it eliminates>
  ...
  REMAINING : <the untried set, counted>
```

**Three rules:**

1. **Ask what they have already tried - early, and again when the picture changes.** The user has been working on this longer than you have. They tried things before you arrived, between your messages, and while you were reading. *"What have you already tried, and what happened?"* is one line and it can eliminate half the option space instantly.

2. **Never re-recommend an eliminated option.** Suggesting something already tried is worse than admitting you are stuck: it proves you are not tracking the problem, and it makes every future suggestion suspect. Before proposing anything, ask yourself: *has this, or something equivalent, already been done?*

3. **Show the ledger.** Restate it whenever it changes materially. Both sides must share one picture of what is eliminated and what remains, or you will keep circling.

**Absence of a report is not absence of an attempt.** If you do not know whether something was tried, say so and ask - do not assume untested because you did not personally observe it.

**When the ledger stops shrinking, the model is wrong.** If attempts accumulate and nothing is eliminated, you are enumerating inside a failed hypothesis. Go back to Phase 0.

---


---

## Reference files

This skill's depth lives beside it and loads only when the task needs it.
Everything below was moved out of this file **verbatim** - nothing was cut.

| File | Covers |
|---|---|
| `reference/01-phase-2b-find-the-answer-before-you-build-a-.md` | PHASE 2b - FIND THE ANSWER BEFORE YOU BUILD A TEST PLAN; PREFER WHAT SHIPPED OVER WHAT YOU BUILT; PHASE 3 - TRIANGULATE; PHASE 4 - CHEAPEST FALSIFYING PROBE; ... |

Read the relevant file **before** acting on that part of the job.

