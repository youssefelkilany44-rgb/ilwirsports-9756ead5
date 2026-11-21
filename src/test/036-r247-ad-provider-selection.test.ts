import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DEFAULT_AD_PROVIDER_SETTINGS, ezoicConnectionAllowed, ezoicMayServe,
  parseEzoicPlaceholderId, resolveAdProvider, resolvePublicAdSettings,
} from "@/lib/ad-provider";

const read = (path: string) => readFileSync(path, "utf8");

describe("R247 - one advertising provider and separate connection vs serve states", () => {
  it("preserves AdSense verification as the compatibility default", () => {
    expect(resolvePublicAdSettings(null)).toEqual(DEFAULT_AD_PROVIDER_SETTINGS);
    expect(resolveAdProvider("adsense")).toBe("adsense");
    expect(resolveAdProvider("ezoic")).toBe("ezoic");
    expect(resolveAdProvider("off")).toBe("off");
    expect(resolveAdProvider("adsterra")).toBe("adsense");
  });

  it("accepts only dashboard-created numeric Ezoic IDs, not dynamic 900-999", () => {
    expect(parseEzoicPlaceholderId("101")).toBe(101);
    expect(parseEzoicPlaceholderId(354)).toBe(354);
    for (const id of [0, "0", "900", "999", "not-an-id", "ezoic-101", -1, 3.5]) {
      expect(parseEzoicPlaceholderId(id)).toBeNull();
    }
  });

  it("never converts a connection-only setting to active ad serving", () => {
    const connected = resolvePublicAdSettings({
      ad_network_provider: "ezoic",
      ezoic_placeholder_id: "101",
      ezoic_account_approved: false,
      ezoic_ads_enabled: false,
    });
    expect(connected.provider).toBe("ezoic");
    expect(ezoicMayServe(connected, true, "/play")).toBe(false);
    expect(ezoicMayServe({ ...connected, ezoicApproved: true }, true, "/play")).toBe(false);
    expect(ezoicMayServe({ ...connected, ezoicServingEnabled: true }, true, "/play")).toBe(false);
    expect(ezoicMayServe({ ...connected, ezoicApproved: true, ezoicServingEnabled: true }, false, "/play")).toBe(false);
    expect(ezoicMayServe({ ...connected, ezoicApproved: true, ezoicServingEnabled: true }, true, "/play")).toBe(true);
  });

  it("allows integration only on intended public reading pages", () => {
    for (const path of ["/", "/play", "/blog", "/blog/example"]) {
      expect(ezoicConnectionAllowed(path)).toBe(true);
    }
    for (const path of ["/admin", "/sessions/abc", "/checkout", "/deen", "/settings", "/session/a/review", "/join/a"]) {
      expect(ezoicConnectionAllowed(path)).toBe(false);
    }
  });

  it("uses a single shared /play ad slot and no active Adsterra widget", () => {
    const source = read("src/components/play/PlaySponsorSection.tsx");
    expect(source).toContain("provider={selectedAdNetwork.provider}");
    expect(source).toContain("ezoicPlaceholderId={selectedAdNetwork.ezoicPlaceholderId}");
    expect(source).not.toContain("<AdsterraNativeBanner");
  });

  it("preserves Google verification while gating Ezoic and AdSense in the head", () => {
    const head = read("src/components/root/RootShell.tsx");
    const root = read("src/routes/__root.tsx");
    expect(head).toContain('adProvider === "adsense"');
    expect(head).toContain('adProvider === "ezoic"');
    expect(head).toContain("cmp.gatekeeperconsent.com/min.js");
    expect(head).toContain("the.gatekeeperconsent.com/cmp.min.js");
    expect(head).toContain("www.ezojs.com/ezoic/sa.min.js");
    expect(root).toContain("google-adsense-account");
    expect(root).toContain("getPublicAdProviderSettings()");
  });

  it("requires real Ezoic approval and active serving before requesting a unit", () => {
    const slot = read("src/components/ads/AdSlot.tsx");
    expect(slot).toContain('if (provider === "ezoic")');
    expect(slot).toContain("ezoicMayServe");
    expect(slot).toContain("standalone.showAds?.(id)");
    expect(slot).not.toContain("isEzoicUser");
  });

  it("validates admin provider selections before writing to the configuration table", () => {
    const backend = read("src/lib/play-page.functions.ts");
    expect(backend).toContain('data.key === "ad_network_provider"');
    expect(backend).toContain('data.value !== "ezoic"');
    expect(backend).toContain("parseEzoicPlaceholderId(raw)");
    expect(backend).toContain('data.key === "ezoic_ads_enabled"');
  });
});
