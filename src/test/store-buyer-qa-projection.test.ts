// 021 T018 / FR-007 — the buyer-facing projection never contains a QA fixture.
// Complements `021-public-catalogue-exclusion.test.ts` by exercising the reader
// that storefront lists and PDPs share, including the degraded-projection path.
import { describe, expect, it } from "vitest";
import { readPublicProductRows } from "@/lib/store-public-catalogue.server";

const QA = ["qa-free-dua-card", "qa-ramadan-training-plan"];

describe("021 T018 buyer projection excludes QA products", () => {
  it("drops QA rows from the capability projection", async () => {
    const rows = await readPublicProductRows<any>(async () => ({
      data: [
        { id: "a", slug: "jersey-home" },
        ...QA.map((slug, index) => ({ id: `qa-${index}`, slug })),
        { id: "b", slug: "dua-card-print" },
      ],
      error: null,
    }) as any);
    expect(rows.map((row) => row.slug)).toEqual(["jersey-home", "dua-card-print"]);
  });

  it("drops QA rows from the fallback projection too", async () => {
    let calls = 0;
    const rows = await readPublicProductRows<any>(async () => {
      calls += 1;
      if (calls === 1) {
        return { data: null, error: { code: "PGRST204", message: "column fulfillment_type does not exist" } } as any;
      }
      return { data: [{ id: "a", slug: "jersey-home" }, { id: "q", slug: "qa-free-dua-card" }], error: null } as any;
    });
    expect(calls).toBe(2);
    expect(rows.map((row) => row.slug)).toEqual(["jersey-home"]);
  });

  it("a real read error still throws instead of returning an empty shop", async () => {
    await expect(
      readPublicProductRows<any>(async () => ({
        data: null,
        error: { code: "42501", message: "permission denied for table store_public_products" },
      }) as any),
    ).rejects.toThrow(/permission denied/);
  });
});
