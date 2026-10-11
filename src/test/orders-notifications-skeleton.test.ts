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
    // 2026-10-12: "no answer yet" (data undefined) is loading too, never "no orders".
    expect(src).toMatch(/if \(isLoading \|\| \(data === undefined && !isError\)\) return <OrderListSkeleton \/>/);
    // The plain-text spinner must be gone.
    expect(src).not.toMatch(/<div className="p-8 text-mist">Loading…<\/div>/);
  });

  // 2026-09-19: un-skipped — NotificationListSkeleton was restored and wired
  // into the notifications loading branch. The route loads via `rows === null`
  // (not an `isLoading` flag), so the assertion matches that condition.
  it("/notifications imports and renders NotificationListSkeleton in the loading branch", () => {
    const src = read("src/routes/notifications.tsx");
    expect(src).toContain('from "@/components/notifications/NotificationListSkeleton"');
    expect(src).toMatch(/rows === null \? \(\s*<NotificationListSkeleton \/>/);
    expect(src).not.toContain("Loading…</div>");
  });

  it("OrderListSkeleton mirrors the order card shape (id row, items, total)", () => {
    const src = read("src/components/orders/OrderListSkeleton.tsx");
    expect(src).toContain("data-order-list-skeleton");
    expect(src).toContain("data-order-card-skeleton");
    // 4 placeholder cards
    expect(src).toContain("length: 4");
  });
});
