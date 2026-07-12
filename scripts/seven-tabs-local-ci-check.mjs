#!/usr/bin/env node
/**
 * Local pre-push gate for the seven-tabs smoke test.
 *
 * Mirrors the CI workflow's post-test checks so you can catch artifact /
 * schema / flaky-pattern issues before pushing:
 *   1. Validate test-results/seven-tabs/backend-errors.json against the schema
 *   2. Re-compute retry-stats.json from the backend-errors.json retries block
 *   3. Verify required artifacts exist (backend-errors.json, playwright-report/,
 *      and at least one trace/video/screenshot under test-results/)
 *
 * Usage:
 *   npm run e2e:seven-tabs:ci-check
 *
 * Env (same names as CI so behaviour matches):
 *   SEVEN_TABS_FLAKY_TIMEOUT_THRESHOLD  default 2
 */
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ART = "test-results/seven-tabs";
const ERR_FILE = `${ART}/backend-errors.json`;
const STATS_FILE = `${ART}/retry-stats.json`;
const REPORT_DIR = "playwright-report";
const THRESHOLD = Number(process.env.SEVEN_TABS_FLAKY_TIMEOUT_THRESHOLD ?? "2");

let failed = false;
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  failed = true;
};
const ok = (msg) => console.log(`✓ ${msg}`);

// 1. Schema validation
const schemaResult = spawnSync(
  process.execPath,
  ["scripts/validate-backend-errors-json.mjs", ERR_FILE],
  { stdio: "inherit" },
);
if (schemaResult.status !== 0) fail("backend-errors.json failed schema validation");
else ok("backend-errors.json passed schema validation");

// 2. Re-compute retry-stats.json
if (existsSync(ERR_FILE)) {
  const j = JSON.parse(readFileSync(ERR_FILE, "utf8"));
  const entries = j.retries?.entries ?? [];
  const byStep = {};
  for (const e of entries) {
    const s = (byStep[e.step] ??= { attempts: 0, timeouts: 0, failures: 0 });
    s.attempts++;
    if (e.rc !== 0) s.failures++;
    if (e.reason === "network-or-timeout") s.timeouts++;
  }
  for (const k of Object.keys(byStep)) {
    byStep[k].timeoutRate = byStep[k].attempts ? byStep[k].timeouts / byStep[k].attempts : 0;
  }
  const flaky = Object.entries(byStep)
    .filter(([, s]) => s.timeouts >= THRESHOLD)
    .map(([k]) => k);
  writeFileSync(
    STATS_FILE,
    JSON.stringify(
      {
        threshold: THRESHOLD,
        byStep,
        flaky,
        generatedAt: new Date().toISOString(),
        runId: null,
      },
      null,
      2,
    ),
  );
  ok(`wrote ${STATS_FILE} (${Object.keys(byStep).length} steps, ${flaky.length} flagged flaky)`);
  if (flaky.length) console.warn(`! flaky steps: ${flaky.join(", ")}`);
}

// 3. Artifact presence
if (!existsSync(ERR_FILE)) fail(`${ERR_FILE} missing`);
if (!existsSync(REPORT_DIR)) fail(`${REPORT_DIR}/ missing — run \`npm run e2e:seven-tabs\` first`);

function findAny(root, exts) {
  if (!existsSync(root)) return false;
  for (const name of readdirSync(root)) {
    const p = join(root, name);
    const st = statSync(p);
    if (st.isDirectory() && findAny(p, exts)) return true;
    if (st.isFile() && exts.some((e) => name.endsWith(e))) return true;
  }
  return false;
}
if (!findAny("test-results", [".zip", ".webm", ".png"]))
  fail("no trace/video/screenshot under test-results/");
else ok("trace/video/screenshot present");

process.exit(failed ? 1 : 0);
