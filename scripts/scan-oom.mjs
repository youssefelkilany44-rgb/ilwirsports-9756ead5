#!/usr/bin/env node
/**
 * Scans a build log for OOM / heap signatures and prints a dedicated
 * troubleshooting block. Exits 2 when OOM is detected so the CI step can
 * surface a distinct failure mode.
 */
import { readFileSync, existsSync } from "node:fs";

const logPath = process.argv[2] ?? "build.log";
if (!existsSync(logPath)) {
  console.log(`[scan-oom] no log at ${logPath}, skipping`);
  process.exit(0);
}
const text = readFileSync(logPath, "utf8");

const SIGNATURES = [
  /JavaScript heap out of memory/i,
  /Mark-Compact .* allocation failure/i,
  /Reached heap limit/i,
  /FATAL ERROR: .*Allocation failed/i,
  /v8::internal::Heap::ReportIneffectiveMarkCompactIfNeeded/i,
  /terminated by signal SIGABRT/i,
  /\boom-?killer\b/i,
];

const hit = SIGNATURES.find((re) => re.test(text));
if (!hit) {
  console.log("[scan-oom] no OOM signatures detected");
  process.exit(0);
}

console.error("::group::🔥 OOM detected in build log");
console.error(`Matched signature: ${hit}`);
console.error("");
console.error("Suggested fixes:");
console.error("  1. Raise Node heap:   NODE_OPTIONS=--max-old-space-size=8192 (or 12288)");
console.error("  2. Lower parallelism: VITE_CJS_TRACE=0  or  --max-parallel-file-ops=2");
console.error("  3. Disable sourcemaps in CI:  vite build --sourcemap=false");
console.error("  4. Purge incremental caches:  rm -rf node_modules/.cache .vite dist");
console.error("  5. Check for runaway server-only imports leaking into the client graph.");
console.error("  6. See docs/build-heap.md for the canonical heap-size policy.");
console.error("::endgroup::");
console.error("::error::Build OOM detected — see troubleshooting section above");
process.exit(2);
