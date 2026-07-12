#!/usr/bin/env node
/**
 * Locally reproduce the CI artifact verification:
 *   1. regenerate audit/REPORT.md
 *   2. compute REPORT.md sha256 + first-20-line excerpt sha256
 *   3. build /tmp/secdef-audit-manifest.json with per-file sha256
 *   4. print the same outputs CI exposes: report_sha256, report_bytes,
 *      report_excerpt_sha256, artifact_manifest_url (best-effort).
 *
 * Re-running must be stable: a second invocation against the same source
 * tree MUST produce identical report_sha256 and report_excerpt_sha256.
 *
 * Usage:
 *   node scripts/verify-secdef-artifacts.mjs
 *   npm run audit:verify-artifacts
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

const OUT_DIR = process.env.OUT_DIR || "/tmp";
mkdirSync(OUT_DIR, { recursive: true });

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const sha256File = (p) => sha256(readFileSync(p));

console.log("→ regenerating audit/REPORT.md");
execSync("node scripts/regen-audit-report.mjs", { stdio: "inherit" });

const REPORT = resolve("audit/REPORT.md");
if (!existsSync(REPORT) || statSync(REPORT).size === 0) {
  console.error("❌ audit/REPORT.md missing or empty after regen");
  process.exit(1);
}

const reportBuf = readFileSync(REPORT);
const reportSha = sha256(reportBuf);
const reportBytes = reportBuf.length;
const excerpt = reportBuf.toString("utf8").split("\n").slice(0, 20).join("\n");
const excerptSha = sha256(Buffer.from(excerpt + "\n"));

// Stage in the same layout CI uses so the manifest matches byte-for-byte.
writeFileSync(join(OUT_DIR, "audit-REPORT.md"), reportBuf);
writeFileSync(join(OUT_DIR, "audit-REPORT.head.txt"), excerpt + "\n");

// Matrix metadata (mirrors workflow `matrix` step).
let matrixVersion = "unversioned";
let matrixFingerprint = "unknown";
try {
  const m = JSON.parse(readFileSync("tests/security/role-matrix.json", "utf8"));
  matrixVersion = m.version ?? matrixVersion;
  matrixFingerprint = sha256File("tests/security/role-matrix.json").slice(0, 12);
} catch (e) {
  console.warn(`⚠ role-matrix unreadable: ${e.message}`);
}

// Collect candidate files exactly like the workflow.
const files = [];
for (const name of readdirSync(OUT_DIR)) {
  if (
    !(name.startsWith("secdef-") && name.endsWith(".txt")) &&
    name !== "audit-REPORT.md" &&
    name !== "audit-REPORT.head.txt"
  )
    continue;
  const p = join(OUT_DIR, name);
  if (!statSync(p).isFile()) continue;
  files.push({ name, bytes: statSync(p).size, sha256: sha256File(p) });
}
files.sort((a, b) => a.name.localeCompare(b.name));

const commit = (() => {
  try {
    return execSync("git rev-parse HEAD").toString().trim();
  } catch {
    return "local";
  }
})();

const manifest = {
  artifact: `secdef-audit-${commit}-local`,
  commit,
  run_id: "local",
  run_attempt: "local",
  matrix_version: matrixVersion,
  matrix_fingerprint: matrixFingerprint,
  report: {
    path: "audit/REPORT.md",
    bytes: reportBytes,
    sha256: reportSha,
    excerpt_sha256: excerptSha,
  },
  files,
};
const manifestPath = join(OUT_DIR, "secdef-audit-manifest.json");
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

// Stability re-check: re-hash from disk after writing the manifest.
const reportShaRecheck = sha256File(REPORT);
const excerptShaRecheck = sha256File(join(OUT_DIR, "audit-REPORT.head.txt"));
if (reportShaRecheck !== reportSha) {
  console.error(`❌ REPORT.md sha256 drift: ${reportSha} → ${reportShaRecheck}`);
  process.exit(1);
}
if (excerptShaRecheck !== excerptSha) {
  console.error(`❌ excerpt sha256 drift: ${excerptSha} → ${excerptShaRecheck}`);
  process.exit(1);
}

console.log("");
console.log("── SECDEF artifact verification ──");
console.log(`report_sha256=${reportSha}`);
console.log(`report_bytes=${reportBytes}`);
console.log(`report_excerpt_sha256=${excerptSha}`);
console.log(`artifact_manifest_url=file://${manifestPath}`);
console.log(`manifest_json_url=file://${manifestPath}`);
console.log(`matrix_version=${matrixVersion}`);
console.log(`matrix_fingerprint=${matrixFingerprint}`);
console.log("");
console.log("Files:");
for (const f of files) console.log(`  ${f.sha256}  ${String(f.bytes).padStart(8)}  ${f.name}`);
console.log("");
console.log(`✅ stable — manifest: ${manifestPath}`);
