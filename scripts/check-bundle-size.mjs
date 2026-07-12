#!/usr/bin/env node
/**
 * Bundle-budget report + gate.
 *
 * - Walks build output (dist / .output / build) for *.js / *.mjs.
 * - Writes a JSON report to bundle-report.json with per-chunk sizes,
 *   total bytes, chunk count, and the configured limits.
 * - Fails the build if total MB, chunk count, OR any single chunk MB
 *   exceeds the configured threshold (overridable via env).
 */
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MAX_TOTAL_MB = Number(process.env.BUNDLE_MAX_TOTAL_MB ?? 12);
const MAX_CHUNKS = Number(process.env.BUNDLE_MAX_CHUNKS ?? 400);
const MAX_SINGLE_MB = Number(process.env.BUNDLE_MAX_SINGLE_MB ?? 2);
const REPORT_PATH = process.env.BUNDLE_REPORT_PATH ?? "bundle-report.json";

const ROOTS = ["dist", ".output", "build"].filter((p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
});

if (ROOTS.length === 0) {
  console.error("::error::No build output dir found (dist/.output/build)");
  process.exit(1);
}

/** @param {string} dir */
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) out.push(...walk(p));
    else if (name.endsWith(".js") || name.endsWith(".mjs")) {
      out.push({ path: p, bytes: s.size });
    }
  }
  return out;
}

const files = ROOTS.flatMap(walk).sort((a, b) => b.bytes - a.bytes);
const totalBytes = files.reduce((a, f) => a + f.bytes, 0);
const totalMb = totalBytes / 1024 / 1024;
const chunks = files.length;

const violations = [];
if (totalMb > MAX_TOTAL_MB) {
  violations.push({ kind: "total_mb", actual: +totalMb.toFixed(3), limit: MAX_TOTAL_MB });
}
if (chunks > MAX_CHUNKS) {
  violations.push({ kind: "chunk_count", actual: chunks, limit: MAX_CHUNKS });
}
for (const f of files) {
  const mb = f.bytes / 1024 / 1024;
  if (mb > MAX_SINGLE_MB) {
    violations.push({
      kind: "single_chunk_mb",
      path: f.path,
      actual: +mb.toFixed(3),
      limit: MAX_SINGLE_MB,
    });
  }
}

const report = {
  generatedAt: new Date().toISOString(),
  roots: ROOTS,
  limits: { MAX_TOTAL_MB, MAX_CHUNKS, MAX_SINGLE_MB },
  totals: { bytes: totalBytes, mb: +totalMb.toFixed(3), chunks },
  files: files.map((f) => ({ path: f.path, bytes: f.bytes, kb: +(f.bytes / 1024).toFixed(2) })),
  violations,
  ok: violations.length === 0,
};

writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
console.log(`[bundle-size] wrote ${REPORT_PATH} (chunks=${chunks} total=${totalMb.toFixed(2)}MB)`);
console.log("[bundle-size] top 10:");
for (const f of files.slice(0, 10)) {
  console.log(`  ${(f.bytes / 1024).toFixed(1)}KB  ${f.path}`);
}

if (violations.length) {
  for (const v of violations) {
    if (v.kind === "single_chunk_mb") {
      console.error(`::error file=${v.path}::Chunk ${v.actual}MB exceeds MAX_SINGLE_MB=${v.limit}`);
    } else {
      console.error(`::error::${v.kind} ${v.actual} exceeds limit ${v.limit}`);
    }
  }
  process.exit(1);
}
