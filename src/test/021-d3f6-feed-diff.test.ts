import { beforeEach, describe, expect, it, vi } from "vitest";

const PRODUCT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbbbb".slice(0, 36);

const fixture = vi.hoisted(() => ({
  items: [] as Array<Record<string, unknown>>,
  products: [] as Array<Record<string, unknown>>,
  productsError: null as { message: string } | null,
  inArgs: [] as string[][],
}));

// Run the real handler without the framework's build-time RPC extraction.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: (...args: any[]) => unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/store-feed.server", async () => ({
  loadFeedItems: async () => ({ items: fixture.items, skipped: [] }),
}));

// PostgREST double. `products.id` is a uuid column: feeding it the composite
// "<uuid>:<packageCode>" makes it reject the whole read. The pre-fix code did
// exactly that, so this double reproduces the production failure faithfully.
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table !== "products") throw new Error(`Unexpected table ${table}`);
      return {
        select: (_cols: string) => ({
          in: (_col: string, ids: string[]) => {
            fixture.inArgs.push(ids);
            if (fixture.productsError) {
              return Promise.resolve({ data: null, error: fixture.productsError });
            }
            const bad = ids.find((id) => String(id).includes(":"));
            if (bad) {
              return Promise.resolve({
                data: null,
                error: { message: `invalid input syntax for type uuid: "${bad}"` },
              });
            }
            return Promise.resolve({
              data: fixture.products.filter((p) => ids.includes(String(p.id))),
              error: null,
            });
          },
        }),
      };
    },
  },
}));

function feedItem(groupId: string, title: string) {
  return {
    id: groupId,
    itemGroupId: groupId,
    title,
    price: "120.00 MYR",
    availability: "in_stock",
    imageLink: "https://cdn.test/x.jpg",
  };
}

function adminClient() {
  return {
    rpc: (_fn: string, _args: Record<string, unknown>) => Promise.resolve({ data: true, error: null }),
  };
}

describe("D3-F6: feed diff must split the composite itemGroupId and surface read errors", () => {
  beforeEach(() => {
    fixture.items = [];
    fixture.products = [];
    fixture.productsError = null;
    fixture.inArgs = [];
  });

  it("resolves the storefront row for a packaged product (<uuid>:<package>)", async () => {
    fixture.items = [feedItem(`${PRODUCT_ID}:PKG-STD`, "Pro Jersey")];
    fixture.products = [
      {
        id: PRODUCT_ID,
        slug: "pro-jersey",
        title: "Pro Jersey",
        description: "d",
        price_cents: 12000,
        currency: "myr",
        product_variants: [{ stock: 3 }],
      },
    ];
    const { getFeedDiff } = await import("@/lib/store-feed-diff.functions");
    const res: any = await (getFeedDiff as any)({ context: { supabase: adminClient(), userId: "u1" } });

    const row = res.rows[0];
    // Pre-fix this was null for every packaged row ("Product no longer live").
    expect(row.storefront).not.toBeNull();
    expect(row.storefront.title).toBe("Pro Jersey");
    expect(row.storefront.price).toBe("120.00 MYR");
    expect(row.storefront.stock).toBe(3);
  });

  it("only ever sends bare uuids to products.id", async () => {
    fixture.items = [
      feedItem(`${PRODUCT_ID}:PKG-STD`, "Pro Jersey"),
      feedItem(`${PRODUCT_ID}:PKG-PRO`, "Pro Jersey"),
      feedItem(OTHER_ID, "Socks"),
    ];
    fixture.products = [{ id: PRODUCT_ID, title: "Pro Jersey", price_cents: 12000, currency: "MYR", product_variants: [] }];
    const { getFeedDiff } = await import("@/lib/store-feed-diff.functions");
    await (getFeedDiff as any)({ context: { supabase: adminClient(), userId: "u1" } });

    expect(fixture.inArgs).toHaveLength(1);
    const ids = fixture.inArgs[0];
    expect(ids.some((id) => id.includes(":"))).toBe(false);
    // De-duplicated: the two package variants of one product collapse to one id.
    expect(ids).toEqual([PRODUCT_ID, OTHER_ID]);
  });

  it("throws when the products read fails instead of silently returning null storefronts", async () => {
    fixture.items = [feedItem(`${PRODUCT_ID}:PKG-STD`, "Pro Jersey")];
    fixture.productsError = { message: "connection terminated unexpectedly" };
    const { getFeedDiff } = await import("@/lib/store-feed-diff.functions");
    await expect(
      (getFeedDiff as any)({ context: { supabase: adminClient(), userId: "u1" } }),
    ).rejects.toThrow("connection terminated unexpectedly");
  });
});
