import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { storeStagingLabel } from "@/lib/store-staging-state";

describe("store staging truth", () => {
  it("describes an active version when one exists", () => {
    expect(
      storeStagingLabel({ activeLabel: "September drop", publicProductCount: 12 }),
    ).toContain("September drop");
  });

  it("describes a live baseline catalogue without inventing a version", () => {
    expect(storeStagingLabel({ activeLabel: null, publicProductCount: 4 })).toBe(
      "Live: Baseline catalog (4 products)",
    );
    expect(storeStagingLabel({ activeLabel: null, publicProductCount: 1 })).toBe(
      "Live: Baseline catalog (1 product)",
    );
  });

  it("distinguishes a genuinely empty public catalogue", () => {
    expect(storeStagingLabel({ activeLabel: null, publicProductCount: 0 })).toBe(
      "No live catalog yet",
    );
  });

  it("counts the public catalogue view rather than raw product status", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/store-admin.functions.ts"), "utf8");
    expect(src).toContain('.from("store_public_products")');
    expect(src).toContain("publicProductCount");
  });
});
