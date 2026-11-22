import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isMonetagPublicFooterRoute, MONETAG_DIRECT_LINK } from "@/components/ads/MonetagDirectLinkCard";
import { MONETAG_IPP_ZONE, MONETAG_IPP_SRC } from "@/components/ads/MonetagInPagePushLive";

const read = (name: string) => readFileSync(name, "utf8");

describe("Spec036 R260 real Monetag formats with exact placement", () => {
  it("allows single user-initiated Direct Link on public discovery routes, not private routes", () => {
    expect(MONETAG_DIRECT_LINK).toBe("https://uplcm.com/4/12323822");
    for (const path of ["/", "/play", "/sessions", "/clubs", "/discover", "/tournaments", "/blog"]) {
      expect(isMonetagPublicFooterRoute(path)).toBe(true);
    }
    for (const path of ["/deen", "/store", "/checkout", "/profile", "/chats", "/dm/123", "/admin", "/settings", "/session/test/review", "/sessions/123/chat"]) {
      expect(isMonetagPublicFooterRoute(path)).toBe(false);
    }
    const component = read("src/components/ads/MonetagDirectLinkCard.tsx");
    expect(component).toContain('rel="sponsored noopener noreferrer"');
    expect(component).toContain('getAdsConsent() === "granted"');
    expect(component).not.toContain("window.open(");
    expect(component).not.toContain("element.click(");
    expect(component).not.toContain("<iframe");
  });
  it("inserts exact provided IPP zone in head once, /play-only and only after explicit opt-in", () => {
    expect(MONETAG_IPP_ZONE).toBe("12323815");
    expect(MONETAG_IPP_SRC).toBe("https://al5sm.com/tag.min.js");
    const ipp = read("src/components/ads/MonetagInPagePushLive.tsx");
    expect(ipp).toContain('document.head.appendChild(script)');
    expect(ipp).toContain("getAdsConsent() !== \"granted\"");
    expect(ipp).toContain('window.location.pathname !== "/play"');
    expect(ipp).toContain("querySelector('script[data-zone=\"12323815\"]')");
    const stack = read("src/components/ads/AdNetworkStack.tsx");
    expect(stack).toContain("<MonetagInPagePushLive enabled />");
  });
  it("places the real outbound sponsored link below public footer and before public MVP", () => {
    const root = read("src/routes/__root.tsx");
    const review = read("src/routes/sessions_.$sessionId.review.tsx");
    expect(root).toContain("isMonetagPublicFooterRoute(pathname)");
    expect(root.indexOf('<MonetagDirectLinkCard enabled={adNetwork.enabledProviders'))
      .toBeLessThan(root.indexOf('<SiteFooterLinks hasBottomNav'));
    expect(review).toContain('session?.visibility === "public"');
    expect(review).toContain('<MonetagDirectLinkCard enabled placement="review" />');
    expect(review.indexOf('<MonetagDirectLinkCard enabled placement="review" />'))
      .toBeLessThan(review.indexOf('data-testid="review-mvp-spotlight"'));
  });
});
