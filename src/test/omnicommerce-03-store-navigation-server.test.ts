const guard = vi.hoisted(() => vi.fn());
vi.mock("@/lib/staff-guard.server", () => ({
  assertStaff: guard,
  STORE_WRITE_ROLES: ["admin", "store_manager"],
}));
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  defaultStoreNavigation,
  STORE_NAVIGATION_SLUG,
  navigationLinks,
} from "@/lib/store/store-navigation";
import { newNode, type VisualDocument } from "@/lib/store/visual-page";
import {
  readReleasedStoreNavigation,
  previewStoreNavigation,
} from "@/lib/store/store-navigation.server";
const state = vi.hoisted(() => ({
  document: null as VisualDocument | null,
  revision: 1,
  reads: 0,
  change: false,
  publicProduct: true,
  pageKind: "landing",
}));
vi.mock("@/lib/store/visual-page.server", () => ({
  readLiveVisualPage: async (slug: string) => {
    if (slug === STORE_NAVIGATION_SLUG) {
      state.reads++;
      return state.document
        ? {
            slug,
            kind: "landing",
            document: state.document,
            revision: state.revision + (state.change && state.reads > 1 ? 1 : 0),
          }
        : null;
    }
    return slug === "published-page"
      ? { slug, kind: state.pageKind, document: {}, revision: 1 }
      : null;
  },
}));
vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({
    from: () => ({
      select: () => ({
        in: () => ({
          overrideTypes: () =>
            Promise.resolve({
              data: state.publicProduct ? [{ slug: "published-product" }] : [],
              error: null,
            }),
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/store-public-catalogue.server", () => ({
  PUBLIC_PRODUCTS_VIEW: "store_public_products",
  readPublicProductRows: async (
    fn: (columns: string) => PromiseLike<{ data: { slug: string }[] }>,
  ) => (await fn("slug")).data,
}));
vi.mock("@/lib/store/visual-articles.server", () => ({
  readVisualArticles: async () => [{ slug: "published-article" }],
}));
vi.mock("@/lib/store/collection-release.server", () => ({
  readVisualCollections: async () => [{ slug: "published-collection" }],
}));
beforeEach(() => {
  state.document = defaultStoreNavigation();
  state.revision = 3;
  state.reads = 0;
  state.change = false;
  state.publicProduct = true;
  state.pageKind = "landing";
  guard.mockReset().mockResolvedValue(undefined);
});
function add(label: string, href: string) {
  const d = state.document!,
    n = newNode("button", d.nodes[0].id);
  n.settings.label = label;
  n.settings.href = href;
  d.nodes.push(n);
}
describe("released navigation authority", () => {
  it("returns no navigation without a released document", async () => {
    state.document = null;
    expect(await readReleasedStoreNavigation()).toEqual({
      revision: null,
      navigation: { header: [], footer: [] },
    });
  });
  it("filters dynamic links to published and released targets", async () => {
    for (const kind of ["product", "pages", "collections", "blog"]) {
      add(
        "Public " + kind,
        "/" +
          kind +
          "/published-" +
          { product: "product", pages: "page", collections: "collection", blog: "article" }[kind]!,
      );
      add("Draft " + kind, "/" + kind + "/draft");
    }
    const result = await readReleasedStoreNavigation();
    expect(result.revision).toBe(3);
    expect(navigationLinks(result.navigation)).toHaveLength(8);
    expect(JSON.stringify(result)).not.toContain("/draft");
  });
  for (const kind of ["campaign", "faq", "policy"]) {
    it("keeps a released " + kind + " page eligible", async () => {
      state.pageKind = kind;
      add("Published page", "/pages/published-page");
      const result = await readReleasedStoreNavigation();
      expect(navigationLinks(result.navigation).map((link) => link.href)).toContain(
        "/pages/published-page",
      );
    });
  }
  it("fails closed if navigation revision changes during target checks", async () => {
    state.change = true;
    expect(await readReleasedStoreNavigation()).toEqual({
      revision: null,
      navigation: { header: [], footer: [] },
    });
  });
});

describe("draft/public navigation parity", () => {
  it("previews the supplied unsaved draft with current destination eligibility", async () => {
    const draft = defaultStoreNavigation();
    for (const slug of ["published-product", "draft"]) {
      const link = newNode("button", draft.nodes[0].id);
      link.settings.label = slug;
      link.settings.href = "/product/" + slug;
      draft.nodes.push(link);
    }
    const result = await previewStoreNavigation("staff", draft);
    expect(navigationLinks(result.navigation).map((l) => l.href)).toContain(
      "/product/published-product",
    );
    expect(JSON.stringify(result)).not.toContain("/product/draft");
    expect(navigationLinks((await readReleasedStoreNavigation()).navigation)).toHaveLength(4);
  });
  it("rechecks destination eligibility even when the navigation revision is unchanged", async () => {
    add("Product", "/product/published-product");
    expect(navigationLinks((await readReleasedStoreNavigation()).navigation)).toHaveLength(5);
    state.publicProduct = false;
    const current = await readReleasedStoreNavigation();
    expect(current.revision).toBe(3);
    expect(navigationLinks(current.navigation)).toHaveLength(4);
  });
  it("denies unauthorized draft preview before reading destination data", async () => {
    guard.mockRejectedValueOnce(new Error("forbidden"));
    await expect(previewStoreNavigation("buyer", defaultStoreNavigation())).rejects.toThrow(
      "forbidden",
    );
    expect(state.reads).toBe(0);
  });
});
