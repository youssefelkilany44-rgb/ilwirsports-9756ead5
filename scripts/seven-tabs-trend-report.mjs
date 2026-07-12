#!/usr/bin/env node
/**
 * Turn trend.json into a readable Markdown report (table + ASCII sparkline
 * "charts") and highlight regressions. CI-friendly: writes to stdout by
 * default, or to --out PATH (e.g. $GITHUB_STEP_SUMMARY).
 *
 * Usage:
 *   node scripts/seven-tabs-trend-report.mjs [trend.json] [--out report.md]
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const args = process.argv.slice(2);
const positional = args.filter((a) => !a.startsWith("--"));
const path = positional[0] || ".trend/trend.json";
const outIdx = args.indexOf("--out");
const outPath = outIdx >= 0 ? args[outIdx + 1] : null;

if (!existsSync(path)) {
  console.error(`trend.json not found: ${path}`);
  process.exit(2);
}
const t = JSON.parse(readFileSync(path, "utf8"));
const pct = (n) => `${(Number(n) * 100).toFixed(1)}%`;
const bar = (n, max = 1) => {
  const blocks = "▁▂▃▄▅▆▇█";
  const i = Math.min(blocks.length - 1, Math.max(0, Math.round((n / max) * (blocks.length - 1))));
  return blocks[i];
};

const lines = [];
lines.push(`# Seven-tabs retry trend`);
lines.push("");
lines.push(`- Generated: \`${t.generatedAt}\``);
lines.push(
  `- Window: last \`${t.windowN ?? "all"}\` runs (considered ${t.runsConsidered}/${t.runsTotal})`,
);
lines.push(`- Regressions: **${t.regressions?.length ?? 0}**`);
lines.push("");
lines.push("## Top steps by avg timeout rate");
lines.push("");
lines.push("| Step | Runs | Attempts | Timeouts | Avg | Latest | Trend | Regression |");
lines.push("| ---- | ---: | -------: | -------: | --: | -----: | :---: | :--------: |");
for (const s of t.top ?? []) {
  const spark = bar(s.latestTimeoutRate) + bar(s.avgTimeoutRate);
  lines.push(
    `| \`${s.step}\` | ${s.runs} | ${s.attempts} | ${s.timeouts} | ${pct(s.avgTimeoutRate)} | ${pct(s.latestTimeoutRate)} | ${spark} | ${s.regression ? "⚠️ yes" : "—"} |`,
  );
}
lines.push("");
if (t.regressions?.length) {
  lines.push("## ⚠️ Regressions");
  lines.push("");
  lines.push("| Step | Latest | Historical avg | Runs |");
  lines.push("| ---- | -----: | -------------: | ---: |");
  for (const r of t.regressions) {
    lines.push(`| \`${r.step}\` | ${pct(r.latest)} | ${pct(r.avg)} | ${r.runs} |`);
  }
  lines.push("");
} else {
  lines.push("✅ No regressions detected.");
  lines.push("");
}

const md = lines.join("\n");
if (outPath) {
  writeFileSync(outPath, md);
  console.log(`Wrote ${outPath}`);
} else {
  process.stdout.write(md);
}
