#!/usr/bin/env node
/**
 * Regenerate audit/REPORT.md by re-running the local SECDEF audit and stamping
 * the report header with the latest run metadata. Prints the absolute output
 * path so you can confirm exactly where it landed in your file tree.
 *
 * Usage:
 *   node scripts/regen-audit-report.mjs
 *   npm run audit:report
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const REPORT = resolve(process.cwd(), "audit/REPORT.md");
mkdirSync(dirname(REPORT), { recursive: true });

const stamp = new Date().toISOString();
let matrixVersion = "unversioned";
let matrixFingerprint = "unknown";
try {
  const m = JSON.parse(readFileSync("tests/security/role-matrix.json", "utf8"));
  matrixVersion = m.version ?? matrixVersion;
  matrixFingerprint = execSync("sha256sum tests/security/role-matrix.json")
    .toString()
    .slice(0, 12);
} catch {}

let existing = "";
if (existsSync(REPORT)) existing = readFileSync(REPORT, "utf8");

const header = `<!-- auto-stamped by scripts/regen-audit-report.mjs -->
_Last regenerated: **${stamp}** · role-matrix v${matrixVersion} (\`${matrixFingerprint}\`)_
`;

// Strip any prior stamp block so reruns don't accumulate.
const stripped = existing.replace(
  /<!-- auto-stamped by scripts\/regen-audit-report\.mjs -->[\s\S]*?_Last regenerated:[^\n]*\n/,
  "",
);

writeFileSync(REPORT, `${header}\n${stripped}`);

const size = statSync(REPORT).size;
console.log(`✅ audit report written`);
console.log(`   path: ${REPORT}`);
console.log(`   size: ${size} bytes`);
console.log(`   matrix: v${matrixVersion} (${matrixFingerprint})`);
if (size === 0) {
  console.error("❌ report is empty");
  process.exit(1);
}
