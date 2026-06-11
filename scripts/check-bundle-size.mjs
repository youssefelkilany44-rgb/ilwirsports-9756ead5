#!/usr/bin/env node
/**
 * Fails CI if the built JS exceeds size or chunk-count thresholds.
 * Scans dist/ (and .output/ for TanStack Start) for *.js files.
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const MAX_TOTAL_MB = Number(process.env.BUNDLE_MAX_TOTAL_MB ?? 12);
const MAX_CHUNKS = Number(process.env.BUNDLE_MAX_CHUNKS ?? 400);
const MAX_SINGLE_MB = Number(process.env.BUNDLE_MAX_SINGLE_MB ?? 2);

const ROOTS = ["dist", ".output", "build"].filter((p) => {
  try { return statSync(p).isDirectory(); } catch { return false; }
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
    else if (name.endsWith(".js") || name.endsWith(".mjs")) out.push({ p, size: s.size });
  }
  return out;
}

const files = ROOTS.flatMap(walk);
const totalBytes = files.reduce((a, f) => a + f.size, 0);
const totalMb = totalBytes / 1024 / 1024;
const chunks = files.length;
const biggest = [...files].sort((a, b) => b.size - a.size).slice(0, 10);

console.log(`[bundle-size] roots=${ROOTS.join(",")} chunks=${chunks} total=${totalMb.toFixed(2)}MB`);
console.log(`[bundle-size] top 10:`);
for (const f of biggest) console.log(`  ${(f.size/1024).toFixed(1)}KB  ${f.p}`);

let failed = false;
if (totalMb > MAX_TOTAL_MB) {
  console.error(`::error::Bundle total ${totalMb.toFixed(2)}MB exceeds MAX_TOTAL_MB=${MAX_TOTAL_MB}`);
  failed = true;
}
if (chunks > MAX_CHUNKS) {
  console.error(`::error::Chunk count ${chunks} exceeds MAX_CHUNKS=${MAX_CHUNKS}`);
  failed = true;
}
const tooBig = biggest.filter((f) => f.size / 1024 / 1024 > MAX_SINGLE_MB);
if (tooBig.length) {
  for (const f of tooBig) {
    console.error(`::error::Chunk ${f.p} = ${(f.size/1024/1024).toFixed(2)}MB exceeds MAX_SINGLE_MB=${MAX_SINGLE_MB}`);
  }
  failed = true;
}
process.exit(failed ? 1 : 0);
