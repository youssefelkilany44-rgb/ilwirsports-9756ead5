import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseAdcashDisplayZoneId, resolvePublicAdSettings } from "@/lib/ad-provider";
import { ADCASH_OWNER_DISPLAY_ZONE, ADCASH_DISPLAY_SIZE } from "@/components/ads/AdcashDisplaySlot";

const src = (path: string) => readFileSync(path, "utf8");

describe("Spec036 R265 Adcash visible first paint / bounded no-fill", () => {
  it("reserves the approved banner's native footprint during first provider request, rather than hiding it at 0px", () => {
    const slot = src("src/components/ads/AdcashDisplaySlot.tsx");
    expect(slot).toContain("setIsLoading(true)");
    expect(slot).toContain("hasCreative || isLoading ? ADCASH_DISPLAY_SIZE.height * scale + 24 : 0");
    expect(slot).toContain("window.setTimeout(() => {");
    expect(slot).toContain("setIsLoading(false)");
    expect(slot).toContain("}, 12000)");
    expect(slot).toContain('data-ad-status={hasCreative ? "filled" : isLoading ? "loading" : "empty"}');
    expect(slot).toContain("window.clearTimeout(timeoutId)");
  });
  it("uses owner Display 12481058 and documented Adcash renderIn, not AutoTag", () => {
    const slot = src("src/components/ads/AdcashDisplaySlot.tsx");
    expect(ADCASH_OWNER_DISPLAY_ZONE).toBe("12481058");
    expect(ADCASH_DISPLAY_SIZE).toEqual({width:336, height:280});
    expect(parseAdcashDisplayZoneId(ADCASH_OWNER_DISPLAY_ZONE)).toBe("12481058");
    expect(parseAdcashDisplayZoneId("czvp8ttfqo")).toBeNull();
    expect(slot).toContain('https://acscdn.com/script/aclib.js');
    expect(slot).toContain("aclib?.runBanner?.({ zoneId: actualZone, renderIn:");
    expect(slot).not.toContain("runAutoTag(");
  });
  it("still honors consent and all three publisher approval gates", () => {
    const slot=src("src/components/ads/AdcashDisplaySlot.tsx");
    const root=src("src/routes/__root.tsx");
    const review=src("src/routes/sessions_.$sessionId.review.tsx");
    expect(slot).toContain('mayServeApprovedInlineDisplay(getStoredAdsChoice(), edgeCountry)');
    expect(root).toContain('adNetwork.adcashAccountApproved === true');
    expect(root).toContain('adNetwork.adcashServingEnabled === true');
    expect(review).toContain('adcashAccountApproved === true');
    expect(review).toContain('adcashServingEnabled === true');
    const settings=resolvePublicAdSettings({ad_networks_enabled:["adcash"],adcash_display_zone_id:"12481058",
      adcash_account_approved:true,adcash_ads_enabled:true});
    expect(settings.adcashDisplayZoneId).toBe("12481058");
    expect(settings.adcashAccountApproved).toBe(true);
    expect(settings.adcashServingEnabled).toBe(true);
  });
});
