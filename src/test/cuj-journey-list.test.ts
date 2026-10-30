import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// T071 / FR-039 — the CUJ list must name exactly eight journeys, and every route
// file it names must exist in the route tree. A name that does not resolve to a
// real file is a broken journey, not a documentation nit.
const ROOT = process.cwd();
const CUJ_FILE = resolve(ROOT, "specs/007-launch-readiness-programme/cuj.md");

function journeyRows(md: string): string[] {
  return md.split("\n").filter((line) => /^\| CUJ-\d /.test(line));
}

describe("T071 / FR-039: the CUJ list names exactly eight real journeys", () => {
  const md = readFileSync(CUJ_FILE, "utf8");
  const rows = journeyRows(md);

  it("names exactly eight journeys, CUJ-1 through CUJ-8", () => {
    const ids = rows.map((r) => r.match(/^\| (CUJ-\d)/)?.[1]);
    expect(ids).toEqual(["CUJ-1", "CUJ-2", "CUJ-3", "CUJ-4", "CUJ-5", "CUJ-6", "CUJ-7", "CUJ-8"]);
  });

  it("each journey names at least one route file that exists in src/routes", () => {
    for (const row of rows) {
      const id = row.match(/^\| (CUJ-\d)/)?.[1];
      const cells = row.split("|").map((c) => c.trim());
      const routeCell = cells[5] ?? "";
      const files = [...routeCell.matchAll(/`([^`]+\.tsx?)`/g)].map((m) => m[1]);

      expect(files.length, `${id} names at least one route file`).toBeGreaterThan(0);
      for (const f of files) {
        expect(existsSync(resolve(ROOT, "src/routes", f)), `${id} -> src/routes/${f}`).toBe(true);
      }
    }
  });

  it("negative control: a nonexistent route file would be caught by the same check", () => {
    expect(existsSync(resolve(ROOT, "src/routes", "__no_such_journey_route__.tsx"))).toBe(false);
  });
});
