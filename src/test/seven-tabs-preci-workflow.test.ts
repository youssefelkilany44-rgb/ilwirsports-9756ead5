/**
 * End-to-end test for the preci workflow step.
 *
 * The GitHub Actions job runs `node scripts/seven-tabs-preci.mjs --dry-run --strict`
 * and then uploads `.trend/preci-summary.md` as an artifact (see
 * `.github/workflows/seven-tabs-smoke.yml`, "Upload trend.json" step which
 * includes `.trend/preci-summary.md` in its `path:`).
 *
 * We can't spin up GH Actions from a unit test, so this test exercises the
 * exact command the workflow invokes, against a temp artifact dir, and asserts:
 *   1. The summary file is produced at the path the workflow uploads.
 *   2. The summary contains the cache hit/miss line with a human-readable reason.
 *   3. Re-running with no input changes flips the cache line from miss → hit.
 *   4. The workflow's artifact `path:` list still references the summary.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

let work: string;
let artDir: string;
let trendDir: string;
let summary: string;

const runPreci = (extraArgs: string[] = []) =>
  spawnSync(
    "node",
    [join(process.cwd(), "scripts/seven-tabs-preci.mjs"), "--dry-run", "--strict", ...extraArgs],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        SEVEN_TABS_ARTIFACT_DIR: artDir,
        SEVEN_TABS_TREND_DIR: trendDir,
        SEVEN_TABS_PRECI_SUMMARY: summary,
      },
    },
  );

beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), "preci-wf-"));
  artDir = join(work, "test-results/seven-tabs");
  trendDir = join(work, ".trend");
  summary = join(trendDir, "preci-summary.md");
  mkdirSync(artDir, { recursive: true });
  mkdirSync(join(work, "test-results"), { recursive: true });
  // Minimal stand-ins for the required artifacts.
  writeFileSync(join(artDir, "backend-errors.json"), "[]");
  writeFileSync(join(artDir, "retry-stats.json"), JSON.stringify({ steps: [] }));
  writeFileSync(join(work, "test-results/trace.zip"), "x");
});

afterAll(() => rmSync(work, { recursive: true, force: true }));

describe("seven-tabs preci workflow step (e2e)", () => {
  it("produces .trend/preci-summary.md (the artifact uploaded by the workflow)", () => {
    runPreci();
    expect(existsSync(summary)).toBe(true);
    const md = readFileSync(summary, "utf8");
    expect(md).toMatch(/^# Seven-tabs preflight summary/m);
    expect(md).toMatch(/Mode: \*\*dry-run\*\*/);
  });

  it("includes cache hit/miss details with a human-readable reason", () => {
    const md = readFileSync(summary, "utf8");
    // The "Cache:" bullet must be present and report miss + reason on first run.
    const cacheLine = md.split("\n").find((l) => l.startsWith("- Cache:"));
    expect(cacheLine, "missing `- Cache:` line in summary").toBeTruthy();
    expect(cacheLine!).toMatch(/\*\*miss\*\*/);
    expect(cacheLine!).toMatch(/no prior cache entry|trend\.json missing/);
    // Per-step row for the dry-run cache evaluation step.
    expect(md).toMatch(/Evaluate trend\.json cache \(dry-run\)/);
    expect(md).toMatch(/would regenerate/);
  });

  it("flips cache miss → hit once trend.json + cache file exist with same inputs", () => {
    // Seed a matching cache + trend.json by hashing the same way the script does.
    const { createHash } = require("node:crypto") as typeof import("node:crypto");
    const { statSync } = require("node:fs") as typeof import("node:fs");
    const inputs = [join(artDir, "retry-stats.json"), join(artDir, "backend-errors.json")].sort();
    const h = createHash("sha256");
    for (const f of inputs) {
      const s = statSync(f);
      h.update(`${f}:${s.size}:${s.mtimeMs}\n`);
    }
    mkdirSync(trendDir, { recursive: true });
    writeFileSync(join(trendDir, ".cache.json"), JSON.stringify({ inputHash: h.digest("hex") }));
    writeFileSync(
      join(trendDir, "trend.json"),
      JSON.stringify({
        generatedAt: new Date().toISOString(),
        windowN: null,
        runsConsidered: 1,
        runsTotal: 1,
        top: [
          {
            step: "s",
            runs: 1,
            attempts: 1,
            timeouts: 0,
            avgTimeoutRate: 0,
            latestTimeoutRate: 0,
            regression: false,
          },
        ],
        regressions: [],
      }),
    );

    runPreci();
    const md = readFileSync(summary, "utf8");
    const cacheLine = md.split("\n").find((l) => l.startsWith("- Cache:"))!;
    expect(cacheLine).toMatch(/\*\*hit\*\*/);
    expect(cacheLine).toMatch(/inputs unchanged \+ trend\.json present/);
    expect(md).toMatch(/would skip regen/);
  });

  it("workflow uploads preci-summary.md under the seven-tabs-trend artifact", () => {
    const wf = readFileSync(".github/workflows/seven-tabs-smoke.yml", "utf8");
    // The upload step must list .trend/preci-summary.md in its path block.
    expect(wf).toMatch(/name:\s*seven-tabs-trend[\s\S]{0,400}\.trend\/preci-summary\.md/);
    // And the annotation step that fails the check must exist.
    expect(wf).toMatch(/Annotate PR with preflight summary/);
  });
});
