#!/usr/bin/env node
// Verifies @tanstack/react-start and @tanstack/react-router peer versions
// are compatible before build. Exits 1 on mismatch.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync("package.json", "utf8"));

const startVer = pkg.dependencies["@tanstack/react-start"];
const routerVer = pkg.dependencies["@tanstack/react-router"];

let startPkg;
try {
  startPkg = require("@tanstack/react-start/package.json");
} catch {
  console.error("✗ @tanstack/react-start not installed");
  process.exit(1);
}

const peerRange =
  startPkg.peerDependencies?.["@tanstack/react-router"] ??
  startPkg.dependencies?.["@tanstack/react-router"];

const installedRouter = require("@tanstack/react-router/package.json").version;

console.log(`react-start:  ${startPkg.version}`);
console.log(`react-router: ${installedRouter} (declared ${routerVer})`);
console.log(`react-start peer requires react-router: ${peerRange ?? "(none)"}`);

if (peerRange) {
  // Lightweight semver-minor comparison (avoids new dep).
  const peerMinor = peerRange
    .replace(/^[^\d]*/, "")
    .split(".")
    .slice(0, 2)
    .join(".");
  const haveMinor = installedRouter.split(".").slice(0, 2).join(".");
  if (peerMinor !== haveMinor) {
    console.error(
      `\n✗ Version mismatch: react-start ${startPkg.version} expects react-router ${peerRange}, found ${installedRouter}`,
    );
    console.error(`  Run: bun add @tanstack/react-router@${peerRange.replace(/^[^\d]*/, "")}`);
    process.exit(1);
  }
}

console.log("\n✓ TanStack versions aligned");
