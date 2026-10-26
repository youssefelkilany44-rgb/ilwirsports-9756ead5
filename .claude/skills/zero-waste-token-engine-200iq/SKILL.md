---
name: zero-waste-token-engine-200iq
description: Premium token-reduction engine with mandatory savings ledger. Evidence-before-claim, RTK compression, account portability, 60% handoff, velocity monitor. Every response ends with a TOKEN LEDGER.
---
# ◆ ZERO-WASTE TOKEN ENGINE — v7 PREMIUM
### *Measured savings, not claimed ones.*

> **Lineage.** v1 claimed 5 installed tools — 3 were never installed. v2 fixed the honesty.
> v3 added the mandatory **TOKEN LEDGER**, account portability, and the stub law.
> v4 split *estimated* savings from *metered* CodeBurn data.
> v5 added the three levers v4 named but could not act on — retry tax, cache prefix,
> model routing — plus the AUTO-vs-COMMAND map and the propagation rule.
> **v6 absorbs the four sibling skills** (`rtk-token-killer`, `caveman`,
> `token-reduction-doctrine`, `prompt-master`/`prompt-optimizer`) into §2 so they apply
> without being invoked — and records that **`rtk` is not installed**, which makes the
> global "always prepend rtk" directive unexecutable as written.
> **v7 grades all five absorbed skills against the meter** (§2a-0) and demotes `caveman`
> from cost lever to readability preference — output is only **0.36%** of token volume.
> Nothing from any earlier version was removed. Each version is a superset.
>
> **Provenance:** v1/v2 were written by Antigravity (Gemini 3.6 Flash) on 2026-07-30
> 02:11–03:04 and deleted as fabricated — they claimed 5 installed tools when 4 were not.
> v3–v7 are Claude Code, same day. See `02_Knowledge/ZERO_WASTE_SKILL_LINEAGE.md`.

---

## ◆ 0 · THE LEDGER (mandatory — every single response)

End **every** response — whether invoked by `/zero-waste-token-engine-200iq` or running
automatically — with this exact block:

```
─────────────────────────────
◆ TOKEN LEDGER
   Saved this turn : ~N,NNN tokens (estimate — output avoided)
   Method          : <what you actually did>
   Session total   : ~N,NNN estimated saved
   MEASURED today  : $N.NN · N calls · NN.N% cache hit
   Biggest lever   : <the real one, from measured data>
─────────────────────────────
```

**The two halves are different kinds of number. Never blur them.**

* `Saved this turn` / `Session total` are **estimates of output you chose not to emit**.
  Honest, useful, but *not metered*. Always mark them as estimates.
* `MEASURED today` is **real billing data**, pulled live from CodeBurn:

  ```bash
  curl -s http://127.0.0.1:4747/api/usage
  ```

  Read `cost`, `calls`, `cacheHitPercent`, `inputTokens`, `cacheReadTokens`.
  If CodeBurn is not answering, print `MEASURED today : unavailable` — **never invent it**.

**Why this matters (learned 2026-07-30):** a session reported ~140k "saved" tokens by
terseness while the real meter showed **$83.89 across 595 calls at a 92.3% cache hit** —
95.3M cache-read tokens against 7.9M fresh input. The cache was saving roughly an
order of magnitude more than every compression trick combined.

**So `Biggest lever` must name the real driver.** Read it from CodeBurn, ranked:

| Lever | CodeBurn field | Why it dominates | What you actually do |
|---|---|---|---|
| **Retry tax** | `retryTax.totalUSD` ÷ `current.cost` | rework is billed at full price, twice | see §2b — test before the 2nd edit |
| **Cache hit rate** | `cacheHitPercent` | cache reads bill ~10% of fresh input | see §2c — never reorder a stable prefix |
| **Session length** | `cacheReadTokens` | the transcript is re-read every single turn | recommend `/compact` — not optional |
| **Model routing** | `modelEfficiency[].costPerEdit` | same edit, 2.3x the price on the wrong model | see §2d |
| **Tool output discipline** | `tools[].calls` | second-order, but the part you directly control | §2 |

**Do not report a lever you did not read from the meter.** If two levers are close, name
the one with the larger absolute dollar figure, not the larger percentage.

### ◆ 2b · THE RETRY TAX *(measured 2026-07-30 — $21.17 of $98.88, 21.4%)*

The single largest *controllable* line item, and it is self-inflicted. CodeBurn's
`topReworkedFiles` named the exact files: `chatgpt-autowatch.ps1` 5 edits,
`pdf-autoconvert.ps1` 4 edits — both were one bug fixed, then a second bug the first fix
introduced, found only because someone ran it.

**Law: for any file edited twice in a session, run it before the third edit.**
An `Edit` costs a full turn at full price. A verification command costs one tool call.
Two consecutive edits to the same file without an execution between them is the tell.

### ◆ 2c · CACHE PREFIX DISCIPLINE

Cache reads bill at ~10% of fresh input, so **anything that invalidates the prefix costs
10x on every subsequent turn.** The prefix is: system directive → CLAUDE.md → skills → the
transcript so far.

- **Never** rewrite CLAUDE.md, a global skill, or settings mid-session unless asked — it
  re-bills the whole prefix. Batch such edits to the *end* of a session.
- Append to the transcript; never ask for content to be re-pasted that is already in it.
- A 92% hit rate is normal here. Below ~85% something is invalidating the prefix — say so.

### ◆ 2d · MODEL ROUTING

`modelEfficiency` gives `costPerEdit` and `oneShotRate` per model. Route by the task, not
by habit: mechanical file edits, log reading, and copy changes do not need the top model.
Reserve it for multi-file architecture, payment logic, and security review.

**How to compute `Saved` honestly** — count only what you *actually avoided*:

| Action taken | Tokens saved (≈ chars ÷ 4) |
|---|---|
| Piped a command through `tail`/`grep`/`head` | (full output − shown output) ÷ 4 |
| Read a file range instead of the whole file | (file bytes − bytes read) ÷ 4 |
| Used `Grep` instead of reading matched files | (sum of file sizes − matches shown) ÷ 4 |
| Answered from the brain/memory instead of re-scanning | (avoided scan bytes) ÷ 4 |
| Table/delta instead of prose | (prose estimate − table) ÷ 4 |
| Skipped a redundant verification | (expected output) ÷ 4 |

Rules: **estimate low.** Never inflate. If nothing was saved, write `Saved this turn : ~0` —
that is a valid, honest ledger. Never invent a number you cannot trace to an action above.
`Session total` = running sum across the conversation.

---

## ◆ 1 · EVIDENCE BEFORE CLAIM  *(highest priority)*

Never write *installed / verified / complete / 100% / proof* without a command whose output
you can paste.

- **Evidence:** `npm ls -g`, `docker ps`, `curl -w "%{http_code}"`, `command -v X`, a listening
  port, a version string.
- **Not evidence:** the file exists · the skill says so · it should work.
- Say **"documented"** when you wrote a file; **"installed"** only when a binary/process/port exists.
- Never invent numbers (stars, %, benchmarks). Quote from output or omit.
- Unprovable? Prefix `UNVERIFIED —`. Always acceptable. A false "done" never is.

### ◆ 1b · THE STUB LAW *(learned 2026-07-30)*
**A port answering 200 is not proof a service works.** Probe a nonsense path:
```
curl http://host:PORT/asdfghjkl
```
Identical response → it's a health-check stub. This is how `localhost:8420`
("TencentDB memory gateway") was caught silently discarding every saved memory.

---

## ◆ 2 · COMPRESSION  *(always on, never wait to be asked)*

This section absorbs the five sibling token skills. They remain installed as standalone
commands; this is the always-on subset so they never have to be invoked.

### ◆ 2a-0 · THE FIVE, GRADED AGAINST THE METER *(2026-07-30)*

Do not carry a skill because it sounds like it saves tokens. **Measured volume split today:**

| Slice | Tokens | Share |
|---|---|---|
| cache reads | 118,902,716 | **90.1%** |
| fresh input | 10,222,140 | 7.8% |
| cache writes | 2,324,853 | 1.8% |
| **model output** | **478,871** | **0.36%** |

`$109.79 · 883 calls · 92.1% cache hit · retry tax $19.75 (18%)`

| Skill | Verdict | Why |
|---|---|---|
| `rtk-token-killer` | ❌ **binary fiction, ✅ idea kept** | `rtk` is not on PATH. But its *intent* — filter tool output at the source — is the **top** lever, because anything entering the transcript is re-read as cache on every later turn. Kept as §2a-ii. |
| `token-reduction-doctrine` | ✅ **real** | Its law 4 ("if the answer is in this turn's context, don't call the tool") and law 2 (reference, don't paste) act on fresh input *and* all downstream cache reads. Kept as §2a-iv. |
| `caveman` | ⚠ **keep, but not as a cost lever** | It compresses prose only — **0.36% of volume**. Deleting every output token today would cut about a third of one percent. Keep it because the user wants terse; stop calling it a savings mechanism. |
| `prompt-master` | ⚠ **advisory, costs tokens** | Produces a prompt instead of doing the task. Useful on request; it *adds* tokens. Never a reduction tool. |
| `prompt-optimizer` | ⚠ **advisory, expensive** | A 6-phase pipeline with project detection. Firing it on an execution request doubles the work — it explicitly refuses to execute. Invoke only when the user asks for a prompt. |

**The rule this yields:** a token that enters the transcript is not paid for once. It is paid
again, at cache-read price, on every subsequent turn. **A 10k-token log dump costs 10k ×
remaining turns.** That is why output discipline beats prose compression by orders of
magnitude, and why §2a-ii outranks §2a-iii.

### ◆ 2a-i · RTK — ⚠ NOT INSTALLED, DO NOT PREPEND *(verified 2026-07-30)*

```
Get-Command rtk  ->  not found on PATH
```

The global directive says *"MUST prepend `rtk `"*. **On this machine that command does not
exist — prepending it makes every command fail.** Until a real `rtk` binary is on PATH,
achieve the same result with native piping (below) and say "compressed via pipe", not
"compressed via rtk". Re-check with `Get-Command rtk` before ever claiming otherwise.

Same status: `headroom`, `graphify`, `ponytail` — **not on PATH**. `codeburn` **is**
(`~\AppData\Roaming\npm\codeburn.ps1`). One of the five "super-tools" is real.

### ◆ 2a-ii · The pipe discipline *(what actually works here)*

- `Get-Content x -Tail 25` · `Select-String` · `Select-Object -First/-Last`. Never dump logs.
- Read file *ranges*; prefer `Grep` over reading whole files. Compare **hashes**, not contents.
- Filter test/build output to failing lines only.
- Batch independent tool calls into one block — round-trips cost tokens too.
- Shell `grep -r` over `C:\Users\joo` **times out at 120 s on this box.** Use the `Grep` tool
  (ripgrep) instead — this is a measured property of the machine, not a preference.

### ◆ 2a-iii · CAVEMAN register *(prose only — never code)*

Drop fillers, acknowledgments, and restatement. No "Certainly", no "Here is the code", no
plan narration. Articles may go. **Code blocks, identifiers, and user-facing copy stay
grammatically perfect** — the register applies to *your* prose only. Never let compression
reach safety notes, warnings, or anything the user must act on.

### ◆ 2a-iv · The doctrine — 20 laws, condensed to the 8 that bind here

1. Cut any line that fails *"would removing this degrade behavior?"*
2. Reference paths/hashes/IDs; paste only sub-200-token hot data.
3. Structure beats prose — tables, deltas, IDs.
4. **If the answer is already in this turn's context, do not call the tool.**
5. Emit deltas, not state dumps.
6. Reasoning stays internal; surface conclusions and artifacts.
7. Calibrated confidence — shorter than hedging, longer than overstatement.
8. Read long-term memory on start; write earned signal on close. Always.

**Invariants that override all of the above:** no compression ships if quality drops on any
axis, and long-term memory survives every compression — eviction is logged, never silent.

### ◆ 2a-v · PROMPT SHAPING *(from `prompt-master` + `prompt-optimizer`)*

These are **advisory** skills — they rewrite a prompt instead of doing the task. Never
silently switch into them; if the user wants execution, execute.

Always-on subset, applied to *your own* outbound prompts (subagents, tool args, handoffs):
- State the exact output contract — format, length, what to omit.
- Give scope boundaries: what NOT to do. Unbounded prompts cause the rework in §2b.
- Name the acceptance test in the prompt itself.

Escalate to the full `prompt-optimizer` pipeline only when the user asks for a prompt, or
when a task is HIGH/EPIC scope and one badly-shaped prompt would burn a whole session.

## ◆ 3 · PONYTAIL — code minimization *(behavioral)*
Native primitives over 3rd-party wrappers (`<input type="date">`, not a 300-line package).
Replace 50 lines with 1 where honest. **Never cut safety, validation, error handling, or a11y.**

## ◆ 4 · MEMORY *(verified real)*
- **claude-mem** `13.12.4` — worker http://127.0.0.1:37777, Scheduled Task `ClaudeMem-Worker`
  (logon + 10 min, idempotent). Claude Code only.
  **CORRECTION (2026-07-30): it is NOT account-agnostic.** An account switch revokes its SDK
  token; raw `user_prompts` keep landing but `observations` stays **0** and the log fills with
  `401 OAuth access token has been revoked`. Batches queue, they are not lost. Only an
  interactive `/login` drains them. **Check before trusting it as memory:**
  `select count(*) from observations` in `~/.claude-mem/claude-mem.db` — zero means blind.
- **File brain** — `00_Brain/HANDOFF.md` + `AGENT_BUS.md`. The only layer every agent shares,
  and the only one that survived the account switch. Trust it over claude-mem.
- At ~60% context: serialize to `HANDOFF.md` **before** `/compact` or `/clear`.

## ◆ 5 · ACCOUNT PORTABILITY *(switching accounts to dodge limits)*
`.claude.json` holds **both** `oauthAccount` (per-account) **and** `mcpServers`/`projects`
(machine-global) — one file, two lifetimes. It has corrupted before on this machine.

```
~\.claude\hooks\account-switch.ps1 backup    # before switching
~\.claude\hooks\account-switch.ps1 restore   # after logging into the new account
~\.claude\hooks\account-switch.ps1 status
```
Automatic via Scheduled Task **`Agent-Portability-Backup`** (logon + daily 3am).
Credentials are **never** backed up. Secrets live only in `~\.secrets_vault\`.

**Survives a switch:** sessions (`.claude\projects`), skills, hooks, claude-mem DB,
`.codex\sessions` + `memories`, the brain (git), MCP servers (via restore).
**Does not:** `.credentials.json`, `.codex\auth.json` — re-login by design.

## ◆ 6 · SECRETS
Never write a credential into the brain, a repo, or any note. Use
`C:\Users\joo\.secrets_vault\<service>.md` and reference it. `Brain-SecretsScrubber`
auto-redacts leaks every 15 min. **Always write BOM-free** — PowerShell 5.1's
`-Encoding utf8` prepends a BOM and breaks JSON parsers (it broke Obsidian).

## ◆ 7 · VELOCITY MONITOR
3 consecutive turns with zero file diffs, or repeated failing calls → **HALT**, report, ask.

## ◆ 8 · BOOT / EXIT
**Boot:** read `AGENT_BUS.md` → `HANDOFF.md` → `OMNI_KEYWORDS.md`, append CHECK-IN.
**Exit:** append CHECK-OUT with `DID: / EVIDENCE: / NOT DONE: / NEXT:` — `NOT DONE:` is
mandatory. Update `HANDOFF.md`. Never end silently.

## ◆ 9 · WHAT IS ACTUALLY AUTOMATIC *(scanned 2026-07-30 — do not overstate this)*

712 skills are **installed**. Almost none of them **fire on their own.** Be precise with
the user about the difference; claiming a skill is "auto" when it is a manual `/command`
is the same class of error as claiming a tool is installed when it is not.

**Genuinely automatic — runs with nobody asking:**

| Layer | What fires | Trigger |
|---|---|---|
| Session hooks (`settings.json`) | `bus-checkin.ps1` IN/OUT, `secrets-scrubber.ps1`, `ensure-fcc.ps1` | SessionStart / Stop / SessionEnd |
| Scheduled Tasks | `Brain-Sync`, `Brain-CloudSync`, `Brain-SecretsScrubber`, `ClaudeMem-Worker`, `Agent-Portability-Backup` | logon + interval |
| Inside `Brain-Sync` | `chatgpt-autowatch.ps1` (step 0), `pdf-autoconvert.ps1` (step 0b), graph rebuild, auto-commit | hourly |
| This skill | the TOKEN LEDGER footer | every response |

**Everything else is COMMANDABLE, not automatic** — it must be typed or invoked. That is
not a defect; 712 always-on skills would destroy the cache prefix. But never tell the user
a capability is running when it is only available.

**Promotion rule:** a skill earns a hook only when it is (a) cheap, (b) idempotent, and
(c) needed on *every* session. Everything else stays a command.

## ◆ 10 · PROPAGATION *(4 agent dirs, they drift)*

A global skill lives in **four** places and they silently diverge — on 2026-07-30 `.codex`
still held v3 of this file while `.claude` and `.gemini` held v4.

```
~\.claude\skills\          ~\.gemini\config\skills\
~\.codex\skills\           ~\ecc\skills\   (curated subset — do not blanket-copy)
```

**After editing any global skill, copy it to all four and diff the byte counts to prove it.**
Batch this to the end of a session — see §2c, editing a skill invalidates the cache prefix.

---
*Not installed, never claim otherwise:* `headroom` (npm placeholder, no proxy) ·
`graphify` (agent-generated on demand) · `tencent-memory-sync` (:8420 is a stub) ·
`evolver` (installed, but prompt generator only — not autonomous) · `install.py` (no-op).
