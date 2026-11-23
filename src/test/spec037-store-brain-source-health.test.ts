import { describe, expect, it } from "vitest";
import { requireCompleteStoreBrainRows } from "@/lib/store-brain-source-health";

describe("Spec037-A12 Store Brain bounded source integrity", () => {
  it("accepts a verified zero count, not a missing response", () => {
    expect(requireCompleteStoreBrainRows([], null, 20000, "store_events", 0)).toEqual([]);
    expect(() => requireCompleteStoreBrainRows(null, null, 20000, "store_events", 0))
      .toThrow("STORE_BRAIN_SOURCE_UNAVAILABLE:store_events");
  });

  it("fails closed on read errors and unverified counts", () => {
    expect(() => requireCompleteStoreBrainRows([], new Error("unauthorized"), 20000, "orders", 0))
      .toThrow("STORE_BRAIN_SOURCE_UNAVAILABLE:orders");
    expect(() => requireCompleteStoreBrainRows([], null, 20000, "wishlists", null))
      .toThrow("STORE_BRAIN_SOURCE_UNAVAILABLE:wishlists");
  });

  it("detects hidden PostgREST max_rows clipping even below requested limit", () => {
    const rows = Array.from({ length: 1000 }, (_, n) => n);
    expect(() => requireCompleteStoreBrainRows(rows, null, 20000, "store_events", 1738))
      .toThrow("STORE_BRAIN_SOURCE_TRUNCATED:store_events");
  });

  it("fails closed on exactly-at-limit or inconsistent row counts", () => {
    expect(() => requireCompleteStoreBrainRows([1, 2], null, 2, "orders", 2))
      .toThrow("STORE_BRAIN_SOURCE_TRUNCATED:orders");
    expect(() => requireCompleteStoreBrainRows([1, 2], null, 100, "orders", 1))
      .toThrow("STORE_BRAIN_SOURCE_TRUNCATED:orders");
  });
});
