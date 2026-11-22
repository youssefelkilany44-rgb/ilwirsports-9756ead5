import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  isEligiblePublicReviewPublisherArticle,
} from "@/lib/article-review-ads";
const src = (p: string) => readFileSync(p, "utf8");
const longArticle = "A public record of a completed sporting session. ".repeat(100);
const good = {
  article: { body_md: longArticle, is_session_article_noindex: false },
  story: { article_status: "live_indexed", article_url: "https://ilwirsports.app/blog/public-report" },
};
describe("Spec036 R256 premium advertising and editorial protections", () => {
  it("only allows public, substantial, indexed review story inventory", () => {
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
  it("renders independently labelled premium frames without inventing paid fill", () => {
    const stack = src("src/components/ads/AdNetworkStack.tsx");
    const frame = src("src/components/ads/PremiumPublisherFrame.tsx");
    for (const network of ["adsense", "ezoic", "hilltopads", "monetag", "infolinks"]) {
      expect(stack).toContain('provider="' + network + '"');
    }
    expect(frame).toContain(">Advertisement</span>");
    expect(frame).toContain('data-publisher={provider}');
    expect(stack).toContain("Awaiting Infolinks serving approval");
    expect(stack).toContain("Vignette is an overlay");
  });
  it("mounts review placements above the MVP vote only for public articles", () => {
    const route = src("src/routes/sessions_.$sessionId.review.tsx");
    const slug = src("src/routes/session_.$slug.review.tsx");
    expect(route).toContain('isEligiblePublicReviewPublisherArticle');
    expect(slug).toContain('isEligiblePublicReviewPublisherArticle');
    expect(route.indexOf('data-testid="review-premium-publisher-placements"'))
      .toBeLessThan(route.indexOf('data-testid="review-mvp-spotlight"'));
    expect(route).toContain('refetchInterval: 45_000');
    expect(route).toContain('placement="article"');
    expect(slug).toContain('initialPublicAdSettings');
  });
  it("never silently grants advertising permission and keeps popup restrictions", () => {
    const root = src("src/routes/__root.tsx");
    const loader = src("src/components/ads/AdSenseLoader.tsx");
    const hilltop = src("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(root).not.toContain('<ConsentBanner enabled />');
    expect(loader).toContain('return v === "granted" ? "granted" : "denied"');
    expect(hilltop).toContain('sandbox="allow-scripts"');
    expect(hilltop).not.toContain('sandbox="allow-scripts allow-popups"');
  });
  it("installs the exact Monetag Vignette high in head on consented public routes", () => {
    const head = src("src/components/root/RootShell.tsx");
    const runtime = src("src/components/ads/MonetagVignetteLive.tsx");
    expect(head).toContain('document.head.appendChild(document.createElement');
    expect(head).toContain("localStorage.getItem('ilwir.ads_consent')!=='granted'");
    expect(runtime).toContain('document.head.appendChild(document.createElement');
    expect(runtime).toContain('getAdsConsent() !== "granted"');
  });
});
