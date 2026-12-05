import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { STATIC_GUIDES, relatedStaticGuides, staticGuidesForSport } from "@/lib/static-guides";

describe("static guide internal linking", () => {
  it("covers every hand-written /blog route", () => {
    const dir = join(__dirname, "../routes");
    const slugs = readdirSync(dir)
      .filter((f) => /^blog\.[a-z0-9-]+\.tsx$/.test(f) && f !== "blog.index.tsx")
      .map((f) => f.replace(/^blog\./, "").replace(/\.tsx$/, ""));
    expect(STATIC_GUIDES.map((g) => g.slug).sort()).toEqual(slugs.sort());
  });
  it("gives each guide three distinct siblings that are not itself", () => {
    for (const g of STATIC_GUIDES) {
      const rel = relatedStaticGuides(g.slug);
      expect(rel).toHaveLength(3);
      expect(new Set(rel.map((r) => r.slug)).size).toBe(3);
      expect(rel.some((r) => r.slug === g.slug)).toBe(false);
    }
  });
  it("prefers same-sport siblings first", () => {
    expect(relatedStaticGuides("kl-padel-court-guide")[0].slug).toMatch(/padel/);
  });
  it("hubs get their sport's guides, and general ones when the sport has none", () => {
    expect(staticGuidesForSport("Padel").every((g) => /padel/.test(g.slug))).toBe(true);
    expect(staticGuidesForSport("Sports").length).toBeGreaterThan(0);
    expect(staticGuidesForSport("Football").length).toBeGreaterThan(0);
  });
});

describe("static blog routes opt in to related guides", () => {
  it("passes its slug to BlogPost", () => {
    const dir = join(__dirname, "../routes");
    const files = readdirSync(dir).filter(
      (f) => /^blog\.[a-z0-9-]+\.tsx$/.test(f) && f !== "blog.index.tsx",
    );
    for (const f of files) {
      const src = require("node:fs").readFileSync(join(dir, f), "utf8");
      expect(src, f).toContain('slug={PATH.replace("/blog/", "")}');
    }
  });
});
