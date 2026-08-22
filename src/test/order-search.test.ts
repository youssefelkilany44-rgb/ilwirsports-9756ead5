import { describe, it, expect } from "vitest";
import { filterOrders } from "@/lib/order-search";

const orders = [
  {
    id: "aaaa1111-0000-0000-0000-000000000000",
    shipping_name: "Aisha Rahman",
    guest_email: "aisha@example.com",
    shipping_phone: "0123456789",
    shipping_city: "Shah Alam",
  },
  {
    id: "bbbb2222-0000-0000-0000-000000000000",
    shipping_name: "Omar Yusuf",
    guest_email: null,
    shipping_phone: "0198887777",
    shipping_city: "Ipoh",
  },
];

describe("filterOrders", () => {
  it("returns everything for an empty or whitespace query", () => {
    expect(filterOrders(orders, "")).toHaveLength(2);
    expect(filterOrders(orders, "   ")).toHaveLength(2);
  });

  it("matches on customer name, case-insensitively", () => {
    expect(filterOrders(orders, "aisha").map((o) => o.shipping_name)).toEqual(["Aisha Rahman"]);
    expect(filterOrders(orders, "OMAR")).toHaveLength(1);
  });

  it("matches on email, city, phone and order id", () => {
    expect(filterOrders(orders, "example.com")).toHaveLength(1);
    expect(filterOrders(orders, "ipoh")).toHaveLength(1);
    expect(filterOrders(orders, "0198887777")).toHaveLength(1);
    expect(filterOrders(orders, "bbbb2222")).toHaveLength(1);
  });

  it("returns nothing when no field contains the query", () => {
    expect(filterOrders(orders, "nonexistent")).toEqual([]);
  });

  it("tolerates null fields without throwing", () => {
    expect(() => filterOrders(orders, "omar")).not.toThrow();
  });
});
