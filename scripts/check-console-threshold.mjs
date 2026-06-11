#!/usr/bin/env node
/**
 * Ratchet check — fails CI only when the current count of
 * `console.error` / `console.log` calls in src/ stays at or above the
 * configured threshold. The threshold should be lowered over time to
 * force the migration forward without breaking the build on day 1.
 *
 * Thresholds live in scripts/console-threshold.json:
 *   { "error": 142, "log": 8 }
 *
 * Behaviour:
 *  - count < threshold  → PASS, prints the new lower number you should
 *                         commit to the threshold file.
 *  - count === threshold → PASS (no regression).
 *  - count > threshold  → FAIL with the list of newly-added offenders.
 */
import { execSync } from "node:child_process";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const THRESH_PATH = path.join(ROOT, "scripts", "console-threshold.json");

const WHITELIST = [
  /\/error-reporter(\.server)?\.ts$/,
  /\.(test|spec)\.tsx?$/,
  /\/__tests__\//,
  /^e2e\//,
  /^tests\//,
  /^scripts\//,
  /\.dev\.(t|j)sx?$/,
];

const files = execSync(`git ls-files 'src/**/*.ts' 'src/**/*.tsx'`, {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);

let error = 0;
let log = 0;
for (const rel of files) {
  if (WHITELIST.some((re) => re.test(rel))) continue;
  const src = readFileSync(path.join(ROOT, rel), "utf8");
  error += [...src.matchAll(/console\.error\s*\(/g)].length;
  log += [...src.matchAll(/console\.log\s*\(/g)].length;
}

let thresh = { error: 142, log: 8 };
if (existsSync(THRESH_PATH)) {
  thresh = JSON.parse(readFileSync(THRESH_PATH, "utf8"));
}

if (process.argv.includes("--write-baseline")) {
  writeFileSync(THRESH_PATH, JSON.stringify({ error, log }, null, 2) + "\n");
  console.error(`[threshold] baseline written: error=${error} log=${log}`);
  process.exit(0);
}

const ok = error <= thresh.error && log <= thresh.log;
const tag = ok ? "PASS" : "FAIL";
console.error(
  `[threshold] ${tag}  current{error=${error},log=${log}}  threshold{error=${thresh.error},log=${thresh.log}}`,
);
if (error < thresh.error || log < thresh.log) {
  console.error(
    `[threshold] You reduced the count — lower the threshold file to lock in the win:`,
  );
  console.error(`  ${JSON.stringify({ error, log })}`);
}
if (!ok) {
  console.error(
    `[threshold] Regression: count exceeded threshold. Either fix the new calls or, if intentional, raise the threshold consciously.`,
  );
  process.exit(1);
}
