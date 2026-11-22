import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolvePublicAdSettings } from "@/lib/ad-provider";
import { MONETAG_ZONE, MONETAG_VIGNETTE_SRC } from "@/components/ads/MonetagVignetteLive";

const code = (path: string) => readFileSync(path,"utf8");

describe("Spec036 R264 premium real-creative surfaces and vignette format", () => {
  it("keeps exact Monetag Vignette zone as once-only consent-gated overlay", () => {
    const vignette=code("src/components/ads/MonetagVignetteLive.tsx");
    expect(MONETAG_ZONE).toBe("12322236");
    expect(MONETAG_VIGNETTE_SRC).toBe("https://n6wxm.com/vignette.min.js");
    expect(vignette).toContain('getAdsConsent() !== "granted"');
    expect(vignette).toContain('document.querySelector(\'script[data-zone="12322236"]\')');
    expect(vignette).not.toContain('iframe');
    const stack=code("src/components/ads/AdNetworkStack.tsx");
    expect(stack).toContain("<MonetagVignetteLive enabled />");
    expect(stack).not.toContain("Vignette banner box");
  });
  it("blends only real Hilltop 300×250 into dark emerald/gold with no fake status or extra provider text", () => {
    const hilltop=code("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(hilltop).toContain('data-testid="hilltopads-live-slot"');
    expect(hilltop).toContain('filled ? 276 : 0');
    expect(hilltop).toContain('rgba(42,123,94,0.24)');
    expect(hilltop).toContain('border-[#a98b4f]/50');
    expect(hilltop).toContain('sandbox="allow-scripts"');
    expect(hilltop).not.toContain("allow-popups");
    expect(hilltop).not.toContain("Please wait");
    expect(resolvePublicAdSettings({ad_networks_enabled:["hilltopads"]}).hilltopBannerOnlyApproved).toBe(false);
  });
  it("renders real Adcash 336×280 within responsive premium frame only after creative fill and consent", () => {
    const adcash=code("src/components/ads/AdcashDisplaySlot.tsx");
    expect(adcash).toContain("adcash-display-slot");
    expect(adcash).toContain("mayServeApprovedInlineDisplay(getStoredAdsChoice(), edgeCountry)");
    expect(adcash).toContain('hasCreative || isLoading ? ADCASH_DISPLAY_SIZE.height * scale + 24 : 0');
    expect(adcash).toContain('(window.innerWidth - 48) / ADCASH_DISPLAY_SIZE.width');
    expect(adcash).toContain('hasCreative');
    expect(adcash).toContain('radial-gradient');
    expect(adcash).toContain('aclib?.runBanner?.');
    expect(adcash).not.toContain('runAutoTag(');
    expect(adcash).not.toContain('runPop(');
  });
  it("preserves premium Monetag graphical direct link with sponsored identification and genuine destination", () => {
    const link=code("src/components/ads/MonetagDirectLinkCard.tsx");
    expect(link).toContain('src="/ads/monetag-discover-banner.svg"');
    expect(link).toContain('href={MONETAG_DIRECT_LINK}');
    expect(link).toContain('rel="sponsored noopener noreferrer"');
    expect(link).toContain('border-gold/50');
    expect(link).toContain('aria-label="Sponsored link"');
  });
});
