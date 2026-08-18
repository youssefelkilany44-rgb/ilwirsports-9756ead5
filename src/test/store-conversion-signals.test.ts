import { describe, expect, it } from "vitest";
import { BADGE_LABEL } from "@/lib/store-badges";
import {
  completeQueryRows,
  freshBestSellerIds,
  freshInProcessBestSellerIds,
  scheduledBestSellerCacheMatchesPolicy,
  sumPaidProductUnits,
} from "@/lib/store-badges.server";

describe("truthful store conversion signals", () => {
  it("labels the paid-order best-seller signal as Popular this month", () => {
    expect(BADGE_LABEL.best_seller).toBe("Popular this month");
  });

  it("counts only quantities attached to paid-window order ids", () => {
    expect(
      sumPaidProductUnits(
        [
          { order_id: "paid-1", quantity: 2 },
          { order_id: "pending-1", quantity: 50 },
          { order_id: "paid-2", quantity: 1 },
          { order_id: "paid-1", quantity: -4 },
        ],
        new Set(["paid-1", "paid-2"]),
      ),
    ).toBe(3);
  });

  it("rejects a stale scheduled best-seller cache", () => {
    const now = Date.parse("2026-08-18T12:00:00.000Z");
    expect(
      freshBestSellerIds(
        [
          {
            product_id: "fresh-product",
            updated_at: "2026-08-18T11:00:00.000Z",
            window_days: 30,
          },
          {
            product_id: "old-product",
            updated_at: "2026-08-18T09:00:00.000Z",
            window_days: 30,
          },
        ],
        now,
      ),
    ).toBeNull();
    expect(
      freshBestSellerIds(
        [
          {
            product_id: "boundary-product",
            updated_at: "2026-08-18T10:00:00.000Z",
            window_days: 30,
          },
        ],
        now,
      ),
    ).toBeNull();
  });

  it("never falls back to an expired in-process popularity claim", () => {
    const now = Date.parse("2026-08-18T12:00:00.000Z");
    expect(
      freshInProcessBestSellerIds(
        {
          key: "30:10:3",
          expiresAt: Date.parse("2026-08-18T11:55:00.000Z"),
          ids: new Set(["previously-popular"]),
        },
        now,
      ),
    ).toBeNull();
  });

  it("rejects future-dated popularity cache timestamps", () => {
    const now = Date.parse("2026-08-18T12:00:00.000Z");
    const future = "2026-08-18T12:05:00.000Z";

    expect(
      freshBestSellerIds(
        [{ product_id: "future-product", updated_at: future, window_days: 30 }],
        now,
      ),
    ).toBeNull();
    expect(
      freshInProcessBestSellerIds(
        {
          key: "30:10:3",
          expiresAt: Date.parse("2026-08-18T12:05:00.001Z"),
          ids: new Set(["future-product"]),
        },
        now,
      ),
    ).toBeNull();
  });

  it("does not extend a scheduled cache claim beyond its database freshness deadline", () => {
    const now = Date.parse("2026-08-18T12:00:00.000Z");
    expect(
      freshInProcessBestSellerIds(
        {
          key: "30:10:3",
          expiresAt: Date.parse("2026-08-18T11:59:59.999Z"),
          ids: new Set(["expired-database-claim"]),
        },
        now,
      ),
    ).toBeNull();
  });

  it("rejects scheduled popularity rows from a non-monthly window", () => {
    const now = Date.parse("2026-08-18T12:00:00.000Z");
    expect(
      freshBestSellerIds(
        [
          {
            product_id: "weekly-product",
            updated_at: "2026-08-18T11:00:00.000Z",
            window_days: 7,
          },
        ],
        now,
        30,
      ),
    ).toBeNull();
  });

  it("rejects a truncated scheduled popularity result", () => {
    expect(completeQueryRows([{ product_id: "one" }], 2)).toBe(false);
    expect(completeQueryRows([{ product_id: "one" }], 1)).toBe(true);
    expect(completeQueryRows([{ product_id: "one" }], null)).toBe(false);
  });

  it("never reuses an in-process popularity cache for different ranking options", () => {
    const now = Date.parse("2026-08-18T12:00:00.000Z");
    expect(
      freshInProcessBestSellerIds(
        {
          key: "30:10:3",
          expiresAt: Date.parse("2026-08-18T12:04:00.000Z"),
          ids: new Set(["monthly-default"]),
        },
        now,
        "7:25:1",
      ),
    ).toBeNull();
  });

  it("uses the scheduled table only for its known default ranking policy", () => {
    expect(scheduledBestSellerCacheMatchesPolicy(10, 3)).toBe(true);
    expect(scheduledBestSellerCacheMatchesPolicy(25, 3)).toBe(false);
    expect(scheduledBestSellerCacheMatchesPolicy(10, 1)).toBe(false);
  });
});
