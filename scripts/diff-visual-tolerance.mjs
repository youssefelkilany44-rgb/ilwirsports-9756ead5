#!/usr/bin/env node
/**
 * Local mirror of the CI "Guard visual tolerance drift" step.
 * Reads `.github/visual-tolerance.lock` and the current value
 * from $E2E_VISUAL_TOLERANCE (or --value=…), prints the same
 * field-level diff table CI prints to $GITHUB_STEP_SUMMARY, and
 * exits non-zero on mismatch.
 *
 *   node scripts/diff-visual-tolerance.mjs
 *   E2E_VISUAL_TOLERANCE=0.03 node scripts/diff-visual-tolerance.mjs
 *   node scripts/diff-visual-tolerance.mjs --value=0.03 --summary=/tmp/sum.md
 */
import { readFileSync, existsSync, appendFileSync } from "node:fs";

const LOCK = ".github/visual-tolerance.lock";
const argVal = process.argv.find((a) => a.startsWith("--value="))?.split("=")[1];
const argSum = process.argv.find((a) => a.startsWith("--summary="))?.split("=")[1];
const computed = (argVal ?? process.env.E2E_VISUAL_TOLERANCE ?? "").trim();
const summaryPath = argSum ?? process.env.GITHUB_STEP_SUMMARY;

if (!computed) {
  console.error("✗ provide --value=… or export E2E_VISUAL_TOLERANCE");
  process.exit(10);
}
if (!existsSync(LOCK)) {
  console.error(`✗ ${LOCK} not found`);
  process.exit(11);
}

const recorded = readFileSync(LOCK, "utf8").trim();
const rNum = (Number(recorded) || 0).toFixed(6);
const cNum = (Number(computed) || 0).toFixed(6);
const delta = (Number(cNum) - Number(rNum)).toFixed(6);
const rawMatch = recorded === computed;
const numMatch = rNum === cNum;

const lines = [
  "## Visual tolerance drift (local check)",
  "",
  "| key | value |",
  "| --- | --- |",
  `| computed visual_tolerance | \`${computed}\` |`,
  `| lock file path            | \`${LOCK}\` |`,
  `| recorded in lock          | \`${recorded}\` |`,
  "",
  "### Field-level tolerance diff",
  "",
  "| field    | locked       | computed     | delta        | match |",
  "| ---      | ---          | ---          | ---          | ---   |",
  `| raw      | \`${recorded}\` | \`${computed}\` | — | ${rawMatch ? "✅" : "❌"} |`,
  `| numeric  | \`${rNum}\`  | \`${cNum}\`  | \`${delta >= 0 ? "+" : ""}${delta}\` | ${numMatch ? "✅" : "❌"} |`,
  "",
];

const out = lines.join("\n");
console.log(out);
if (summaryPath) {
  try {
    appendFileSync(summaryPath, out + "\n");
  } catch {
    /* best-effort */
  }
}

if (!rawMatch) {
  console.error(`✗ tolerance drift: locked=${recorded} computed=${computed}`);
  process.exit(1);
}
console.log("✓ tolerance matches lock");
