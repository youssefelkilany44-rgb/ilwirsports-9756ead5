/** Source-driven public store CTA: never direct readers to an unpublished/archived product. */
export type PublicArticleProductLink = {
  slug: string;
  title: string;
  image_url: string | null;
  /** Exact live catalog pre-order flag, not an inference from stock or product copy. */
  preorder: boolean;
};

export function getPublicArticleProductLink(input: {
  slug?: string | null;
  title?: string | null;
  status?: string | null;
  is_active?: boolean | null;
  catalog_visible?: boolean | null;
  archived_at?: string | null;
  preorder?: boolean | null;
  thumb_url?: string | null;
  product_images?: Array<{ url?: string | null; position?: number | null }> | null;
} | null): PublicArticleProductLink | null {
  if (!input || input.status !== "published" || input.is_active !== true ||
      input.catalog_visible !== true || input.archived_at) return null;
  const slug = (input.slug ?? "").trim();
  const title = (input.title ?? "").trim();
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(slug) || !title) return null;
  const sourceImageUrls = [input.thumb_url, ...(input.product_images ?? [])
    .slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((image) => image.url)];
  const image_url = sourceImageUrls.find((url) =>
    /^https:\/\/[^\s/]+\/\S+\.(?:png|jpe?g|webp|avif)(?:[?#]\S*)?$/i.test(url ?? "")
  ) ?? null;
  return { slug, title, image_url, preorder: input.preorder === true };
}
