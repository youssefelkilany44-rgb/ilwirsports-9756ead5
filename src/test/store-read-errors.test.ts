import { describe, expect, it } from "vitest";
import fs from "node:fs";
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

  it("guards every rollback preview count read before rendering live totals", () => {
    const source = fs.readFileSync("src/lib/store-admin.functions.ts", "utf8");
    expect(source).toContain(
      'throwIfStoreReadFailed(liveP, "Store live product count read failed")',
    );
    expect(source).toContain(
      'throwIfStoreReadFailed(liveC, "Store live collection count read failed")',
    );
    expect(source).toContain(
      'throwIfStoreReadFailed(liveH, "Store live homepage count read failed")',
    );
  });
});
