import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  NETWORK_ORDER,
  parseAdNetworks,
  parseMonetagMetaValue,
  resolveAdProvider,
  resolvePublicAdSettings,
} from "@/lib/ad-provider";

const source = (p: string) => readFileSync(p, "utf8");

describe("R250 Monetag verification staging without root service-worker replacement", () => {
  it("supports independent fifth publisher selection in stable order", () => {
    expect(NETWORK_ORDER).toEqual(["adsense", "ezoic", "infolinks", "hilltopads", "monetag"]);
    expect(parseAdNetworks(["monetag", "ezoic", "adsense", "monetag"])).toEqual([
      "adsense", "ezoic", "monetag",
    ]);
    expect(resolveAdProvider("monetag")).toBe("monetag");
    expect(resolvePublicAdSettings({ ad_networks_enabled: ["monetag"] }).enabledProviders)
      .toEqual(["monetag"]);
  });

  it("does not invent a Monetag approval or verification meta token", () => {
    const absent = resolvePublicAdSettings({ ad_networks_enabled: ["monetag"] });
    expect(absent.monetagVerificationName).toBeNull();
    expect(absent.monetagVerificationContent).toBeNull();
  });

  it("validates only safe verification meta name and content values", () => {
    expect(parseMonetagMetaValue("monetag", "name")).toBe("monetag");
    expect(parseMonetagMetaValue("token:verification", "name")).toBe("token:verification");
    expect(parseMonetagMetaValue("longBase64+/value==", "content")).toBe("longBase64+/value==");
    for (const attack of [
      "<script>", '" onload="alert(1)', "<meta name=evil>", "javascript:alert(1)",
      "a".repeat(257), "", "   ",
    ]) {
      expect(parseMonetagMetaValue(attack, "content")).toBeNull();
    }
    expect(parseMonetagMetaValue("<script>", "name")).toBeNull();
  });

  it("provides meta tag SSR wiring without running push/MultiTag code", () => {
    const root = source("src/components/root/RootShell.tsx");
    const server = source("src/lib/play-page.functions.ts");
    const route = source("src/routes/__root.tsx");
    expect(root).toContain('pathname === "/" && monetagVerificationName && monetagVerificationContent');
    expect(root).toContain('<meta name={monetagVerificationName} content={monetagVerificationContent} />');
    expect(server).toContain('"monetag_verification_name", "monetag_verification_content"');
    expect(server).toContain('parseMonetagMetaValue(raw, attribute)');
    expect(route).toContain('monetagVerificationName={data?.adNetwork?.monetagVerificationName}');
  });

  it("does not create a public root sw.js that could replace Firebase Messaging", () => {
    expect(existsSync("public/sw.js")).toBe(false);
    const fcm = source("src/lib/fcm.ts");
    expect(fcm).toContain('navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" })');
  });

  it("does not request Monetag popunder or root-scope push ads anywhere", () => {
    const slot = source("src/components/ads/AdSlot.tsx");
    const stack = source("src/components/ads/AdNetworkStack.tsx");
    expect(slot).toContain('provider === "monetag"');
    expect(stack).toContain("Monetag remains verification-only");
    expect(stack).not.toContain('importScripts(');
    expect(stack).not.toContain("serviceWorker.register");
  });

  it("exposes an actionable Monetag approval flow in admin", () => {
    const admin = source("src/routes/admin.sponsors.tsx");
    expect(admin).toContain('data-testid="monetag-settings"');
    expect(admin).toContain("sites/3587918");
    expect(admin).toContain("zone 12317982");
    expect(admin).toContain('saveKey("monetag_verification_name"');
    expect(admin).toContain('saveKey("monetag_verification_content"');
    expect(admin).toContain("Other options");
  });
});
