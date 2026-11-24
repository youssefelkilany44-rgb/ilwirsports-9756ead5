import { safeThemeMedia } from "./homepage-theme";
import { isNoindexSessionArticle } from "@/lib/session-article/visibility";
import { pageSlug, childrenOf, type VisualDocument, type VisualNode } from "./visual-page";
export type VisualArticleItem = {
  slug: string;
  title: string;
  image: string | null;
  excerpt: string | null;
  latest: boolean;
};
export function publicVisualDocument(doc: VisualDocument): VisualDocument {
  const visible = new Set<string>();
  const visit = (parent: string | null, allowed: Set<string>) => {
    for (const node of childrenOf(doc, parent)) {
      const next = new Set(
        [...allowed].filter((v) => node.visible === "all" || node.visible === v),
      );
      if (next.size === 0 || visible.has(node.id)) continue;
      visible.add(node.id);
      visit(node.id, next);
    }
  };
  visit(null, new Set(["mobile", "desktop"]));
  const { templateAssignments: _privateAssignments, ...publicDoc } = doc;
  return { ...publicDoc, nodes: doc.nodes.filter((n) => visible.has(n.id)) };
}
const productKinds = new Set(["featured_product", "product_grid", "related_products"]);
export function visualSourceRequest(
  doc: VisualDocument,
  kind: "product" | "article" | "collection",
) {
  const nodes = publicVisualDocument(doc).nodes.filter((n) =>
    kind === "product"
      ? productKinds.has(n.kind)
      : kind === "article"
        ? n.kind === "articles"
        : n.kind === "collection_grid" || n.kind === "collection_carousel",
  );
  const read = (n: VisualNode) =>
    kind === "product"
      ? n.settings.productSlugs
      : kind === "article"
        ? n.settings.articleSlugs
        : n.settings.collectionSlugs;
  return {
    enabled: nodes.length > 0,
    slugs: [...new Set(nodes.flatMap(read))]
      .filter((s) => pageSlug.safeParse(s).success)
      .slice(0, 100),
    latest: nodes.some((n) => read(n).length === 0),
  };
}
export function pickVisualItems<T extends { slug: string; latest?: boolean }>(
  items: T[],
  slugs: string[],
  max: number,
) {
  return (
    slugs.length
      ? slugs.flatMap((slug) => items.filter((i) => i.slug === slug))
      : items.filter((i) => i.latest !== false)
  ).slice(0, max);
}
export function visualArticleSummary(
  row: {
    slug: unknown;
    title: unknown;
    hero_url: unknown;
    excerpt: unknown;
    status: unknown;
    published_at: unknown;
    metadata: unknown;
  },
  latest: boolean,
  now = Date.now(),
): VisualArticleItem | null {
  const meta =
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {};
  if (
    row.status !== "published" ||
    typeof row.published_at !== "string" ||
    !Number.isFinite(Date.parse(row.published_at)) ||
    Date.parse(row.published_at) > now ||
    meta.qa === true ||
    meta.qa_fixture === true ||
    isNoindexSessionArticle(meta)
  )
    return null;
  if (
    typeof row.slug !== "string" ||
    !pageSlug.safeParse(row.slug).success ||
    /^qa(-|$)/.test(row.slug) ||
    typeof row.title !== "string" ||
    !row.title.trim() ||
    /^\s*\[qa\]/i.test(row.title)
  )
    return null;
  const candidate = safeThemeMedia(row.hero_url);
  const image =
    candidate &&
    /\.(?:png|jpe?g|webp|avif|gif)$/i.test(new URL(candidate, "https://ilwirsports.app").pathname)
      ? candidate
      : null;
  return {
    slug: row.slug,
    title: row.title,
    image,
    excerpt: typeof row.excerpt === "string" ? row.excerpt.slice(0, 300) : null,
    latest,
  };
}
