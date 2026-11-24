import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Cross-lane regression: Agent 2 replaced the admin list backend with
 * listMerchantOrdersFiltered; Agent 5's product-kind fix must run there too.
 * Semantic behavior of the verifier is covered by 037-review-order-kind-provenance.
 */
describe("Spec037 A16/A19 integrated server order kind evidence", () => {
  const server = readFileSync(resolve(process.cwd(), "src/lib/store/merchant-orders-query.functions.ts"), "utf8");
  const oldPath = readFileSync(resolve(process.cwd(), "src/lib/admin.functions.ts"), "utf8");
  const ui = readFileSync(resolve(process.cwd(), "src/routes/admin.orders.tsx"), "utf8");
  it("authoritatively hydrates every filtered and unfiltered server page", () => {
    expect(server).toContain("await attachVerifiedOrderItemKinds(rows, supabaseAdmin as unknown as VariantClient);");
    expect(server).toContain("attachStaffDetail(page.rows as unknown as MerchantHydratedRow[])");
    expect(server).toContain("const rows = await attachStaffDetail(");
    expect(server).not.toContain('product_kind: "physical"');
  });
  it("keeps the old list path and new UI fail-closed on unknown kinds", () => {
    expect(oldPath).toContain("await attachVerifiedOrderItemKinds(list, supabaseAdmin as unknown as VariantClient)");
    expect(ui).toContain('product_kind_resolution?: "verified" | "partial" | "unavailable"');
    expect(ui).toContain('o.product_kind_resolution !== "verified"');
  });
});
