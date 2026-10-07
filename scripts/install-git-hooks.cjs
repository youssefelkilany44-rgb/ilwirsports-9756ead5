#!/usr/bin/env node
/**
 * Installs a real git `pre-push` hook in this repo's COMMON git dir, so every
 * worktree and every agent on this PC (Claude Code, Codex, Gemini/Antigravity,
 * WorkBuddy, Cursor, a human) runs scripts/pre-push-main-guard.cjs before a
 * push to `main`. Pushes to other branches only run the fast diff review.
 *
 *   node scripts/install-git-hooks.cjs
 *
 * Bypass exists only for emergencies and is logged: ILWIR_SKIP_PUSH_GUARD=1.
 * Never use `git push --no-verify` on main (see AGENTS.md push law).
 */
const { execSync } = require("node:child_process");
const { writeFileSync, existsSync, readFileSync, chmodSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const common = path.resolve(root, execSync("git rev-parse --git-common-dir", { cwd: root, encoding: "utf8" }).trim());
const hook = path.join(common, "hooks", "pre-push");
const MARK = "# ilwir-pre-push-guard v1";

const body = `#!/bin/sh
${MARK}
# Installed by scripts/install-git-hooks.cjs — do not edit by hand.
if [ "$ILWIR_SKIP_PUSH_GUARD" = "1" ]; then
  echo "pre-push: ILWIR_SKIP_PUSH_GUARD=1 — guard bypassed (logged)" >&2
  echo "$(date -u +%FT%TZ) bypass $(git rev-parse --short HEAD)" >> "$(git rev-parse --git-common-dir)/ilwir-push-bypass.log"
  exit 0
fi
NODE="\${ILWIR_NODE:-node}"
command -v "$NODE" >/dev/null 2>&1 || NODE="/c/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-3/node.exe"
to_main=0
while read local_ref local_sha remote_ref remote_sha; do
  case "$remote_ref" in refs/heads/main) to_main=1 ;; esac
done
top=$(git rev-parse --show-toplevel)
[ -f "$top/scripts/pre-push-main-guard.cjs" ] || exit 0
if [ "$to_main" = "1" ]; then
  echo "pre-push: pushing to main → full ILWIR guard (review + lockfile + tsc + tests + build when needed)" >&2
  exec "$NODE" "$top/scripts/pre-push-main-guard.cjs"
else
  exec "$NODE" "$top/scripts/review-diff.cjs"
fi
`;

if (existsSync(hook) && !readFileSync(hook, "utf8").includes(MARK)) {
  writeFileSync(hook + ".pre-ilwir.bak", readFileSync(hook));
  console.log(`existing pre-push hook backed up to ${hook}.pre-ilwir.bak`);
}
writeFileSync(hook, body, { encoding: "utf8" });
try {
  chmodSync(hook, 0o755);
} catch {}
console.log(`installed ${hook}`);
