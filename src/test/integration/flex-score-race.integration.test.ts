import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const migration = read("supabase/migrations/20260618020703_4fd10f63-9c20-4f66-8145-d29a7817e3d6.sql");
const functions = read("src/lib/flex-leagues.functions.ts");

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`export const ${name}`);
  expect(start, `missing ${name}`).toBeGreaterThan(-1);
  const after = source.slice(start);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("conflicting flex score reports", () => {
  const report = functionBody(functions, "reportFlexResult");

  it("has one database-owned result slot per match", () => {
    expect(migration).toMatch(/match_id uuid NOT NULL UNIQUE REFERENCES public\.flex_matches/);
  });

  it("creates the canonical pending result before changing the match lifecycle", () => {
    const resultInsertAt = report.indexOf('.from("flex_match_results").insert');
    const matchUpdateAt = report.indexOf('.from("flex_matches").update({ status: "reported" })');
    expect(resultInsertAt).toBeGreaterThan(-1);
    expect(matchUpdateAt).toBeGreaterThan(resultInsertAt);
    expect(report).toContain('status: "pending_confirm"');
  });

  it("therefore rejects the duplicate conflicting report without overwriting the first", () => {
    expect(report).toContain("if (e1) throw new Error(e1.message)");
  });
});
