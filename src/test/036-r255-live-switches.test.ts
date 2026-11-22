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
  it("does not mount an interruptive consent banner, without silently granting consent", () => {
    const root = read("src/routes/__root.tsx");
    const play = read("src/components/play/PlaySponsorSection.tsx");
    const loader = read("src/components/ads/AdSenseLoader.tsx");
    expect(root).not.toContain("<ConsentBanner enabled />");
    expect(play).not.toContain("<ConsentBanner");
    expect(loader).toContain('return v === "granted" ? "granted" : "denied"');
    expect(read("src/routes/settings.ads-debug.tsx")).toContain("setAdsConsent(next)");
  });
  it("uses labelled frames and reserves automatic Monetag overlay for the play surface", () => {
    const stack = read("src/components/ads/AdNetworkStack.tsx");
    const root = read("src/components/root/RootShell.tsx");
    expect(stack).toContain('onPlay ? <MonetagVignetteLive enabled /> : null');
    expect(root).toContain('(pathname === "/" || pathname === "/play") && activeNetworks.includes("monetag")');
    expect(stack).toContain('PremiumPublisherFrame');
    expect(stack).toContain("<HilltopAdsLiveBanner");
    expect(stack).toContain("placement");
  });
});
