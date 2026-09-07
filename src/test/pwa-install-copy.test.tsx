import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * 007 T063: no install affordance may imply a native download until a real
 * native binary exists. The PWA sheet must speak only in PWA terms (home
 * screen, browser, install prompt) — never App Store, Play Store, APK, or a
 * "download the app" binary promise.
 */
const PWA_SURFACES = [
  "src/components/PwaInstallSheet.tsx",
  "src/components/PwaUpdateSheet.tsx",
  "src/components/PwaUnsupportedSheet.tsx",
  "src/hooks/use-pwa-install.ts",
  "src/components/notifications/PushPromptBanner.tsx",
] as const;

const NATIVE_DOWNLOAD_CLAIMS = [
  "App Store",
  "Play Store",
  "Google Play",
  "APK",
  ".apk",
  "Download the app",
  "download our app",
  "Get it on",
  "native download",
] as const;

describe("007 T063: PWA install copy never promises a native binary", () => {
  it("finds zero native-store claims across the PWA surfaces", () => {
    const violations: string[] = [];
    for (const rel of PWA_SURFACES) {
      const src = readFileSync(resolve(process.cwd(), rel), "utf8");
      NATIVE_DOWNLOAD_CLAIMS.forEach((claim) => {
        if (src.includes(claim)) violations.push(`${rel}: ${claim}`);
      });
    }
    expect(violations, `Native-download claims:\n${violations.join("\n")}`).toEqual([]);
  });

  it("keeps the honest browser fallback visible", () => {
    const src = readFileSync(resolve(process.cwd(), "src/components/PwaInstallSheet.tsx"), "utf8");
    expect(src).toMatch(/Continue in Browser/);
    expect(src).toMatch(/Add to Home Screen/);
  });

  it("NEGATIVE CONTROL: the claim list bites on a store badge", () => {
    const violating = `Get it on Google Play`;
    expect(NATIVE_DOWNLOAD_CLAIMS.some((c) => violating.includes(c))).toBe(true);
    const clean = `Add to Home Screen for the full experience`;
    expect(NATIVE_DOWNLOAD_CLAIMS.some((c) => clean.includes(c))).toBe(false);
  });
});
