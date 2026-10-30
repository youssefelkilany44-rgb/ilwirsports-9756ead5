import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// T088 / SC-013 — the standing measure must stay a measure: rows must name a
// real journey, and the stated count must equal the rows. A ledger that drifts
// from its own rule is prose, not a number you can trust.
const ROOT = process.cwd();
const LEDGER = resolve(
  ROOT,
  "specs/007-launch-readiness-programme/evidence/sc-013-user-reported-regressions.md",
);
const CUJ = resolve(ROOT, "specs/007-launch-readiness-programme/cuj.md");

const ledger = readFileSync(LEDGER, "utf8");
const cujIds = new Set(
  [...readFileSync(CUJ, "utf8").matchAll(/^\| (CUJ-\d) /gm)].map((m) => m[1]),
);

function ledgerRows(md: string): string[][] {
  return md
    .split("\n")
    .filter((line) => /^\| \d+ \|/.test(line))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    );
}

function statedCount(md: string): number | null {
  const m = /\*\*Count: (\d+)\.\*\*/.exec(md);
  return m ? Number(m[1]) : null;
}

describe("T088 / SC-013: the standing measure is well-formed", () => {
  it("states a numeric count", () => {
    expect(statedCount(ledger)).not.toBeNull();
  });

  it("the stated count equals the number of ledger rows", () => {
    expect(ledgerRows(ledger).length).toBe(statedCount(ledger));
  });

  it("every row names a CUJ that exists in cuj.md", () => {
    for (const row of ledgerRows(ledger)) {
      expect(cujIds.has(row[2]), `unknown journey "${row[2]}"`).toBe(true);
    }
  });

  it("every row carries all six columns", () => {
    for (const row of ledgerRows(ledger)) {
      expect(row.length, `row is short: ${row.join(" | ")}`).toBe(6);
    }
  });

  it("keeps the four-part definition, so a future row can be judged", () => {
    for (const clause of [
      "A real person",
      "broke one of the eight named journeys",
      "The report reached us",
      "live on a published build, not only on a local branch",
    ]) {
      expect(ledger).toContain(clause);
    }
  });

  it("negative control: an unknown journey id is not in the cuj set", () => {
    expect(cujIds.has("CUJ-9")).toBe(false);
    expect(cujIds.size).toBe(8);
  });
});
