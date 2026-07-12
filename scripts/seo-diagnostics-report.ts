/**
 * Generates `reports/seo-diagnostics.json` + `seo-diagnostics.html` from the
 * latest vitest run, and computes a regression diff vs the previous run
 * (cached at `reports/seo-diagnostics.prev.json` from the last successful
 * CI artifact, when restored).
 *
 * Output ships as a CI artifact on failure so reviewers can download the
 * full SEO state of the failing PR directly from the workflow logs.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Vitest = {
  numFailedTests: number;
  numPassedTests: number;
  testResults: Array<{
    name: string;
    status: "passed" | "failed";
    assertionResults: Array<{
      fullName: string;
      status: "passed" | "failed";
      failureMessages?: string[];
    }>;
  }>;
};

const REPORTS = "reports";
mkdirSync(REPORTS, { recursive: true });

const vitestPath = join(REPORTS, "seo-vitest.json");
const prevPath = join(REPORTS, "seo-diagnostics.prev.json");

const vitest: Vitest | null = existsSync(vitestPath)
  ? JSON.parse(readFileSync(vitestPath, "utf8"))
  : null;

const failingNow = new Set<string>();
for (const f of vitest?.testResults ?? []) {
  for (const a of f.assertionResults ?? []) {
    if (a.status === "failed") failingNow.add(a.fullName);
  }
}

const prev: { failing?: string[] } = existsSync(prevPath)
  ? JSON.parse(readFileSync(prevPath, "utf8"))
  : {};
const prevFailing = new Set(prev.failing ?? []);

const newFailures = [...failingNow].filter((t) => !prevFailing.has(t));
const fixed = [...prevFailing].filter((t) => !failingNow.has(t));

const report = {
  generatedAt: new Date().toISOString(),
  sha: process.env.GITHUB_SHA ?? null,
  ref: process.env.GITHUB_REF ?? null,
  summary: {
    passed: vitest?.numPassedTests ?? 0,
    failed: vitest?.numFailedTests ?? 0,
  },
  failing: [...failingNow].sort(),
  regression: {
    newFailures: newFailures.sort(),
    fixed: fixed.sort(),
  },
};

writeFileSync(join(REPORTS, "seo-diagnostics.json"), JSON.stringify(report, null, 2));

const esc = (s: string) =>
  s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
const list = (arr: string[]) =>
  arr.length === 0
    ? "<p><em>none</em></p>"
    : `<ul>${arr.map((t) => `<li><code>${esc(t)}</code></li>`).join("")}</ul>`;

const html = `<!doctype html><meta charset="utf-8"><title>SEO diagnostics ${esc(report.sha ?? "")}</title>
<style>body{font:13px/1.5 system-ui;margin:24px;background:#0b0b0e;color:#eee}code{background:#222;padding:2px 6px;border-radius:4px}h1{font-size:18px}h2{margin-top:24px}.bad{color:#f87171}.good{color:#34d399}</style>
<h1>SEO diagnostics report</h1>
<p>Commit <code>${esc(report.sha ?? "?")}</code> · ${esc(report.generatedAt)}</p>
<p>Passed: <span class="good">${report.summary.passed}</span> · Failed: <span class="bad">${report.summary.failed}</span></p>
<h2 class="bad">New failures since last successful run (${report.regression.newFailures.length})</h2>
${list(report.regression.newFailures)}
<h2 class="good">Newly fixed (${report.regression.fixed.length})</h2>
${list(report.regression.fixed)}
<h2>All failing tests (${report.failing.length})</h2>
${list(report.failing)}`;
writeFileSync(join(REPORTS, "seo-diagnostics.html"), html);

// Update the prev cache only when the run is green, so the next PR's diff
// is measured against the last known-good state.
if (report.summary.failed === 0) {
  writeFileSync(prevPath, JSON.stringify({ failing: [] }, null, 2));
}

console.log(
  `[seo-diagnostics] failing=${report.failing.length} new=${report.regression.newFailures.length} fixed=${report.regression.fixed.length}`,
);
