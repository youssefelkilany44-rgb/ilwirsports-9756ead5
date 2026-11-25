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
  failPublicRead: "" as string,
  failMetadataRead: "" as string,
  hasDeployment: true,
  hasVersion: true,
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
          error:
            state.failMetadataRead === table
              ? { code: "42501", message: "private-database-detail" }
              : null,
          data:
            state.failMetadataRead === table
              ? null
              : table === "store_deployment"
                ? state.hasDeployment
                  ? { active_version_id: "released-version" }
                  : null
                : state.hasVersion
                  ? { snapshot: state.snapshot }
                  : null,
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
          if (state.failPublicRead === table)
            return Promise.resolve({
              data: null,
              error: { code: "42501", message: "private-database-detail" },
            }).then(resolve);
          let rows =
            table === "store_public_products"
              ? state.publicRows.filter((row) => {
                  const key = call.key;
                  // UUID column lookups are case-insensitive; slugs stay exact.
                  return (
                    !key ||
                    call.values?.some((value) =>
                      key === "id"
                        ? value.toLowerCase() === row.id.toLowerCase()
                        : value === String(row[key]),
                    )
                  );
                })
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
const read = async () => {
  const result = await getLiveStorefrontContent();
  return {
    ...result,
    section_products: "section_products" in result ? result.section_products : undefined,
    content_error: "content_error" in result ? result.content_error : undefined,
  };
};
beforeEach(() => {
  state.snapshot = {
    sections: [section()],
    products: [{ id: "private-snapshot-product", title: "Must never return" }],
  };
  state.publicRows = [product()];
  state.calls = [];
  state.failPublicRead = "";
  state.failMetadataRead = "";
  state.hasDeployment = true;
  state.hasVersion = true;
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

  it("preserves public JSON, capability and hydrated child fields across the serializable response", async () => {
    const details = {
      description: "Public product description",
      compare_at_price_cents: 8900,
      metadata: { care: ["cold wash"], edition: { number: 1, limited: true } },
      faq: [{ q: "Where is the size guide?", a: "Use the product page." }],
      pillars: ["Workrate", "Respect"],
      customer_input_schema: { version: 1, fields: [] },
      spin_frames: ["/store/jersey-front.png", "/store/jersey-back.png"],
      billing_model: "one_time",
      fulfillment_type: "physical",
      inventory_policy: "finite",
      delivery_method: "shipping",
      payment_policy: "paid",
      external_url: null,
      requires_package: false,
      free_claim_limit: null,
      download_limit: null,
      video_url: "/store/jersey.mp4",
      video_poster_url: "/store/jersey-poster.png",
      video_width: 1080,
      video_height: 1350,
    };
    state.publicRows = [product(details)];
    const result = await read();
    const reference = result.section_products?.[0];
    expect(reference).toMatchObject(details);
    expect(reference?.product_images?.[0]?.url).toBe("/store/older-public-jersey.png");
    expect(reference?.product_variants?.[0]).toMatchObject({
      stock: 8,
      available: 3,
      price_cents: 7900,
      product_packages: null,
    });
    expect(JSON.parse(JSON.stringify(reference))).toEqual(reference);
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

  it("retains canonical QA exclusions without treating successful zero rows as a failure", async () => {
    state.publicRows = [product({ slug: "qa-free-dua-card" })];
    const result = await read();
    expect(result.section_products).toEqual([]);
    expect(result.content_error).toBeUndefined();
  });

  it.each([
    "store_public_products",
    "store_public_product_images",
    "store_public_product_variants",
    "store_public_product_packages",
  ])(
    "preserves released sections and reports a safe reference error when %s fails",
    async (table) => {
      const textSection = section({
        id: "03000000-0000-4000-8000-000000000203",
        kind: "rich_text",
        title: "Released information",
        sort: 2,
        payload: { theme_version: 1, body: "Known released text" },
      });
      state.snapshot = { sections: [section(), textSection] };
      state.failPublicRead = table;
      const result = await read();
      expect(result.content_error).toEqual({ code: "homepage_unavailable", stage: "references" });
      expect(result.sections).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: sectionId }),
          expect.objectContaining({ id: textSection.id, payload: textSection.payload }),
        ]),
      );
      expect(result.section_products ?? []).toEqual([]);
      expect(JSON.stringify(result)).not.toContain("private-database-detail");
      state.failPublicRead = "";
      const recovered = await read();
      expect(recovered.content_error).toBeUndefined();
      expect(recovered.section_products?.[0]?.id).toBe(productId);
    },
  );

  it.each([
    ["store_deployment", "deployment"],
    ["store_versions", "version"],
  ])("does not report empty success when %s fails", async (table, stage) => {
    state.failMetadataRead = table;
    const result = await read();
    expect(result).toEqual({
      sections: [],
      collections: [],
      content_error: { code: "homepage_unavailable", stage },
    });
    expect(state.calls).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("private-database-detail");
  });

  it("distinguishes no deployment from a deployed version that cannot be read", async () => {
    state.hasDeployment = false;
    expect(await read()).toEqual({ sections: [], collections: [] });
    state.hasDeployment = true;
    state.hasVersion = false;
    expect(await read()).toMatchObject({
      content_error: { code: "homepage_unavailable", stage: "version" },
    });
  });
});

describe("R10-E-01: canonical public reference queries", () => {
  const id = "abcdefab-cdef-4abc-8def-abcdefabcdef";
  it("deduplicates uppercase and mixed-case references before querying the public UUID column", async () => {
    state.publicRows = [product({ id, slug: "lettered-public-jersey" })];
    state.snapshot = {
      sections: [
        section({
          payload: {
            theme_version: 1,
            headline: "First hero",
            featured_product_id: id.toUpperCase(),
          },
        }),
        section({
          id: "03000000-0000-4000-8000-000000000204",
          payload: {
            theme_version: 1,
            headline: "Second hero",
            featured_product_id: "AbCdEfAb-cDeF-4aBc-8DeF-AbCdEfAbCdEf",
            cta_url: "/product/lettered-public-jersey",
          },
        }),
      ],
    };
    const result = await read();
    expect(state.calls.filter((call) => call.table === "store_public_products")).toEqual([
      expect.objectContaining({ key: "id", values: [id], limit: 1 }),
      expect.objectContaining({ key: "slug", values: ["lettered-public-jersey"], limit: 1 }),
    ]);
    expect(result.section_products?.map((product) => product.id)).toEqual([id]);
    expect(result.section_products?.[0]?.product_images).toHaveLength(1);
    expect(result.sections).toEqual([
      expect.objectContaining({ payload: expect.objectContaining({ featured_product_id: id }) }),
      expect.objectContaining({ payload: expect.objectContaining({ featured_product_id: id }) }),
    ]);
  });

  it("still refuses a missing/private uppercase reference instead of reading snapshot products", async () => {
    state.publicRows = [];
    state.snapshot = {
      sections: [
        section({
          payload: {
            theme_version: 1,
            headline: "Private hero",
            featured_product_id: id.toUpperCase(),
          },
        }),
      ],
      products: [product({ id, title: "Private snapshot fallback" })],
    };
    const result = await read();
    expect(result.section_products).toEqual([]);
    expect(result.content_error).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("Private snapshot fallback");
  });
});
