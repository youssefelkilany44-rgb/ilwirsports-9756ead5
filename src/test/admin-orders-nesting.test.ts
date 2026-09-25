import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("admin orders route nesting", () => {
  it("renders the order detail child instead of the list at /admin/orders/$id", () => {
    const tree = readFileSync("src/routeTree.gen.ts", "utf8");
    const parent = readFileSync("src/routes/admin.orders.tsx", "utf8");
    expect(tree).toMatch(
      /const AdminOrdersIdRoute = AdminOrdersIdRouteImport.update\(\{[\s\S]*?getParentRoute: \(\) => AdminOrdersRoute/,
    );
    expect(parent).toMatch(/pathname === "\/admin\/orders" \? <OrdersPage \/> : <Outlet \/>/);
  });
});
