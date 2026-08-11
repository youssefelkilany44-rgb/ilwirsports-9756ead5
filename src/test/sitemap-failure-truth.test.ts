import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderSitemapUnavailable } from "@/lib/sitemap-shared";

const productSource = readFileSync(
  join(process.cwd(), "src", "routes", "sitemap-products[.]xml.ts"),
  "utf8",
);

describe("dynamic sitemap truth", () => {
  it("returns a non-cacheable 503 when a sitemap source fails", () => {
    const response = renderSitemapUnavailable();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("retry-after")).toBe("300");
  });

  it("includes only public published products", () => {
    expect(productSource).toContain('.eq("is_active", true)');
    expect(productSource).toContain('.eq("status", "published")');
    expect(productSource).toContain('.is("archived_at", null)');
    expect(productSource).toContain('.is("draft_of", null)');
    expect(productSource).toContain("if (error) throw error");
    expect(productSource).toContain("return renderSitemapUnavailable()");
  });
});
