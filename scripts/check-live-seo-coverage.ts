/** Non-mutating GitHub Actions daily probe of the ACTUAL deployed site.
 * GitHub workflow writes the JSON fixture into reports/live-seo-coverage.json. */
import { appendFileSync, readFileSync } from "node:fs";
import { assessLiveCoverage } from "../src/lib/seo-live-coverage-check";

const fixture = process.argv[2] || "reports/live-seo-coverage.json";
let raw: unknown;
try {
  raw = JSON.parse(readFileSync(fixture, "utf8"));
} catch {
  console.error("[live-seo] coverage result unavailable or invalid JSON");
  process.exit(2);
}
const verdict = assessLiveCoverage(raw);
const status = verdict.ok ? "PASS" : "FAIL";
const lines = [
  "### ILWIR deployed SEO coverage",
  "Status: " + status,
  "Routes: " + verdict.passing + "/" + verdict.scanned,
  ...(verdict.failedPaths.length ? ["Failed paths: " + verdict.failedPaths.join(", ")] : []),
  ...(verdict.error ? ["Diagnostic: " + verdict.error] : []),
];
console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}
if (!verdict.ok) process.exitCode = 1;
