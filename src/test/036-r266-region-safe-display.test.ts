import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { mayServeApprovedInlineDisplay, parseTrustedAdCountry } from "@/lib/publisher-display-policy";
const src = (p: string) => readFileSync(p, "utf8");

describe("Spec036 R266 unobtrusive region-scoped inline ads", () => {
  it("defaults to narrow MY region without fabricating consent", () => {
    expect(mayServeApprovedInlineDisplay(null, "MY")).toBe(true);
    expect(mayServeApprovedInlineDisplay(null, "GB")).toBe(false);
    expect(mayServeApprovedInlineDisplay(null, "DE")).toBe(false);
    expect(mayServeApprovedInlineDisplay(null, "CH")).toBe(false);
    expect(mayServeApprovedInlineDisplay(null, "US")).toBe(false);
    expect(mayServeApprovedInlineDisplay(null, null)).toBe(false);
  });
  it("honors explicit opt-out in every country, and explicitly allowed ads", () => {
    for (const country of ["MY", "GB", "US", null]) {
      expect(mayServeApprovedInlineDisplay("denied", country)).toBe(false);
      expect(mayServeApprovedInlineDisplay("granted", country)).toBe(true);
    }
  });
  it("rejects unknown, spoof-style or invalid country and NEVER guesses from locale", () => {
    expect(parseTrustedAdCountry("my")).toBe("MY");
    expect(parseTrustedAdCountry("T1")).toBeNull();
    expect(parseTrustedAdCountry("XX")).toBeNull();
    expect(parseTrustedAdCountry("MY,GB")).toBeNull();
    expect(parseTrustedAdCountry("")).toBeNull();
    expect(parseTrustedAdCountry(null)).toBeNull();
  });
  it("does not synthesize permission for AdSense, Meta pixels or intrusive publishers", () => {
    const loader = src("src/components/ads/AdSenseLoader.tsx");
    const root = src("src/routes/__root.tsx");
    const monetag = src("src/components/ads/MonetagVignetteLive.tsx");
    expect(loader).toContain('return getStoredAdsChoice() === "granted" ? "granted" : "denied"');
    expect(root).toContain('getAdsConsent() !== "granted"');
    expect(monetag).toContain('getAdsConsent() !== "granted"');
    expect(root).toContain('headers?.get("cf-ipcountry")');
    expect(root).toContain('AdRegionContext.Provider value={adCountry}');
  });
  it("integrates only real Adcash Display, never silently runs AutoTag", () => {
    const slot = src("src/components/ads/AdcashDisplaySlot.tsx");
    const choices = src("src/components/ads/AdvertisingChoices.tsx");
    expect(slot).toContain("mayServeApprovedInlineDisplay(getStoredAdsChoice(), edgeCountry)");
    expect(slot).toContain("getStoredAdsChoice()");
    expect(slot).not.toContain("runAutoTag(");
    expect(slot).toContain("runBanner?");
    expect(choices).toContain('choice === "denied"');
    expect(choices).toContain('role="status"');
  });
});
