import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const SCRIPT = "scripts/validate-trend-json.mjs";
let dir: string;

const run = (file: string, args: string[] = []) =>
  spawnSync("node", [SCRIPT, file, ...args], { encoding: "utf8" });

const write = (name: string, doc: unknown) => {
  const p = join(dir, name);
  writeFileSync(p, JSON.stringify(doc));
  return p;
};

const validDoc = () => ({
  generatedAt: new Date().toISOString(),
  windowN: null,
  runsConsidered: 3,
  runsTotal: 3,
  top: [
    {
      step: "s1",
      runs: 1,
      attempts: 1,
      timeouts: 0,
      avgTimeoutRate: 0,
      latestTimeoutRate: 0,
      regression: false,
    },
  ],
  regressions: [],
});

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "trend-"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("validate-trend-json --strict", () => {
  it("passes on a clean doc without --strict and with --strict", () => {
    const p = write("ok.json", validDoc());
    expect(run(p).status).toBe(0);
    expect(run(p, ["--strict"]).status).toBe(0);
  });

  it("warning-only doc: exit 0 without --strict, exit 2 with --strict", () => {
    const doc = { ...validDoc(), top: [], runsConsidered: 0 };
    const p = write("warn.json", doc);

    const lenient = run(p);
    expect(lenient.status).toBe(0);
    expect(lenient.stderr).toMatch(/WARN/);

    const strict = run(p, ["--strict"]);
    expect(strict.status).toBe(2);
    expect(strict.stderr).toMatch(/FATAL/);
    expect(strict.stderr).toMatch(/\$\.top: empty array/);
    expect(strict.stderr).toMatch(/\$\.runsConsidered: 0/);
  });

  it("reports ALL schema mismatches together (not just the first)", () => {
    const doc = {
      generatedAt: 123, // wrong: number
      windowN: "20", // wrong: string
      runsConsidered: "x", // wrong
      runsTotal: 5,
      top: [
        {
          step: 1,
          runs: "n",
          attempts: 1,
          timeouts: 0,
          avgTimeoutRate: 0,
          latestTimeoutRate: 0,
          regression: "no",
        },
      ],
      regressions: [{ step: "x", latest: "y", avg: 1, runs: 1 }],
    };
    const p = write("bad.json", doc);
    const r = run(p, ["--strict"]);
    expect(r.status).toBe(2);
    const out = r.stderr;
    for (const field of [
      "$.generatedAt",
      "$.windowN",
      "$.runsConsidered",
      "$.top[0].step",
      "$.top[0].runs",
      "$.top[0].regression",
      "$.regressions[0].latest",
    ]) {
      expect(out).toContain(field);
    }
  });
});
