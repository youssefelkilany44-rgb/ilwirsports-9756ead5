#!/usr/bin/env node
/**
 * Aggregate `retry-stats.json` artifacts across CI runs and print a trend report.
 *
 * Usage:
 *   node scripts/seven-tabs-retry-trend.mjs <dir> [--last N] [--out trend.json]
 *
 * Env:
 *   SEVEN_TABS_TREND_LAST_N   defaults to 20 (set to 0 for full history)
 *   SEVEN_TABS_TREND_OUT      output path for machine-readable trend.json
 */
import { readdirSync, statSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const positional = args.filter((a) => !a.startsWith("--"));
const root = positional[0] ?? ".trend";
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const LAST_N = Number(flag("last") ?? process.env.SEVEN_TABS_TREND_LAST_N ?? "20");
const OUT_PATH = flag("out") ?? process.env.SEVEN_TABS_TREND_OUT ?? join(root, "trend.json");

if (!existsSync(root)) {
  console.error(`Directory not found: ${root}`);
  process.exit(2);
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (name === "retry-stats.json") yield p;
  }
}

const runs = [];
for (const file of walk(root)) {
  try {
    const j = JSON.parse(readFileSync(file, "utf8"));
    runs.push({ file, runId: j.runId, generatedAt: j.generatedAt, byStep: j.byStep ?? {} });
  } catch (e) {
    console.warn(`! skip ${file}: ${e.message}`);
  }
}
if (!runs.length) {
  console.error(`No retry-stats.json files found under ${root}`);
  process.exit(2);
}
runs.sort((a, b) => String(a.generatedAt).localeCompare(String(b.generatedAt)));

// Window to the last N runs (most recent). 0 / negative = full history.
const windowed = LAST_N > 0 ? runs.slice(-LAST_N) : runs;
const considered = windowed;
console.log(
  `# Considering ${considered.length} of ${runs.length} runs (last N = ${LAST_N || "all"})`,
);

// Aggregate per-step across all runs.
const agg = {};
for (const r of considered) {
  for (const [step, s] of Object.entries(r.byStep)) {
    const a = (agg[step] ??= { attempts: 0, timeouts: 0, failures: 0, runs: 0, history: [] });
    a.attempts += s.attempts ?? 0;
    a.timeouts += s.timeouts ?? 0;
    a.failures += s.failures ?? 0;
    a.runs++;
    a.history.push(s.timeoutRate ?? (s.attempts ? s.timeouts / s.attempts : 0));
  }
}
for (const a of Object.values(agg)) {
  a.avgTimeoutRate = a.history.reduce((x, y) => x + y, 0) / a.history.length;
  a.latestTimeoutRate = a.history[a.history.length - 1];
  a.regression =
    a.history.length >= 3 &&
    a.latestTimeoutRate >= 1.5 * a.avgTimeoutRate &&
    a.latestTimeoutRate > 0;
}

const pct = (n) => `${(n * 100).toFixed(1)}%`;
console.log(`# Seven-tabs retry trend (${runs.length} runs)\n`);
console.log("Top steps by avg timeout rate:");
const top = Object.entries(agg)
  .sort((a, b) => b[1].avgTimeoutRate - a[1].avgTimeoutRate)
  .slice(0, 10);
console.log(
  "Step                          Runs  Attempts  Timeouts  Avg %    Latest %  Regression",
);
for (const [step, a] of top) {
  console.log(
    step.padEnd(30) +
      String(a.runs).padStart(5) +
      String(a.attempts).padStart(10) +
      String(a.timeouts).padStart(10) +
      pct(a.avgTimeoutRate).padStart(9) +
      pct(a.latestTimeoutRate).padStart(10) +
      (a.regression ? "   ⚠ YES" : "    no"),
  );
}

const regressions = Object.entries(agg)
  .filter(([, a]) => a.regression)
  .map(([step, a]) => ({ step, latest: a.latestTimeoutRate, avg: a.avgTimeoutRate, runs: a.runs }));

const trend = {
  generatedAt: new Date().toISOString(),
  windowN: LAST_N || null,
  runsConsidered: considered.length,
  runsTotal: runs.length,
  top: top.map(([step, a]) => ({
    step,
    runs: a.runs,
    attempts: a.attempts,
    timeouts: a.timeouts,
    avgTimeoutRate: a.avgTimeoutRate,
    latestTimeoutRate: a.latestTimeoutRate,
    regression: a.regression,
  })),
  regressions,
};
writeFileSync(OUT_PATH, JSON.stringify(trend, null, 2));
console.log(`\nWrote ${OUT_PATH}`);

if (regressions.length) {
  console.log(`\n⚠ Regressions detected (${regressions.length}):`);
  for (const r of regressions) {
    console.log(`  - ${r.step}: latest ${pct(r.latest)} vs avg ${pct(r.avg)} over ${r.runs} runs`);
  }
  process.exit(1);
}
console.log("\nNo regressions.");
