// @vitest-environment node
import { beforeEach, describe, it, expect, vi } from "vitest";
import {
  defaultEntityTemplate,
  defaultTemplateAssignments,
  assignEntityTemplate,
} from "@/lib/store/visual-template";
import { newNode, type VisualDocument } from "@/lib/store/visual-page";
import {
  readReleasedEntityTemplate,
  readReleasedProductTemplate,
  previewEntityTemplate,
  validateTemplatePins,
} from "@/lib/store/visual-template.server";
import { TEMPLATE_ASSIGNMENTS_SLUG } from "@/lib/store/visual-template-input";
const pin = {
  kind: "product" as const,
  slug: "real-product",
  entityId: "03000000-0000-4000-8000-000000000002",
  templateId: "03000000-0000-4000-8000-000000000001",
  templateRevision: 2,
};
const state = vi.hoisted(() => ({
  registry: null as VisualDocument | null,
  template: null as VisualDocument | null,
  revision: 5,
  reads: 0,
  change: false,
  unpublish: false,
  archived: false,
  archiveDuringProjection: false,
  denied: false,
  products: [
    { id: "03000000-0000-4000-8000-000000000002", slug: "real-product", product_kind: "physical" },
  ] as { id: string; slug: string; product_kind: string }[],
  templateReads: [] as { table: string; filters: Record<string, unknown> }[],
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (name: string, args: unknown) => {
      state.rpc(name, args);
      state.reads++;
      if (!state.registry || (state.unpublish && state.reads > 1))
        return { data: null, error: null };
      return {
        data: {
          kind: "landing",
          revision: state.revision + (state.change && state.reads > 1 ? 1 : 0),
          document: state.registry,
        },
        error: null,
      };
    },
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => {
          filters[key] = value;
          return query;
        },
        maybeSingle: async () => {
          state.templateReads.push({ table, filters });
          if (table === "articles")
            return {
              data:
                filters.slug === "real-article"
                  ? {
                      id: "03000000-0000-4000-8000-000000000003",
                      slug: "real-article",
                      title: "Real article",
                      hero_url: null,
                      excerpt: null,
                      status: "published",
                      published_at: "2026-01-01T00:00:00Z",
                      metadata: {},
                    }
                  : null,
              error: null,
            };
          if (table === "store_visual_pages" && filters.slug)
            return {
              data:
                filters.slug === "real-landing"
                  ? { id: "03000000-0000-4000-8000-000000000005" }
                  : null,
              error: null,
            };
          if (table === "store_visual_pages")
            return {
              data: {
                id: pin.templateId,
                slug: "real-template",
                kind: "template",
                archived: state.archived,
                draft_revision: 99,
              },
              error: null,
            };
          return {
            data: filters.revision === 2 && state.template ? { document: state.template } : null,
            error: null,
          };
        },
      };
      return query;
    },
  },
}));
vi.mock("@/lib/staff-guard.server", () => ({
  STORE_WRITE_ROLES: ["admin", "store_manager"],
  assertStaff: async () => {
    if (state.denied) throw new Error("forbidden");
  },
}));
vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        limit: () => query,
        overrideTypes: async () => ({ data: state.products, error: null }),
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/store-public-catalogue.server", () => ({
  PUBLIC_PRODUCTS_VIEW: "store_public_products",
  readPublicProductRows: async (
    fn: (columns: string) => Promise<{ data: typeof state.products }>,
  ) => (await fn("slug,product_kind")).data,
}));
vi.mock("@/lib/store/visual-catalog.server", () => ({
  readVisualCatalog: async () => {
    if (state.archiveDuringProjection) state.archived = true;
    return [{ slug: "related", title: "Actual related product", image: null, latest: true }];
  },
}));
vi.mock("@/lib/store/visual-articles.server", () => ({
  readVisualArticles: async () => [
    { slug: "real-article", title: "Real article", image: null, excerpt: null, latest: true },
  ],
}));
vi.mock("@/lib/store/collection-release.server", () => ({
  readVisualCollections: async () => [
    {
      id: "03000000-0000-4000-8000-000000000004",
      slug: "real-collection",
      title: "Real collection",
      image: null,
      latest: true,
    },
  ],
}));
vi.mock("@/lib/store/visual-page.server", () => ({
  readLiveVisualPage: async (slug: string) =>
    slug === "real-landing" ? { kind: "landing", revision: 1 } : null,
}));
beforeEach(() => {
  state.registry = assignEntityTemplate(defaultTemplateAssignments(), pin);
  state.template = defaultEntityTemplate("Pinned layout");
  state.template.nodes.push(newNode("product_grid", null));
  state.revision = 5;
  state.reads = 0;
  state.change = false;
  state.unpublish = false;
  state.archived = false;
  state.archiveDuringProjection = false;
  state.denied = false;
  state.products = [{ id: pin.entityId, slug: "real-product", product_kind: "physical" }];
  state.templateReads = [];
  state.rpc.mockClear();
});
describe("published template authority", () => {
  it("loads the pinned revision while newer template drafts remain private", async () => {
    const result = await readReleasedEntityTemplate({ kind: "product", slug: "real-product" });
    expect(result).toMatchObject({
      revision: 5,
      templateId: pin.templateId,
      templateRevision: 2,
      document: { title: "Pinned layout" },
      products: [{ slug: "related" }],
    });
    expect(
      state.templateReads.find((row) => row.table === "store_visual_page_revisions")?.filters,
    ).toEqual({ page_id: pin.templateId, revision: 2 });
    expect(JSON.stringify(result)).not.toContain("templateAssignments");
  });
  it.each([
    ["article", "real-article", "03000000-0000-4000-8000-000000000003"],
    ["collection", "real-collection", "03000000-0000-4000-8000-000000000004"],
    ["landing", "real-landing", "03000000-0000-4000-8000-000000000005"],
    ["public_page", "privacy", null],
  ] as const)("resolves exact eligible %s identity", async (kind, slug, entityId) => {
    state.registry = assignEntityTemplate(defaultTemplateAssignments(), {
      ...pin,
      kind,
      slug,
      entityId,
    });
    expect(await readReleasedEntityTemplate({ kind, slug })).toMatchObject({ templateRevision: 2 });
  });
  it("uses safe legacy fallback with no assignments, missing template or wrong revision", async () => {
    state.registry = null;
    expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
    state.registry = assignEntityTemplate(defaultTemplateAssignments(), {
      ...pin,
      templateRevision: 88,
    });
    expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
    state.template = null;
    expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
  });
  it("does not apply an old assignment to a replacement entity using the same slug", async () => {
    state.products[0].id = "03000000-0000-4000-8000-000000000099";
    expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
  });
  it("does not render an unavailable entity or cross physical/digital kinds", async () => {
    state.products = [];
    expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
    expect(state.templateReads).toHaveLength(0);
    state.products = [{ id: pin.entityId, slug: pin.slug, product_kind: "digital_download" }];
    expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
    state.registry = assignEntityTemplate(defaultTemplateAssignments(), {
      ...pin,
      kind: "digital_product",
    });
    expect(
      await readReleasedEntityTemplate({ kind: "digital_product", slug: pin.slug }),
    ).not.toBeNull();
  });
  it.each(["change", "unpublish"] as const)(
    "hides a changed assignment release during projection: %s",
    async (mode) => {
      state[mode] = true;
      expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
    },
  );
  it("hides an archived template even when it changes during dynamic source reads", async () => {
    state.archiveDuringProjection = true;
    expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
  });
  it("fails closed for a legacy template without a preserved native content section", async () => {
    state.template!.nodes = state.template!.nodes.filter((row) => row.kind !== "entity_content");
    expect(await readReleasedEntityTemplate(pinTarget())).toBeNull();
  });
  it("uses identical projection for the actual unsaved staff draft", async () => {
    const draft = { ...state.template!, title: "Unsaved draft" };
    const preview = await previewEntityTemplate("staff", { entity: pinTarget(), document: draft });
    expect(preview.document.title).toBe("Unsaved draft");
    expect(preview.products).toEqual([
      { slug: "related", title: "Actual related product", image: null, latest: true },
    ]);
    expect(state.rpc).not.toHaveBeenCalled();
    state.template = draft;
    const published = await readReleasedEntityTemplate(pinTarget());
    expect(published?.document).toEqual(preview.document);
    expect(published?.products).toEqual(preview.products);
  });
  it("rejects a bound draft preview after an entity slug is reused", async () => {
    await expect(
      previewEntityTemplate("staff", {
        entity: pinTarget(),
        entityId: "03000000-0000-4000-8000-000000000099",
        document: state.template!,
      }),
    ).rejects.toThrow("identity changed");
  });
  it("denies private previews and pin validation before data access", async () => {
    state.denied = true;
    await expect(
      previewEntityTemplate("guest", { entity: pinTarget(), document: state.template! }),
    ).rejects.toThrow("forbidden");
    await expect(
      validateTemplatePins("guest", TEMPLATE_ASSIGNMENTS_SLUG, "landing", state.registry!),
    ).rejects.toThrow("forbidden");
    expect(state.templateReads).toHaveLength(0);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("validates every pinned saved revision before authoring and rejects missing pins", async () => {
    await expect(
      validateTemplatePins("staff", TEMPLATE_ASSIGNMENTS_SLUG, "landing", state.registry!),
    ).resolves.toBeUndefined();
    state.registry = assignEntityTemplate(defaultTemplateAssignments(), {
      ...pin,
      templateRevision: 3,
    });
    await expect(
      validateTemplatePins("staff", TEMPLATE_ASSIGNMENTS_SLUG, "landing", state.registry),
    ).rejects.toThrow("revision_unavailable");
  });
});
function pinTarget() {
  return { kind: "product" as const, slug: "real-product" };
}

describe("product route template kind resolution", () => {
  it("uses the current public physical identity and immutable pin", async () => {
    expect(await readReleasedProductTemplate("real-product")).toMatchObject({
      entity: { kind: "product", slug: "real-product" },
      template: { templateRevision: 2, revision: 5 },
    });
  });
  it("uses the digital assignment instead of a physical layout for a public download", async () => {
    state.products[0].product_kind = "digital_download";
    state.registry = assignEntityTemplate(defaultTemplateAssignments(), {
      ...pin,
      kind: "digital_product",
    });
    expect(await readReleasedProductTemplate("real-product")).toMatchObject({
      entity: { kind: "digital_product", slug: "real-product" },
      template: { templateRevision: 2 },
    });
  });
  it("returns native fallback without reading private layout data for a nonpublic product", async () => {
    state.products = [];
    expect(await readReleasedProductTemplate("real-product")).toBeNull();
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.templateReads).toHaveLength(0);
  });
});

it("retains public digital identity for private preview when no public layout is assigned", async () => {
  state.products[0].product_kind = "digital_download";
  state.registry = defaultTemplateAssignments();
  expect(await readReleasedProductTemplate("real-product")).toEqual({
    entity: { kind: "digital_product", slug: "real-product" },
    template: null,
  });
});
