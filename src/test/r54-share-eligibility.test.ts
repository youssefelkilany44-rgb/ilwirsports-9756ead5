// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { inspectStoreShare } from "@/lib/store/share-diagnostics.server";
const { staff, product, page, collections, articles, eq } = vi.hoisted(() => ({
  staff: vi.fn(),
  product: vi.fn(),
  page: vi.fn(),
  collections: vi.fn(),
  articles: vi.fn(),
  eq: vi.fn(),
}));
vi.mock("@/lib/staff-guard.server", () => ({ assertStaff: staff, STORE_WRITE_ROLES: ["admin"] }));
vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({
    from: (table: string) => {
      if (table !== "store_public_products") throw new Error("unexpected table");
      return {
        select: () => ({
          eq: (...args: unknown[]) => {
            eq(...args);
            return { maybeSingle: product };
          },
        }),
      };
    },
  }),
}));
vi.mock("@/lib/store/visual-page.server", () => ({ readLiveVisualPage: page }));
vi.mock("@/lib/store/collection-release.server", () => ({ readVisualCollections: collections }));
vi.mock("@/lib/store/visual-articles.server", () => ({ readVisualArticles: articles }));
const fetcher = vi.fn(async () => new Response("", { status: 404 }));
beforeEach(() => {
  vi.resetAllMocks();
  staff.mockResolvedValue(undefined);
  product.mockResolvedValue({ data: null, error: null });
  page.mockResolvedValue(null);
  collections.mockResolvedValue([]);
  articles.mockResolvedValue([]);
  fetcher.mockResolvedValue(new Response("", { status: 404 }));
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => vi.unstubAllGlobals());
describe("share service role and published entity gates", () => {
  it("checks staff authorization before any entity or external read", async () => {
    staff.mockRejectedValue(new Error("forbidden"));
    await expect(
      inspectStoreShare("actor", { kind: "product", slug: "public-item" }),
    ).rejects.toThrow("forbidden");
    expect(staff).toHaveBeenCalledWith("actor", ["admin"]);
    for (const f of [product, page, collections, articles, fetcher])
      expect(f).not.toHaveBeenCalled();
  });
  it.each(["product", "page", "collection", "article"] as const)(
    "rejects absent/unpublished %s without public network requests",
    async (kind) => {
      const r = await inspectStoreShare("actor", { kind, slug: "public-item" });
      expect(r.eligible).toBe(false);
      expect(r.links).toBeNull();
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
  it("does not accept an unrelated product or failed query", async () => {
    product.mockResolvedValueOnce({ data: { slug: "other" }, error: null });
    expect(
      (await inspectStoreShare("actor", { kind: "product", slug: "public-item" })).eligible,
    ).toBe(false);
    expect(eq).toHaveBeenCalledWith("slug", "public-item");
    product.mockResolvedValueOnce({ data: null, error: { code: "failed" } });
    await expect(
      inspectStoreShare("actor", { kind: "product", slug: "public-item" }),
    ).rejects.toThrow("Public catalogue unavailable");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each(["product", "page", "collection", "article"] as const)(
    "reads exact published %s before canonical probe",
    async (kind) => {
      product.mockResolvedValue({ data: { slug: "public-item" }, error: null });
      page.mockResolvedValue({ slug: "public-item" });
      collections.mockResolvedValue([{ slug: "public-item" }]);
      articles.mockResolvedValue([{ slug: "public-item" }]);
      const r = await inspectStoreShare("actor", { kind, slug: "public-item" });
      expect(r.eligible).toBe(true);
      expect(r.links).toBeNull(); // real network boundary remains mocked; 404 is not verified.
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );
  it("rejects wrong collection/article matches and QA slug", async () => {
    collections.mockResolvedValue([{ slug: "other" }]);
    articles.mockResolvedValue([{ slug: "other" }]);
    for (const kind of ["collection", "article"])
      expect((await inspectStoreShare("actor", { kind, slug: "public-item" })).eligible).toBe(
        false,
      );
    await expect(
      inspectStoreShare("actor", { kind: "product", slug: "qa-test" }),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
