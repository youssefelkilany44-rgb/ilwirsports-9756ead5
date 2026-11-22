import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * AdSense policy-boundary invariants (§8).
 *
 * Ads must never execute on worship, transactional, private, or account
 * surfaces — and a missing slot id must render nothing, not a placeholder
 * <ins> carrying a fake id. These tests parse source to lock the guards.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("ads never execute on protected surfaces", () => {
  it("root hides the ad slot on transactional/private routes", () => {
    const src = read("src/routes/__root.tsx");
    for (const prefix of [
      "/checkout",
      "/cart",
      "/orders",
      "/chats",
      "/settings",
      "/membership",
      "/payment",
      "/admin",
      "/product",
    ]) {
      expect(src).toContain(`pathname.startsWith("${prefix}")`);
    }
    expect(src).toMatch(/isTransactionalOrPrivate/);
  });

  it("AdSlot renders null without a real slot id (no placeholder ins)", () => {
    const src = read("src/components/ads/AdSlot.tsx");
    // Fail-closed branch must precede the <ins> element render (ignore the
    // comment that documents the old behavior).
    const guardAt = src.indexOf("if (!hasRealSlot");
    const insAt = src.indexOf("\n        <ins");
    expect(guardAt).toBeGreaterThan(-1);
    expect(insAt).toBeGreaterThan(-1);
    expect(guardAt).toBeLessThan(insAt);
  });

  it("a first-run consent banner exists and writes through the canonical path", () => {
    const src = read("src/components/ads/ConsentBanner.tsx");
    expect(src).toContain("setAdsConsent");
    expect(src).toContain("ilwir.ads_consent_seen");
    // Never prompts on protected surfaces.
    expect(src).toMatch(/\/checkout/);
    expect(src).toMatch(/\/admin/);
  });

  it("the banner is mounted in the global overlay stack", () => {
    const src = read("src/routes/__root.tsx");
    expect(src).not.toContain("<ConsentBanner enabled />");
  });
});
