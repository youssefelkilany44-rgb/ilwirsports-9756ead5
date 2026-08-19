/**
 * Regression: the Session Detail page must not flash a centered full-screen
 * spinner while loading. It should render a shape-matched skeleton so the
 * layout stays stable and the page feels instant.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const route = readFileSync(resolve(__dirname, "../routes/sessions.$sessionId.tsx"), "utf8");
const skeleton = readFileSync(
  resolve(__dirname, "../components/sessions/SessionDetailSkeleton.tsx"),
  "utf8",
);

describe("Session detail loading state", () => {
  it("imports and renders SessionDetailSkeleton in the loading branch", () => {
    expect(route).toContain(
      'import { SessionDetailSkeleton } from "@/components/sessions/SessionDetailSkeleton"',
    );
    // Stale-while-revalidate: show the skeleton only on the FIRST load (no
    // cached good data). Once we have lastGoodRef we keep showing it during
    // refetch instead of flashing the skeleton again.
    expect(route).toMatch(
      /if\s*\(\s*isLoading\s*&&\s*!lastGoodRef\.current\s*\)\s*{\s*return\s*<SessionDetailSkeleton\s*\/>/,
    );
  });

  it("no longer renders a full-screen Loader2 in the loading branch", () => {
    // The contextual button spinner (host-ops, leave button) is still OK,
    // but the min-h-screen Loader2 wrapper must be gone.
    expect(route).not.toMatch(/min-h-screen[^"]*">\s*<Loader2 className="h-5 w-5 animate-spin"/);
  });

  it("skeleton mirrors the real page shape (hero, meta rows, CTA)", () => {
    expect(skeleton).toContain("data-session-detail-skeleton");
    // hero title block + meta rows + primary CTA pill
    expect(skeleton).toMatch(/h-7 w-3\/4/);
    expect(skeleton).toMatch(/h-12 w-full rounded-full/);
  });
});
