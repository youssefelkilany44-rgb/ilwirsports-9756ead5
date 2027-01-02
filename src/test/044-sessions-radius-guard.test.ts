// Issue #644 follow-up — tsc narrowing guard in the sessions radius recovery branch.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("044 sessions radius recovery narrowing", () => {
  it("guards radiusKm before using it as a number", () => {
    const src = readFileSync(join(__dirname, "..", "..", "src/routes/_tabs.sessions.tsx"), "utf8");
    expect(src).toContain("radiusKm != null &&");
  });
});
