import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(resolve(process.cwd(), "src/components/store/ProductDetail.tsx"), "utf8");

describe("PDP mobile edge spacing", () => {
  it("hero grid columns cannot grow past the viewport (min-w-0 tracks)", () => {
    expect(src).toContain("grid grid-cols-1 gap-10 px-4");
    expect(src).toContain("lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]");
  });
  it("pillar carousel snaps cards to the page margin on both sides", () => {
    expect(src).toMatch(/-mx-4 flex snap-x snap-mandatory scroll-px-4/);
  });
});
