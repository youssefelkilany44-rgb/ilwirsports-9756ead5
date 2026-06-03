/**
 * Guards that /discover always redirects to /sessions/map and the canonical /
 * og:url meta tags resolve to the same canonical destination.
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
  it("PREMIUM_PATHS.discover points to /sessions/map", () => {
    expect(PREMIUM_PATHS.discover).toBe("/sessions/map");
  });

  it("shareUrl.discover() ends with /sessions/map", () => {
    expect(shareUrl.discover().endsWith("/sessions/map")).toBe(true);
  });

  it("route component navigates to /sessions/map", () => {
    expect(discoverSrc).toMatch(/<Navigate\s+to=["']\/sessions\/map["']/);
  });

  it("canonical link uses shareUrl.discover()", () => {
    expect(discoverSrc).toMatch(/rel:\s*["']canonical["'][^}]*href:\s*shareUrl\.discover\(\)/);
  });

  it("og:url meta uses shareUrl.discover()", () => {
    expect(discoverSrc).toMatch(/property:\s*["']og:url["'][^}]*content:\s*shareUrl\.discover\(\)/);
  });
});
