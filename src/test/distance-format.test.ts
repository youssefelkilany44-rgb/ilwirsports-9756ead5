import { describe, it, expect } from "vitest";
import { formatDistance, awayWord, resolveUnit } from "@/lib/distance";

describe("formatDistance", () => {
  it("returns null for nullish/invalid input", () => {
    expect(formatDistance(null, { locale: "en-US" })).toBeNull();
    expect(formatDistance(undefined, { locale: "en-US" })).toBeNull();
    expect(formatDistance(NaN, { locale: "en-US" })).toBeNull();
  });

  it("formats km with 0.1 precision", () => {
    const out = formatDistance(3.04, { unit: "km", precision: 0.1, locale: "en-US" });
    expect(out).toMatch(/3\.0\s?km/);
  });

  it("rounds km with 0.5 precision", () => {
    const out = formatDistance(3.24, { unit: "km", precision: 0.5, locale: "en-US" });
    // 3.24 → nearest 0.5 = 3.0
    expect(out).toMatch(/3\.0\s?km/);
    const out2 = formatDistance(3.3, { unit: "km", precision: 0.5, locale: "en-US" });
    expect(out2).toMatch(/3\.5\s?km/);
  });

  it("rounds km with 1 precision (whole numbers)", () => {
    const out = formatDistance(3.6, { unit: "km", precision: 1, locale: "en-US" });
    expect(out).toMatch(/^4\s?km/);
    expect(out).not.toMatch(/\./);
  });

  it("converts to miles when unit is mi", () => {
    const out = formatDistance(1.609344, { unit: "mi", precision: 0.1, locale: "en-US" });
    expect(out).toMatch(/1\.0\s?mi/);
  });

  it("auto-resolves miles for en-US locale and km elsewhere", () => {
    expect(resolveUnit("auto", "en-US")).toBe("mi");
    expect(resolveUnit("auto", "fr-FR")).toBe("km");
    expect(resolveUnit("auto", "ms-MY")).toBe("km");
  });

  it("appends localized away wording when away=true", () => {
    const en = formatDistance(2, { unit: "km", precision: 0.1, locale: "en-US", away: true });
    expect(en?.endsWith("away")).toBe(true);

    const ms = formatDistance(2, { unit: "km", precision: 0.1, locale: "ms-MY", away: true });
    expect(ms?.endsWith("jauh")).toBe(true);

    const es = formatDistance(2, { unit: "km", precision: 0.1, locale: "es-ES", away: true });
    expect(es?.endsWith("de distancia")).toBe(true);

    const de = formatDistance(2, { unit: "km", precision: 0.1, locale: "de-DE", away: true });
    expect(de?.endsWith("entfernt")).toBe(true);
  });

  it("omits away wording when away is false/omitted", () => {
    const out = formatDistance(2, { unit: "km", precision: 0.1, locale: "en-US" });
    expect(out).not.toMatch(/away/);
  });

  it("awayWord returns sensible defaults", () => {
    expect(awayWord("en-US")).toBe("away");
    expect(awayWord("fr-FR")).toBe("de distance");
    expect(awayWord("xx-XX")).toBe("away");
  });
});
