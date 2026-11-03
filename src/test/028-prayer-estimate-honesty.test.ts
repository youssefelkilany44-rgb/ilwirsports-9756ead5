import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";

describe("estimated prayer-time disclosure", () => {
  it("does not present an invented numeric difference from official times in any supported locale", () => {
    for (const locale of ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const) {
      const disclosure = translate(locale, "deen.debug.estimated", { offsets: "0, 1, 2" });
      expect(disclosure).not.toMatch(/1\s*[–-]\s*5|\{offsets\}|0, 1, 2/);
      expect(disclosure.length).toBeGreaterThan(10);
    }
  });
});
