import { describe, it, expect } from "vitest";
import { receiptAiAnalysisEnabled, RECEIPT_AI_FLAG } from "@/lib/receipt-ai-flag.server";

describe("receipt AI flag", () => {
  it("is off when the variable is absent", () => {
    expect(receiptAiAnalysisEnabled({})).toBe(false);
  });

  it("is off for anything that is not an explicit yes", () => {
    for (const v of ["", " ", "false", "0", "off", "no", "disabled", "TRUE?"]) {
      expect(receiptAiAnalysisEnabled({ [RECEIPT_AI_FLAG]: v })).toBe(false);
    }
  });

  it("is on only for an explicit yes, whatever the case or padding", () => {
    for (const v of ["true", "TRUE", " 1 ", "yes", "On"]) {
      expect(receiptAiAnalysisEnabled({ [RECEIPT_AI_FLAG]: v })).toBe(true);
    }
  });
});
