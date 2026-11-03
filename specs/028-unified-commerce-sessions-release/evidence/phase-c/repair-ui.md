# Spec 028 Phase C UI repair checkpoint

- **DID:** Checkout resolves rails from the persisted order quote, records the WhatsApp claim before opening chat, and keeps an awaiting-review panel with a fallback link and copyable message. An uncertain claim error blocks the other payment actions until the order is checked or WhatsApp is retried.
- **DID:** PDP chips and the custom-size WhatsApp control use product-specific resolved rails. Contact details come from the existing public store-contact endpoint. The realtime hook invalidates the resolved checkout and product queries; the queries poll every 15 seconds while the channel is down and refetch on reconnect/focus.
- **DID:** Admin/super-admin users on a paid order can request a fulfilment preview and confirm only when the server returns eligibility and a token. A changed reason requires a fresh preview.
- **EVIDENCE:** `git diff --check` produced no output. TypeScript `transpileModule` syntax-only parsing of the five changed source files returned `SYNTAX_DIAGNOSTICS=0`. The frontend uses the globally registered server-function authentication middleware. These observations are source/syntax evidence only.
- **FAILED:** Initial syntax-parser command failed due to PowerShell native argument quoting; rerun through stdin succeeded. Spec prerequisite script selected 027 on this branch; this work targets 028 explicitly.
- **BLOCKED:** Backend recovery export and its server implementation are in a separate worktree and must be integrated before semantic typechecking or runtime verification. The test worker owns the coordinated test slot.
- **NOT DONE:** No tests, semantic typecheck, browser/device checks, live database checks, provider checks, build, migration, push, publish, or deployed proof. No requirement checkboxes changed. The coordinator owns the shared tracker and handoff.
- **NEXT:** Integrate backend and this UI slice, inspect the combined diff, run focused regressions and semantic checks, then complete the remaining Phase C proofs.
- **TIER PERK IDEA:** Recovery and safety remain equal for all tiers. An optional admin convenience could surface recovery history; no tier gate implemented.

| Skill | Invoked how | What it changed |
|---|---|---|
| `spec-implement` | Read `C:/Users/joo/.codex/skills/spec-implement/SKILL.md` | Checked hooks and the 028 checklist; used explicit 028 context after prerequisite selection mismatch. |
| `engineering-frontend-developer` | Read `C:/Users/joo/.codex/skills/engineering-frontend-developer/SKILL.md` | Added accessible pending, error, retry and keyboard-operable states. |
| `fable-5.1-intelligence-superpowers` | Read `C:/Users/joo/.codex/skills/fable-5.1-intelligence-superpowers/SKILL.md` | Kept evidence classes separate and checked source contracts before edits. |

Self-score: 6/10. Integration, behaviour, and production proof remain open.
