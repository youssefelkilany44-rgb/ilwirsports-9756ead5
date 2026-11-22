import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseAdcashDisplayZoneId, resolvePublicAdSettings } from "@/lib/ad-provider";
import { ADCASH_DISPLAY_SIZE, ADCASH_OWNER_DISPLAY_ZONE } from "@/components/ads/AdcashDisplaySlot";

const src = (path: string) => readFileSync(path, "utf8");

describe("Spec036 R263 owner Adcash Display and review ad placement", () => {
  it("recognizes the exact owner-issued Adcash Display 336x280, not AutoTag", () => {
    expect(ADCASH_OWNER_DISPLAY_ZONE).toBe("12481058");
    expect(ADCASH_DISPLAY_SIZE).toEqual({ width: 336, height: 280 });
    expect(parseAdcashDisplayZoneId("12481058")).toBe("12481058");
    expect(parseAdcashDisplayZoneId("czvp8ttfqo")).toBeNull();
    expect(resolvePublicAdSettings({ ad_networks_enabled:["adcash"],
      adcash_display_zone_id:"12481058", adcash_ads_enabled:true
    }).adcashAccountApproved).toBe(false);
    const slot = src("src/components/ads/AdcashDisplaySlot.tsx");
    expect(slot).toContain("aclib?.runBanner?.");
    expect(slot).toContain("renderIn:");
    expect(slot).toContain('data-ad-size="336x280"');
    expect(slot).not.toContain("runAutoTag(");
    expect(slot).toContain('mayServeApprovedInlineDisplay(getStoredAdsChoice(), edgeCountry)');
  });
  it("puts all visible review ad placements AFTER MVP and BEFORE guest review", () => {
    const review = src("src/routes/sessions_.$sessionId.review.tsx");
    const mvp = review.indexOf('data-testid="review-mvp-spotlight"');
    const adsense = review.indexOf('data-testid="review-premium-publisher-placements"');
    const visual = review.indexOf('data-testid="review-visual-banner-placements"');
    const form = review.indexOf('      {detailQ.isPending ? (', visual);
    expect(mvp).toBeGreaterThan(0);
    expect(adsense).toBeGreaterThan(mvp);
    expect(visual).toBeGreaterThan(adsense);
    expect(form).toBeGreaterThan(visual);
    const bannerGroup = review.slice(visual,form);
    for (const tag of ["<MonetagDirectLinkCard", "<HilltopAdsLiveBanner", "<AdcashDisplaySlot"])
      expect(bannerGroup).toContain(tag);
    expect(bannerGroup).not.toContain("recapQ.data?.session");
  });
  it("keeps Hilltop on manager approval and Adcash on separate serving approval", () => {
    const review = src("src/routes/sessions_.$sessionId.review.tsx");
    const root = src("src/routes/__root.tsx");
    const admin = src("src/routes/admin.sponsors.tsx");
    expect(review).toContain("hilltopBannerOnlyApproved === true");
    expect(review).toContain("adcashAccountApproved === true");
    expect(review).toContain("adcashServingEnabled === true");
    expect(root).toContain("adcashAccountApproved === true");
    expect(root).toContain("adcashServingEnabled === true");
    expect(admin).toContain("Display 336×280");
    expect(admin).toContain("12481058");
    expect(admin).toContain("AFTER session MVP");
  });
});
