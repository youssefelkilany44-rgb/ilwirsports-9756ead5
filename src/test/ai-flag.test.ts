import { describe, it, expect } from "vitest";
import {
  aiRecommendationsEnabled,
  envFlagEnabled,
  receiptAiAnalysisEnabled,
  AI_RECOMMENDATIONS_FLAG,
  RECEIPT_AI_FLAG,
} from "@/lib/ai-flag.server";

describe("AI flags", () => {
  it("defaults off when nothing is set", () => {
    expect(receiptAiAnalysisEnabled({})).toBe(false);
    expect(aiRecommendationsEnabled({})).toBe(false);
  });

  it("is off for anything that is not an explicit yes", () => {
    for (const v of ["", " ", "false", "0", "off", "no", "disabled", "TRUE?", "maybe"]) {
      expect(envFlagEnabled("X", { X: v })).toBe(false);
    }
  });

  it("is on only for an explicit yes, whatever the case or padding", () => {
    for (const v of ["true", "TRUE", " 1 ", "yes", "On"]) {
      expect(envFlagEnabled("X", { X: v })).toBe(true);
    }
  });

  it("reads its own variable and ignores the other flag", () => {
    expect(receiptAiAnalysisEnabled({ [RECEIPT_AI_FLAG]: "true" })).toBe(true);
    expect(aiRecommendationsEnabled({ [RECEIPT_AI_FLAG]: "true" })).toBe(false);
    expect(aiRecommendationsEnabled({ [AI_RECOMMENDATIONS_FLAG]: "true" })).toBe(true);
    expect(receiptAiAnalysisEnabled({ [AI_RECOMMENDATIONS_FLAG]: "true" })).toBe(false);
  });
});
