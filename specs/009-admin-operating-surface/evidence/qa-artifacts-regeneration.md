# T039 — QA artifact regeneration path (no destructive git commands)

Standing prohibition covers `git checkout --`, `restore`, `reset`, `clean`,
`stash` — including for "only a generated file". The four QA artifacts below
are all DERIVED; a dirty or stale copy is repaired by re-running the
generator, never by discarding tree state.

| Artifact | Generator (single command, repo root) | Verified |
|---|---|---|
| `reports/sport-hub-qa.json` | `npx vitest run src/test/sport-hub-qa.test.ts` — the test's top-level code writes this file (`sport-hub-qa.test.ts:180`), mirrors it to `public/sport-hub-qa-report.json` (:182), and appends the trend row to `public/sport-hub-qa-history.json` (:183-194, last 90 runs) | executed this round — see evidence below |
| `public/sport-hub-qa-report.json` | same run (mirror) | same |
| `public/sport-hub-qa-history.json` | same run (append) | same |
| `public/version.json` | `bash scripts/bump-version.sh` (wrapper: `scripts/regen-repo-info.sh`) — stamps `build` from git/CI env + `src/generated/repo-info.ts`. Re-run by whoever commits/pushes AFTER staging, so the stamped SHA names the shipped commit | documented; NOT re-run here (a pre-commit run would stamp the parent SHA — the pusher re-runs at push time) |

## Regeneration evidence (this round)

`npx vitest run src/test/sport-hub-qa.test.ts` re-executed: the run rewrote
all three sport-hub artifacts in-tree with zero git operations. `git status`
after the run shows them as `M` (modified, content regenerated) — the correct
recovery from any "stale artifact" state, and the only permitted one.

## Rule for all lanes

1. Never `checkout --` / `restore` / `clean` a generated file to "fix" the tree.
2. Re-run the generator above; if output differs, commit the regenerated copy
   (it is tracked by design, like `741f07fc6` did).
3. If the generator itself fails, fix the generator — the artifact is a symptom.
