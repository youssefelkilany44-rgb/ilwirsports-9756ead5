#!/usr/bin/env node
/**
 * Update .github/visual-tolerance.lock from the env that CI uses
 * (E2E_VISUAL_TOLERANCE, mirrored from the workflow's `visual_tolerance`
 * input). Refuses to write unless `--confirm` is passed so the change
 * is never accidental — the lock file is what the drift guard step in
 * .github/workflows/auth-boot-e2e.yml compares against.
 *
 * Usage:
 *   E2E_VISUAL_TOLERANCE=0.03 node scripts/update-visual-tolerance-lock.mjs            # dry-run
 *   E2E_VISUAL_TOLERANCE=0.03 node scripts/update-visual-tolerance-lock.mjs --confirm  # write
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const LOCK = ".github/visual-tolerance.lock";
const confirm = process.argv.includes("--confirm");
const next = (process.env.E2E_VISUAL_TOLERANCE ?? "").trim();

if (!next) {
  console.error("✗ E2E_VISUAL_TOLERANCE is not set — nothing to write.");
  process.exit(2);
}
if (!/^0?\.\d+$|^\d+(\.\d+)?$/.test(next)) {
  console.error(`✗ E2E_VISUAL_TOLERANCE=${next} is not a valid numeric tolerance.`);
  process.exit(2);
}

const current = existsSync(LOCK) ? readFileSync(LOCK, "utf8").trim() : "(missing)";
if (current === next) {
  console.log(`✓ ${LOCK} already at ${next} — nothing to do.`);
  process.exit(0);
}

if (!confirm) {
  console.log(
    [
      "",
      `Would update ${LOCK}:`,
      `  current : ${current}`,
      `  next    : ${next}`,
      "",
      "Re-run with --confirm AND commit the lock change together with any",
      "updated baseline snapshots in the same PR — otherwise the CI drift",
      "guard will fail the next run.",
      "",
    ].join("\n"),
  );
  process.exit(0);
}

writeFileSync(LOCK, `${next}\n`);
console.log(`✓ Wrote ${LOCK}: ${current} -> ${next}`);
