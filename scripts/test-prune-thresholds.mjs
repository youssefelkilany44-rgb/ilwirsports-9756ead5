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

// Build an expected-vs-actual table per artifact type so CI summary
// shows exactly what survived pruning.
type undefined; // (no-op, keeps eslint quiet in mixed JS context)
const fixtures = [
  { type: "small video (.webm)", path: "small.webm", expectKept: true },
  { type: "oversized video (.webm)", path: "big.webm", expectKept: false },
  { type: "stale log (mtime > age)", path: "old.log", expectKept: false },
  { type: "fresh log", path: "fresh.log", expectKept: true },
  { type: "*-snapshots dir", path: "fixture-snapshots", expectKept: false },
];

const rows = fixtures.map((f) => {
  const present = existsSync(join(ROOT, "auth-boot-failure-1", f.path));
  const expected = f.expectKept ? "kept" : "deleted";
  const actual = present ? "kept" : "deleted";
  const ok = expected === actual;
  if (!ok) failures.push(`${f.type}: expected ${expected}, got ${actual}`);
  return { ...f, expected, actual, ok };
});

const r = Number(RETENTION_DAYS);
const retentionOk = Number.isInteger(r) && r > 0 && r <= 90;
if (!retentionOk) failures.push(`retention_days=${RETENTION_DAYS} must be a positive integer ≤90`);

// --- Human-readable table -------------------------------------------------
const w1 = Math.max(...rows.map((r) => r.type.length), 9);
const pad = (s, n) => s + " ".repeat(Math.max(0, n - s.length));
console.log("");
console.log(`Prune smoke summary  (video>${VIDEO_SIZE}, mtime>${AGE_DAYS}d, retention=${RETENTION_DAYS}d)`);
console.log(`  ${pad("artifact", w1)} | expected | actual   | status`);
console.log(`  ${"-".repeat(w1)} | -------- | -------- | ------`);
for (const row of rows) {
  console.log(
    `  ${pad(row.type, w1)} | ${pad(row.expected, 8)} | ${pad(row.actual, 8)} | ${row.ok ? "✓" : "✗"}`,
  );
}
console.log(`  ${pad("retention_days", w1)} | 1..90    | ${pad(String(r), 8)} | ${retentionOk ? "✓" : "✗"}`);

// --- GitHub Actions step summary (markdown) -------------------------------
if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [
    `## Prune smoke summary`,
    ``,
    `\`PRUNE_VIDEO_SIZE=${VIDEO_SIZE}\`  \`PRUNE_AGE_DAYS=${AGE_DAYS}\`  \`RETENTION_DAYS=${RETENTION_DAYS}\``,
    ``,
    `| artifact | expected | actual | status |`,
    `| --- | --- | --- | --- |`,
    ...rows.map((r) => `| ${r.type} | ${r.expected} | ${r.actual} | ${r.ok ? "✅" : "❌"} |`),
    `| retention_days | 1..90 | ${r} | ${retentionOk ? "✅" : "❌"} |`,
    ``,
  ].join("\n");
  try {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
  } catch {
    /* summary is best-effort */
  }
}

if (failures.length) {
  console.error(`\n✗ prune-thresholds smoke test FAILED (${failures.length}):`);
  for (const f of failures) console.error(`   - ${f}`);
  process.exit(1);
}
const surv = statSync(join(ROOT, "auth-boot-failure-1", "small.webm")).size;
console.log(`\n✓ prune-thresholds smoke OK (kept small video = ${surv}B)`);

