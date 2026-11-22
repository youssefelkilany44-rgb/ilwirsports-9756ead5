import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolvePublicAdSettings } from "@/lib/ad-provider";
import { isMonetagPublicFooterRoute } from "@/components/ads/MonetagDirectLinkCard";
const read = (path: string) => readFileSync(path, "utf8");

describe("Spec036 R261 actual graphical banner instead of text-only ad card", () => {
  it("renders a local full-bleed creative on the real Monetag image-supported Direct Link", () => {
    const creative = read("public/ads/monetag-discover-banner.svg");
    const link = read("src/components/ads/MonetagDirectLinkCard.tsx");
    expect(creative).toContain('viewBox="0 0 480 260"');
    expect(creative).toContain("SPONSORED");
    expect(creative).toContain("EXPLORE OFFERS");
    expect(creative).not.toContain("WPS Office");
    expect(link).toContain('src="/ads/monetag-discover-banner.svg"');
    expect(link).toContain('width={480}');
    expect(link).toContain('height={260}');
    expect(link).toContain('rel="sponsored noopener noreferrer"');
    expect(link).toContain('href={MONETAG_DIRECT_LINK}');
    expect(link).toContain('getAdsConsent() === "granted"');
    expect(link).not.toContain("<strong");
    expect(link).not.toContain("window.open(");
  });
  it("shows the locally hosted visual on five named app tabs but never Deen or Store", () => {
    for (const path of ["/", "/sessions", "/chats", "/clubs", "/profile", "/play"]) {
      expect(isMonetagPublicFooterRoute(path)).toBe(true);
    }
    for (const path of ["/deen", "/store", "/checkout", "/admin", "/settings", "/session/123/review"]) {
      expect(isMonetagPublicFooterRoute(path)).toBe(false);
    }
    const root = read("src/routes/__root.tsx");
    expect(root).toContain("<MonetagDirectLinkCard");
    expect(root).toContain("<HilltopAdsLiveBanner");
    expect(root).toContain('pathname !== "/profile"');
    expect(root).toContain("!isChatSurface(pathname)");
  });
  it("gates the actual vendor Hilltop image banner on specific manager approval, not the network toggle alone", () => {
    const p = resolvePublicAdSettings({ ad_networks_enabled: ["hilltopads"] });
    expect(p.hilltopBannerOnlyApproved).toBe(false);
    expect(resolvePublicAdSettings({ hilltopads_banner_only_approved: true }).hilltopBannerOnlyApproved).toBe(true);
    expect(read("src/lib/play-page.functions.ts")).toContain('"hilltopads_banner_only_approved"');
    const admin=read("src/routes/admin.sponsors.tsx");
    expect(admin).toContain('data-testid="hilltop-banner-only-approval"');
    expect(admin).toContain('saveKey("hilltopads_banner_only_approved", e.target.checked)');
    const hilltop=read("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(hilltop).toContain("bkXMV.sHd-Gwle0BY");
    expect(hilltop).toContain('sandbox="allow-scripts"');
    expect(hilltop).not.toContain("allow-popups");
    expect(hilltop).toContain("r.width>=250&&r.height>=90");
  });
  it("renders the real visual ad AFTER the open public MVP without relying on optional recap data", () => {
    const review=read("src/routes/sessions_.$sessionId.review.tsx");
    const start=review.indexOf('data-testid="review-visual-banner-placements"');
    const mvp=review.indexOf('data-testid="review-mvp-spotlight"');
    const end=review.indexOf("      {detailQ.isPending ? (",start);
    const banner=review.slice(start,end);
    expect(start).toBeGreaterThan(0);
    expect(start).toBeGreaterThan(mvp);
    expect(review).toContain('session?.visibility === "public" &&');
    expect(review).toContain('windowState.state === "open" || windowState.state === "closed"');
    expect(banner).toContain('<MonetagDirectLinkCard');
    expect(banner).toContain('<HilltopAdsLiveBanner');
    expect(banner).not.toContain('recapQ.data?.session');
    expect(banner).toContain('className="mb-6 flex w-full flex-col items-center gap-4 empty:hidden"');
  });
});
