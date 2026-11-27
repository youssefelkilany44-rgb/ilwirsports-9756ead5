// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

const root = readFileSync("src/routes/__root.tsx", "utf8");
const loader = root.slice(root.indexOf("loader: async () =>"), root.indexOf("head: ({ matches, loaderData }) =>"));

describe("R98: all seven tabs share a concurrent fail-safe root loader", () => {
  it("runs independent branding and ad-provider reads together instead of serializing SSR", () => {
    expect(loader).toMatch(/const \[branding, adNetwork\] = await Promise\.all\(\[/);
    expect(loader).toContain("getPublishedBranding().catch(() => FALLBACK_PUBLIC_BRANDING)");
    expect(loader).toContain("getPublicAdProviderSettings().catch(() => DEFAULT_AD_PROVIDER_SETTINGS)");
    expect(loader).not.toMatch(/branding:\s*await getPublishedBranding/);
    expect(loader).not.toMatch(/adNetwork:\s*await getPublicAdProviderSettings/);
    expect(loader).toMatch(/return\s*\{\s*\.\.\.locale,\s*adCountry,\s*branding,\s*adNetwork,/);
  });
  it("retains offline standalone Arena fallback without any server settings reads", () => {
    const offline = loader.indexOf("navigator.onLine === false");
    const fallback = loader.indexOf("branding: FALLBACK_PUBLIC_BRANDING, adNetwork: DEFAULT_AD_PROVIDER_SETTINGS");
    const backend = loader.indexOf("const [branding, adNetwork] = await Promise.all");
    expect(offline).toBeGreaterThan(0);
    expect(fallback).toBeGreaterThan(offline);
    expect(fallback).toBeLessThan(backend);
  });
  it("keeps public branding and ad-country metadata from authoritative sources", () => {
    expect(loader).toContain("const locale = getRequestLocale()");
    expect(loader).toContain("const adCountry = getTrustedAdCountry()");
    expect(root).toContain("socialForRoute(branding");
    expect(root).toContain("adsAllowedOnRoute");
  });
});
