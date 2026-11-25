import { afterEach, describe, expect, it, vi } from "vitest";
import { readPublicMediaSlots } from "@/lib/store/product-media-slots-reader.server";
const product = "11111111-1111-4111-8111-111111111111";
const variant = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const gallery = "22222222-2222-4222-8222-222222222222";
const row = {
  product_id: product,
  slot_key: "cart",
  variant_id: null,
  asset_id: null,
  gallery_image_id: gallery,
  gallery_url: "/store/cart.jpg",
  alt: "Shirt",
  version: 1,
};
function client(data: Record<string, unknown>[], code?: string) {
  const calls: { table: string; filters: Array<[string, readonly string[]]>; range?: number[] }[] =
    [];
  return {
    calls,
    from: (table: string) => {
      const call: (typeof calls)[number] = { table, filters: [] };
      calls.push(call);
      const query = {
        select: () => query,
        in: (column: string, values: readonly string[]) => {
          call.filters.push([column, values]);
          return query;
        },
        order: () => query,
        range: (start: number, end: number) => {
          call.range = [start, end];
          return Promise.resolve({
            data,
            error: code ? { code, message: "private database detail" } : null,
          });
        },
      };
      return query;
    },
  };
}
afterEach(() => vi.restoreAllMocks());
describe("bounded guest public media slots", () => {
  it("requests only cart/selected variant slots and rechecks returned product and slot membership", async () => {
    const keys = ["cart", "variant:" + variant];
    const db = client([
      row,
      { ...row, slot_key: "related" },
      { ...row, product_id: gallery },
      { ...row, slot_key: keys[1], gallery_url: "/downloads/private.jpg" },
    ]);
    const result = await readPublicMediaSlots(db, [product], { slotKeys: keys, maxRows: 41 });
    expect(db.calls).toEqual([
      {
        table: "store_public_product_media_slots",
        filters: [
          ["product_id", [product]],
          ["slot_key", keys],
        ],
        range: [0, 40],
      },
    ]);
    expect(result.get(product)).toEqual([
      expect.objectContaining({ slot: "cart", url: "/store/cart.jpg" }),
    ]);
  });
  it("fails back to normal artwork if the bounded projection fills its overflow row", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = client(Array.from({ length: 41 }, () => ({ ...row })));
    expect(
      (await readPublicMediaSlots(db, [product], { slotKeys: ["cart"], maxRows: 41 })).size,
    ).toBe(0);
    expect(db.calls).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith("[store-media-slots] projection cap exceeded");
  });
  it("preserves the default caller query and missing-migration fallback", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const code of ["42P01", "PGRST205", "PGRST204"]) {
      const db = client([], code);
      expect((await readPublicMediaSlots(db, [product])).size).toBe(0);
      expect(db.calls[0]).toEqual({
        table: "store_public_product_media_slots",
        filters: [["product_id", [product]]],
        range: [0, 249],
      });
    }
    expect(warn).not.toHaveBeenCalled();
  });
  it("logs only a coarse unknown read failure and never its database detail", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = client([], "XX000");
    expect(
      (await readPublicMediaSlots(db, [product], { slotKeys: ["cart"], maxRows: 41 })).size,
    ).toBe(0);
    expect(warn).toHaveBeenCalledWith(
      "[store-media-slots] optional projection unavailable",
      "XX000",
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("private database detail");
  });
});
