#!/usr/bin/env node
/**
 * CI check: verify @tanstack/* package versions are consistent across:
 *   1. package.json direct deps (must be exact pins — no ^ or ~)
 *   2. installed node_modules (hoisted version must equal the pin)
 *   3. lockfile (every resolved @tanstack/* must match the pin for that package)
 *
 * Root cause we are guarding against:
 *   "Cannot read properties of undefined (reading 'method')" 500 on every
 *   server function call when @tanstack/* runtime packages drift across
 *   minor versions (the Seroval payload format changed between minors).
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));

const failures = [];

// ---- 1. direct deps must be EXACT pins ----
const directPins = {};
for (const field of ["dependencies", "devDependencies"]) {
  for (const [name, spec] of Object.entries(pkg[field] ?? {})) {
    if (!name.startsWith("@tanstack/")) continue;
    if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(String(spec))) {
      failures.push(
        `package.json: ${name} must be an exact pin (got "${spec}"). Drop the ^ or ~.`,
      );
    }
    directPins[name] = String(spec).replace(/^[\^~]/, "");
  }
}

// ---- 2. installed node_modules must match the pin ----
function readInstalled(name) {
  const p = resolve(root, "node_modules", name, "package.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8")).version;
  } catch {
    return null;
  }
}
for (const [name, pin] of Object.entries(directPins)) {
  const installed = readInstalled(name);
  if (installed && installed !== pin) {
    failures.push(`node_modules: ${name} installed ${installed} ≠ pin ${pin}`);
  }
}

// ---- 3. lockfile must agree (transitive @tanstack/* scan) ----
const lockPath = resolve(root, "bun.lock");
if (existsSync(lockPath)) {
  const lock = readFileSync(lockPath, "utf8");
  // bun.lock entries look like:  "@tanstack/router-core@1.171.13": { ... }
  const re = /"(@tanstack\/[^"@]+)@(\d+\.\d+\.\d+[\w.+-]*)"/g;
  const lockVersions = new Map(); // name -> Set<version>
  let m;
  while ((m = re.exec(lock))) {
    const [, name, ver] = m;
    if (!lockVersions.has(name)) lockVersions.set(name, new Set());
    lockVersions.get(name).add(ver);
  }
  for (const [name, pin] of Object.entries(directPins)) {
    const found = lockVersions.get(name);
    if (!found) continue;
    if (found.size > 1 || !found.has(pin)) {
      failures.push(
        `bun.lock: ${name} resolves to ${[...found].join(", ")} but pin is ${pin}`,
      );
    }
  }
} else {
  console.warn("[check-tanstack-versions] bun.lock not found — skipping lockfile scan");
}

// ---- report ----
console.log("[check-tanstack-versions] pinned direct deps:");
for (const [n, v] of Object.entries(directPins)) console.log(`  ${n}@${v}`);

if (failures.length) {
  console.error("\n[check-tanstack-versions] FAIL:");
  for (const f of failures) console.error("  - " + f);
  console.error(
    "\nFix:  node scripts/align-tanstack-versions.mjs\n" +
      "Or:   bun install --frozen-lockfile",
  );
  process.exit(1);
}
console.log("\n[check-tanstack-versions] OK");
