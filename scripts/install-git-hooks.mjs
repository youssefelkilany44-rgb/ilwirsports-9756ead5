#!/usr/bin/env node
/**
 * Install (or uninstall) the pre-push git hook that runs
 * `npm run e2e:seven-tabs:ci-check` and then scripts/gate-pre-push.sh
 * (blocks pushes that add NEW unit-test failures vs origin/main)
 * before every `git push`.
 *
 * Usage:
 *   node scripts/install-git-hooks.mjs            # install
 *   node scripts/install-git-hooks.mjs --uninstall
 *
 * Bypass at push time (no uninstall needed):
 *   SEVEN_TABS_SKIP_PREPUSH=1 git push            # skip the e2e ci-check
 *   ILWIR_SKIP_PREPUSH_GATE=1 git push            # skip the unit-test gate
 *   # or: git push --no-verify                    # skip both
 */
import { existsSync, mkdirSync, writeFileSync, rmSync, chmodSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const uninstall = process.argv.includes("--uninstall");

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}
function ok(msg) {
  console.log(`✓ ${msg}`);
}

// Detect git presence + repo
const git = spawnSync("git", ["rev-parse", "--git-dir"], { encoding: "utf8" });
if (git.status !== 0) {
  fail(
    "`git` is not available or this directory is not a git repo. Install git or run inside a clone, then retry.",
  );
}
const gitDir = git.stdout.trim();
const hooksDir = join(gitDir, "hooks");
const hookPath = join(hooksDir, "pre-push");

if (uninstall) {
  if (!existsSync(hookPath)) {
    ok(`No hook found at ${hookPath} — nothing to uninstall.`);
    process.exit(0);
  }
  rmSync(hookPath);
  ok(`Removed ${hookPath}`);
  process.exit(0);
}

// Detect npm (the hook shells out to `npm run prepush`)
const npm = spawnSync("npm", ["--version"], { encoding: "utf8" });
if (npm.status !== 0) {
  fail(
    "`npm` is not available on PATH. The pre-push hook calls `npm run prepush`, so install Node/npm and retry.",
  );
}

try {
  if (!existsSync(hooksDir)) mkdirSync(hooksDir, { recursive: true });
} catch (e) {
  fail(`Cannot create ${hooksDir}: ${e.message}`);
}

const script = `#!/bin/sh
# Auto-installed by scripts/install-git-hooks.mjs
# Bypass: SEVEN_TABS_SKIP_PREPUSH=1 and/or ILWIR_SKIP_PREPUSH_GATE=1 git push
#         (or: git push --no-verify)
if [ "\${SEVEN_TABS_SKIP_PREPUSH:-0}" = "1" ]; then
  echo "pre-push: SEVEN_TABS_SKIP_PREPUSH=1 → skipping ci-check."
else
  if ! command -v npm >/dev/null 2>&1; then
    echo "pre-push: npm not found on PATH — skipping ci-check." >&2
  else
    npm run --silent prepush || exit 1
  fi
fi
# Unit-test gate: block pushes that add NEW failures vs origin/main.
if command -v bash >/dev/null 2>&1 && [ -f scripts/gate-pre-push.sh ]; then
  bash scripts/gate-pre-push.sh || exit 1
fi
exit 0
`;

try {
  if (existsSync(hookPath)) {
    const existing = statSync(hookPath);
    if (existing.isFile()) console.log(`! Overwriting existing ${hookPath}`);
  }
  writeFileSync(hookPath, script);
  chmodSync(hookPath, 0o755);
} catch (e) {
  fail(`Failed to write ${hookPath}: ${e.message}`);
}

ok(`Installed ${hookPath}`);
console.log("  Bypass once: SEVEN_TABS_SKIP_PREPUSH=1 git push  (or: git push --no-verify)");
console.log("  Uninstall:   npm run uninstall:git-hooks");
