/**
 * Guards that /discover is a real page that self-canonicals to /discover,
 * and that PREMIUM_PATHS.discover / shareUrl.discover() agree.
 *
 * Previously /discover redirected to /sessions/map; the page is now a
 * full DiscoveryRails surface and must self-reference in canonical + og:url.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PREMIUM_PATHS, shareUrl } from "@/lib/routes";

const discoverSrc = fs.readFileSync(
  path.join(process.cwd(), "src/routes/discover.tsx"),
  "utf8",
);

describe("/discover canonical wiring", () => {
  it("PREMIUM_PATHS.discover points to /discover", () => {
    expect(PREMIUM_PATHS.discover).toBe("/discover");
  });

  it("shareUrl.discover() ends with /discover", () => {
    expect(shareUrl.discover().endsWith("/discover")).toBe(true);
  });

  it("route component renders DiscoveryRails (not a redirect)", () => {
    expect(discoverSrc).toMatch(/<DiscoveryRails\b/);
  });

  it("canonical link uses shareUrl.discover()", () => {
    expect(discoverSrc).toMatch(/rel:\s*["']canonical["'][^}]*href:\s*shareUrl\.discover\(\)/);
  });

  it("og:url meta uses shareUrl.discover()", () => {
    expect(discoverSrc).toMatch(/property:\s*["']og:url["'][^}]*content:\s*shareUrl\.discover\(\)/);
  });
});
