import { describe, expect, it } from "vitest";
import { articleCategory, ILWIR_ARTICLE_CATEGORIES, summarizeEditorialCatalog } from "@/lib/article-editorial-categories";

describe("ILWIR editorial MCP categories", () => {
  it("uses the real Journal classification rather than keyword guesses", () => {
    expect(ILWIR_ARTICLE_CATEGORIES.map((x) => x.label)).toEqual([
      "Session stories", "Store & kits", "Guides & tips",
    ]);
    expect(articleCategory({ session_id: "s", product_id: "p" })).toBe("session");
    expect(articleCategory({ product_id: "p" })).toBe("store");
    expect(articleCategory({})).toBe("guide");
  });
  it("separately reports status and AI hero lifecycle, with no invented counts", () => {
    const result = summarizeEditorialCatalog([
      { session_id: "s1", status: "published", hero_job_status: "completed" },
      { product_id: "p1", status: "draft", hero_job_status: "processing" },
      { status: "published" },
    ]);
    expect(result.categories).toEqual({ session: 1, store: 1, guide: 1 });
    expect(result.statuses).toEqual({ published: 2, draft: 1 });
    expect(result.heroJobs).toEqual({ completed: 1, processing: 1, idle: 1 });
  });
});
