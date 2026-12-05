// R174 locked global layout direction to LTR across all 8 locales while
// <html lang> keeps the locale. Tailwind v4's built-in `rtl:` variant compiles
// to :dir(rtl), which Lightning CSS expands into a :lang() list (ar, ur, he,
// fa, ...) in the production build — so every `rtl:*` utility fired on all
// Arabic pages despite the LTR layout (the checkout BackButton arrow pointed
// right). The variant must key off an explicit dir="rtl" ancestor only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("rtl: variant is locked to explicit dir=rtl", () => {
  it("styles.css overrides the built-in rtl variant with a dir-only selector", () => {
    // Arrange
    const css = read("src/styles.css");
    // Act
    const override = css.match(/@custom-variant rtl \(([^;]*)\);/);
    // Assert: the override exists and never keys off language, only dir="rtl"
    expect(override, "styles.css must override the rtl variant").not.toBeNull();
    expect(override?.[1]).toContain('[dir="rtl"]');
    expect(override?.[1]).not.toContain(":dir(");
    expect(override?.[1]).not.toContain(":lang(");
  });

  it("directional icons keep the rtl variant so explicit dir=rtl islands still mirror", () => {
    // Arrange
    const backButton = read("src/components/navigation/BackButton.tsx");
    // Act
    const usesRtlVariant = backButton.includes("rtl:rotate-180");
    // Assert
    expect(usesRtlVariant).toBe(true);
  });
});
