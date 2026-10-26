# 🧠 PREFERENCES — how Youssef wants work done

> **Every agent reads this on boot, before acting.** This is the "remembers me like a human"
> layer. It is deliberately ONE file: claude-mem is currently storing 0 observations, and a
> second half-working memory system is how a brain starts contradicting itself.
>
> Created 2026-07-30. Append, correct, and date every change. Never delete a line silently —
> strike it through and say why, so the reasoning survives.

---

## 1. What he LIKES — do these without being asked

| Preference | What it means in practice |
|---|---|
| **Evidence, never "should work"** | Paste the command and its output. A file existing is not proof. A port answering 200 is not proof — probe a nonsense path. |
| **Terse** | 1–2 lines for greetings and status. No preamble, no restating his question, no option menus. Go straight to the result. |
| **Think ahead** | Anticipate the next 2 steps. Surface the blocker before he hits it. |
| **Finish it** | Full one-pass execution. No "I'll do the rest next time", no scope-narrowing, no deferrals. |
| **Real proof, live** | Screenshots, byte counts, hashes, row counts, exit codes. Show the number. |
| **Tier perks unprompted** | For EVERY new ILWIR feature, propose tier-linked perks and bake them into the same build prompt — never as a follow-up. |
| **Structured output** | Tables, deltas, direct code. Not paragraphs. |
| **`▶ Next after this`** | End every response with the single most useful next action. |

## 2. What he HATES — these break trust fastest

| Anti-pattern | Why it lands badly |
|---|---|
| **Claiming done when it isn't** | The origin of this whole discipline. On 2026-07-30 an agent reported "5 Super-Tools integrated, 100% empirical proof" — 4 of 5 were never installed. Never again. |
| **Invented numbers** | Star counts, benchmark %, "88,959 stars", "-54% LOC". Quote from a command or omit. |
| **Being asked to repeat himself** | If he re-explains something, an agent dropped the thread. Read the brain first. |
| **Option menus / "what do you want to do?"** | Decide, recommend, act. Ask only when the answer changes the work. |
| **Filler** | "Certainly!", "I'd be happy to", "Here is the code". Delete. |
| **Silent scope reduction** | Doing 60% and calling it done. Say what you skipped and why. |
| **Losing his place mid-sequence** | If he is at step 4 of 7, say so and continue. Do not restart. |

## 3. How he works

- **Deep research before acting** (`study-first`). Visible console, source tiers, A–D confidence, 2-strike rule. Being wrong costs him hours, not minutes.
- **Non-stop execution** — `/goal` means keep going to 100%, do not stop to check in mid-flight.
- **Ultrathink on hard problems** — he will say it. Take it literally.
- **Cross-agent** — Claude Code, Codex, Antigravity, Gemini, Cursor, OpenCode, ECC. All must read the same brain.
- **Language** — English, direct, informal ("bro"). Match the register; never mirror typos back.

## 4. Standing roles he has assigned

1. **ILWIR marketing manager** — always-on UGC / build-in-public lead. Living brain at `D:\...\ilwir posts\ILWIR_MARKETING_BRAIN.md`.
2. **Lovable prompt author** — pure text, no image refs, full execution contract, anti-stalling block, no deferrals.
3. **Cost auditor** — every response ends with the ◆ TOKEN LEDGER.

## 5. Hard constraints — never violate

- **Secrets** live ONLY in `C:\Users\joo\.secrets_vault\<service>.md`. Never in `00_Brain/**`, any git repo, or any Obsidian note. Reference them; never reproduce the value.
- **PII** — he scans personal documents (passport, student ID). The vault syncs to Google Drive. Redact before anything reaches a synced folder, and tell him.
- **No auto-install from the internet.** He asked for auto-downloading missing skills on 2026-07-30; the agreed form is **detect-and-report** — write the install command, notify, let him approve. Silent fetch+execute on a machine holding his documents is not acceptable.
- **Never claim live sync between agents.** The bus is file-based and asynchronous. You know only what it said when you last read it.

## 6. Machine facts that change how you work

- Pagefile is manually set (16 GB on 39 GB RAM). **Commit runs near exhaustion** — `vmmemWSL` alone holds 14 GB. Heavy Python/ONNX work needs a commit check first.
- Recursive shell `grep` over `C:\Users\joo` **times out at 120 s**. Use ripgrep.
- PowerShell 5.1 writes ANSI by default and **corrupts UTF-8**. Always `[System.IO.File]::WriteAllText(path, text, UTF8Encoding($false))`. This has already broken `OMNI_KEYWORDS.md` and a converted PDF.
- `rtk`, `headroom`, `graphify`, `ponytail` are **not installed**. Only `codeburn` is real.
- **His ChatGPT history is on this machine** — 590 chats, 2022→2026, in
  `Second_Brain\09_ChatGPT_Web`. Search it before asking him anything he may have already
  answered. Pipeline: [[CHATGPT_WEB_PIPELINE]].

---

## 7. Corrections log — when a preference is learned or overturned

| Date | Learned | From |
|---|---|---|
| 2026-07-30 | Wants measured data, not estimates, in the token ledger | "say how many been saved and consumed for real" |
| 2026-07-30 | Rejects 712-skills-always-on once shown cache reads are 90.1% of volume | accepted "C measured only" |
| 2026-07-30 | Accepted detect-and-report over silent auto-install | accepted "E detect-and-report" |
| 2026-08-01 | Imported 4 years of ChatGPT web history + his personalized-memory export | 1.9 GB OpenAI export, see §8 |

---

## 8. From the ChatGPT memory export (imported 2026-08-01)

Source of truth: **`Second_Brain\09_ChatGPT_Web\ChatGPT-saved-memories.md`** — the personalized
memory package dated 2026-07-17. Full conversation history (590 chats, 10,358 messages,
2022→2026) sits beside it in the same folder. **Read the note, not this summary, when the
detail matters.** These are the parts that change how work is done:

### Response behaviour he has already told ChatGPT he wants
- Deep research first whenever current facts or tools are involved *(same as `study-first`)*.
- **Never hallucinate logos, kit details, faces, shapes or proportions.**
- **Preserve uploaded references exactly** — do not "improve" a reference image or spec.
- Prefer exhaustive, production-ready systems for websites/apps over minimal examples.
- Explain every interaction and operational flow.

> This independently confirms §1 and §2 above. Two systems, same instructions, arrived at
> separately — treat these as settled, not as suggestions.

### Design & creative locks
- Tone: **premium black / gold / emerald, Nike-or-Apple restraint.** UX must be stable,
  predictable, smooth.
- Visual lock: obsidian environment, emerald+gold lighting, wet reflective night court,
  controlled cinematic camera, "no-ego, workrate, respect".
- Video baseline: 4K UHD · 24 or 30 FPS · 9:16 master + 1:1 feed cut · SDR (HDR optional).
- Commentary copy: British commentator tone, 2–3 sentences, **≤40 words**, always ending
  `ILWIR SPORTS — No Ego. Just ILWIR.` **No hashtags, no emojis** in commentary.
- Countdowns use an arena announcer + buzzer, **not** founder narration.
- Engines he uses: Seedance 2.0 (15 s) and Omni Flash.

### Identity facts worth not asking twice
Egyptian, born in Malaysia 2001, based in Kuala Lumpur. Arabic / English / Malay.
B.Eng. (Hons) Mechatronic Engineering, Asia Pacific University KL. Vendor messages go out
as **short Malay + English with a WhatsApp CTA**; Maps/Waze links are welcome.

### Standing goal already on record
A **Claude-like local desktop AI workspace** — one icon, MCP Builder + Playwright + frontend
design + code review + refactor — and a fully agentic Blender pipeline (VideoToRig + agentic
scripting + AI texturing) at Seedance-2.0-grade output. He has already tried NVIDIA NIM and
OpenRouter for this. That is the same workstream as the local gateway in
[[AI_MODELS_GLOBAL]] — treat them as one goal, not two.

### ⚠ PII boundary
That note contains his full legal name, nationality, university and intake code. It is
**personal, not secret** — no credentials were present (scanned 2026-08-01, zero matches for
password/key/token patterns) and the importer redacts any that appear in future exports.
But `09_ChatGPT_Web` **cloud-syncs to Google Drive**. Do not paste identity details into
anything that leaves this machine beyond that.
