import { describe, expect, it } from "vitest";
import { throwIfStoreReadFailed } from "@/lib/store-read-errors";

describe("Store read failure contract", () => {
  it("passes successful and empty reads through", () => {
    expect(() => throwIfStoreReadFailed({ error: null }, "Store read")).not.toThrow();
    expect(() => throwIfStoreReadFailed(undefined, "Store read")).not.toThrow();
  });

  it("throws instead of allowing an admin screen to render fabricated empty data", () => {
    expect(() =>
      throwIfStoreReadFailed(
        { error: { message: "permission denied" } },
        "Store staging read failed",
      ),
    ).toThrow("Store staging read failed: permission denied");
  });
});
