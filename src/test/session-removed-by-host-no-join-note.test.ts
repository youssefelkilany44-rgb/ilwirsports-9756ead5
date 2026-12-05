import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("removed-by-host state", () => {
  it("does not show the 'you will join instantly' access note to a removed player", () => {
    const src = readFileSync(join(__dirname, "../routes/sessions.$sessionId.tsx"), "utf8");
    const at = src.indexOf("getJoinStateCopy({");
    expect(at).toBeGreaterThan(0);
    const head = src.slice(Math.max(0, at - 400), at);
    expect(head).toContain("!removedByHost &&");
  });
});
