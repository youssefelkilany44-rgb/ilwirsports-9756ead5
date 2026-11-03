import { describe, expect, it } from "vitest";
import {
  SAFE_SESSION_MOTIVATIONS,
  selectSessionMotivation,
} from "@/lib/session-motivation-labels";

describe("session motivation truth", () => {
  it("never renders generated claims about attendance, payment, or a host's trust", () => {
    for (const claim of [
      "Squad is almost complete",
      "Host's attendance trust is high",
      "Everyone has paid",
      "Only one spot left",
    ]) {
      expect(SAFE_SESSION_MOTIVATIONS).toContain(selectSessionMotivation("session-1", claim));
      expect(selectSessionMotivation("session-1", claim)).not.toBe(claim);
    }
  });

  it("permits only an exact curated encouragement and falls back deterministically", () => {
    const approved = SAFE_SESSION_MOTIVATIONS[0];
    expect(selectSessionMotivation("session-1", ` ${approved} `)).toBe(approved);
    expect(selectSessionMotivation("session-1", null)).toBe(
      selectSessionMotivation("session-1", { arbitrary: true }),
    );
    for (let i = 0; i < 100; i += 1) {
      expect(SAFE_SESSION_MOTIVATIONS).toContain(selectSessionMotivation(`session-${i}`, undefined));
    }
  });
});
