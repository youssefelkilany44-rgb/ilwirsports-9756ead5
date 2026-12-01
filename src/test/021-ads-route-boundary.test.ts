// 021 T016 / FR-041 — ad SDKs and pixels are gated by ROUTE before they load.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");

describe("021 T016 ad route boundary", () => {
  it("adsAllowedOnRoute requires both the global flag and an eligible route", async () => {
    vi.resetModules();
    vi.stubEnv("ADS_ENABLED", "false");
    const off = await import("@/lib/ads-config");
    expect(off.adsAllowedOnRoute("/sessions")).toBe(false);

    vi.resetModules();
    vi.stubEnv("ADS_ENABLED", "true");
    const on = await import("@/lib/ads-config");
    expect(on.adsAllowedOnRoute("/sessions")).toBe(true);
    expect(on.adsAllowedOnRoute("/store")).toBe(true);
    for (const forbidden of ["/deen", "/ar/deen", "/dm/x", "/chats", "/sessions/x/chat", "/clubs/x/chat", "/checkout", "/orders", "/library", "/settings/privacy", "/admin/users"]) {
      expect(on.adsAllowedOnRoute(forbidden), forbidden).toBe(false);
    }
    vi.unstubAllEnvs();
  });

  it("the loader refuses a forbidden route before any injection", () => {
    const src = readFileSync(join(ROOT, "src/components/ads/AdSenseLoader.tsx"), "utf8");
    const gate = src.indexOf("isAdForbiddenRoute(currentPath)");
    const injectionCall = src.indexOf("const run = () => injectOnce();");
    expect(gate).toBeGreaterThan(-1);
    expect(injectionCall).toBeGreaterThan(gate);
    expect(src).toContain("}, [pathname, allowPublicReviewArticle, provider]);");
    expect(src).toContain("isAdForbiddenRoute(currentPath) && !eligibleReviewReader");
  });

  it("the root passes the live pathname and never mounts the pixel on a forbidden route", () => {
    const src = readFileSync(join(ROOT, "src/routes/__root.tsx"), "utf8");
    expect(src).toContain("<AdSenseLoader pathname={pathname} provider={adNetwork.provider} allowPublicReviewArticle={allowPublicReviewArticleAd} />");
    expect(src).toContain("getPublicAdProviderSettings()");
    expect(src).toContain("adProvider={data?.adNetwork?.provider");
    expect(src).toMatch(/\{adsAllowedOnRoute\(pathname\) \|\| isCommerceConversionRoute\(pathname\) \? <MetaPixelLoader \/> : null\}/);
  });

  it("AdSlot renders nothing on a forbidden route for non-staff", () => {
    const src = readFileSync(join(ROOT, "src/components/ads/AdSlot.tsx"), "utf8");
    expect(src).toContain("isAdForbiddenRoute(path) && !articleOnly");
    expect(src).toContain("allowPublicReviewArticle && isPublicReviewReaderPath(path)");
    const root = readFileSync(join(ROOT, "src/routes/__root.tsx"), "utf8");
    expect(root).toContain('match.routeId !== "/session_/$slug/review"');
  });
});
