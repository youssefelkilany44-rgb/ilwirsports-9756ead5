// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  snapshot: {} as Record<string, unknown>,
  publicRows: [] as Array<{ id: string; slug: string; [key: string]: unknown }>,
  calls: [] as Array<{
    table: string;
    columns: string;
    key?: string;
    values?: string[];
    limit?: number;
  }>,
  failPublicRead: false,
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = { inputValidator: () => chain, handler: (handler: unknown) => handler };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (!["store_deployment", "store_versions"].includes(table))
        throw new Error("Raw private catalog read forbidden");
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({
          error: null,
          data:
            table === "store_deployment"
              ? { active_version_id: "released-version" }
              : { snapshot: state.snapshot },
        }),
      };
      return query;
    },
  },
}));
vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({
    from: (table: string) => {
      if (
        ![
          "store_public_products",
          "store_public_product_images",
          "store_public_product_variants",
          "store_public_product_packages",
        ].includes(table)
      ) {
        throw new Error("Only authoritative public catalog views are allowed");
      }
      const call: (typeof state.calls)[number] = { table, columns: "" };
      state.calls.push(call);
      const query = {
        select: (columns: string) => {
          call.columns = columns;
          return query;
        },
        in: (key: string, values: string[]) => {
          call.key = key;
          call.values = values;
          return query;
        },
        limit: (limit: number) => {
          call.limit = limit;
          return query;
        },
        returns: () => query,
        then: (resolve: (value: unknown) => unknown) => {
          if (state.failPublicRead)
            return Promise.resolve({
              data: null,
              error: { code: "42501", message: "unavailable" },
            }).then(resolve);
          let rows =
            table === "store_public_products"
              ? state.publicRows.filter(
                  (row) => !call.key || call.values?.includes(String(row[call.key])),
                )
              : table === "store_public_product_images"
                ? state.publicRows
                    .filter((row) => call.values?.includes(row.id))
                    .map((row) => ({
                      id: "image-" + row.id,
                      product_id: row.id,
                      url: "/store/" + row.slug + ".png",
                      position: 0,
                    }))
                : table === "store_public_product_variants"
                  ? state.publicRows
                      .filter((row) => call.values?.includes(row.id))
                      .map((row) => ({
                        id: "variant-" + row.id,
                        product_id: row.id,
                        stock: 8,
                        available: 3,
                        price_cents: 7900,
                      }))
                  : [];
          if (call.limit) rows = rows.slice(0, call.limit);
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return query;
    },
  }),
}));

import { getLiveStorefrontContent } from "@/lib/store-public.functions";
const productId = "03000000-0000-4000-8000-000000000201";
const sectionId = "03000000-0000-4000-8000-000000000202";
const section = (extra: Record<string, unknown> = {}) => ({
  id: sectionId,
  kind: "hero_banner",
  title: "Released hero",
  status: "published",
  sort: 1,
  payload: { theme_version: 1, headline: "Authored title", featured_product_id: productId },
  ...extra,
});
const product = (extra: Record<string, unknown> = {}) => ({
  id: productId,
  slug: "older-public-jersey",
  title: "Older public jersey",
  status: "published",
  price_cents: 7900,
  currency: "MYR",
  product_kind: "physical",
  ...extra,
});
type HomeResult = {
  sections: unknown[];
  collections: unknown[];
  section_products?: Array<{
    id: string;
    product_variants?: Array<{ available: number; stock: number }>;
    product_images?: Array<{ url: string }>;
  }>;
};
const read = () => (getLiveStorefrontContent as unknown as () => Promise<HomeResult>)();
beforeEach(() => {
  state.snapshot = {
    sections: [section()],
    products: [{ id: "private-snapshot-product", title: "Must never return" }],
  };
  state.publicRows = [product()];
  state.calls = [];
  state.failPublicRead = false;
});

describe("R10: published homepage product references use current public catalog", () => {
  it("reads the exact featured ID independently of the latest-40 catalog and hydrates its public children", async () => {
    const result = await read();
    expect(result.section_products).toHaveLength(1);
    expect(result.section_products?.[0]).toMatchObject({
      id: productId,
      slug: "older-public-jersey",
      price_cents: 7900,
    });
    expect(result.section_products?.[0]?.product_variants?.[0]).toMatchObject({
      available: 3,
      stock: 8,
    });
    expect(result.section_products?.[0]?.product_images?.[0]?.url).toBe(
      "/store/older-public-jersey.png",
    );
    const parent = state.calls.find((call) => call.table === "store_public_products");
    expect(parent).toMatchObject({ key: "id", values: [productId], limit: 1 });
    expect(parent?.columns).not.toContain("*");
    expect(JSON.stringify(result)).not.toContain("private-snapshot-product");
  });

  it("does not revive withdrawn/private products from a published snapshot", async () => {
    state.publicRows = [];
    const result = await read();
    expect(result.section_products).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("Must never return");
  });

  it("does not query products mentioned only in draft, future, invalid or QA sections", async () => {
    state.snapshot = {
      sections: [
        section({ status: "draft" }),
        section({ publish_at: "2099-01-01T00:00:00Z" }),
        section({ title: "[QA] Preview" }),
        section({ payload: { theme_version: 1, featured_product_id: "not-a-uuid" } }),
      ],
    };
    const result = await read();
    expect(result.sections).toEqual([]);
    expect(state.calls).toEqual([]);
  });

  it("resolves an authored product CTA through the same public view without using snapshot products", async () => {
    state.snapshot = {
      sections: [
        section({
          payload: {
            theme_version: 1,
            headline: "Guide",
            cta_url: "/product/older-public-jersey",
            cta_label: "Read more",
          },
        }),
      ],
    };
    const result = await read();
    expect(result.section_products?.[0]?.id).toBe(productId);
    expect(state.calls.find((call) => call.table === "store_public_products")).toMatchObject({
      key: "slug",
      values: ["older-public-jersey"],
      limit: 1,
    });
  });

  it("keeps public-reference reads bounded to the 24 released homepage sections and deduplicates products", async () => {
    state.snapshot = {
      sections: Array.from({ length: 30 }, (_, index) =>
        section({
          id: "03000000-0000-4000-8000-" + String(300 + index).padStart(12, "0"),
          sort: index,
          payload: {
            theme_version: 1,
            headline: "Hero " + index,
            featured_product_id: productId,
            cta_url: "/product/older-public-jersey",
          },
        }),
      ),
    };
    const result = await read();
    expect(result.sections).toHaveLength(24);
    expect(result.section_products).toHaveLength(1);
    expect(state.calls.filter((call) => call.table === "store_public_products")).toEqual([
      expect.objectContaining({ key: "id", values: [productId], limit: 1 }),
      expect.objectContaining({ key: "slug", values: ["older-public-jersey"], limit: 1 }),
    ]);
  });

  it("retains canonical QA exclusions and fails closed on public read errors", async () => {
    state.publicRows = [product({ slug: "qa-free-dua-card" })];
    expect((await read()).section_products).toEqual([]);
    state.failPublicRead = true;
    expect(await read()).toEqual({ sections: [], collections: [] });
  });
});
