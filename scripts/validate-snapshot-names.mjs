#!/usr/bin/env node
/**
 * Validate that authBoot slow-network snapshot filenames follow the
 * convention required by the per-engine visual regression checks:
 *
 *   e2e/<spec>-snapshots/<slug>-<engine>(-linux|-darwin|-win32)?.png
 *
 * Where:
 *   <slug>   contains the substring "slow-network" (case-insensitive)
 *   <engine> ∈ { chromium, firefox, webkit }
 *
 * Anything else under e2e/**\/*-snapshots/ that mentions "slow" or
 * "auth-boot" is reported as a violation so engine drift can't sneak in.
 *
 * Exit codes: 0 OK, 1 violations found, 2 nothing scanned.
 */
import { spawnSync } from "node:child_process";

const ROOT = process.env.E2E_SNAPSHOT_ROOT ?? "e2e";
const find = spawnSync(
  "bash",
  ["-c", `find ${ROOT} -type f -path '*-snapshots/*.png' 2>/dev/null | sort`],
  { encoding: "utf8" },
);
const files = (find.stdout ?? "")
  .split("\n")
  .map((s) => s.trim())
  .filter(Boolean);

if (!files.length) {
  console.error("✗ no snapshot files found under e2e/**/-snapshots/ — nothing to validate.");
  process.exit(2);
}

const ENGINES = ["chromium", "firefox", "webkit"];
const PATTERN = new RegExp(
  `^(?<slug>[a-z0-9-]*slow-network[a-z0-9-]*)-(?<engine>${ENGINES.join("|")})(?:-(?:linux|darwin|win32))?\\.png$`,
  "i",
);

const violations = [];
const seen = { chromium: 0, firefox: 0, webkit: 0 };

for (const f of files) {
  const name = f.split("/").pop();
  const isAuthBoot = /auth-boot/i.test(f);
  const mentionsSlow = /slow/i.test(name);
  if (!isAuthBoot && !mentionsSlow) continue;

  const m = name.match(PATTERN);
  if (!m) {
    violations.push(`${f} — does not match <slug-with-slow-network>-<engine>.png`);
    continue;
  }
  seen[m.groups.engine.toLowerCase()]++;
}

for (const e of ENGINES) {
  if (seen[e] === 0) violations.push(`missing baseline(s) for engine: ${e}`);
}

if (violations.length) {
  console.error(`✗ snapshot name validation failed (${violations.length}):`);
  for (const v of violations) console.error(`   - ${v}`);
  process.exit(1);
}

console.log(
  `✓ snapshot names OK  (chromium=${seen.chromium}, firefox=${seen.firefox}, webkit=${seen.webkit})`,
);
