import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const reads = vi.hoisted(() => ({ entity: vi.fn(), product: vi.fn() }));
vi.mock("@/lib/store/visual-template.functions", () => ({
  readReleasedEntityTemplateFn: reads.entity,
  readReleasedProductTemplateFn: reads.product,
}));
import { loadEntityTemplate, loadProductTemplate } from "@/lib/store/visual-template.loader";
const entity = { kind: "article" as const, slug: "current-guide" };
beforeEach(() => {
  reads.entity.mockReset();
  reads.product.mockReset();
});
afterEach(() => vi.useRealTimers());
describe("bounded optional template route reads", () => {
  it("uses the exact public entity and preserves its immutable release pins", async () => {
    reads.entity.mockResolvedValue({
      revision: 7,
      templateRevision: 2,
      templateId: "template-id",
      document: { title: "saved" },
      products: [],
      articles: [],
      collections: [],
    });
    const result = await loadEntityTemplate(entity);
    expect(reads.entity).toHaveBeenCalledExactlyOnceWith({ data: entity });
    expect(result).toMatchObject({ entity, revision: 7, templateRevision: 2 });
  });
  it("falls back without requesting private, reserved or unsupported targets", async () => {
    expect(await loadEntityTemplate({ kind: "public_page", slug: "admin" })).toBeNull();
    expect(
      await loadEntityTemplate({ kind: "landing", slug: "ilwir-template-assignments" }),
    ).toBeNull();
    expect(reads.entity).not.toHaveBeenCalled();
  });
  it("preserves the native journey on missing release or upstream failure", async () => {
    reads.entity.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("unavailable"));
    expect(await loadEntityTemplate(entity)).toBeNull();
    expect(await loadEntityTemplate(entity)).toBeNull();
  });
  it("bounds a hanging browser template read to400ms and ignores a late rejection", async () => {
    vi.useFakeTimers();
    let reject!: (reason: Error) => void;
    reads.entity.mockImplementation(
      () =>
        new Promise((_, r) => {
          reject = r;
        }),
    );
    const pending = loadEntityTemplate(entity);
    await vi.advanceTimersByTimeAsync(401);
    expect(await pending).toBeNull();
    reject(new Error("late"));
    await Promise.resolve();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("resolves product kind through one dedicated server call rather than guessing two layouts", async () => {
    const result = {
      entity: { kind: "digital_product", slug: "current-guide" },
      template: { revision: 8 },
    };
    reads.product.mockResolvedValue(result);
    expect(await loadProductTemplate("current-guide")).toEqual(result);
    expect(reads.product).toHaveBeenCalledExactlyOnceWith({ data: { slug: "current-guide" } });
    expect(reads.entity).not.toHaveBeenCalled();
  });
});
