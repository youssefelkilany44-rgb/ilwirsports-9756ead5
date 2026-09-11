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
    // The route reads the explicit public projection; its row predicate and
    // allow-list live in the security-barrier view, not in browser-style
    // filters that can drift from the catalogue contract.
    expect(productSource).toContain('.from("store_public_products")');
    expect(productSource).toContain('.select("slug, updated_at")');
    expect(productSource).not.toContain('.select("*")');
    expect(productSource).toContain("if (error) throw error");
    expect(productSource).toContain("return renderSitemapUnavailable()");
  });
});
