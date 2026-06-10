#!/usr/bin/env node
// CI check: fail if installed @tanstack/* packages have mismatched minor versions.
// Root cause of "Cannot read properties of undefined (reading 'method')" 500s
// on every server function (Seroval payload format changes between minors).
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Packages whose runtime payload format must agree.
const CRITICAL = [
  "@tanstack/router-core",
  "@tanstack/start-server-core",
  "@tanstack/start-client-core",
  "@tanstack/react-router",
  "@tanstack/react-start",
  "@tanstack/router-plugin",
];

function readPkg(name) {
  const p = resolve(root, "node_modules", name, "package.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function minor(v) {
  const m = String(v || "").match(/^(\d+)\.(\d+)\./);
  return m ? `${m[1]}.${m[2]}` : null;
}

const found = {};
for (const name of CRITICAL) {
  const pkg = readPkg(name);
  if (pkg?.version) found[name] = pkg.version;
}

const installed = Object.entries(found);
if (installed.length === 0) {
  console.warn("[check-tanstack-versions] no @tanstack/* packages found in node_modules — skipping");
  process.exit(0);
}

const minors = new Set(installed.map(([, v]) => minor(v)).filter(Boolean));

console.log("[check-tanstack-versions] installed:");
for (const [name, v] of installed) console.log(`  ${name}@${v}`);

if (minors.size > 1) {
  console.error(
    `\n[check-tanstack-versions] FAIL: @tanstack/* packages have mismatched minor versions (${[...minors].join(", ")}).\n` +
      `Run:  node scripts/align-tanstack-versions.mjs\n` +
      `Or:   bun add @tanstack/react-router@latest @tanstack/react-start@latest @tanstack/router-plugin@latest`,
  );
  process.exit(1);
}

console.log(`[check-tanstack-versions] OK — all on minor ${[...minors][0]}`);
