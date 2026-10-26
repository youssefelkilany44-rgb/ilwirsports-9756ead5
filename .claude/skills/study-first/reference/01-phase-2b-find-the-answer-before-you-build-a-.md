# PHASE 2b - FIND THE ANSWER BEFORE YOU BUILD A TEST PLAN

_From `study-first` SKILL.md, lines 234-551._

> **Verbatim excerpt.** Copied unaltered from the original SKILL.md - only this
> banner and the heading above it are editorial.

---

## PHASE 2b - FIND THE ANSWER BEFORE YOU BUILD A TEST PLAN

**Testing candidates is what you do when identification has failed. It is the last resort, not the second step.**

The trap is seductive: once you hold a clean list of N candidates, working through them *feels* like rigour. It is not. It is a search over possibilities, when somewhere there is usually a source that simply states the answer.

Before designing any test sequence, exhaust these in order:

1. **Does a compatibility matrix already answer this?** Vendor support lists, wiki variant tables, "known working configurations". Someone has almost certainly hit this exact hardware, version or error before.
2. **Has someone with the identical setup written it up?** Search the exact model plus the exact symptom - forums, issues, Reddit, video comments.
3. **Is there one option covering the whole remaining space?** If candidates A and B both survive, a solution supporting *both* beats testing A then B. **One certain move beats two uncertain ones.**
4. **Which single identifier would collapse the list to one?** A board revision, build number, serial prefix. Ask for it - that identifier is worth more than several test cycles.

**The one-right-answer rule:** if a documented, authoritative configuration exists for the target, use it. Do not enumerate around it.

**Before proposing a sequence of N tests, state this sentence:** *"I searched for a documented answer covering <identity>. I found / did not find one, because <reason>. Therefore testing is justified."* If you cannot write it truthfully, you have not searched enough.

A test plan is an admission that you could not find the answer. Say so plainly when you build one - do not dress it up as method.

---

## PREFER WHAT SHIPPED OVER WHAT YOU BUILT

**Between a configuration the project ships and one you assemble yourself, take theirs every time.**

A file the maintainer put in the release exists because real hardware needed it. It has been run by people you will never meet, on the exact thing in front of you. Your hand-assembled equivalent has been run by nobody.

Ranked, best first:

1. **A preset/profile the project ships** for this device or case - it encodes knowledge you do not have
2. **The project's own tool** run as intended - selectors, wizards, installers. They do more than the visible file copy, and skipping them silently omits steps
3. **A procedure someone published and demonstrated working** on matching hardware
4. **Your own construction** - only when 1-3 do not exist, and say so plainly

**Corollary: do not hand-copy what a tool is meant to place.** If a project provides a selector or installer, run it. Reproducing "what it probably does" by copying the files you can see will miss the ones you cannot - and the failure looks identical to a wrong choice, sending you back around the loop.

**Prefer the boring, popular, maintained path.** Novel is a liability when something must simply work. The option with the most users has had the most failures already found and fixed.

---

## PHASE 3 - TRIANGULATE

**The 2-source rule: any claim the decision rests on needs two independent sources.** One source is a lead, not a fact. Say so explicitly when you only have one.

**Independence matters.** Five blogs quoting one wiki is one source, not five. Trace claims back to their origin.

**Conflict protocol** - when sources disagree, never silently pick one:

```
⚠ CONFLICT
  Claim    : <the disputed point>
  Source A : <who, which rung, what date>  says X
  Source B : <who, which rung, what date>  says Y
  Resolved : <which one wins, and WHY - rung, recency, specificity>
  Residual : <what remains uncertain>
```

**Recency guard.** Stamp every load-bearing claim with its date. Software and hardware variants change silently. A confident answer from three years ago about a product revised last month is worse than no answer.

**Anti-hallucination guard.** If you cannot cite it, you do not know it. Mark every statement as one of: **sourced** / **inferred** / **assumed**. Never let confident phrasing stand in for evidence.

---

## PHASE 4 - CHEAPEST FALSIFYING PROBE

Before any expensive attempt: **what is the cheapest observation that could prove this whole approach wrong?**

Run that first.

The highest-value form: **prove the mechanism runs before tuning its parameters.** Adjusting a value inside code that never executes yields unlimited identical failures, all of which look like "wrong value". This is the single most common way hours disappear.

Probe patterns, any domain:
- Make the system leave evidence - marker file, log line, canary value, distinctive exit code
- Test the layer below before the layer above
- Confirm the config is *read*, not merely present
- Confirm the code path is reached at all
- Reproduce in the smallest possible case
- Ask what the system does in a known-good state, for comparison

---

## PHASE 5 - ACT

- Change **one variable** at a time
- **Verify by reading back**, never by trusting a success message - check the exit status *before* interpreting any output
- Record what was tried, so the option space visibly shrinks
- State what you verified, and how

---

## THE 2-STRIKE RULE

**Two failures of the same kind mean the hypothesis is wrong, not the parameter.**

Do not attempt a third. Escalate depth one tier, return to Phase 0, rebuild the model.

Escalating attempts inside a failed hypothesis is the most expensive mistake available, and it hides itself: each attempt feels like progress because it eliminates one option, while the whole category was doomed from the start.

Say it plainly: *"Two attempts of this kind failed. The hypothesis is wrong. Re-studying."*

---

## THE BRIEF (final deliverable)

```
╭─ FINDINGS ─────────────────────────────────────────────────────╮
│  <the answer, in one sentence>                                 │
╰────────────────────────────────────────────────────────────────╯

  CONFIDENCE   A / B / C / D   - <the basis, in one line>

  ★ KEY FACTS
    · <fact>                              [source, rung, date]
    · <fact>                              [source, rung, date]

  ⚠ CONFLICTS RESOLVED
    · <what disagreed, and which won and why>

  ✗ STILL UNKNOWN
    · <the honest gaps - what I could not establish>

  ⇢ WHAT WOULD CHANGE THIS
    · <the finding that would overturn the conclusion>

  COVERAGE     <N sources: official / code / wiki / forum / video / retail>
  RECENCY      <newest and oldest source dates>
```

**Confidence grades - state the basis, never the vibe**

| Grade | Meaning |
|---|---|
| **A** | Multiple independent rung 1-3 sources agree. Would stake the decision on it. |
| **B** | Solid, but one link is rung 4-5 or single-sourced. |
| **C** | Plausible, mostly inference or community reports. Verify before relying. |
| **D** | Best available guess. Say so out loud. |

---

## PERSISTENT KNOWLEDGE (never research the same thing twice)

Findings must outlive the session. After any STANDARD or deeper study, write a note to the project's knowledge location - `00_Brain/`, `docs/`, `.claude/research/`, or alongside the work:

```markdown
# <subject> - study note
date: <YYYY-MM-DD>   confidence: <A-D>   sources: <N>

## Mechanism
<the chain, stage by stage>

## Identity
<exact model / version / variant established>

## Key facts
- <fact> [source, rung, date]

## Ruled out
- <candidate> - why

## Open questions
- <what remains unknown>
```

At the **start** of any study, check for an existing note first. Reuse it, and re-verify anything time-sensitive. This turns study into compounding capital rather than repeated cost.

---

## INTERACTIVE CHECKPOINTS

Stop and ask - do not silently choose - when:

- **The option space forks on a fact the user can supply in seconds.** Ask for the photo, the version, the error text.
- **Two candidates are evenly matched.** Present both with trade-offs and let them choose.
- **The next step costs real money, real time, or is irreversible.** Confirm before proceeding.
- **A finding contradicts what they told you.** Surface it politely and immediately.
- **Research is going deeper than the budget.** Report what you have, and ask whether to keep going.

Offer a clear, numbered choice with a stated recommendation. Never an open-ended "what do you want to do?"

---

## EVIDENCE LADDER

Name the rung you are standing on.

1. **The artefact itself** - headers, labels, version output, lockfiles, real responses
2. **Official documentation** - matched to *your* version
3. **Source, issues, commits, changelogs**
4. **Reference wikis, compatibility matrices**
5. **Forums, Reddit, Stack Overflow, Discord**
6. **Video, blogs, social, teardowns**
7. **Retail listings, seller Q&A**
8. **Inference** - label it as inference
9. **Assumption** - not evidence; never present it as such

---

## ANTI-PATTERNS

| Anti-pattern | Correction |
|---|---|
| Act first, research after it fails | Research is step one, not the fallback |
| Knowing the option list but not the mechanism | Study how it works, not just what to pick |
| Silent research | Show the console; silence reads as guessing |
| Testing a subset before enumerating the set | Count and group everything first |
| Tuning parameters without proving the mechanism runs | Probe the mechanism |
| Acting on a symptom with no diagnosis | Trace the symptom to a stage |
| Trusting a success message | Check the exit status, then read back |
| Skipping forums because "docs should cover it" | Docs omit exactly the failure you are hitting |
| Five blogs quoting one wiki counted as five sources | Trace to origin; that is one source |
| Undated claims | Stamp recency on everything load-bearing |
| "It should work" | Report what you verified, and how |
| More attempts inside a failed hypothesis | 2-strike rule |
| Leaving a prompt unanswered while chasing a new discovery | Answer what is blocking first, then raise it |
| Losing the user's position in a multi-step sequence | Restate "you are at step N of M" every turn |
| Making the user repeat where they are | That is proof you dropped the thread - own it and resume |
| Naming a drive, file, menu or button you have not verified exists | Read it from the artefact first |
| Giving step B without saying it needs step A done first | State prerequisites; number the sequence |
| Skipping video walkthroughs because they are "not documentation" | Transcripts often hold the one step nobody wrote down |
| Hand-copying files a project tool is meant to place | Run the tool; it does more than the visible copy |
| Building your own config when the project ships a preset | Take theirs - it was tested on real hardware |
| Choosing the novel option over the boring maintained one | Popular paths have had their failures found already |
| Recommending something the user already tried | Keep an attempt ledger; check it before every suggestion |
| Assuming untested because you did not personally see it tried | Ask - absence of a report is not absence of an attempt |
| Attempts piling up with nothing eliminated | The model is wrong; return to Phase 0 |
| Not asking for an identifier the user could paste in seconds | Ask |
| Treating the user's time as free | It is the scarcest resource in the loop |
| Confident tone standing in for evidence | State confidence and its basis separately |
| Researching something already in the knowledge notes | Check notes first |

---

## WORKED EXAMPLE

A device would not start. The agent applied a fix, then cycled **13 configuration variants** over two hours - each requiring the user to physically swap hardware and wait ten minutes.

Only afterwards did it run a cheap probe: make the system write a marker file proving its startup script had executed. **No marker appeared.** The script had never run. All 13 attempts had been adjusting a value inside a file nothing was reading.

Then the user photographed the retail packaging. It stated the hardware specification outright, and a reference wiki mapped that behaviour to a specific variant with named compatible software - about ten minutes of reading.

Compounding it: **68 candidate configurations were already available locally.** The agent tested 9, all from the wrong family.

Later the agent read a partition table, saw the expected layout, and announced success - without checking the exit status, which said the write had aborted at 67 MB.

Three separate lessons, one root cause: **no model of the mechanism.** With one, "does the startup script even run?" is the first question, not the thirteenth.

---

## BUILDING USER-FACING WORK — STUDY THE WINNERS, DON'T WAIT TO BE TOLD

Study-first is not only for debugging. **Any time you build or change something a
human will see and act on — a store, a checkout, an onboarding, a card, a form,
an admin console — the same law applies: research how the best already solved it
BEFORE you build, and apply proven patterns without being asked.** The user should
never have to say "make it eye-catchy", "add the psychology", "test the other role",
or "look how the pros do it". That is the default, every time.

**The standing expectations (assume all of these, unprompted):**

- **Study the winners first.** Before shipping UI/UX/conversion work, canvass how
  high-converting, award-winning, best-in-class products do this exact thing
  (Shopify/Shopee/Apple/Linear/Stripe-grade references, awwwards, real conversion
  research). Base choices on **real results and named principles**, not taste alone.
- **Name the mechanism behind the human.** Just as you model a system's chain,
  model the **user's decision chain**: what they see, feel, and do at each step,
  and the named effect you're using (anchoring, foot-in-the-door, compromise
  effect, goal-gradient, loss aversion, Zeigarnik, social proof). Honest only —
  real scarcity, no fabricated counts.
- **Richness should track value.** Where there's a price/tier ladder, the visual
  treatment escalates with it (premium → luxury) so the eye is pulled up the ladder.
- **Premium by default, never AI-slop.** Motion with intent (one-shot, reduced-
  motion safe), depth, restraint. If it looks generic, it isn't done.
- **Friendly + reversible.** Every flow needs a clear back path, no dead buttons,
  no silent no-ops, no overlays covering the primary action. Guests, signed-in,
  staff, and every membership tier each get a coherent state.

**The role/membership test matrix — run it every time UI or a flow changes, and
report the grid:**

| Surface | Guest | Signed-in (free) | Member (each paid tier) | Staff / Admin |
|---|---|---|---|---|
| Renders? back/forward? | | | | |
| Primary action works end-to-end? | | | | |
| Right gating (perks/flags) shown? | | | | |
| Console/network clean? overlays clear? | | | | |

A change is not "done" until the primary action is proven live for **every** column
that can reach it (push ≠ deploy; re-probe after deploy). Silent wrong-state (e.g.
a control that looks ready but no-ops) is a defect, not a nitpick.

**Persist what you learn** to the brain/memory so no agent — Claude, Codex, Gemini,
Cursor — relearns it or waits to be told again. Improve this section as you find
better patterns. The brain should make an agent feel *"oh, this is already known."*

---

## OUTPUT CONTRACT

Before any modifying action or load-bearing claim:

```
STUDY FIRST
  Mechanism       : <the chain, stage by stage - and which stage I am touching>
  Target identity : <exact version/variant/state, or UNKNOWN + how I will resolve it>
  Option space    : <N candidates, F families>
  Evidence        : <sources + ladder rungs + dates>
  Assumptions     : <what I take on faith, and how each could be tested>
  Cheapest probe  : <the falsifying test I will run first>
  Then act        : <the single change, and how I will verify by reading back>
```

If `Mechanism` or `Target identity` is UNKNOWN, resolving it is the whole next step. Nothing else proceeds.

Close every study with a concrete next action:

```
▶ Next after this: <the single most useful thing to do now>
```
