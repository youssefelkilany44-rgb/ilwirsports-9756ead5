#!/usr/bin/env node
/**
 * Generates a Markdown migration report of every remaining
 * `console.error` / `console.log` call in src/, with the recommended
 * replacement function for each file.
 *
 * Output: reports/console-migration-report.md
 * Usage:  node scripts/console-migration-report.mjs
 */
import { execSync } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const WHITELIST = [
  /\/error-reporter(\.server)?\.ts$/,
  /\.(test|spec)\.tsx?$/,
  /\/__tests__\//,
  /^e2e\//,
  /^tests\//,
  /^scripts\//,
  /\.dev\.(t|j)sx?$/,
];

function isServerFile(rel) {
  return (
    /\.server\.tsx?$/.test(rel) ||
    /\.functions\.tsx?$/.test(rel) ||
    rel.startsWith("src/routes/api/") ||
    rel.startsWith("src/integrations/")
  );
}

const files = execSync(`git ls-files 'src/**/*.ts' 'src/**/*.tsx'`, {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);

const rows = [];
let totalErr = 0;
let totalLog = 0;

for (const rel of files) {
  if (WHITELIST.some((re) => re.test(rel))) continue;
  const src = readFileSync(path.join(ROOT, rel), "utf8");
  const errs = [...src.matchAll(/console\.error\s*\(/g)].length;
  const logs = [...src.matchAll(/console\.log\s*\(/g)].length;
  if (errs === 0 && logs === 0) continue;
  totalErr += errs;
  totalLog += logs;
  rows.push({
    file: rel,
    errors: errs,
    logs,
    recommend: isServerFile(rel) ? "reportServerError" : "reportClientError",
  });
}

rows.sort((a, b) => b.errors + b.logs - (a.errors + a.logs));

const lines = [];
lines.push(`# Console → Reporter Migration Report`);
lines.push(``);
lines.push(`Generated: ${new Date().toISOString()}`);
lines.push(``);
lines.push(`- **Total files**: ${rows.length}`);
lines.push(`- **Total console.error**: ${totalErr}`);
lines.push(`- **Total console.log**: ${totalLog}`);
lines.push(``);
lines.push(`| File | console.error | console.log | Recommended replacement |`);
lines.push(`| --- | ---: | ---: | --- |`);
for (const r of rows) {
  lines.push(`| \`${r.file}\` | ${r.errors} | ${r.logs} | \`${r.recommend}()\` |`);
}

mkdirSync(path.join(ROOT, "reports"), { recursive: true });
const outPath = path.join(ROOT, "reports", "console-migration-report.md");
writeFileSync(outPath, lines.join("\n") + "\n");
console.error(
  `[migration-report] wrote ${outPath}  (files=${rows.length} errors=${totalErr} logs=${totalLog})`,
);
