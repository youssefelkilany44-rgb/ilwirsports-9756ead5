/**
 * Owner review activation 2026-11-14: the publisher verification code must
 * load in production on public editorial routes WITHOUT enabling ad units.
 * No script on private/session checkout, worship, account or store paths.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { adsAllowedOnRoute, adsEnabled, adsReviewMode, adsenseLoaderAllowed, resolveAdsReviewMode } from "@/lib/ads-config";
import { isAdSenseVerificationRoute } from "@/lib/worship-privacy";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const saved = {
  enabled: process.env.ADS_ENABLED,
  review: process.env.ADS_REVIEW_MODE,
};
afterEach(() => {
  vi.unstubAllEnvs();
  if (saved.enabled === undefined) delete process.env.ADS_ENABLED;
  else process.env.ADS_ENABLED = saved.enabled;
  if (saved.review === undefined) delete process.env.ADS_REVIEW_MODE;
  else process.env.ADS_REVIEW_MODE = saved.review;
});

describe("R68 AdSense ownership verification without premature monetization", () => {
  it("defaults production to review-only code, not ad serving", () => {
    delete process.env.ADS_ENABLED;
    delete process.env.ADS_REVIEW_MODE;
    // Vitest statically compiles import.meta.env.PROD=false. Exercise the
    // pure resolution used by Vite's real production output, not a fake stub.
    expect(resolveAdsReviewMode(undefined, undefined, true)).toBe(true);
    expect(resolveAdsReviewMode(undefined, undefined, false)).toBe(false);
    expect(adsEnabled()).toBe(false);
    expect(adsAllowedOnRoute("/blog/best-futsal-courts-kuala-lumpur")).toBe(false);
  });

  it("explicitly disabled review mode overrides the production fallback", () => {
    expect(resolveAdsReviewMode("false", undefined, true)).toBe(false);
    expect(resolveAdsReviewMode(undefined, "false", true)).toBe(false);
    expect(resolveAdsReviewMode("true", "false", true)).toBe(true);
    process.env.ADS_REVIEW_MODE = "false";
    expect(adsReviewMode()).toBe(false);
  });

  it("permits public content and trust pages, including locale routes", () => {
    for (const path of ["/", "/blog", "/blog/best-futsal-courts-kuala-lumpur",
      "/ms/blog/prayer-aware-evening-sports-schedule-malaysia", "/about", "/privacy",
      "/editorial-policy", "/futsal-kuala-lumpur", "/discover"]) {
      expect(isAdSenseVerificationRoute(path), path).toBe(true);
    }
  });

  it("forbids ads review bootstrap in private, transactional and session flows", () => {
    for (const path of ["/deen", "/ar/deen", "/settings", "/settings/adsense-review",
      "/admin", "/chats", "/checkout", "/orders", "/store", "/store/jersey",
      "/sessions", "/sessions/ac41c1ef-5a9a-4524-9087-c55d52cefe61",
      "/ms/sessions/ac41c1ef-5a9a-4524-9087-c55d52cefe61", "/session/slug/review",
      "/cart", "/account", "/sign-in", "/register", "/profile", "/payment"]) {
      expect(isAdSenseVerificationRoute(path), path).toBe(false);
    }
  });

  it("roots and SPA loader use the same verification and review gates", () => {
    const root = readFileSync(resolve(process.cwd(), "src/components/root/RootShell.tsx"), "utf8");
    const loader = readFileSync(resolve(process.cwd(), "src/components/ads/AdSenseLoader.tsx"), "utf8");
    expect(root).toContain("adsenseLoaderAllowed()");
    expect(root).toContain("isAdSenseVerificationRoute(pathname)");
    // R266: the review bootstrap survives a non-AdSense provider selection.
    expect(root).toContain('activeNetworks.includes("adsense") || adsReviewMode()');
    expect(loader).toContain("adsenseLoaderAllowed()");
    expect(loader).toContain("adsReviewMode() && !isAdSenseVerificationRoute(currentPath)");
    expect(loader).toContain('message: "review-only AdSense bootstrap; no ad units"');
    expect(loader).toContain("if (!adsReviewMode()) {");
  });
});
