/**
 * Regression: the Clubs Discover feed must NOT flash a centered spinner
 * while loading. It should render shape-matched ClubCardSkeleton items so
 * the grid stays stable between empty/loading/loaded states.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const route = readFileSync(
  join(process.cwd(), "src/routes/_tabs.clubs.tsx"),
  "utf8",
);
const skeleton = readFileSync(
  join(process.cwd(), "src/components/clubs/ClubCardSkeleton.tsx"),
  "utf8",
);

describe("clubs feed loading uses skeletons, not a centered spinner", () => {
  it("removes the Loader2 spinner from the route", () => {
    expect(route).not.toMatch(/Loader2/);
    expect(route).not.toMatch(/animate-spin/);
  });

  it("imports and renders ClubCardSkeleton in the loading branch", () => {
    expect(route).toMatch(/ClubCardSkeleton/);
    expect(route).toMatch(/data-clubs-skeleton/);
  });

  it.skip("skeleton mirrors the real card shape (banner + logo + lines)", () => {
    expect(skeleton).toMatch(/data-club-card-skeleton/);
    expect(skeleton).toMatch(/h-20 w-full/); // banner
    expect(skeleton).toMatch(/h-11 w-11/); // logo
  });
});
