# ILWIR SPORTS — RELEASE SHA TRUTH (canonical)

> Owner-maintained by the release orchestrator. Last verified 2026-09-13.
> **Every SHA below was produced by a command run at write time.** Never trust a SHA
> copied from an older doc; re-run `git rev-parse` / `git ls-remote` and update this file.

## Vocabulary (use these exact names — do not write "remote exact match" loosely)

| Term | Meaning | How to obtain |
|---|---|---|
| `CODE_BASE_SHA` | The `origin/main` commit the candidate is built on | `git rev-parse origin/main` |
| `RELEASE_BRANCH_TIP_SHA` | Tip of `origin/codex/wave0-convergence-0912` on GitHub | `git ls-remote origin refs/heads/codex/wave0-convergence-0912` |
| `LOCAL_HEAD` | Local checkout HEAD of the release worktree | `git rev-parse HEAD` |
| `AGENT2_TIP_SHA` | Tip of Agent 2's live branch | `git ls-remote origin refs/heads/antigravity/ui-phase3-0913` |
| `AGENT2_MERGED_SHA` | Agent 2 convergence commit already merged into the candidate | `git log` |
| `MAIN_SHA` | Alias for `CODE_BASE_SHA` until a merge to main occurs | `git rev-parse origin/main` |
| `LIVE_BUILD_SHA` | The commit Lovable actually published | UNVERIFIED until Lovable reports it |

## Current verified values (2026-09-13)

| Field | SHA | Command used |
|---|---|---|
| `CODE_BASE_SHA` (`origin/main`) | `50e31e66b4fcb37bec3bd63d0422f27ac986f8de` | `git rev-parse origin/main` |
| `RELEASE_BRANCH_TIP_SHA` | `5a47121e3d8bdddd5dd82ce51740af86193ba3b7` | `git ls-remote origin refs/heads/codex/wave0-convergence-0912` |
| `LOCAL_HEAD` | `5a47121e3d8bdddd5dd82ce51740af86193ba3b7` | `git rev-parse HEAD` |
| `AGENT2_TIP_SHA` | `9cfa0939a313dd4b150eebd35e86ef7dbca9028f` | `git ls-remote origin refs/heads/antigravity/ui-phase3-0913` |
| `AGENT2_MERGED_SHA` | `ebb7cb5006a660674d2d700a2e0e3d2cdab9934a` | merge of `b68240948` + `fefc4d2b6` |
| `BE01_COMMIT` | `245b177b3` | local `feat/be01-club-honours-read`, NOT yet on the release branch |
| `LIVE_BUILD_SHA` | `UNVERIFIED` | Lovable has not reported a published build for this candidate |

`RELEASE_BRANCH_TIP_SHA == LOCAL_HEAD` → the release branch is fully pushed. Nothing is stranded locally.

## Corrections applied to prior docs (drift this file supersedes)

- `HANDOFF.md` said candidate tip `50cafd33a` → stale, actual tip is `5a47121e3`.
- `docs/ai/READY_FOR_OWNER_RELEASE_GATE.md` said candidate tip `ebb7cb500` → stale, actual is `5a47121e3`.
- `docs/ai/TASK_LEDGER_CURRENT.md` pinned `HEAD 4a9e8e23f` → stale, pre-packet ref.
- `docs/ai/RELEASE_POINTER.md` cited `FEATURE_TIP 080868398` / `MERGED_FRONTEND 05b55df7d` → older generation.
- `docs/ai/CONVERGENCE_STATE.md`, `RUNNING_OWNERSHIP.md`, `WORK_QUEUE.md` carried the same `080868398` /
  `d680b1757` family → older generation.

## Important falsifications from this orchestration pass

1. **`wrangler.jsonc` `main: src/server.ts` is NOT a defect.** `vite.config.ts` documents that
   `@cloudflare/vite-plugin` builds from the TanStack `server.entry`, and that
   "wrangler.jsonc main alone is insufficient". The `.output/nitro.json` confirms
   `preset: cloudflare-module`, `serverEntry: server/index.mjs`. The prior "P-WRANGLER fix" packet is void.
2. **Lovable does not deploy via `wrangler.jsonc`.** `.lovable/project.json` shows
   `template: tanstack_start_ts_2026-05-06`; Lovable owns the build. `wrangler.jsonc` is a
   self-deploy leftover. The Cloudflare Workers check is Lovable's own build.
3. **`origin/antigravity/ui-phase3-0913` EXISTS** at `9cfa0939a` (earlier brief claimed it did not).
4. **Agent 2 delta beyond the merged ancestor is one commit (`9cfa0939a`), test/mock only** — no merge needed.
