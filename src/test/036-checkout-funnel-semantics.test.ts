import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const order = read("src/lib/commerce-order.server.ts");
const analytics = read("src/routes/admin.store.analytics.tsx");
const brain = read("src/routes/admin.store.brain.tsx");
const mcp = read("src/lib/mcp/tools/admin-get-store-analytics.ts");

describe("Spec 036 — truthful analytics stage language", () => {
  it("checkout_start is emitted AFTER a verified order is persisted, not page entry", () => {
    const persisted = order.indexOf("await persistCommerceQuote(client, order.id, quote)");
    const fetched = order.indexOf("if (readError || !saved");
    const event = order.indexOf('event: "checkout_start"');
    expect(persisted).toBeGreaterThanOrEqual(0);
    expect(fetched).toBeGreaterThan(persisted);
    expect(event).toBeGreaterThan(fetched);
  });

  it("admin dashboard explicitly names orders created and disclaims page views", () => {
    expect(analytics).toContain('label="Orders created"');
    expect(analytics).toContain('data-testid="checkout-metric-definition"');
    expect(analytics).toContain("Opening checkout alone is not counted here");
    expect(analytics).toContain("metric is not yet available");
    expect(analytics).toContain("Order created &rarr; Pay");
    expect(analytics).not.toContain('label="Checkout starts"');
  });

  it("Store Brain KPI, PDF and plain-text exports share the truthful label", () => {
    expect(brain).toContain('label="Orders created"');
    expect(brain).toContain('["Orders created (server)", String(k.checkoutStarts)]');
    expect(brain).toContain("Orders created (server): ${k.checkoutStarts}");
    expect(brain).not.toContain("Checkouts started");
  });

  it("the MCP analytics tool tells AI clients the exact backend definition", () => {
    expect(mcp).toContain("checkout_start is a validated server-created order");
    expect(mcp).toContain("reached-checkout sessions are not measured by this tool");
  });
});
