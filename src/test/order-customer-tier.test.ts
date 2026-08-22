import { describe, it, expect } from "vitest";
import {
  attachCustomerTier,
  distinctOrderUserIds,
  type OrderCustomerProfile,
} from "@/lib/order-customer-tier";

describe("distinctOrderUserIds", () => {
  it("dedupes member ids and drops guest orders (null user_id)", () => {
    const orders = [
      { user_id: "u1" },
      { user_id: "u1" },
      { user_id: null },
      { user_id: "u2" },
      { user_id: undefined },
    ];
    expect(distinctOrderUserIds(orders).sort()).toEqual(["u1", "u2"]);
  });

  it("returns an empty array for an all-guest list", () => {
    expect(distinctOrderUserIds([{ user_id: null }, { user_id: undefined }])).toEqual([]);
  });
});

describe("attachCustomerTier", () => {
  const profiles: Record<string, OrderCustomerProfile> = {
    u1: { display_tier: "elite", avatar_url: "a1.png", display_name: "Aisha" },
    u2: { display_tier: null, avatar_url: null, display_name: "Omar" },
  };

  it("resolves a member order's tier, avatar and name from the map", () => {
    const [row] = attachCustomerTier([{ id: "o1", user_id: "u1" }], profiles);
    expect(row.customer_tier).toBe("elite");
    expect(row.customer_avatar_url).toBe("a1.png");
    expect(row.customer_name).toBe("Aisha");
    expect(row.id).toBe("o1"); // original fields preserved
  });

  it("gives guest orders (no user_id) null customer fields", () => {
    const [row] = attachCustomerTier([{ id: "o2", user_id: null }], profiles);
    expect(row.customer_tier).toBeNull();
    expect(row.customer_avatar_url).toBeNull();
    expect(row.customer_name).toBeNull();
  });

  it("gives an unmapped member null fields rather than throwing", () => {
    const [row] = attachCustomerTier([{ id: "o3", user_id: "ghost" }], profiles);
    expect(row.customer_tier).toBeNull();
    expect(row.customer_name).toBeNull();
  });

  it("coalesces partially-null profiles safely", () => {
    const [row] = attachCustomerTier([{ id: "o4", user_id: "u2" }], profiles);
    expect(row.customer_tier).toBeNull();
    expect(row.customer_name).toBe("Omar");
  });
});
