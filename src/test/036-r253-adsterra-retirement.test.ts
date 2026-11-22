import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
const read = (path: string) => readFileSync(path, "utf8");

describe("Spec036 R253 — obsolete vendor removed without disrupting approved providers", () => {
  it("does not ship the retired ad component or snippet editor", () => {
    expect(existsSync("src/components/ads/AdsterraNativeBanner.tsx")).toBe(false);
    const admin = read("src/routes/admin.sponsors.tsx");
    expect(admin).not.toContain("Adsterra");
    expect(admin).not.toContain("saveAdsterraSnippet");
    expect(admin).not.toContain("ad-snippet-input");
    expect(admin).toContain("monetag-settings");
    expect(admin).toContain("hilltopads-settings");
  });
  it("refuses obsolete new server config writes while preserving five publishers", () => {
    const server = read("src/lib/play-page.functions.ts");
    expect(server).not.toContain("export const saveAdsterraSnippet");
    expect(server).toContain('["adsterra_script_url", "adsterra_container_id", "ad_script_id"]');
    const stack = read("src/components/ads/AdNetworkStack.tsx");
    expect(read("src/lib/ad-provider.ts")).toContain("NETWORK_ORDER");
    expect(stack).toContain("<HilltopAdsSandboxPreview");
  });
  it("preserves the safe Monetag ownership metadata in the public root HTML", () => {
    const root = read("src/components/root/RootShell.tsx");
    expect(root).toContain('pathname === "/" && monetagVerificationName && monetagVerificationContent');
    expect(root).toContain("<meta name={monetagVerificationName} content={monetagVerificationContent} />");
  });
  it("offers an explicit, reversible Hilltop test consent step without automatically granting", () => {
    const source = read("src/components/ads/HilltopAdsSandboxPreview.tsx");
    expect(source).toContain('if (getAdsConsent() !== "granted")');
    expect(source).toContain('data-testid="hilltopads-qa-consent"');
    expect(source).toContain('setAdsConsent("granted")');
    expect(source).toContain('href="/settings/ads-debug"');
    expect(source).toContain('sandbox="allow-scripts"');
  });
});
