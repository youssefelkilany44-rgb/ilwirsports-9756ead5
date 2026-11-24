// @vitest-environment node
/**
 * 029 T050 / FR-008 — why source registration and the connected catalogue can
 * differ.
 *
 * The registry is a real object (`mcp.tools`), so this asserts the actual
 * registration path rather than grepping for a name. The connected catalogue a
 * client sees is a snapshot taken when the MCP session was opened, so a tool
 * added after that handshake is absent until the client reconnects — that is a
 * connection-staleness fact, not a missing registration.
 *
 * No live writes: nothing here calls a handler.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import mcp from "@/lib/mcp/index";

type ToolLike = { name: string; description?: string; annotations?: Record<string, unknown> };
const tools = mcp.tools as unknown as ToolLike[];
const names = tools.map((t) => t.name);

const INDEX = readFileSync(resolve(process.cwd(), "src/lib/mcp/index.ts"), "utf8");

describe("029 MCP rails discovery", () => {
  it("registers the per-product payment-rails tool in the real registry", () => {
    const rails = tools.find((t) => t.name === "admin_set_product_payment_rails");
    expect(rails).toBeTruthy();
    // Two-step management is a write tool, never read-only.
    expect(rails?.annotations?.readOnlyHint).toBe(false);
    expect(rails?.description ?? "").toMatch(/confirm_token/i);
  });

  it("reaches the registry through an explicit import and array entry, not a glob", () => {
    // A glob/auto-discovery would make the catalogue depend on build order.
    expect(INDEX).toContain(
      'import adminSetProductPaymentRailsTool from "./tools/admin-set-product-payment-rails"',
    );
    expect(INDEX).toMatch(/\n\s*adminSetProductPaymentRailsTool,/);
  });

  it("has no duplicate tool names — a duplicate silently shadows one entry", () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const name of names) {
      if (seen.has(name)) duplicates.push(name);
      seen.add(name);
    }
    expect(duplicates).toEqual([]);
  });

  it("keeps the rails tool wired to the shared store authority, not an inline write", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/lib/mcp/tools/admin-set-product-payment-rails.ts"),
      "utf8",
    );
    // The write goes through the single server authority that owns rail rules.
    expect(src).toContain('import("@/lib/store/product-rail-management.server")');
    // And it is staff-gated with the store role set.
    expect(src).toContain("requireStaff(ctx,STORE_ROLES)");
    expect(src).toContain("confirm_token");
  });
});
