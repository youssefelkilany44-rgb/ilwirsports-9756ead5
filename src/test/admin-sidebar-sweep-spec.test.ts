import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("admin sidebar sweep spec", () => {
  const spec = readFileSync("e2e/admin-sidebar-sweep.spec.ts", "utf8");
  it("reads routes from NAV_SECTIONS, not a hand-kept list", () => {
    expect(spec).toContain('indexOf("const NAV_SECTIONS")');
    expect(spec).not.toMatch(/"\/admin\/seo-dispatch"/);
  });
  it("covers the three failure modes", () => {
    expect(spec).toContain("#route-error-title");
    expect(spec).toContain("still loading after");
    expect(spec).toContain("pageerror");
  });
  it("the markers it looks for still exist in the app", () => {
    expect(readFileSync("src/components/RouteErrorFallback.tsx", "utf8")).toContain('id="route-error-title"');
    expect(readFileSync("src/routes/admin.tsx", "utf8")).toContain("Admin unavailable");
  });
});
