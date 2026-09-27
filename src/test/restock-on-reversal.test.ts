import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Opt-in restock on refund/cancel — matches the industry standard (Shopify
 * "Restock", WooCommerce "Restock refunded items", Magento "Return to Stock"):
 * an EXPLICIT admin choice, never automatic, latched so it can't double-restock,
 * and only for units that were actually consumed and not yet shipped.
 */
const admin = readFileSync(join(process.cwd(), "src/lib/admin.functions.ts"), "utf8");
const restockBoundary = readFileSync(
  join(process.cwd(), "src/lib/restock-reconciliation.server.ts"),
  "utf8",
);
const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/20260824090000_restock_order_items.sql"),
  "utf8",
);
const atomicMigration = readFileSync(
  join(process.cwd(), "supabase/migrations/20260915110000_restock_order_items_atomic_latch.sql"),
  "utf8",
);
const physicalScopeMigration = readFileSync(
  join(process.cwd(), "supabase/migrations/20260916120000_restock_order_items_physical_scope.sql"),
  "utf8",
);
const ui = readFileSync(join(process.cwd(), "src/routes/admin.orders.$id.tsx"), "utf8");

// Pure model of restock_order_items: latched, physical-only, preorder-skipping, non-negative.
function restock(order: {
  stock_restored: boolean;
  lines: Array<{ variant: { stock: number }; quantity: number; preorder: boolean; kind: string }>;
}): number {
  if (order.stock_restored) return 0; // idempotency latch
  let restored = 0;
  for (const l of order.lines) {
    if (l.preorder) continue;
    if (l.kind !== "physical") continue; // digital power_up was never reserved/decremented
    l.variant.stock += l.quantity;
    restored += 1;
  }
  order.stock_restored = true;
  return restored;
}

describe("restock_order_items model", () => {
  it("returns consumed units to sellable stock for non-preorder lines", () => {
    const v = { stock: 3 };
    const order = {
      stock_restored: false,
      lines: [{ variant: v, quantity: 2, preorder: false, kind: "physical" }],
    };
    expect(restock(order)).toBe(1);
    expect(v.stock).toBe(5); // 3 (post-sale) + 2 back
  });

  it("is latched — a second call never double-restocks", () => {
    const v = { stock: 3 };
    const order = { stock_restored: false, lines: [{ variant: v, quantity: 2, preorder: false, kind: "physical" }] };
    restock(order);
    expect(restock(order)).toBe(0);
    expect(v.stock).toBe(5); // unchanged on the retry
  });

  it("skips preorder lines (oversell-semantic, not reservation-managed)", () => {
    const pre = { stock: 0 };
    const order = { stock_restored: false, lines: [{ variant: pre, quantity: 4, preorder: true, kind: "physical" }] };
    expect(restock(order)).toBe(0);
    expect(pre.stock).toBe(0);
  });

  it("skips digital power_up lines (never reserved, never decremented — no fake restock)", () => {
    const digi = { stock: 999 };
    const order = { stock_restored: false, lines: [{ variant: digi, quantity: 1, preorder: false, kind: "power_up" }] };
    expect(restock(order)).toBe(0);
    expect(digi.stock).toBe(999);
  });
});

describe("restock migration ships a latched, guarded RPC — no automatic trigger", () => {
  it("adds the latch column + the explicit RPC", () => {
    expect(migration).toContain("add column if not exists stock_restored boolean not null default false");
    expect(migration).toContain("function public.restock_order_items(_order_id uuid)");
    expect(migration).toContain("if _already then");
    expect(migration).toContain("set stock = stock + r.quantity");
    expect(migration).toContain("if r.preorder then");
  });
  it("is EXPLICIT only — it must NOT create an automatic restock trigger", () => {
    expect(migration).not.toMatch(/create\s+trigger[\s\S]*restock/i);
  });

  it("serializes the latch before incrementing stock and removes browser execution", () => {
    expect(atomicMigration).toContain("FROM public.orders");
    expect(atomicMigration).toContain("FOR UPDATE");
    expect(atomicMigration).toContain("IF NOT FOUND THEN");
    expect(atomicMigration).toContain("IF COALESCE(_already, false) THEN");
    expect(atomicMigration).toMatch(
      /revoke\s+all\s+on\s+function[\s\S]*from public, anon, authenticated/i,
    );
    expect(atomicMigration).toMatch(
      /grant\s+execute\s+on\s+function\s+public\.restock_order_items\(uuid\)\s+to\s+service_role/i,
    );
  });

  it("physical-scope revision keeps the latch and grants and skips digital lines", () => {
    expect(physicalScopeMigration).toContain("FOR UPDATE");
    expect(physicalScopeMigration).toContain("IF COALESCE(_already, false) THEN");
    expect(physicalScopeMigration).toContain("p.product_kind AS kind");
    expect(physicalScopeMigration).toContain("COALESCE(r.kind, '') <> 'physical'");
    expect(physicalScopeMigration).toMatch(
      /revoke\s+all\s+on\s+function[\s\S]*from public, anon, authenticated/i,
    );
    expect(physicalScopeMigration).toMatch(
      /grant\s+execute\s+on\s+function\s+public\.restock_order_items\(uuid\)\s+to\s+service_role/i,
    );
    expect(physicalScopeMigration).not.toMatch(/create\s+trigger[\s\S]*restock/i);
  });
});

describe("server threads opt-in restock, gated to consumed+unshipped", () => {
  it("cancelOrder accepts restock and only restocks a paid/packed order", () => {
    expect(admin).toContain("restock: z.boolean().optional()");
    expect(admin).toContain('data.restock && (prevStatus === "paid" || prevStatus === "packed")');
    expect(admin).toContain("restockOrderItemsOrThrow");
    expect(restockBoundary).toContain('admin.rpc("restock_order_items"');
  });
  it("refund path restocks only when opted-in AND the order was paid/packed", () => {
    expect(admin).toContain('prevOrdStatus === "paid" || prevOrdStatus === "packed"');
    expect(admin).toContain('source: "refund"');
    // Shipped/delivered refunds are intentionally NOT auto-restocked.
    expect(admin).not.toContain('prevOrdStatus === "shipped"');
  });

  it("does not hide order read or status-write failures during refund settlement", () => {
    expect(admin).toContain("ordPrevError");
    expect(admin).toContain("orderStatusError");
    expect(admin).toContain("ORDER_RESTOCK_RECONCILIATION_REQUIRED");
  });
});

describe("admin UI exposes the explicit restock control", () => {
  it("renders the opt-in checkbox and threads it into cancel + refund", () => {
    expect(ui).toContain("Restock only inspected, unprinted sellable units after cancel or full refund");
    expect(ui).toContain("Printing started - never restock");
    expect(ui).toContain("restock: restockOnReverse");
    // 2026-09-19: the select handler was refactored to a `next` variable
    // (was `e.target.value` inline); the restock-only-on-refund rule is unchanged.
    expect(ui).toContain('restock: next === "refunded" ? restockOnReverse : undefined');
  });
  it("defaults OFF (no phantom restock)", () => {
    expect(ui).toContain("useState(false)");
  });
});
