import { describe, expect, it, vi } from "vitest";
import { saveProductWithContent } from "@/lib/store-product-save";

describe("Store product save contract", () => {
  it("does not resolve until draft SEO content is persisted", async () => {
    const saveProduct = vi.fn().mockResolvedValue({ id: "product-1" });
    const saveDraft = vi.fn().mockResolvedValue({ id: "draft-1" });

    await expect(
      saveProductWithContent({
        mode: "draft",
        payload: { title: "Jersey" },
        faq: [{ q: "Q", a: "A" }],
        pillars: null,
        saveProduct,
        saveDraft,
      }),
    ).resolves.toEqual({ saved: { id: "product-1" }, productId: "product-1" });
    expect(saveDraft).toHaveBeenCalledWith({
      data: { product_id: "product-1", faq: [{ q: "Q", a: "A" }], pillars: null },
    });
  });

  it("rejects when SEO persistence fails instead of reporting a successful save", async () => {
    const saveProduct = vi.fn().mockResolvedValue({ id: "product-1" });
    const saveDraft = vi.fn().mockRejectedValue(new Error("draft database unavailable"));

    await expect(
      saveProductWithContent({
        mode: "draft",
        payload: { title: "Jersey" },
        faq: null,
        pillars: null,
        saveProduct,
        saveDraft,
      }),
    ).rejects.toThrow("draft database unavailable");
  });

  it("clears the pending draft before a publish save can report completion", async () => {
    const saveDraft = vi.fn().mockResolvedValue({});

    await saveProductWithContent({
      mode: "publish",
      payload: { title: "Jersey" },
      fallbackProductId: "product-2",
      faq: null,
      pillars: null,
      saveProduct: vi.fn().mockResolvedValue({}),
      saveDraft,
    });

    expect(saveDraft).toHaveBeenCalledWith({
      data: { product_id: "product-2", faq: null, pillars: null },
    });
  });
});
