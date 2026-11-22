import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const read = (p: string) => readFileSync(p, "utf8");
describe("Spec036 R255 toggle-driven and consent-aware live advertising", () => {
  it("refreshes the provider configuration across tabs without navigation", () => {
    const admin = read("src/routes/admin.sponsors.tsx");
    const root = read("src/routes/__root.tsx");
    const play = read("src/components/play/PlaySponsorSection.tsx");
    expect(admin).toContain('new BroadcastChannel("ilwir-ad-network-config")');
    expect(admin).toContain('new Event("ilwir:ad-network-config-changed")');
    expect(root).toContain('router.invalidate()');
    expect(root).toContain('channel.onmessage');
    expect(play).toContain('refetchInterval: 45_000');
    expect(play).toContain('<AdNetworkStack');
  });
  it("asks for privacy permission once, not once per publisher", () => {
    const banner = read("src/components/ads/ConsentBanner.tsx");
    const play = read("src/components/play/PlaySponsorSection.tsx");
    expect(banner).toContain("ilwir.ads_consent_seen");
    expect(banner).toContain('setAdsConsent(next)');
    expect(play).toContain('<ConsentBanner enabled=');
    expect(banner).toContain("Without third-party ads");
    expect(banner).not.toContain('onClick={() => choose("granted")}?');
  });
  it("limits automatic overlays to /play and keeps existing ad positions", () => {
    const stack = read("src/components/ads/AdNetworkStack.tsx");
    const root = read("src/components/root/RootShell.tsx");
    expect(stack).toContain('placement !== "play"');
    expect(root).toContain('pathname === "/play" && activeNetworks.includes("monetag")');
    expect(stack).toContain('<AdSlot paddingX={paddingX} provider="adsense"');
    expect(stack).toContain('<MonetagVignetteLive enabled={enabled.includes("monetag")} />');
    expect(stack).toContain('<HilltopAdsLiveBanner');
  });
});
