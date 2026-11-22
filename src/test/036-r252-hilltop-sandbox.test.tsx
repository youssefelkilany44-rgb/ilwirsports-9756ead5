import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import {
  HILLTOP_ZONE_ID,
  HILLTOP_ZONE_NAME,
  HILLTOP_ZONE_URL,
  HILLTOP_SANDBOX_DOCUMENT,
  HilltopAdsSandboxPreview,
} from "@/components/ads/HilltopAdsSandboxPreview";

const read = (path: string) => readFileSync(path, "utf8");

describe("Spec036 R252 approved Hilltop MultiTag — safe manual preview only", () => {
  it("binds exact owner-supplied zone and vendor source without rewriting it", () => {
    expect(HILLTOP_ZONE_ID).toBe("7648581");
    expect(HILLTOP_ZONE_NAME).toBe("firstbox");
    expect(HILLTOP_ZONE_URL).toBe(
      "https://massivesalad.com/bmX.VcsOdiGilZ0/YeWCcV/-e/ma9luxZDUElSk/PUTCc/2NN/DZgD1ROgDIEytSNozuY-0/OMDnUj4zNSQZ",
    );
    expect(HILLTOP_SANDBOX_DOCUMENT).toContain(HILLTOP_ZONE_URL);
    expect(HILLTOP_SANDBOX_DOCUMENT).toContain("s.async=true");
    expect(HILLTOP_SANDBOX_DOCUMENT).toContain('l.parentNode.insertBefore(s,l)');
  });

  it("renders nothing at SSR, even when Hilltop provider is checked", () => {
    expect(renderToStaticMarkup(<HilltopAdsSandboxPreview enabled />)).toBe("");
    expect(renderToStaticMarkup(<HilltopAdsSandboxPreview enabled={false} />)).toBe("");
  });

  it("is opt-in only, requires consent and explicit click, never auto loads", () => {
    const component = read("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(component).toContain('get("hilltop_test") === "1"');
    expect(component).toContain('window.location.pathname === "/play"');
    expect(component).toContain('getAdsConsent() !== "granted"');
    expect(component).toContain('setAdsConsent("granted")');
    expect(component).toContain('data-testid="hilltopads-qa-consent"');
    expect(component).toContain('onClick={startPreview}');
    expect(component).toContain('if (!enabled || !qaRequested) return null');
    expect(component).toContain('data-testid="hilltopads-qa-load"');
    expect(component).toContain("setLoaded(true)");
    expect(component).toContain("srcDoc={HILLTOP_SANDBOX_DOCUMENT}");
  });

  it("does not allow popup or top navigation privileges in its frame", () => {
    const component = read("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(component).toContain('sandbox="allow-scripts"');
    expect(component).not.toContain('sandbox="allow-scripts allow-popups"');
    expect(component).not.toContain('allow-top-navigation');
    expect(component).not.toContain('allow-same-origin"');
    expect(component).toContain('referrerPolicy="no-referrer"');
  });

  it("uses existing /play placement, never places vendor script in global SSR head", () => {
    const stack = read("src/components/ads/AdNetworkStack.tsx");
    expect(stack).toContain("<HilltopAdsSandboxPreview");
    expect(stack).toContain('enabled={enabled.includes("hilltopads")}');
    expect(stack).toContain('placement !== "play"');
    expect(stack).toContain('<AdSlot paddingX={paddingX} provider="adsense"');
    expect(read("src/components/root/RootShell.tsx")).not.toContain("massivesalad.com");
  });

  it("admin informs owner about popup danger and links safe QA preview", () => {
    const admin = read("src/routes/admin.sponsors.tsx");
    expect(admin).toContain('data-testid="hilltopads-qa-link"');
    expect(admin).toContain("zone #7648581");
    expect(admin).toContain("/play?hilltop_test=1");
    expect(admin).toContain("popups");
  });
});
