// Installs the self-update git hook: after every commit, incremental graph rebuild.
// Usage: node tools/ilwir-graph/install-hook.mjs
import { writeFileSync, chmodSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(new URL(".", import.meta.url))));
const HOOK = join(ROOT, ".git", "hooks", "post-commit");
const BODY = `#!/bin/sh
# ilwir-graph self-update: incremental rebuild after every commit (agentic workflow).
# Silent, best-effort, never blocks the commit.
node "tools/ilwir-graph/build.mjs" >> ".git/ilwir-graph-hook.log" 2>&1 &
`;

if (!existsSync(join(ROOT, ".git"))) {
  console.log("no .git dir; hook not installed");
  process.exit(1);
}
writeFileSync(HOOK, BODY.replace(/\n/g, "\n"));
try { chmodSync(HOOK, 0o755); } catch {}
console.log("installed " + HOOK);
