import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ slots: vi.fn(), client: vi.fn() }));
vi.mock("@/lib/store-public-client.server", () => ({ getPublicStoreClient: mocks.client }));
vi.mock("@/lib/store/product-media-slots-reader.server", () => ({
  readPublicMediaSlots: mocks.slots,
}));
import { readGuestCartArtwork } from "@/lib/store/guest-cart-artwork.server";
const p = "11111111-1111-4111-8111-111111111111",
  hidden = "22222222-2222-4222-8222-222222222222";
const v = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  v2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
type Call = { table: string; columns?: string; filters: Array<[string, unknown]>; limit?: number };
function client(failing = false) {
  const calls: Call[] = [];
  const datasets: Record<string, unknown[]> = {
    store_public_product_variants: [
      { id: v, product_id: p, size: "M", color: "Emerald" },
      { id: v2, product_id: hidden, size: "L", color: null },
      { id: null, product_id: null },
    ],
    store_public_products: [{ id: p, slug: "match-shirt", title: "Match Shirt" }],
    store_public_product_images: [{ product_id: p, url: "/store/primary.jpg", position: 0 }],
  };
  return {
    calls,
    from: (table: string) => {
      if (!(table in datasets)) throw new Error("Unexpected privileged source: " + table);
      const call: Call = { table, filters: [] };
      calls.push(call);
      const query = {
        select: (columns: string) => {
          call.columns = columns;
          return query;
        },
        in: (key: string, value: unknown) => {
          call.filters.push([key, value]);
          return query;
        },
        order: () => query,
        limit: (limit: number) => {
          call.limit = limit;
          return query;
        },
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            resolve({
              data: datasets[table],
              error: failing ? { message: "private-token-db-error" } : null,
            }),
          ),
      };
      return query;
    },
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.slots.mockResolvedValue(new Map());
});
describe("guest artwork public server boundary", () => {
  it("reads only bounded public views, binds actual variant membership, and omits hidden products", async () => {
    const db = client();
    mocks.client.mockReturnValue(db);
    const result = await readGuestCartArtwork([v, v2]);
    expect(result).toHaveLength(1);
    expect(result[0].variantId).toBe(v);
    expect(db.calls.map((call) => call.table)).toEqual([
      "store_public_product_variants",
      "store_public_products",
      "store_public_product_images",
    ]);
    expect(db.calls.map((call) => call.limit)).toEqual([20, 20, 400]);
    expect(db.calls[0].filters).toEqual([["id", [v, v2]]]);
    expect(
      db.calls.every(
        (call) =>
          !call.columns?.includes("*") &&
          !call.columns?.includes("price") &&
          !call.columns?.includes("stock"),
      ),
    ).toBe(true);
    expect(result[0].image).toBe("/store/primary.jpg");
    expect(mocks.slots).toHaveBeenCalledWith(db, [p, hidden], {
      slotKeys: ["cart", "primary", "digital_cover", "variant:" + v, "variant:" + v2],
      maxRows: 81,
    });
  });
  it("rejects oversized inputs before any view query and bounds empty requests", async () => {
    const db = client();
    mocks.client.mockReturnValue(db);
    await expect(readGuestCartArtwork(Array(21).fill(v))).rejects.toThrow();
    expect(db.calls).toHaveLength(0);
    await expect(readGuestCartArtwork([])).resolves.toEqual([]);
    expect(db.calls).toHaveLength(0);
  });
  it("sanitizes read failures without exposing database details", async () => {
    const db = client(true);
    mocks.client.mockReturnValue(db);
    await expect(readGuestCartArtwork([v])).rejects.toThrow(
      "Public artwork is temporarily unavailable.",
    );
    try {
      await readGuestCartArtwork([v]);
    } catch (error) {
      expect(String(error)).not.toContain("private-token");
    }
  });
});
