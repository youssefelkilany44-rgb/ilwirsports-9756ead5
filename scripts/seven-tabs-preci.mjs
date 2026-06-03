#!/usr/bin/env node
/**
 * Pre-CI local gate: generate trend.json, validate it against the schema,
 * and verify the expected artifact paths exist locally before pushing /
 * triggering CI.
 *
 * Exits non-zero on the first failure with a clear, actionable message.
 *
 * Usage:
 *   node scripts/seven-tabs-preci.mjs
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, copyFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ART_DIR = process.env.SEVEN_TABS_ARTIFACT_DIR || "test-results/seven-tabs";
const TREND_DIR = process.env.SEVEN_TABS_TREND_DIR || ".trend";
const RUN_ID = process.env.GITHUB_RUN_ID || `local-${Date.now()}`;
const TREND_OUT = join(TREND_DIR, "trend.json");

const REQUIRED = [
  join(ART_DIR, "backend-errors.json"),
  join(ART_DIR, "retry-stats.json"),
  "playwright-report",
];

const step = (name, fn) => {
  process.stdout.write(`▶ ${name} ... `);
  try {
    fn();
    process.stdout.write("ok\n");
  } catch (e) {
    process.stdout.write("FAIL\n");
    console.error(`\n✗ ${name}\n  ${e.message}\n`);
    process.exit(1);
  }
};

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} exited with ${r.status}`);
};

step("Verify required artifact paths exist", () => {
  const missing = REQUIRED.filter((p) => !existsSync(p));
  // At least one trace/video/screenshot file under test-results/
  const hasTrace = existsSync("test-results") &&
    readdirSync("test-results", { recursive: true }).some((f) =>
      typeof f === "string" && (f.endsWith("trace.zip") || f.endsWith(".webm") || f.endsWith(".png")),
    );
  if (!hasTrace) missing.push("trace.zip|*.webm|*.png under test-results/");
  if (missing.length) {
    throw new Error(
      `Missing artifacts (run \`npm run e2e:seven-tabs\` first):\n  - ${missing.join("\n  - ")}`,
    );
  }
});

step("Stage retry-stats.json into trend dir", () => {
  mkdirSync(join(TREND_DIR, RUN_ID), { recursive: true });
  copyFileSync(join(ART_DIR, "retry-stats.json"), join(TREND_DIR, RUN_ID, "retry-stats.json"));
});

step("Generate trend.json", () => {
  run("node", ["scripts/seven-tabs-retry-trend.mjs", TREND_DIR, "--out", TREND_OUT]);
});

step("Validate trend.json against schema", () => {
  run("node", ["scripts/validate-trend-json.mjs", TREND_OUT]);
});

step("Run local CI artifact check", () => {
  run("node", ["scripts/seven-tabs-local-ci-check.mjs"]);
});

console.log(`\n✅ Pre-CI gate passed. trend.json: ${TREND_OUT}`);
