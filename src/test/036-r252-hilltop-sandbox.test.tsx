import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import {
  HILLTOP_ZONE_ID, HILLTOP_ZONE_NAME, HILLTOP_ZONE_URL,
  HILLTOP_SANDBOX_DOCUMENT, HilltopAdsLiveBanner,
} from "@/components/ads/HilltopAdsSandboxPreview";
const read = (p: string) => readFileSync(p, "utf8");

describe("Spec036 R255 Hilltop popup-blocking live slot", () => {
  it("keeps exact approved owner zone and supplied dynamic vendor tag", () => {
    expect(HILLTOP_ZONE_ID).toBe("7648581");
    expect(HILLTOP_ZONE_NAME).toBe("firstbox");
    expect(HILLTOP_ZONE_URL).toContain("https://massivesalad.com/");
    expect(HILLTOP_SANDBOX_DOCUMENT).toContain(HILLTOP_ZONE_URL);
    expect(HILLTOP_SANDBOX_DOCUMENT).toContain("s.async=true");
  });
  it("does not render any unconsented SSR frame", () => {
    expect(renderToStaticMarkup(<HilltopAdsLiveBanner enabled />)).toBe("");
    expect(renderToStaticMarkup(<HilltopAdsLiveBanner enabled={false} />)).toBe("");
  });
  it("responds to global consent automatically, with no manual test click", () => {
    const source = read("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(source).toContain('getAdsConsent() === "granted"');
    expect(source).toContain('window.addEventListener("ilwir:ads-consent"');
    expect(source).toContain('data-testid="hilltopads-live-frame"');
    expect(source).not.toContain("hilltop_test");
    expect(source).not.toContain('data-testid="hilltopads-qa-load"');
  });
  it("continues to block vendor popups, redirects, and same-origin access", () => {
    const source = read("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(source).toContain('sandbox="allow-scripts"');
    expect(source).not.toContain('sandbox="allow-scripts allow-popups"');
    expect(source).not.toContain("allow-top-navigation-by-user-activation");
    expect(source).not.toContain('sandbox="allow-scripts allow-same-origin"');
    expect(source).toContain('referrerPolicy="strict-origin-when-cross-origin"');
  });
  it("collapses non-filled space and mounts only in existing play stack", () => {
    const source = read("src/components/ads/HilltopAdsSandboxPreview.tsx");
    const stack = read("src/components/ads/AdNetworkStack.tsx");
    expect(source).toContain('height: filled ? 258 : 0');
    expect(source).toContain('e.source !== frameRef.current?.contentWindow');
    expect(stack).not.toContain("<HilltopAdsLiveBanner");
    expect(read("src/routes/__root.tsx")).toContain("<HilltopAdsLiveBanner");
    expect(stack).toContain('unreviewed download-looking');
    expect(stack).toContain('const onPlay = placement === "play"');
    expect(read("src/components/root/RootShell.tsx")).not.toContain("massivesalad.com");
  });
  it("admin shows live link and admits compatibility limits", () => {
    const admin = read("src/routes/admin.sponsors.tsx");
    expect(admin).toContain('data-testid="hilltopads-live-link"');
    expect(admin).toContain("zone #7648581");
    expect(admin).toContain("popup");
  });
});
