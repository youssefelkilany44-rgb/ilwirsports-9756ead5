import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { distinctNonNull } from "@/lib/admin-health-tiles.functions";

describe("admin health tiles", () => {
  it("counts distinct signed-in users, ignoring nulls", () => {
    expect(distinctNonNull([{ user_id: "a" }, { user_id: "a" }, { user_id: null }, { user_id: "b" }])).toBe(2);
  });
  it("is admin-gated and excludes admin-console traffic", () => {
    const src = readFileSync("src/lib/admin-health-tiles.functions.ts", "utf8");
    expect(src).toContain('_role: "admin"');
    expect(src).toContain("path.not.like./admin*");
    expect(src).toContain('state: "unavailable"');
  });
  it("is mounted on Mission Control", () => {
    expect(readFileSync("src/routes/admin.index.tsx", "utf8")).toContain("<HealthTiles />");
  });
});
