import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isEligiblePublicReviewPublisherArticle } from "@/lib/article-review-ads";
import { resolvePublicAdSettings } from "@/lib/ad-provider";
const src = (p: string) => readFileSync(p, "utf8");
const longArticle = "A public record of a completed sporting session. ".repeat(100);
const good = {
  article: { body_md: longArticle, is_session_article_noindex: false },
  story: { article_status: "live_indexed", article_url: "https://ilwirsports.app/blog/public-report" },
};

describe("Spec036 R258 filled-only publisher placements and provider safety", () => {
  it("treats owner network selection as distinct from external approval", () => {
    const selected = resolvePublicAdSettings({
      ad_networks_enabled: ["adsense", "monetag", "hilltopads"],
      google_ad_enabled: true,
    });
    expect(selected.adsenseAccountApproved).toBe(false);
    expect(selected.monetagAccountApproved).toBe(false);
    expect(selected.enabledProviders).toEqual(["adsense", "hilltopads", "monetag"]);
    const confirmed = resolvePublicAdSettings({
      ad_networks_enabled: ["adsense", "monetag"],
      google_ad_account_approved: true,
      google_ad_enabled: true,
      monetag_account_approved: true,
    });
    expect(confirmed.adsenseAccountApproved).toBe(true);
    expect(confirmed.adsenseServingEnabled).toBe(true);
    expect(confirmed.monetagAccountApproved).toBe(true);
    const backend = src("src/lib/play-page.functions.ts");
    expect(backend).toContain('"monetag_account_approved"');
    expect(backend).toContain('"google_ad_account_approved", "google_ad_enabled"');
  });

  it("rejects thin, noindex, draft or external review story ad inventory", () => {
    expect(isEligiblePublicReviewPublisherArticle(good)).toBe(true);
    expect(isEligiblePublicReviewPublisherArticle({
      ...good, article: { ...good.article, body_md: "short" },
    })).toBe(false);
    expect(isEligiblePublicReviewPublisherArticle({
      ...good, article: { ...good.article, is_session_article_noindex: true },
    })).toBe(false);
    expect(isEligiblePublicReviewPublisherArticle({ ...good, story: null })).toBe(false);
    expect(isEligiblePublicReviewPublisherArticle({
      ...good, story: { ...good.story, article_url: "https://evil.example/blog/report" },
    })).toBe(false);
  });

  it("shows no unfilled approval cards or deceptive provider status in public", () => {
    const stack = src("src/components/ads/AdNetworkStack.tsx");
    expect(stack).toContain('aria-label="Sponsored links"');
    expect(stack).toContain('settings.adsenseAccountApproved === true');
    expect(stack).toContain('settings.monetagAccountApproved === true');
    expect(stack).toContain('if (!adsenseReady && !ezoicReady && !infolinksReady && !monetagReady) return null');
    expect(stack).not.toContain("<PremiumPublisherFrame");
    expect(stack).not.toContain("Awaiting Infolinks");
    expect(stack).not.toContain("Display inventory awaiting");
    expect(stack).not.toContain("Banner request enabled");
    expect(stack).not.toContain("Vignette connected");
  });

  it("pauses the unsafe Hilltop MultiTag creative rather than simulating a banner", () => {
    const stack = src("src/components/ads/AdNetworkStack.tsx");
    expect(stack).not.toContain("<HilltopAdsLiveBanner");
    expect(stack).toContain("unreviewed download-looking");
    const hilltop = src("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(hilltop).toContain('sandbox="allow-scripts"');
    expect(hilltop).not.toContain('sandbox="allow-scripts allow-popups"');
  });

  it("gates Monetag script on actual approval, separately from visitor consent", () => {
    const settings = src("src/lib/ad-provider.ts");
    const head = src("src/components/root/RootShell.tsx");
    const root = src("src/routes/__root.tsx");
    const runtime = src("src/components/ads/MonetagVignetteLive.tsx");
    expect(settings).toContain("raw.monetag_account_approved === true");
    expect(head).toContain('activeNetworks.includes("monetag") && monetagAccountApproved');
    expect(root).toContain("adNetwork.monetagAccountApproved === true");
    expect(runtime).toContain('getAdsConsent() !== "granted"');
    expect(head).toContain('document.head.appendChild(document.createElement');
    expect(head).toContain("localStorage.getItem('ilwir.ads_consent')!=='granted'");
    expect(src("src/routes/admin.sponsors.tsx")).toContain('saveKey("monetag_account_approved"');
  });

  it("mounts a review ad immediately before MVP only for eligible public records", () => {
    const route = src("src/routes/sessions_.$sessionId.review.tsx");
    const slug = src("src/routes/session_.$slug.review.tsx");
    expect(route).toContain("isEligiblePublicReviewPublisherArticle");
    expect(slug).toContain("isEligiblePublicReviewPublisherArticle");
    expect(route.indexOf('data-testid="review-premium-publisher-placements"'))
      .toBeGreaterThan(route.indexOf('data-testid="review-mvp-spotlight"'));
    expect(route).toContain('session?.visibility === "public"');
    expect(route).toContain("Boolean(recapQ.data?.session)");
    expect(route).toContain("adSettingsQ.data.adsenseAccountApproved === true");
    expect(route).toContain('googleSlotId={initialAdSlotId ?? undefined}');
    expect(route).toContain("allowLiveAds");
    expect(slug).toContain("initialPublicAdSettings");
  });

  it("does not force advertising permission and keeps private pages ad free", () => {
    const root = src("src/routes/__root.tsx");
    const loader = src("src/components/ads/AdSenseLoader.tsx");
    expect(root).not.toContain("<ConsentBanner enabled />");
    expect(loader).toContain('return v === "granted" ? "granted" : "denied"');
    expect(src("src/components/ads/AdNetworkStack.tsx")).toContain("if (!onPlay && !allowLiveAds) return null");
  });
});
