import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
const read = (p: string) => readFileSync(p, "utf8");
describe("Spec036 R255 Monetag Vignette live auto integration", () => {
  it("boots from SSR head on /play when selected and consent was granted", () => {
    const root = read("src/components/root/RootShell.tsx");
    expect(root).toContain('(pathname === "/" || pathname === "/play") && activeNetworks.includes("monetag")');
    expect(root).toContain("document.head.appendChild(document.createElement('script'))");
    expect(root).toContain("s.dataset.zone='12322236'");
    expect(root).toContain("s.src='https://n6wxm.com/vignette.min.js'");
    expect(root).toContain('data-testid="monetag-vignette-head-bootstrap"');
    expect(root).toContain("window.__ilwirLoadMonetagVignette=function()");
    expect(root).toContain("localStorage.getItem('ilwir.ads_consent')!=='granted'");
    expect(root).toContain('window.__ilwirLoadMonetagVignette();');
  });
  it("loads without an additional QA button and respects a persisted one-time privacy choice", () => {
    const runtime = read("src/components/ads/MonetagVignetteLive.tsx");
    expect(runtime).toContain('getAdsConsent() !== "granted"');
    expect(runtime).toContain('window.addEventListener("ilwir:ads-consent"');
    expect(runtime).toContain('s.dataset.zone = MONETAG_ZONE');
    expect(runtime).toContain('s.src = MONETAG_VIGNETTE_SRC');
    expect(runtime).toContain("removeInjectedTag()");
    expect(runtime).not.toContain("monetag_test");
    expect(runtime).not.toContain("vignette-qa-load");
  });
  it("keeps existing publisher order, toggle and admin live link", () => {
    const stack = read("src/components/ads/AdNetworkStack.tsx");
    const admin = read("src/routes/admin.sponsors.tsx");
    expect(stack).toContain('<MonetagVignetteLive enabled />');
    expect(admin).toContain('data-testid="monetag-live-link"');
    expect(admin).toContain("zone 12322236");
    expect(read("src/lib/ad-provider.ts")).toContain('"adsense", "ezoic", "infolinks", "hilltopads", "monetag"');
  });
  it("does not replace Firebase messaging worker with Monetag push worker", () => {
    expect(existsSync("public/sw.js")).toBe(false);
    expect(read("src/lib/fcm.ts")).toContain('navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" })');
  });
});
