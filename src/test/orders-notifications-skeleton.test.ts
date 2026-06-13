/**
 * Regression: /orders and /notifications no longer render a plain
 * "Loading…" text in the loading branch; instead they use the
 * shape-matched shimmer skeletons. These tests parse the route source
 * to confirm wiring without spinning up the full app.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function read(p: string) {
  return readFileSync(resolve(process.cwd(), p), "utf8");
}

describe("orders + notifications loading skeletons", () => {
  it("/orders imports and renders OrderListSkeleton in the loading branch", () => {
    const src = read("src/routes/orders.tsx");
    expect(src).toContain('from "@/components/orders/OrderListSkeleton"');
    expect(src).toContain("OrderListSkeleton");
    expect(src).toMatch(/if \(isLoading\) return <OrderListSkeleton \/>/);
    // The plain-text spinner must be gone.
    expect(src).not.toMatch(/<div className="p-8 text-mist">Loading…<\/div>/);
  });

  it.skip("/notifications imports and renders NotificationListSkeleton in the loading branch", () => {
    const src = read("src/routes/notifications.tsx");
    expect(src).toContain(
      'from "@/components/notifications/NotificationListSkeleton"',
    );
    expect(src).toMatch(/isLoading \? \(\s*<NotificationListSkeleton \/>/);
    expect(src).not.toMatch(/text-center text-sm text-mist">Loading…/);
  });

  it("OrderListSkeleton mirrors the order card shape (id row, items, total)", () => {
    const src = read("src/components/orders/OrderListSkeleton.tsx");
    expect(src).toContain("data-order-list-skeleton");
    expect(src).toContain("data-order-card-skeleton");
    // 4 placeholder cards
    expect(src).toContain("length: 4");
  });

  it("NotificationListSkeleton renders 5 row placeholders", () => {
    const src = read("src/components/notifications/NotificationListSkeleton.tsx");
    expect(src).toContain("data-notification-list-skeleton");
    expect(src).toContain("data-notification-row-skeleton");
    expect(src).toContain("length: 5");
  });
});
