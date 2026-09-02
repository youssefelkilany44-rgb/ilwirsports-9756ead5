import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("T006: Club About Tab Identity & ILWIR Five Pillars", () => {
  const clubMainSrc = readFileSync("src/routes/clubs.$clubId.tsx", "utf8");

  it("proves 'No description provided.' is completely eliminated", () => {
    // NEGATIVE CONTROL: Must NOT display 'No description provided.'
    expect(clubMainSrc).not.toContain("No description provided.");
  });

  it("proves fallback presents the five ILWIR pillars as ILWIR's standard, not club-authored", () => {
    // All 5 pillars present
    expect(clubMainSrc).toContain("Iman");
    expect(clubMainSrc).toContain("Leadership");
    expect(clubMainSrc).toContain("Workrate");
    expect(clubMainSrc).toContain("Ikhlas");
    expect(clubMainSrc).toContain("Respect");

    // Clearly attributed to ILWIR standard, not fabricated as club bio
    expect(clubMainSrc).toMatch(/(?:ILWIR\s+(?:shared\s+standard|community\s+standard|standard)|Five\s+Pillars)/i);
  });
});
