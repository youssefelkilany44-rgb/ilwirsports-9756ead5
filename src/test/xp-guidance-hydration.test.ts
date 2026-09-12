import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const SOURCE = readFileSync("src/components/common/XpGuidanceCard.tsx", "utf8");

describe("XP guidance hydration boundary", () => {
  it("defers the persisted dismissal read until after the first render", () => {
    expect(SOURCE).toContain("const [dismissed, setDismissed] = useState(false)");
    expect(SOURCE).toContain('setDismissed(window.localStorage.getItem(key) === "1")');
    expect(SOURCE).not.toMatch(/const initial =[^\n]*localStorage\.getItem/);
  });
});
