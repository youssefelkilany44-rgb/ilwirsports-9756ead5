import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const routes = [
  ["admin.articles.tsx", 1],
  ["admin.errors.tsx", 1],
  ["admin.analytics.tsx", 2],
  ["admin.perf.tsx", 1],
  ["admin.import-audit.tsx", 1],
  ["admin.import-verify.tsx", 1],
  ["admin.installs.tsx", 1],
] as const;

describe("responsive admin data tables", () => {
  it.each(routes)("%s owns accessible horizontal scroll regions", (file, count) => {
    const src = readFileSync(join(process.cwd(), "src/routes", file), "utf8");
    const markers = src.match(/data-admin-scroll-region/g) ?? [];
    expect(markers).toHaveLength(count);

    for (const marker of markers) {
      const index = src.indexOf(marker);
      const region = src.slice(index, index + 700);
      expect(region).toContain('role="region"');
      expect(region).toContain("tabIndex={0}");
      expect(region).toContain("overflow-x-auto");
      expect(region).toContain("min-w-max");
    }
  });
});
