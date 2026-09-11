import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Regression lock for the Consent Mode v2 ordering defect.
 *
 * Measured 2026-09-11 against SSR output: React 19 hoists `<script async src>`
 * to the very top of <head>, above <title> and above every inline script. So
 * while `__root.tsx` declared gtag.js + adsbygoogle.js as head() scripts, NO
 * inline "consent default" could ever execute before them — EEA/UK/CH visitors
 * got a fully-enabled ad tag regardless of consent state.
 *
 * The fix appends both tags from inside the consent bootstrap in RootShell.
 * These assertions fail if anyone moves the tags back into head().
 */

const root = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("AdSense consent mode ordering", () => {
  const shell = root("src/components/root/RootShell.tsx");
  const rootRoute = root("src/routes/__root.tsx");

  it("declares consent defaults before appending any Google tag", () => {
    const defaultsAt = shell.indexOf("gtag('consent','default'");
    const gtagAt = shell.indexOf("googletagmanager.com/gtag/js");
    const adsAt = shell.indexOf("pagead2.googlesyndication.com");

    expect(defaultsAt).toBeGreaterThan(-1);
    expect(gtagAt).toBeGreaterThan(defaultsAt);
    expect(adsAt).toBeGreaterThan(defaultsAt);
  });

  it("denies ad storage, user data and personalisation in EEA/UK/CH by default", () => {
    expect(shell).toContain("ad_storage:'denied'");
    expect(shell).toContain("ad_user_data:'denied'");
    expect(shell).toContain("ad_personalization:'denied'");
    // A representative sample of the regional scope.
    for (const region of ["'DE'", "'FR'", "'GB'", "'CH'", "'IE'"]) {
      expect(shell).toContain(region);
    }
  });

  it("renders the bootstrap ahead of <HeadContent />", () => {
    const bootstrapAt = shell.indexOf("dangerouslySetInnerHTML");
    const headContentAt = shell.indexOf("<HeadContent />");
    expect(bootstrapAt).toBeGreaterThan(-1);
    expect(headContentAt).toBeGreaterThan(bootstrapAt);
  });

  it("keeps Google tags OUT of the route head() scripts array (React hoists them)", () => {
    // Only the scripts array matters — comments naming the URLs are fine.
    const scriptsStart = rootRoute.indexOf("scripts: [");
    expect(scriptsStart).toBeGreaterThan(-1);
    const scriptsBlock = rootRoute.slice(scriptsStart, scriptsStart + 4000);
    expect(scriptsBlock).not.toMatch(/src:\s*["'][^"']*pagead2\.googlesyndication\.com/);
    expect(scriptsBlock).not.toMatch(/src:\s*["'][^"']*googletagmanager\.com/);
  });

  it("still asserts AdSense site ownership via the meta tag", () => {
    expect(rootRoute).toContain("google-adsense-account");
    expect(rootRoute).toContain("ca-pub-8601180242474373");
  });
});
