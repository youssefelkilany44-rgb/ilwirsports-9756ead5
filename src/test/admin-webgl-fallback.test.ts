import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { detectWebGL2 } from "@/components/admin/LiveViewGlobe";

describe("Growth Atlas WebGL isolation", () => {
  it("reports unavailable WebGL2 without throwing", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(detectWebGL2()).toBe(false);
    vi.restoreAllMocks();
  });

  it("keeps a local error boundary and aggregate fallback around the globe", () => {
    const src = readFileSync(join(process.cwd(), "src/components/admin/LiveViewGlobe.tsx"), "utf8");
    expect(src).toContain("GlobeErrorBoundary");
    expect(src).toContain("3D globe unavailable");
    expect(src).toContain("City aggregates remain available");
    expect(src).toContain("cities.map");
    expect(src).toContain("detectWebGL2");
  });
});
