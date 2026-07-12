#!/usr/bin/env node
/**
 * Aligns all @tanstack/* direct deps in package.json to exact pins.
 *
 * Modes:
 *   (default)  Pin to `npm view <pkg> version` (latest). Re-installs only if
 *              package.json changed; otherwise runs a frozen-lockfile install
 *              to make sure node_modules matches.
 *   --ci       Do not contact npm. Verify the existing pins match the
 *              installed node_modules and lockfile. Runs
 *              `bun install --frozen-lockfile` only if node_modules drift is
 *              detected. Always exits via check-tanstack-versions.mjs.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = resolve(root, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const ci = process.argv.includes("--ci");

function fetchLatest(name) {
  return execSync(`npm view ${name} version`, { encoding: "utf8" }).trim();
}
function readInstalled(name) {
  const p = resolve(root, "node_modules", name, "package.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8")).version;
  } catch {
    return null;
  }
}

const tanstackNames = [];
for (const field of ["dependencies", "devDependencies"]) {
  for (const name of Object.keys(pkg[field] ?? {})) {
    if (name.startsWith("@tanstack/")) tanstackNames.push([field, name]);
  }
}

let pkgChanged = 0;
let nmDrift = 0;

if (ci) {
  console.log("[align-tanstack] --ci mode: verifying pins vs node_modules");
  for (const [, name] of tanstackNames) {
    const pin = String(pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]).replace(
      /^[\^~]/,
      "",
    );
    const installed = readInstalled(name);
    if (installed && installed !== pin) {
      console.warn(`  drift: ${name} pinned ${pin}, installed ${installed}`);
      nmDrift += 1;
    }
  }
  if (nmDrift > 0) {
    console.log(`[align-tanstack] ${nmDrift} drift(s) — running bun install --frozen-lockfile`);
    execSync("bun install --frozen-lockfile", { stdio: "inherit", cwd: root });
  } else {
    console.log("[align-tanstack] no drift — skipping install");
  }
} else {
  for (const [field, name] of tanstackNames) {
    try {
      const latest = fetchLatest(name);
      if (pkg[field][name] !== latest) {
        console.log(`  ${name}: ${pkg[field][name]} -> ${latest}`);
        pkg[field][name] = latest;
        pkgChanged += 1;
      }
    } catch (e) {
      console.warn(`  skip ${name}: ${e.message}`);
    }
  }
  if (pkgChanged > 0) {
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
    console.log(`[align-tanstack] wrote package.json (${pkgChanged} updates), installing…`);
    execSync("bun install", { stdio: "inherit", cwd: root });
  } else {
    console.log("[align-tanstack] package.json already aligned");
    // ensure node_modules matches without re-resolving
    try {
      execSync("bun install --frozen-lockfile", { stdio: "inherit", cwd: root });
    } catch {}
  }
}

console.log("[align-tanstack] verifying…");
execSync("node scripts/check-tanstack-versions.mjs", { stdio: "inherit", cwd: root });
