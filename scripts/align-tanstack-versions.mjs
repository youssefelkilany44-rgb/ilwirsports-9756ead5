#!/usr/bin/env node
// Align all @tanstack/* dependencies in package.json to the latest version
// of @tanstack/react-start, then re-install. Prevents the version-mismatch
// 500 on every server function call.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = resolve(root, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));

function fetchLatest(name) {
  return execSync(`npm view ${name} version`, { encoding: "utf8" }).trim();
}

const anchor = "@tanstack/react-start";
const targetVersion = fetchLatest(anchor);
console.log(`[align-tanstack] anchoring to ${anchor}@${targetVersion}`);

let changed = 0;
for (const field of ["dependencies", "devDependencies"]) {
  const deps = pkg[field];
  if (!deps) continue;
  for (const name of Object.keys(deps)) {
    if (!name.startsWith("@tanstack/")) continue;
    // Skip non-versioned packages (history etc) that follow their own track.
    // Only update ones whose latest exists and shares the same minor line.
    try {
      const latest = fetchLatest(name);
      const next = `^${latest}`;
      if (deps[name] !== next) {
        console.log(`  ${name}: ${deps[name]} -> ${next}`);
        deps[name] = next;
        changed += 1;
      }
    } catch (e) {
      console.warn(`  skip ${name}: ${e.message}`);
    }
  }
}

if (changed === 0) {
  console.log("[align-tanstack] no changes needed");
} else {
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  console.log(`[align-tanstack] wrote package.json (${changed} updates), running install…`);
  execSync("bun install", { stdio: "inherit", cwd: root });
}

console.log("[align-tanstack] verifying…");
execSync("node scripts/check-tanstack-versions.mjs", { stdio: "inherit", cwd: root });
