# Tooling

Use the repository's existing scripts and specs. Before editing, verify the worktree, branch,
remote, and `HANDOFF.md`; preserve unrelated dirty files.

Useful local gates:

```text
node --max-old-space-size=8192 node_modules/typescript/lib/tsc.js --noEmit -p tsconfig.json
npm.cmd exec -- vite build
node scripts/verify-owner-apply-sql.mjs
node scripts/verify-commerce-migrations.mjs --release-precheck
```

TestSprite requires a reachable deployed URL and valid credentials; a local server is not enough.
Do not spend credits or run provider calls without explicit authorization. Never apply production
SQL automatically. Codex Orchestration and `codex-delegate` are coordination workflows, not proof
that a worker's report is correct; inspect the diff and rerun the gate yourself.
