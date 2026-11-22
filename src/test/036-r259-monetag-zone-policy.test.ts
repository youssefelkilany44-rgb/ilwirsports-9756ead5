import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolvePublicAdSettings } from "@/lib/ad-provider";
const read = (name: string) => readFileSync(name, "utf8");

describe("Spec036 R259 new Monetag zone evidence and public layout safeguards", () => {
  it("reflects owner screenshot Verified status without confusing it with zone fill", () => {
    const admin = read("src/routes/admin.sponsors.tsx");
    expect(admin).toContain('data-testid="monetag-five-zones"');
    expect(admin).toContain("site 3587918 Verified");
    expect(admin).toContain("12322236");
    expect(admin).toContain("12323815");
    expect(admin).toContain("12323822");
    expect(admin).toContain("12323823");
    expect(admin).toContain("12323845");
    expect(admin).toContain("a green website verification badge");
    expect(admin).not.toContain("The Vignette SDK is paused while the site/zone is rejected");
  });
  it("does not misrepresent an in-page push or direct link as a rectangular banner", () => {
    const admin = read("src/routes/admin.sponsors.tsx");
    const head = read("src/components/root/RootShell.tsx");
    const stack = read("src/components/ads/AdNetworkStack.tsx");
    expect(admin).toContain("not a fixed box");
    expect(admin).toContain("never an invisible redirect or page-wide click trap");
    expect(head).not.toContain("https://uplcm.com/4/12323822");
    expect(head).not.toContain("https://al5sm.com/tag.min.js");
    expect(stack).not.toContain("https://uplcm.com/4/12323822");
    expect(stack).not.toContain("https://al5sm.com/tag.min.js");
  });
  it("collapses an absent review placement rather than leaving a blank strip before MVP", () => {
    const route = read("src/routes/sessions_.$sessionId.review.tsx");
    expect(route).toContain('adSettingsQ.data.enabledProviders.includes("adsense")');
    expect(route).toContain('adSettingsQ.data.adsenseServingEnabled === true');
    expect(route).toContain('className="mb-6 empty:hidden"');
    expect(route.indexOf("review-premium-publisher-placements"))
      .toBeGreaterThan(route.indexOf("review-mvp-spotlight"));
  });
  it("reduces footer dead space while protecting bottom navigation controls", () => {
    const root = read("src/routes/__root.tsx");
    expect(root).toContain('<SiteFooterLinks hasBottomNav={!hideBottomNav} />');
    expect(root).toContain("hasBottomNav ? \"pb-24\" : \"pb-8\"");
    expect(root).toContain("mt-6 max-w-5xl");
    expect(root).toContain('!isChatSurface(pathname)');
    expect(root).toContain("isWorshipSurface(pathname)");
  });
  it("only enables root footer inventory with real account approval, serving and slot IDs", () => {
    const root = read("src/routes/__root.tsx");
    const server = read("src/lib/play-page.functions.ts");
    expect(server).toContain('"google_ad_slot_id"');
    expect(root).toContain('const rootAdSenseReady =');
    expect(root).toContain('adNetwork.adsenseAccountApproved === true');
    expect(root).toContain('adNetwork.adsenseServingEnabled === true');
    expect(root).toContain('Boolean(adNetwork.adsenseSlotId)');
    expect(root).toContain('slotId={rootAdSenseReady ? adNetwork.adsenseSlotId ?? undefined : undefined}');
    expect(root).toContain('hideBottomNav || isArena || isStoreSurface');
    const ready = resolvePublicAdSettings({
      ad_networks_enabled: ["adsense"],
      google_ad_account_approved: true, google_ad_enabled: true,
      google_ad_slot_id: "123456789",
    });
    expect(ready.adsenseSlotId).toBe("123456789");
    expect(resolvePublicAdSettings({ google_ad_slot_id: "REPLACE_WITH_ID" }).adsenseSlotId).toBeNull();
    expect(resolvePublicAdSettings({ google_ad_slot_id: "12345" }).adsenseSlotId).toBeNull();
  });
});
