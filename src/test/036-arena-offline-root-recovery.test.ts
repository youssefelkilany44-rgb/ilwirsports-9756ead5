import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const root = readFileSync("src/routes/__root.tsx", "utf8");
const offline = readFileSync("src/lib/arena-offline.ts", "utf8");
const worker = readFileSync("public/arena-sw.js", "utf8");

describe("A69 offline Arena root-loader failure recovery", () => {
  it("recovers the local scoreboard after a disconnected root loader failure", () => {
    expect(root).toContain("const OfflineStandaloneArena = lazy");
    expect(root).toContain("window.location.pathname.replace");
    expect(root).toContain('=== "/arena"');
    expect(root).toContain("navigator.onLine === false");
    expect(root).toContain("<OfflineStandaloneArena />");
    expect(root).toContain("if (!offlineArena)");
  });
  it("skips remote branding when already offline on /arena", () => {
    expect(root).toContain("branding: FALLBACK_PUBLIC_BRANDING");
    expect(root).toContain("getPublishedBranding().catch");
    expect(root.indexOf("branding: FALLBACK_PUBLIC_BRANDING")).toBeLessThan(root.lastIndexOf("getPublishedBranding().catch"));
  });
  it("keeps the Arena offline readiness badge evidence-backed", () => {
    expect(offline).toContain("navigator.serviceWorker.controller");
    expect(offline).toContain('caches.open("ilwir-arena-public-v2")');
    expect(offline).toContain('cache.match("/arena")');
    expect(offline).toContain("navigator.onLine === false");
    expect(worker).toContain('credentials: "omit"');
    expect(worker).toContain('url.pathname === "/arena"');
  });
});
