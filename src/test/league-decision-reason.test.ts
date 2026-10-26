/**
 * Spec 024 T026 (FR-021, SC-006): every staff decision carries a reason of at least 8 characters
 * after trimming. The same rule runs in the M2 RPC (league_staff_decide_sheet), so the UI refuses
 * a short reason before a request leaves the browser and the database refuses it again.
 */
import { describe, expect, it } from "vitest";
import {
  DECISION_REASON_MIN_LENGTH,
  validateDecisionReason,
} from "@/lib/leagues/decision-reason";

describe("validateDecisionReason (T026)", () => {
  it("requires 8 characters", () => {
    expect(DECISION_REASON_MIN_LENGTH).toBe(8);
  });

  it("refuses a 7-character reason", () => {
    const result = validateDecisionReason("abcdefg");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("reason_too_short");
  });

  it("accepts an 8-character reason and returns it trimmed", () => {
    expect(validateDecisionReason("abcdefgh")).toEqual({ ok: true, reason: "abcdefgh" });
  });

  it("counts characters after trimming, not the raw text", () => {
    const padded = validateDecisionReason("   abc   ");
    expect(padded.ok).toBe(false);

    const ok = validateDecisionReason("  Stepped down  ");
    expect(ok).toEqual({ ok: true, reason: "Stepped down" });
  });

  it("refuses an empty, blank or missing reason as required", () => {
    for (const input of ["", "    ", null, undefined]) {
      const result = validateDecisionReason(input);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("reason_required");
    }
  });

  it("counts code points so emoji match the database char_length", () => {
    // Seven emoji: seven code points (fourteen UTF-16 units). The database counts seven.
    expect(validateDecisionReason("🙂🙂🙂🙂🙂🙂🙂").ok).toBe(false);
    // Eight emoji: eight code points, accepted.
    expect(validateDecisionReason("🙂🙂🙂🙂🙂🙂🙂🙂").ok).toBe(true);
  });
});
