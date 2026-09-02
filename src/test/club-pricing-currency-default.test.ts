import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("T003: Club Fee Plan Default Currency", () => {
  const manageSrc = readFileSync("src/routes/clubs_.$clubId.manage.tsx", "utf8");

  it("proves club fee-plan draft defaults to MYR, not SGD", () => {
    // NEGATIVE CONTROL: Must NOT default to SGD
    expect(manageSrc).not.toMatch(/EMPTY:\s*PlanDraft\s*=\s*\{[\s\S]*?currency:\s*["']SGD["']/);
    
    // TARGET: Must default to MYR
    expect(manageSrc).toMatch(/EMPTY:\s*PlanDraft\s*=\s*\{[\s\S]*?currency:\s*["']MYR["']/);
  });

  it("verifies zero club pricing surfaces emit a non-MYR default currency", () => {
    const feeFiles = [
      "src/routes/clubs_.$clubId.manage.tsx",
      "src/components/clubs/ClubFeeJoinSheet.tsx",
    ];

    for (const file of feeFiles) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toContain('currency: "SGD"');
      expect(src).not.toContain("currency = 'SGD'");
      expect(src).not.toContain('currency = "SGD"');
    }
  });
});
