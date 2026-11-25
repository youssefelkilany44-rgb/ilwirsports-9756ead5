// @vitest-environment happy-dom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { ToolContext } from "@lovable.dev/mcp-js";
import { join } from "node:path";
import operationsHealth, { summarizeStoreOperations } from "@/lib/mcp/tools/store-operations-health";
import {
  registerProductWebMcpTools, readVisibleProductKits, selectVisibleProductKit,
} from "@/lib/webmcp/store-product-tools";

const PRODUCT = "fcab8016-5601-4470-92fe-851983087dfb";

describe("Store operations health MCP (read-only)", () => {
  it("detects preorder zero stock, package-price drift and international configured rates", () => {
    const summary = summarizeStoreOperations(
      [{ id: PRODUCT, title: "ILWIR Kit", status: "published", is_active: true, preorder: true, product_kind: "physical" }],
      [{ id: "v1", product_id: PRODUCT, stock: 0, reserved: 0, price_cents: 7900, package_id: "p1" }],
      [{ id: "p1", product_id: PRODUCT, code: "signal", title: "Jersey", price_cents: 3500 }],
      [
        { region: "MY", label: "Malaysia", currency: "MYR", rate_cents: 1000, free_above_cents: 25000 },
        { region: "SG", label: "Singapore", currency: "MYR", rate_cents: 2200, free_above_cents: null },
      ],
    );
    expect(summary.products[0].warnings).toContain("preorder_with_zero_recorded_stock");
    expect(summary.products[0].warnings).toContain("package_variant_price_mismatch");
    expect(summary.products[0].recorded_stock).toBe(0);
    expect(summary.products[0].available_units_estimate).toBe(0);
    expect(summary.shipping.malaysia_only_configured).toBe(false);
    expect(summary.shipping.non_malaysia_regions).toEqual(["SG"]);
    expect(summary.read_only).toBe(true);
    expect(operationsHealth.outputSchema?.operations_health.safeParse(summary).success).toBe(true);
  });

  it("clamps reserved to nonnegative availability; no unexpected implicit stock updates", () => {
    const summary = summarizeStoreOperations(
      [{ id: PRODUCT, title: "Test", status: "draft", is_active: false, preorder: false, product_kind: "physical" }],
      [{ id: "v1", product_id: PRODUCT, stock: 3, reserved: 7, price_cents: 100, package_id: null }],
      [], [],
    );
    expect(summary.products[0].available_units_estimate).toBe(0);
    expect(summary.products[0].warnings).toContain("reservations_exceed_stock");
    expect(summary.shipping.malaysia_only_configured).toBe(false);
  });

  it("refuses a caller without an OAuth identity before any database read", async () => {
    const result = await (operationsHealth as any).handler({ limit: 5 }, new ToolContext(undefined));
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("unauthenticated");
  });

  it("has a staff guard, bounded requests, safe errors, no writes and registered tool", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/mcp/tools/store-operations-health.ts"), "utf8");
    const registry = readFileSync(join(process.cwd(), "src/lib/mcp/index.ts"), "utf8");
    expect(operationsHealth.name).toBe("store_operations_health");
    expect(operationsHealth.annotations?.readOnlyHint).toBe(true);
    expect(src).toContain("requireStaff(ctx, STORE_ROLES)");
    expect(src).toContain(".limit(1001)");
    expect(src).toContain("report_too_large");
    expect(src).not.toMatch(/\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
    expect(registry).toContain("storeOperationsHealthTool,");
  });
});

const productPage = "/product/ilwir-obsidian-energy";
function page() {
  window.history.replaceState(null, "", productPage);
  document.body.innerHTML = [
    '<main data-webmcp-product-slug="ilwir-obsidian-energy">',
    '<button data-tier="signal-jersey" aria-pressed="true">Signal Jersey MYR 75.05</button>',
    '<button data-tier="match-kit" aria-pressed="false">Match Kit MYR 113.05</button>',
    '</main>',
  ].join("");
}
describe("Browser WebMCP product tools", () => {
  beforeEach(() => {
    page();
    // happy-dom has no layout engine; the actual WebMCP reader verifies rendered boxes.
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() => {
      const rectangles = [new DOMRect(0, 0, 180, 40)];
      return Object.assign(rectangles, { item: (index: number) => rectangles[index] ?? null });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    delete (document as Document & { modelContext?: unknown }).modelContext;
  });
  it("reads only rendered kit details and does not disclose private data", () => {
    const result = readVisibleProductKits(document) as { kits: Array<{ kit_code: string; visible_label: string; selected: boolean }> };
    expect(result.kits).toHaveLength(2);
    expect(result.kits[0]).toMatchObject({ kit_code: "signal-jersey", selected: true, visible_label: "Signal Jersey MYR 75.05" });
    expect(result.kits[1].visible_label).toContain("MYR 113.05");
  });
  it("selects only an existing kit; never cart, checkout, or payment", () => {
    const first = document.querySelector<HTMLButtonElement>('[data-tier="signal-jersey"]')!;
    const second = document.querySelector<HTMLButtonElement>('[data-tier="match-kit"]')!;
    second.addEventListener("click", () => { first.setAttribute("aria-pressed","false"); second.setAttribute("aria-pressed","true"); });
    expect(selectVisibleProductKit(document, { kit_code: "javascript:evil" })).toHaveProperty("error");
    expect(selectVisibleProductKit(document, { kit_code: "missing-kit" })).toHaveProperty("error");
    const result = selectVisibleProductKit(document, { kit_code: "match-kit" });
    expect(result).toMatchObject({ checkout_started: false, payment_attempted: false });
    expect(second.getAttribute("aria-pressed")).toBe("true");
  });
  it("refuses to run outside the public product page", () => {
    window.history.replaceState(null, "", "/orders");
    expect(readVisibleProductKits(document)).toHaveProperty("error");
    expect(selectVisibleProductKit(document, { kit_code: "signal-jersey" })).toHaveProperty("error");
  });
  it("registers both tools only when supported, and aborts on unmount", () => {
    const registered: Array<{ name: string; execute: (arg: Record<string, unknown>) => unknown }> = [];
    const signals: AbortSignal[] = [];
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool: vi.fn((tool: typeof registered[number], options: { signal: AbortSignal }) => {
        registered.push(tool);
        signals.push(options.signal);
        return Promise.resolve();
      }) },
    });
    const cleanup = registerProductWebMcpTools(document);
    expect(registered.map((tool) => tool.name)).toEqual([
      "ilwir_store_list_visible_kits", "ilwir_store_select_visible_kit",
    ]);
    expect(registered[0].execute({})).toHaveProperty("read_only", true);
    cleanup();
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });
  it("PDP integrates WebMCP without exposing it from the admin sandbox", () => {
    const src = readFileSync(join(process.cwd(), "src/components/store/ProductDetail.tsx"), "utf8");
    expect(src).toContain('registerProductWebMcpTools(document)');
    expect(src).toContain('mode === "sandbox"');
    expect(src).toContain('data-webmcp-product-slug={slug}');
  });
});
