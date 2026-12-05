import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("orders client INSERT lockdown", () => {
  const sql = readFileSync("supabase/migrations/20261206001500_orders_no_client_insert_v1.sql", "utf8");
  it("drops both legacy insert policies and revokes INSERT", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "Users create own orders" ON public.orders');
    expect(sql).toContain('DROP POLICY IF EXISTS "orders insert own" ON public.orders');
    expect(sql).toMatch(/REVOKE INSERT ON public\.orders FROM authenticated, anon/);
  });
});
