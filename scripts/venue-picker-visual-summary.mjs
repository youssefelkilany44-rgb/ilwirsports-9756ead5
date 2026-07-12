#!/usr/bin/env node
/**
 * Summarize Playwright visual-regression failures for the Venue Picker job.
 *
 * Reads test-results/.last-run.json + test-results/results.json (when the
 * spec is run with `--reporter=json,github`) and counts how many tests
 * failed with snapshot pixel diffs, plus the worst diffPixelRatio seen.
 *
 * Outputs a small markdown summary on stdout and exports a few
 * `name=value` lines on $GITHUB_OUTPUT for the workflow to consume.
 *
 * Environment thresholds (default in parens):
 *   VENUE_PICKER_MAX_DIFF_RATIO   (0.02)  - per-test soft tolerance baked
 *                                           into the spec's toHaveScreenshot
 *   VENUE_PICKER_FAIL_THRESHOLD   (0.05)  - job-level hard fail-the-build
 *                                           ratio. Anything <= passes if
 *                                           Playwright also reported pass.
 *
 * The script is best-effort: it never throws on missing files so the
 * workflow's `if: failure()` chain still runs to upload artifacts.
 */
import { readFileSync, existsSync, appendFileSync } from "node:fs";
import { resolve } from "node:path";

const RESULTS = resolve("test-results/results.json");
const MAX_DIFF_RATIO = Number(process.env.VENUE_PICKER_MAX_DIFF_RATIO ?? 0.02);
const FAIL_THRESHOLD = Number(process.env.VENUE_PICKER_FAIL_THRESHOLD ?? 0.05);

function out(key, value) {
  const f = process.env.GITHUB_OUTPUT;
  if (f) appendFileSync(f, `${key}=${value}\n`);
}

function runUrl() {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
  if (GITHUB_SERVER_URL && GITHUB_REPOSITORY && GITHUB_RUN_ID) {
    return `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
  }
  return "";
}

function summarize() {
  if (!existsSync(RESULTS)) {
    return { failed: 0, snapshotFailed: 0, worstRatio: 0, lines: [] };
  }
  const raw = JSON.parse(readFileSync(RESULTS, "utf8"));
  let failed = 0;
  let snapshotFailed = 0;
  let worstRatio = 0;
  const lines = [];

  const walk = (suite) => {
    for (const s of suite.suites ?? []) walk(s);
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        for (const r of t.results ?? []) {
          if (r.status !== "passed" && r.status !== "skipped") {
            failed++;
            const err = r.error?.message ?? "";
            const m = err.match(/Ratio[^0-9]*([0-9.]+)/i);
            const ratio = m ? Number(m[1]) : 0;
            const isSnap = /toHaveScreenshot|snapshot|pixel/i.test(err);
            if (isSnap) snapshotFailed++;
            if (ratio > worstRatio) worstRatio = ratio;
            lines.push(
              `- \`${spec.title}\` — ${isSnap ? `pixel ratio ${ratio || "?"}` : err.split("\n")[0] || "failed"}`,
            );
          }
        }
      }
    }
  };
  for (const s of raw.suites ?? []) walk(s);
  return { failed, snapshotFailed, worstRatio, lines };
}

const { failed, snapshotFailed, worstRatio, lines } = summarize();
const exceeded = worstRatio > FAIL_THRESHOLD;

const md = [
  `### Venue Picker visual regression`,
  ``,
  `- Failed tests: **${failed}**`,
  `- Snapshot/pixel failures: **${snapshotFailed}**`,
  `- Worst diff ratio: **${worstRatio || "n/a"}** (per-test tolerance ${MAX_DIFF_RATIO}, job fail-threshold ${FAIL_THRESHOLD})`,
  exceeded
    ? `- Verdict: **FAIL — embedded-map regression suspected**`
    : `- Verdict: within tolerance`,
  ``,
  ...(lines.length
    ? [`<details><summary>Failures</summary>\n\n${lines.join("\n")}\n\n</details>`]
    : []),
  ``,
  `[Open Playwright run](${runUrl()})`,
].join("\n");

console.log(md);

out("failed", String(failed));
out("snapshot_failed", String(snapshotFailed));
out("worst_ratio", String(worstRatio));
out("exceeded_threshold", exceeded ? "true" : "false");
out("run_url", runUrl());

// Also append to the GitHub Actions step summary if available.
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
}
