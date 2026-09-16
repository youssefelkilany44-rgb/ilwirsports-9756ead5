import { describe, expect, it } from "vitest";
import { spacedStoreFeedAvailability } from "@/lib/store-feed-availability";

describe("spacedStoreFeedAvailability", () => {
  it.each([
    ["in_stock", "in stock"],
    ["out_of_stock", "out of stock"],
    ["preorder", "preorder"],
  ] as const)("maps %s without losing state", (input, expected) => {
    expect(spacedStoreFeedAvailability(input)).toBe(expected);
  });

  it("does not misreport preorder as out of stock", () => {
    expect(spacedStoreFeedAvailability("preorder")).not.toBe("out of stock");
  });
});
