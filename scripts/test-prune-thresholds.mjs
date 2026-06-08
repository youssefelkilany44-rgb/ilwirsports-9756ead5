#!/usr/bin/env node
/**
 * Smoke test for the CI pruning logic in .github/workflows/auth-boot-e2e.yml.
 *
 * Reproduces the exact `find` invocations the workflow runs and asserts:
 *   • Videos larger than PRUNE_VIDEO_SIZE are deleted, smaller kept.
 *   • Files older than PRUNE_AGE_DAYS are deleted, newer kept.
 *   • *-snapshots directories are always pruned (already committed in git).
 *   • The retention_days input is a positive integer (sanity).
 *
 * Run locally:    node scripts/test-prune-thresholds.mjs
 * Run in CI:      same — exits non-zero on any assertion failure.
 */
import { mkdirSync, writeFileSync, existsSync, rmSync, utimesSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const ROOT = "/tmp/prune-smoke";
const VIDEO_SIZE = process.env.PRUNE_VIDEO_SIZE ?? "5M";
const AGE_DAYS = process.env.PRUNE_AGE_DAYS ?? "7";
const RETENTION_DAYS = process.env.RETENTION_DAYS ?? "7";

function setup() {
  if (existsSync(ROOT)) rmSync(ROOT, { recursive: true, force: true });
  mkdirSync(join(ROOT, "auth-boot-failure-1"), { recursive: true });
  mkdirSync(join(ROOT, "auth-boot-failure-1", "fixture-snapshots"), { recursive: true });

  // Small recent video — should survive.
  writeFileSync(join(ROOT, "auth-boot-failure-1", "small.webm"), Buffer.alloc(1024));
  // Oversized video — should be deleted.
  writeFileSync(join(ROOT, "auth-boot-failure-1", "big.webm"), Buffer.alloc(6 * 1024 * 1024));
  // Old log — should be deleted.
  const oldLog = join(ROOT, "auth-boot-failure-1", "old.log");
  writeFileSync(oldLog, "stale");
  const stale = new Date(Date.now() - 30 * 86_400_000);
  utimesSync(oldLog, stale, stale);
  // Snapshot dir marker — should be pruned wholesale.
  writeFileSync(join(ROOT, "auth-boot-failure-1", "fixture-snapshots", "x.png"), "png");
  // Recent log — should survive.
  writeFileSync(join(ROOT, "auth-boot-failure-1", "fresh.log"), "ok");
}

function sh(cmd) {
  return spawnSync("bash", ["-c", cmd], { encoding: "utf8" });
}

function runPrune() {
  sh(`find ${ROOT} -type f -name '*.webm' -size +${VIDEO_SIZE} -delete`);
  sh(`find ${ROOT} -type f -mtime +${AGE_DAYS} -delete`);
  sh(`find ${ROOT} -type d -name '*-snapshots' -exec rm -rf {} +`);
}

const failures = [];
function assert(cond, msg) {
  if (!cond) failures.push(msg);
}

setup();
runPrune();

assert(existsSync(join(ROOT, "auth-boot-failure-1", "small.webm")), "small video was pruned");
assert(!existsSync(join(ROOT, "auth-boot-failure-1", "big.webm")), "oversized video survived");
assert(!existsSync(join(ROOT, "auth-boot-failure-1", "old.log")), "stale file survived");
assert(existsSync(join(ROOT, "auth-boot-failure-1", "fresh.log")), "fresh file was pruned");
assert(
  !existsSync(join(ROOT, "auth-boot-failure-1", "fixture-snapshots")),
  "*-snapshots directory survived",
);

const r = Number(RETENTION_DAYS);
assert(
  Number.isInteger(r) && r > 0 && r <= 90,
  `retention_days=${RETENTION_DAYS} must be a positive integer ≤90`,
);

// Report.
if (failures.length) {
  console.error(`✗ prune-thresholds smoke test FAILED (${failures.length}):`);
  for (const f of failures) console.error(`   - ${f}`);
  process.exit(1);
}
const surv = statSync(join(ROOT, "auth-boot-failure-1", "small.webm")).size;
console.log(
  `✓ prune-thresholds smoke OK  (video>${VIDEO_SIZE} deleted, mtime>${AGE_DAYS}d deleted, snapshots pruned, retention=${RETENTION_DAYS}d, kept=${surv}B)`,
);
