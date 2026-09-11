import { describe, expect, it } from "vitest";
import { addBundleVariantsToCart } from "@/lib/store-bundles.functions";

function fakeCartClient(options: {
  existing?: Record<string, { id: string; quantity: number }>;
  lookupError?: string;
  updateError?: string;
  insertError?: string;
}) {
  const state = new Map(Object.entries(options.existing ?? {}));
  return {
    from(table: string) {
      if (table !== "cart_items") throw new Error(`unexpected table: ${table}`);
      let mode: "lookup" | "update" | "insert" = "lookup";
      let variantId = "";
      let updateId = "";
      const q: any = {
        select: () => q,
        update: (values: { quantity: number }) => {
          mode = "update";
          q.updateValues = values;
          return q;
        },
        insert: (values: { variant_id: string }) => {
          mode = "insert";
          variantId = values.variant_id;
          return q;
        },
        eq: (column: string, value: string) => {
          if (column === "variant_id") variantId = value;
          if (column === "id") updateId = value;
          return q;
        },
        maybeSingle: async () => ({
          data: state.get(variantId) ?? null,
          error: options.lookupError ? new Error(options.lookupError) : null,
        }),
        then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
          const error =
            mode === "update" && options.updateError
              ? new Error(options.updateError)
              : mode === "insert" && options.insertError
                ? new Error(options.insertError)
                : null;
          if (!error && mode === "update") {
            const row = [...state.values()].find((entry) => entry.id === updateId);
            if (row) row.quantity = q.updateValues.quantity;
          }
          if (!error && mode === "insert") {
            state.set(variantId, { id: `item-${variantId}`, quantity: 1 });
          }
          return Promise.resolve({ error }).then(resolve, reject);
        },
      };
      return q;
    },
  };
}

describe("bundle cart writes", () => {
  it("returns the count only after every insert/update succeeds", async () => {
    const client = fakeCartClient({ existing: { "variant-1": { id: "item-1", quantity: 1 } } });
    await expect(
      addBundleVariantsToCart(client, "cart-1", ["variant-1", "variant-2"]),
    ).resolves.toBe(2);
  });

  it("never returns success when an existing item update fails", async () => {
    const client = fakeCartClient({
      existing: { "variant-1": { id: "item-1", quantity: 1 } },
      updateError: "write denied",
    });
    await expect(addBundleVariantsToCart(client, "cart-1", ["variant-1"])).rejects.toThrow(
      "Cart item update failed: write denied",
    );
  });

  it("never returns success when a new item insert fails", async () => {
    const client = fakeCartClient({ insertError: "write denied" });
    await expect(addBundleVariantsToCart(client, "cart-1", ["variant-1"])).rejects.toThrow(
      "Cart item insert failed: write denied",
    );
  });
});
