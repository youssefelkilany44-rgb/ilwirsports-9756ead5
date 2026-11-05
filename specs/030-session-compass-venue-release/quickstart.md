# Quickstart — Spec 030

## Worktree and runner

```bash
cd D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-030-release
# node_modules is a junction to w-028-repair-integrate/node_modules
# vitest.unit.tmp.config.ts is local-only (info/exclude)

NODE_OPTIONS=--max-old-space-size=6144 \
  node ./node_modules/vitest/vitest.mjs run \
  --workspace vitest.unit.tmp.config.ts src/test/<focused-file>.test.ts
```

Never use `npx vitest` (a sibling binary can resolve). Never run
`npm run build`, `vite build`, `tsc -b` or `guard --build` locally.

## Typecheck / gate

```bash
NODE_OPTIONS=--max-old-space-size=8192 \
  node ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.json

NODE_OPTIONS=--max-old-space-size=8192 \
  node scripts/pre-push-main-guard.cjs        # require literal PRE-PUSH GUARD: OK

node scripts/verify-session-core-contract.cjs # 39 assertions
node scripts/build-task-ledger.mjs --check   # R0 audit
```

## Release A (already done)

`0188d3dfe` — `PRE-PUSH GUARD: OK`, pushed `96e271861..0188d3dfe` ff,
GitHub main = Lovable `latest_commit_sha` = `0188d3dfe`, Publish
`deployment_id d8abc103-e137-4580-b230-08614b08652c`.

## Phase B loop (per task)

1. Claim the lane in `docs/agentic/bus/lanes/<lane>.md` (heartbeat + `claimed_by`).
2. Load the skill named in the task, then read only the owned files + callers.
3. Write the ONE named focused test; run it RED.
4. Implement exactly the task surface; run it GREEN.
5. Green → commit `<type>(030-<lane>): T### <what>` with explicit paths → tick
   `tasks.md` → update lane file + `STATE.md` → one `JOURNAL.md` line.
6. Red twice → mark BLOCKED with the exact error and move on.

## Shared-route hand-over

`src/routes/sessions.$sessionId.tsx` has ONE writer. Order:
POSITION → VENUE-MAP → COMPASS → PERF → FEED. Submit exact `file:line` hunks in
`docs/agentic/bus/REQUESTS.md`; coordinator applies and commits once.
`src/routes/sessions.new.tsx` is owned solely by CREATE-MAP.

## Phase D live smoke

- Chrome DevTools, 375x812x3 + mobile/touch, geolocation
  `3.1955172775329577,101.74019878859734`.
- QA identities are referenced by email only; never write a password into any
  file or report; never type card numbers.
- `https://ilwirsports.app/version.json` returns `build: "unknown"` by design —
  it is NOT SHA proof. Use `git ls-remote origin refs/heads/main`, Lovable
  `latest_commit_sha` and `deployment_id`.

## Stop conditions

`origin/main` moved → stop and re-base. Guard/tsc OOM → report, never bypass.
Cherry-pick conflict outside an owned path → stop and investigate. Any migration
preflight shows an existing object or non-zero `idle in transaction` → do not
apply. Deploy SHA cannot be verified → stop before claiming deployed proof.
