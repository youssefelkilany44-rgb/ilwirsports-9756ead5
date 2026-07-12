#!/usr/bin/env node
/**
 * Update .github/visual-tolerance.lock from E2E_VISUAL_TOLERANCE.
 *
 * Exit codes (stable contract — CI and humans rely on these):
 *    0  success, or no change needed (dry-run, or value already matches)
 *   10  E2E_VISUAL_TOLERANCE is unset or empty
 *   11  E2E_VISUAL_TOLERANCE is not a valid numeric ratio in (0, 1]
 *   12  --confirm missing while a change would be applied
 *   13  filesystem write failed
 *
 * Usage:
 *   E2E_VISUAL_TOLERANCE=0.03 node scripts/update-visual-tolerance-lock.mjs
 *   E2E_VISUAL_TOLERANCE=0.03 node scripts/update-visual-tolerance-lock.mjs --confirm
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const LOCK = ".github/visual-tolerance.lock";
const confirm = process.argv.includes("--confirm");
const raw = process.env.E2E_VISUAL_TOLERANCE;
const next = (raw ?? "").trim();

function fail(code, msg) {
  console.error(`✗ ${msg}  (exit ${code})`);
  process.exit(code);
}

// --- Validation -----------------------------------------------------------
if (!next) {
  fail(
    10,
    "E2E_VISUAL_TOLERANCE is not set. Export it to the value you want recorded, e.g. `E2E_VISUAL_TOLERANCE=0.03`.",
  );
}
// Accept "0", "0.02", ".02", "1" — reject "abc", "1.5", "-0.1", "0.02foo".
if (!/^(?:0(?:\.\d+)?|\.\d+|1(?:\.0+)?)$/.test(next)) {
  fail(
    11,
    `E2E_VISUAL_TOLERANCE=${JSON.stringify(raw)} is not a valid pixel-diff ratio. Must be a number in (0, 1], e.g. 0.02.`,
  );
}
const num = Number(next);
if (!(num > 0 && num <= 1)) {
  fail(11, `E2E_VISUAL_TOLERANCE=${num} is out of range. Must be > 0 and <= 1.`);
}

const current = existsSync(LOCK) ? readFileSync(LOCK, "utf8").trim() : "(missing)";

// --- No-op fast path ------------------------------------------------------
if (current === next) {
  console.log(`✓ ${LOCK} already at ${next} — nothing to do.`);
  process.exit(0);
}

// --- Dry-run requires --confirm to mutate ---------------------------------
if (!confirm) {
  console.log(
    [
      "",
      `Would update ${LOCK}:`,
      `  current : ${current}`,
      `  next    : ${next}`,
      "",
      "This is a dry-run. Re-run with --confirm to apply, AND commit",
      "the lock change together with any updated baseline snapshots in",
      "the same PR (otherwise the CI drift guard will fail the next run).",
      "",
    ].join("\n"),
  );
  // Exit 12 only when --confirm is required to apply a real change.
  fail(12, "Refusing to write without --confirm.");
}

try {
  writeFileSync(LOCK, `${next}\n`);
} catch (e) {
  fail(13, `Failed to write ${LOCK}: ${e instanceof Error ? e.message : String(e)}`);
}
console.log(`✓ Wrote ${LOCK}: ${current} -> ${next}`);
