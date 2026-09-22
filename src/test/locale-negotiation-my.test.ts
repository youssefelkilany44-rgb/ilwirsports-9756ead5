import { describe, expect, it } from "vitest";
import { negotiateLocale, COUNTRIES, ALL_LOCALES, DEFAULT_LOCALE } from "@/lib/locales";

/**
 * P2 — MY-market language negotiation.
 *
 * The Malaysia profile declares supportedLangs ["en","ms"], but a Malaysian
 * visitor whose browser sends `ms-MY` / `ms` with no country hint used to
 * miss step 1 (there is no `ms-my` locale code — MY only builds `en-my`)
 * and then fall through step 3's language-only scan, which resolves `ms`
 * against whichever country first declared it (SG) — landing on `ms-SG`.
 * A Malaysian got a Singapore locale, or English, never their own Malay.
 */
describe("P2 · MY locale negotiation", () => {
  it("the Malaysia profile really does support Malay", () => {
    const my = COUNTRIES.find((c) => c.country === "MY");
    expect(my).toBeTruthy();
    expect(my!.supportedLangs).toContain("ms");
  });

  it("a Malay-speaking Malaysian (ms-MY, no country hint) gets ms-MY", () => {
    const got = negotiateLocale({ navLangs: ["ms-MY", "ms"] });
    expect(got.code).toBe("ms-MY");
  });

  it("plain `ms` with no hint never lands on another market's Malay", () => {
    const got = negotiateLocale({ navLangs: ["ms"] });
    expect(got.code).not.toBe("ms-SG");
  });

  it("country hint MY + Malay still resolves to ms-MY", () => {
    const got = negotiateLocale({ navLangs: ["ms"], countryHint: "MY" });
    expect(got.code).toBe("ms-MY");
  });

  it("English Malaysians are unchanged (en-MY)", () => {
    expect(negotiateLocale({ navLangs: ["en-MY", "en"] }).code).toBe("en-MY");
    expect(negotiateLocale({ navLangs: ["en"] }).code).toBe("en-MY");
  });

  it("unknown languages still fall back to the canonical default", () => {
    expect(negotiateLocale({ navLangs: ["xx-YY"] }).code).toBe(DEFAULT_LOCALE.code);
    expect(negotiateLocale({ navLangs: [] }).code).toBe(DEFAULT_LOCALE.code);
  });

  it("every negotiable result is a real locale in the registry", () => {
    const codes = new Set(ALL_LOCALES.map((l) => l.code));
    for (const navLangs of [["ms-MY"], ["zh-SG"], ["ar-AE"], ["en-US"], ["fr-FR"], ["ja-JP"]]) {
      expect(codes.has(negotiateLocale({ navLangs }).code), navLangs.join(",")).toBe(true);
    }
  });
});
