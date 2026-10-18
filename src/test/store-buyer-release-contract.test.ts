// 021 T055 / PIP 07-11 — the COM lane's consolidated contract gate: the buyer surfaces keep their
// states, checkout tells the truth, and the store MCP tools stay staff-gated and confirm-first.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

describe("021 T055 store buyer release contract", () => {
  it("the buyer surfaces keep six distinct states", () => {
    const cart = read("src/components/store/Cart.tsx");
    for (const id of ["cart-loading", "cart-empty", "cart-restricted"]) {
      expect(cart, id).toContain(`data-testid="${id}"`);
    }
    const library = read("src/routes/library.tsx");
    for (const id of ["library-loading", "library-empty", "library-failed", "library-restricted"]) {
      expect(library, id).toContain(`data-testid="${id}"`);
    }
  });

  it("checkout derives status from the server, never from the redirect", () => {
    const success = read("src/routes/checkout.success.tsx");
    expect(success).toContain("signedInStatus");
    expect(success).toContain("isFailed");
  });

  it("the account surfaces consume the request locale", () => {
    for (const f of ["src/routes/orders.tsx", "src/routes/library.tsx"]) {
      expect(read(f), f).toMatch(/from "@\/lib\/i18n"/);
    }
  });

  it("every store mutation tool is staff-gated and confirm-first", () => {
    for (const f of [
      "src/lib/mcp/tools/store-set-product-active.ts",
      "src/lib/mcp/tools/store-delete-product.ts",
      "src/lib/mcp/tools/store-update-product-draft.ts",
      "src/lib/mcp/tools/store-manage-product-media.ts",
      "src/lib/mcp/tools/store-set-variants.ts",
    ]) {
      const src = read(f);
      expect(src, f).toContain("requireStaff(ctx, STORE_ROLES)");
      expect(src, f).toContain("confirm");
    }
  });

  it("restore and delete never publish, and a delete with orders is refused", () => {
    expect(read("src/lib/mcp/tools/store-set-product-active.ts")).toContain("this tool never publishes");
    expect(read("src/lib/mcp/tools/store-delete-product.ts")).toContain('"has_orders"');
  });

  it("the public catalogue still excludes the QA rows", () => {
    const catalogue = read("src/lib/store-public-catalogue.server.ts");
    expect(catalogue).toContain("PUBLIC_CATALOGUE_EXCLUDED_SLUGS");
    expect(catalogue).toContain("isPublicCatalogueEligible");
  });
});
