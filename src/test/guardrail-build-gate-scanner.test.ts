/**
 * Guardrail: the build-gate log scanner must catch the bundle-boundary failures that
 * tsc, unit tests and review-diff cannot see (incident 2026-10-26).
 *
 * `vite build` printed a browser-externalization warning and then failed with
 * `"createHash" is not exported by "__vite-browser-external"`. The scanner in
 * scripts/build-gate.cjs is what turns those log lines into a failing gate. This test
 * pins the scanner against the real sample lines so it cannot silently stop matching.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
// The gate is a CommonJS script; requiring it must not run a build (main() is guarded).
const gate = require("../../scripts/build-gate.cjs") as {
  scanBuildLog: (text: string) => {
    ok: boolean;
    findings: Array<{
      kind: string;
      module: string;
      symbol: string | null;
      importer: string | null;
    }>;
  };
  checkMemory: (input: {
    meminfoText: string | null;
    freemem: number | null;
    minBytes?: number;
  }) => {
    ok: boolean;
    source: string | null;
    effectiveBytes: number | null;
  };
  parseMemAvailableBytes: (text: string | null) => number | null;
  MIN_FREE_BYTES: number;
};

const GB = 1024 ** 3;

describe("build-gate scanner: real 2026-10-26 failure lines", () => {
  it("flags the browser-externalization warning and names the importer", () => {
    const log = [
      "vite v6 building for production...",
      'Module "node:crypto" has been externalized for browser compatibility, imported by "src/lib/session-article/automation.server.ts". See https://vite.dev/guide/troubleshooting.html#module-externalized-for-browser-compatibility for more details.',
    ].join("\n");
    const r = gate.scanBuildLog(log);
    expect(r.ok).toBe(false);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({
      kind: "externalized",
      module: "node:crypto",
      importer: "src/lib/session-article/automation.server.ts",
    });
  });

  it("flags the 'is not exported by __vite-browser-external' build error", () => {
    const log =
      '"createHash" is not exported by "__vite-browser-external", imported by "src/lib/session-article/automation.server.ts"';
    const r = gate.scanBuildLog(log);
    expect(r.ok).toBe(false);
    expect(r.findings[0]).toMatchObject({
      kind: "not-exported",
      symbol: "createHash",
      module: "__vite-browser-external",
      importer: "src/lib/session-article/automation.server.ts",
    });
  });

  it("also catches the unquoted wording used in the owner's report", () => {
    const r = gate.scanBuildLog("createHash is not exported by __vite-browser-external");
    expect(r.ok).toBe(false);
    expect(r.findings[0].kind).toBe("not-exported");
  });

  it("strips an absolute build path down to the repo-relative src/ path", () => {
    const r = gate.scanBuildLog(
      'Module "node:crypto" has been externalized for browser compatibility, imported by "/home/user/ilwirsports-9756ead5/src/lib/session-article/automation.server.ts".',
    );
    expect(r.findings[0].importer).toBe("src/lib/session-article/automation.server.ts");
  });

  it("de-duplicates repeated identical findings", () => {
    const line =
      'Module "node:crypto" has been externalized for browser compatibility, imported by "src/lib/x.ts".';
    const r = gate.scanBuildLog([line, line].join("\n"));
    expect(r.findings).toHaveLength(1);
  });
});

describe("build-gate scanner: clean logs pass", () => {
  it("passes a normal successful build log", () => {
    const log = [
      "vite v6.3.5 building for production...",
      "transforming...",
      "✓ 3412 modules transformed.",
      "dist/assets/index-BcD3f9.js   512.34 kB │ gzip: 150.10 kB",
      "✓ built in 41.22s",
    ].join("\n");
    expect(gate.scanBuildLog(log)).toEqual({ ok: true, findings: [] });
  });

  it("passes an empty log", () => {
    expect(gate.scanBuildLog("")).toEqual({ ok: true, findings: [] });
  });

  it("does not flag a chunk-size warning that merely mentions a server module by name", () => {
    const log =
      "(!) Some chunks are larger than 500 kB after minification. src/lib/admin.functions.ts";
    expect(gate.scanBuildLog(log).ok).toBe(true);
  });
});

describe("build-gate memory check (refuses below 10 GB)", () => {
  it("the threshold is 10 GiB", () => {
    expect(gate.MIN_FREE_BYTES).toBe(10 * GB);
  });

  it("parses MemAvailable from /proc/meminfo text", () => {
    const meminfo =
      "MemTotal:       16000000 kB\nMemFree:         1000000 kB\nMemAvailable:   12582912 kB\n";
    expect(gate.parseMemAvailableBytes(meminfo)).toBe(12 * GB);
  });

  it("allows the build when MemAvailable is at least 10 GiB", () => {
    const r = gate.checkMemory({ meminfoText: "MemAvailable: 11534336 kB", freemem: 2 * GB });
    expect(r.ok).toBe(true);
    expect(r.source).toBe("MemAvailable");
  });

  it("refuses when MemAvailable is below 10 GiB, even if os.freemem() looks large", () => {
    const r = gate.checkMemory({ meminfoText: "MemAvailable: 9437184 kB", freemem: 20 * GB });
    expect(r.ok).toBe(false);
  });

  it("falls back to os.freemem() when /proc/meminfo cannot be read", () => {
    expect(gate.checkMemory({ meminfoText: null, freemem: 12 * GB }).ok).toBe(true);
    expect(gate.checkMemory({ meminfoText: null, freemem: 4 * GB }).ok).toBe(false);
  });

  it("refuses when neither source can be read", () => {
    expect(gate.checkMemory({ meminfoText: null, freemem: null }).ok).toBe(false);
  });
});
