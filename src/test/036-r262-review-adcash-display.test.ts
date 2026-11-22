import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { NETWORK_ORDER, parseAdNetworks, parseAdcashDisplayZoneId, resolvePublicAdSettings } from "@/lib/ad-provider";
import { isAdcashDisplayEligibleRoute } from "@/components/ads/AdcashDisplaySlot";

const read = (file: string) => readFileSync(file, "utf8");

describe("Spec036 R262 public review banner and Adcash dedicated Display", () => {
  it("recovers ad settings from both public-review loaders independent of article/noindex", () => {
    const slug = read("src/routes/session_.$slug.review.tsx");
    const uuid = read("src/routes/sessions_.$sessionId.review.tsx");
    expect(slug).toContain("const publicAdSettings = await withDeadline(");
    expect(slug).toContain("getPublicAdProviderSettings().catch(() => null)");
    expect(uuid).toContain("const publicAdSettings = await withDeadline(");
    expect(uuid).toContain("getPublicAdProviderSettings().catch(() => null)");
    expect(uuid).toContain("enabled: true,");
    expect(uuid).toContain('windowState.state === "open" || windowState.state === "closed"');
    expect(uuid.indexOf('data-testid="review-visual-banner-placements"'))
      .toBeGreaterThan(uuid.indexOf('data-testid="review-mvp-spotlight"'));
    expect(uuid).toContain("<MonetagDirectLinkCard");
  });

  it("adds Adcash independently without accepting owner AutoTag as a Display ID", () => {
    expect(NETWORK_ORDER).toContain("adcash");
    expect(parseAdNetworks(["monetag", "adcash", "hilltopads"])).toEqual(["hilltopads","monetag","adcash"]);
    expect(parseAdcashDisplayZoneId("czvp8ttfqo")).toBeNull();
    expect(parseAdcashDisplayZoneId("<script>alert(1)</script>")).toBeNull();
    expect(parseAdcashDisplayZoneId("banner_Ab349z")).toBe("banner_Ab349z");
    expect(resolvePublicAdSettings({ad_networks_enabled:["adcash"]}).adcashServingEnabled).toBe(false);
    expect(resolvePublicAdSettings({
      ad_networks_enabled:["adcash"], adcash_account_approved:true, adcash_ads_enabled:true,
      adcash_display_zone_id:"banner_Ab349z"
    }).adcashDisplayZoneId).toBe("banner_Ab349z");
  });

  it("installs only Adcash dedicated Display via the documented renderIn API", () => {
    const slot=read("src/components/ads/AdcashDisplaySlot.tsx");
    expect(slot).toContain("https://acscdn.com/script/aclib.js");
    expect(slot).toContain("aclib?.runBanner?.");
    expect(slot).toContain("renderIn:");
    expect(slot).toContain("mayServeApprovedInlineDisplay(getStoredAdsChoice(), edgeCountry)");
    expect(slot).not.toContain("runAutoTag(");
    expect(slot).not.toContain("runPop(");
    expect(slot).not.toContain("window.open(");
    expect(slot).toContain('data-testid="adcash-display-slot"');
    const admin=read("src/routes/admin.sponsors.tsx");
    expect(admin).toContain('data-testid="adcash-display-settings"');
    expect(admin).toContain('data-testid="adcash-account-approval"');
    expect(admin).toContain('data-testid="adcash-serving-toggle"');
    expect(admin).toContain('saveKey("adcash_display_zone_id"');
  });

  it("places true banner slots only on approved public discovery surfaces and review", () => {
    const root=read("src/routes/__root.tsx");
    const review=read("src/routes/sessions_.$sessionId.review.tsx");
    const server=read("src/lib/play-page.functions.ts");
    for(const p of ["/","/play","/sessions","/clubs","/discover","/tournaments","/blog"])
      expect(isAdcashDisplayEligibleRoute(p)).toBe(true);
    for(const p of ["/deen","/store","/checkout","/profile","/chats","/admin","/session/s/review"])
      expect(isAdcashDisplayEligibleRoute(p)).toBe(false);
    expect(root).toContain("isAdcashDisplayEligibleRoute(pathname)");
    expect(root).toContain("<AdcashDisplaySlot");
    expect(review).toContain('<AdcashDisplaySlot');
    expect(review).toContain('placement="review"');
    expect(review.indexOf("<AdcashDisplaySlot")).toBeGreaterThan(review.indexOf('data-testid="review-mvp-spotlight"'));
    expect(server).toContain('"adcash_account_approved", "adcash_ads_enabled", "adcash_display_zone_id"');
  });
});
