export type ProductSaveMode = "draft" | "publish" | "stage_publish";

type SaveProduct = (payload: unknown) => Promise<any>;
type SaveDraft = (input: {
  data: { product_id: string; faq: unknown; pillars: unknown };
}) => Promise<unknown>;

/**
 * Keep the product row and its admin-only SEO content in one user-visible save
 * contract. A caller must not report success or close the editor until both
 * writes have completed.
 */
export async function saveProductWithContent(args: {
  mode: ProductSaveMode;
  payload: unknown;
  fallbackProductId?: string | null;
  faq: unknown;
  pillars: unknown;
  saveProduct: SaveProduct;
  saveDraft: SaveDraft;
}) {
  const saved = await args.saveProduct(args.payload);
  const productId = saved?.id ?? args.fallbackProductId ?? null;
  if (!productId) throw new Error("Product save returned no id");

  if (args.mode === "draft" || args.mode === "stage_publish") {
    await args.saveDraft({
      data: {
        product_id: productId,
        faq: args.faq,
        pillars: args.pillars,
      },
    });
  } else {
    await args.saveDraft({
      data: { product_id: productId, faq: null, pillars: null },
    });
  }

  return { saved, productId };
}
