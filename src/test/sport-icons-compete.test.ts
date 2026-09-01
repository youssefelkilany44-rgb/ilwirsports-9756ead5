import { describe, expect, it } from "vitest";
import { sportIcon } from "@/lib/sport-icons";

/**
 * T021 — every Compete gateway carries its sport's identity (FR-062, US4).
 *
 * A gateway that falls through to the 📍 default pin has no sport identity.
 * `padel` was missing entirely — no existing key is a substring of "padel" —
 * so it silently rendered the pin.
 */

const DEFAULT = "📍";

describe("sport icons for the Compete gateways", () => {
  it.each(["badminton", "tennis", "padel", "pickleball", "football", "futsal"])(
    "%s resolves to a non-default glyph",
    (slug) => {
      const icon = sportIcon(slug);
      expect(icon).not.toBe(DEFAULT);
      expect(icon.length).toBeGreaterThan(0);
    },
  );

  it("each gateway sport resolves to its own expected glyph", () => {
    expect(sportIcon("badminton")).toBe("🏸");
    expect(sportIcon("tennis")).toBe("🎾");
    expect(sportIcon("padel")).toBe("🎾");
    expect(sportIcon("pickleball")).toBe("🏓");
    expect(sportIcon("football")).toBe("⚽");
    expect(sportIcon("futsal")).toBe("⚽");
  });
});
