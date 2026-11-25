import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ slots: vi.fn() }));
vi.mock("@/lib/store/product-media-slots-reader.server", () => ({
  readPublicMediaSlots: mocks.slots,
}));
import { readRelatedProducts } from "@/lib/store/related-products.server";
import { resolveProductMedia } from "@/lib/store/product-media-resolver";
const uid = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const source = { id: uid(0), collection_id: uid(30), club_id: uid(40), product_kind: "physical" };
type Row = Record<string, unknown>;
function client(fail = false) {
  const calls: Array<{ table: string; filters: Array<[string, string, unknown]>; limit?: number }> =
    [];
  const product = (n: number, fields: Row = {}) => ({
    id: uid(n),
    slug: "item-" + n,
    title: "Item " + n,
    product_kind: "physical",
    price_cents: n * 1000,
    currency: "MYR",
    collection_id: null,
    club_id: null,
    ...fields,
  });
  const datasets: Record<string, Row[]> = {
    store_public_products: [
      product(0, { collection_id: uid(30) }),
      product(1, { collection_id: uid(30) }),
      product(2, { collection_id: uid(30), club_id: uid(40) }),
      product(3, { club_id: uid(40) }),
      product(4),
      product(5),
      product(6, { slug: "qa-free-dua-card", collection_id: uid(30) }),
    ],
    store_public_product_images: [
      { id: uid(50), product_id: uid(2), url: "/store/gallery.jpg", position: 0 },
    ],
    store_public_product_variants: [
      { id: uid(60), product_id: uid(2), price_cents: 2200, stock: 7, available: 5, sort: 0 },
    ],
    store_public_product_packages: [],
  };
  const db = {
    from: (table: string) => {
      if (!(table in datasets)) throw new Error("Unexpected private source");
      const call: { table: string; filters: Array<[string, string, unknown]>; limit?: number } = {
        table,
        filters: [],
      };
      calls.push(call);
      const query = {
        select: () => query,
        overrideTypes: () => query,
        eq: (column: string, value: unknown) => {
          call.filters.push(["eq", column, value]);
          return query;
        },
        neq: (column: string, value: unknown) => {
          call.filters.push(["neq", column, value]);
          return query;
        },
        in: (column: string, value: unknown[]) => {
          call.filters.push(["in", column, value]);
          return query;
        },
        order: () => query,
        limit: (n: number) => {
          call.limit = n;
          return query;
        },
        then: (resolve: (value: unknown) => unknown) => {
          const data = datasets[table]
            .filter((row) =>
              call.filters.every(([op, key, value]) =>
                op === "eq"
                  ? row[key] === value
                  : op === "neq"
                    ? row[key] !== value
                    : (value as unknown[]).includes(row[key]),
              ),
            )
            .slice(0, call.limit ?? Infinity);
          return Promise.resolve(
            resolve({ data, error: fail ? { message: "unavailable" } : null }),
          );
        },
      };
      return query;
    },
  };
  return { db: db as unknown as Parameters<typeof readRelatedProducts>[0], calls };
}
beforeEach(() =>
  mocks.slots.mockResolvedValue(
    new Map([
      [
        uid(2),
        [
          {
            slot: "related",
            url: "/store/related.jpg",
            alt: null,
            version: 1,
            assetId: uid(9),
            galleryImageId: null,
          },
        ],
      ],
    ]),
  ),
);
describe("related public product artwork", () => {
  it("prioritizes collection, club then kind, caps four and preserves pricing/availability with independent artwork", async () => {
    const { db, calls } = client();
    const related = await readRelatedProducts(db, source);
    expect(related.map((row) => row.id)).toEqual([uid(1), uid(2), uid(3), uid(4)]);
    expect(
      calls
        .filter((call) => call.table === "store_public_products")
        .every((call) =>
          call.filters.some(
            ([op, column, value]) => op === "neq" && column === "id" && value === source.id,
          ),
        ),
    ).toBe(true);
    const product = related[1];
    expect(product.price_cents).toBe(2000);
    expect(product.product_variants).toEqual([
      expect.objectContaining({ id: uid(60), price_cents: 2200, stock: 7, available: 5 }),
    ]);
    expect(resolveProductMedia(product).related).toBe("/store/related.jpg");
    expect(
      calls.filter((call) => call.table === "store_public_products").map((call) => call.limit),
    ).toEqual([8, 8, 8]);
    expect(related.some((row) => row.id === source.id || row.slug === "qa-free-dua-card")).toBe(
      false,
    );
  });
  it("does not query when no public anchor is supplied", async () => {
    const { db, calls } = client();
    await expect(readRelatedProducts(db, { ...source, id: "invalid" })).resolves.toEqual([]);
    expect(calls).toHaveLength(0);
  });
});
