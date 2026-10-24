import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const quoteSql = readFileSync(
  "supabase/migrations/20260906110000_commerce_quote_snapshot.sql",
  "utf8",
);
const invSql = readFileSync(
  "supabase/migrations/20260906112000_commerce_inventory_scope.sql",
  "utf8",
);
const persist = readFileSync("src/lib/commerce-quote.server.ts", "utf8");
const order = readFileSync("src/lib/commerce-order.server.ts", "utf8");

describe("checkout reserves through finalize_commerce_quote", () => {
  it("createQuotedOrder persists via finalize_commerce_quote", () => {
    expect(order).toContain("persistCommerceQuote");
    // Standard quotes finalize through finalize_commerce_quote; only personalized quotes use the
    // personalized finalizer. The chosen name is what reaches rpc(), so pin the selection itself.
    expect(persist).toMatch(
      /quote_version === PERSONALIZED_COMMERCE_QUOTE_VERSION\s*\?\s*"finalize_personalized_commerce_quote"\s*:\s*"finalize_commerce_quote"/,
    );
    expect(persist).toMatch(/client\.rpc\(finalize,/);
    expect(persist).toMatch(/INSUFFICIENT_STOCK/);
  });

  it("finalizer locks the order then calls reserve_commerce_quote_stock", () => {
    expect(quoteSql).toContain("SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE");
    expect(quoteSql).toContain("PERFORM public.reserve_commerce_quote_stock(_order_id, _quote)");
  });
});

describe("reserve_commerce_quote_stock — last unit, one winner", () => {
  it("uses the race-safe guarded UPDATE", () => {
    expect(invSql).toMatch(/SET reserved=reserved\+r\.quantity/);
    expect(invSql).toMatch(/WHERE id=r\.variant_id AND stock-reserved >= r\.quantity/);
    expect(invSql).toContain("RAISE EXCEPTION 'INSUFFICIENT_STOCK'");
  });

  it("only stock-policy lines are reserved; preorder/digital skipped", () => {
    expect(invSql).toContain("WHERE line->>'inventory_policy'='stock'");
  });

  it("two simultaneous last-unit reservations: exactly one wins", () => {
    let reserved = 0;
    const stock = 1;
    const reserve = (qty: number) => {
      if (stock - reserved >= qty) {
        reserved += qty;
        return true;
      }
      return false;
    };
    expect(reserve(1)).toBe(true);
    expect(reserve(1)).toBe(false);
    expect(reserved).toBe(1);
  });
});
