import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { NETWORK_ORDER, parseAdNetworks, resolvePublicAdSettings } from "@/lib/ad-provider";

describe("Spec036 R249 HilltopAds ownership and non-serving provider", () => {
  const filename = "80fd0a9a9927e69911b1.txt";
  const verificationToken = "80fd0a9a9927e69911b159f1816a3cb29b10a4cf";

  it("publishes exact owner-supplied ownership file at root with no newline", () => {
    const uploaded = readFileSync(`public/${filename}`);
    expect(uploaded.toString("utf8")).toBe("59f1816a3cb29b10a4cf");
    expect(uploaded.length).toBe(20);
  });

  it("sets exact alternative HilltopAds verification meta in SSR head", () => {
    const source = readFileSync("src/components/root/RootShell.tsx", "utf8");
    expect(source).toContain(`<meta name="${verificationToken}"`);
    expect(source).toContain(`content="${verificationToken}"`);
    expect(source).not.toContain("hilltopads.com/adscript");
  });

  it("supports the new provider independently without losing other providers", () => {
    expect(NETWORK_ORDER).toEqual(["adsense", "ezoic", "infolinks", "hilltopads", "monetag"]);
    const all = parseAdNetworks(["hilltopads", "infolinks", "adsense", "ezoic"]);
    expect(all).toEqual(["adsense", "ezoic", "infolinks", "hilltopads"]);
    expect(resolvePublicAdSettings({ad_networks_enabled:["hilltopads"]}).enabledProviders).toEqual(["hilltopads"]);
    expect(parseAdNetworks(["maliciousScript", "hilltopads"])).toEqual(["hilltopads"]);
  });

  it("requires real zone-code review before rendering any HilltopAds unit", () => {
    const stack = readFileSync("src/components/ads/AdNetworkStack.tsx", "utf8");
    const slot = readFileSync("src/components/ads/AdSlot.tsx", "utf8");
    expect(stack).toContain("<HilltopAdsSandboxPreview");
    expect(stack).toContain("The normal /play view never loads this zone");
    expect(slot).toContain('provider === "hilltopads"');
    expect(stack).not.toContain("hilltopads.com");
  });

  it("admin provides clickable verification file and portal without fake approval", () => {
    const admin = readFileSync("src/routes/admin.sponsors.tsx", "utf8");
    expect(admin).toContain('data-testid="hilltopads-settings"');
    expect(admin).toContain(`https://ilwirsports.app/${filename}`);
    expect(admin).toContain("https://user.hilltopads.com/publisher/sites");
    expect(admin).toContain("site ID 931448");
    expect(admin).toContain("popup");
  });
});
