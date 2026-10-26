#!/usr/bin/env node
/**
 * BUILD GATE — an opt-in production `vite build` that also scans the build log for
 * bundle-boundary errors.
 *
 *   node scripts/build-gate.cjs          # dry run: prints the plan and the memory state, exit 0
 *   node scripts/build-gate.cjs --run    # memory check, then `vite build`, then the log scan
 *
 * SCOPE: CLOUD SESSIONS ONLY. The owner's PC crashed twice on local builds, so AGENTS.md
 * says "NO LOCAL BUILDS". This script refuses on Windows and refuses when less than
 * 10 GiB is available. It does nothing unless --run is passed. PC stays on the "no local
 * builds" rule unless the owner asks for that specific build.
 *
 * WHY (incident 2026-10-26): `src/lib/session-article/automation.server.ts` imported
 * `node:crypto`. It was reached from the browser bundle through a dynamic import inside
 * `createSessionCore` (src/lib/sessions.functions.ts), and `vite build` failed with
 * `"createHash" is not exported by "__vite-browser-external"`. tsc, unit tests, review-diff
 * and the pre-push guard were all green. Only a real production build sees this class of
 * error, so the build has to run before a push that touches shared boundaries.
 *
 * The log scanner (scanBuildLog) is pure and exported so that src/test/guardrail-build-gate-
 * scanner.test.ts can pin it against the real sample lines. It flags:
 *   - `Module "X" has been externalized for browser compatibility, imported by "Y"`
 *   - `"S" is not exported by "__vite-browser-external", imported by "Y"`
 * A successful build with those lines in the log still FAILS the gate.
 *
 * Exit codes: 0 pass (or dry run), 1 build failed or a bundle-boundary finding, 2 refused.
 * Secrets: the build output is echoed as-is. This script never reads or prints env values.
 */
const { spawnSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const MIN_FREE_BYTES = 10 * 1024 ** 3;
const NODE_OPTIONS = "--max-old-space-size=8000";
const EXTERNALIZED = /has been externalized for browser compatibility/;
const NOT_EXPORTED = /is not exported by "?__vite-browser-external"?/;

/** Repo-relative path: strip everything before the first `src/` unless it is inside node_modules. */
function normalisePath(p) {
  if (!p || p.includes("/node_modules/")) return p || null;
  const i = p.indexOf("src/");
  return i >= 0 ? p.slice(i) : p;
}

function importerOf(line) {
  if (!line) return null;
  const quoted = /imported by "([^"]+)"/.exec(line);
  if (quoted) return normalisePath(quoted[1]);
  // Rollup sometimes prints the location on its own line: `src/lib/x.ts (12:3)`.
  const loc = /(src\/[^\s"():]+\.[cm]?[jt]sx?)/.exec(line);
  return loc ? normalisePath(loc[1]) : null;
}

/**
 * Pure: scan the combined stdout+stderr of a `vite build` for bundle-boundary errors.
 * @returns {{ ok: boolean, findings: Array<{kind: string, module: string, symbol: string|null, importer: string|null, line: string}> }}
 */
function scanBuildLog(text) {
  const lines = String(text || "").split(/\r?\n/);
  const findings = [];
  const seen = new Set();
  lines.forEach((line, i) => {
    let finding = null;
    if (EXTERNALIZED.test(line)) {
      const module = (/Module "([^"]+)"/.exec(line) || [])[1] || "(unknown module)";
      finding = { kind: "externalized", module, symbol: null };
    } else if (NOT_EXPORTED.test(line)) {
      const symbol = (/"?([\w$]+)"? is not exported by/.exec(line) || [])[1] || "(unknown symbol)";
      finding = { kind: "not-exported", module: "__vite-browser-external", symbol };
    }
    if (!finding) return;
    const importer =
      importerOf(line) || importerOf(lines[i + 1]) || importerOf(lines[i + 2]) || null;
    const key = [finding.kind, finding.module, finding.symbol, importer].join("|");
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ ...finding, importer, line: line.trim() });
  });
  return { ok: findings.length === 0, findings };
}

/** Pure: MemAvailable in bytes from /proc/meminfo text, or null. */
function parseMemAvailableBytes(meminfoText) {
  const m = /^MemAvailable:\s+(\d+)\s+kB/m.exec(String(meminfoText || ""));
  return m ? Number(m[1]) * 1024 : null;
}

/**
 * Pure: is there enough memory to build? MemAvailable (the kernel's estimate of memory that
 * can be allocated without swapping) is the primary number. os.freemem() excludes reclaimable
 * page cache, so it is usually lower; it is used only when /proc/meminfo cannot be read.
 */
function checkMemory({ meminfoText, freemem, minBytes = MIN_FREE_BYTES }) {
  const memAvailable = parseMemAvailableBytes(meminfoText);
  const source = memAvailable !== null ? "MemAvailable" : freemem != null ? "os.freemem" : null;
  const effectiveBytes = memAvailable !== null ? memAvailable : freemem != null ? freemem : null;
  return {
    ok: effectiveBytes !== null && effectiveBytes >= minBytes,
    source,
    effectiveBytes,
    minBytes,
  };
}

const gib = (bytes) => (bytes == null ? "unknown" : `${(bytes / 1024 ** 3).toFixed(2)} GiB`);

function readMeminfo() {
  try {
    return readFileSync("/proc/meminfo", "utf8");
  } catch {
    return null;
  }
}

function main() {
  const run = process.argv.includes("--run");
  const root = path.resolve(__dirname, "..");
  const memory = checkMemory({ meminfoText: readMeminfo(), freemem: os.freemem() });

  process.stdout.write("BUILD GATE\n");
  process.stdout.write(`  platform      ${process.platform}\n`);
  process.stdout.write(`  os.freemem()  ${gib(os.freemem())}\n`);
  process.stdout.write(`  MemAvailable  ${gib(parseMemAvailableBytes(readMeminfo()))}\n`);
  process.stdout.write(
    `  required      ${gib(MIN_FREE_BYTES)} (${memory.source || "no memory source"})\n`,
  );
  process.stdout.write(`  command       NODE_OPTIONS=${NODE_OPTIONS} npx vite build\n`);

  if (!run) {
    process.stdout.write(
      "\nDRY RUN: no build was started. Pass --run in a cloud session to build and scan the log.\n" +
        "Local (PC) builds are not allowed unless the owner asks for that specific build.\n",
    );
    process.exit(0);
  }

  if (process.platform === "win32") {
    process.stdout.write(
      "\nREFUSED: build-gate does not run on Windows. Local builds crashed the PC (AGENTS.md NO LOCAL BUILDS). Run it in a cloud session.\n",
    );
    process.exit(2);
  }
  if (!memory.ok) {
    process.stdout.write(
      `\nREFUSED: ${gib(memory.effectiveBytes)} available, ${gib(MIN_FREE_BYTES)} required. Free memory or use a larger cloud container.\n`,
    );
    process.exit(2);
  }

  process.stdout.write("\nRUNNING vite build ...\n");
  const result = spawnSync("npx", ["vite", "build"], {
    cwd: root,
    env: { ...process.env, NODE_OPTIONS },
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
  });
  if (result.error) {
    process.stdout.write(`\nREFUSED: could not start vite build: ${result.error.message}\n`);
    process.exit(2);
  }
  const output = `${result.stdout || ""}${result.stderr || ""}`;
  process.stdout.write(output);

  const scan = scanBuildLog(output);
  if (result.status !== 0) {
    process.stdout.write(`\nBUILD GATE: FAIL — vite build exited ${result.status}\n`);
    process.exit(1);
  }
  if (!scan.ok) {
    process.stdout.write("\nBUILD GATE: FAIL — bundle-boundary finding(s) in the build log:\n");
    for (const f of scan.findings) {
      process.stdout.write(
        `  - ${f.kind}: ${f.module}${f.symbol ? ` (${f.symbol})` : ""} imported by ${f.importer || "(importer not printed: search the log above)"}\n`,
      );
    }
    process.stdout.write(
      "A browser build must not reach Node built-ins. Move the import into a *.server.ts module or out of the client graph.\n",
    );
    process.exit(1);
  }
  process.stdout.write(
    "\nBUILD GATE: OK — vite build succeeded and the log has no bundle-boundary findings.\n",
  );
  process.exit(0);
}

if (require.main === module) main();

module.exports = {
  scanBuildLog,
  checkMemory,
  parseMemAvailableBytes,
  MIN_FREE_BYTES,
  NODE_OPTIONS,
};
