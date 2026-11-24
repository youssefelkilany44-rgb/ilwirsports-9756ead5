import type { PublicCollection } from "@/lib/store/collection-release";
import {
  pickVisualItems,
  publicVisualDocument,
  type VisualArticleItem,
} from "@/lib/store/visual-sources";
import { useEffect, useState } from "react";
import { childrenOf, type VisualDocument, type VisualNode } from "@/lib/store/visual-page";
import { formatCountdown } from "@/lib/countdown";
import { safeThemeMedia } from "@/lib/store/homepage-theme";

export type VisualCatalogItem = {
  slug: string;
  title: string;
  image: string | null;
  latest?: boolean;
};
const visibility = { all: "", mobile: "md:hidden", desktop: "hidden md:block", hidden: "hidden" };
const padding = { compact: "p-3 sm:p-4", normal: "p-4 sm:p-7", roomy: "p-6 sm:p-12" };
const tone = {
  default: "border-current/15",
  muted: "border-current/15 bg-current/[0.04]",
  accent: "border-emerald-500/50 bg-emerald-500/10",
};
const align = { left: "text-left", center: "text-center", right: "text-right" };
const gridKinds = new Set(["product_grid", "featured_product", "related_products"]);
const horizontalKinds = new Set(["slideshow", "collection_carousel"]);
const tileKinds = new Set(["collection_grid", "benefits", "testimonials", "articles"]);
const isVideo = new Set(["video", "hero_video", "video_with_text"]);
const isImage = new Set(["image", "hero_image", "image_with_text", "slideshow"]);
function Timer({ endsAt }: { endsAt: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  const left = Date.parse(endsAt) - (now ?? Date.parse(endsAt));
  return (
    <p className="my-4 text-2xl font-semibold tabular-nums" aria-label="Countdown">
      {now === null ? (
        <time dateTime={endsAt}>{endsAt.slice(0, 10)}</time>
      ) : left <= 0 ? (
        "Ended"
      ) : (
        formatCountdown(left)
      )}
    </p>
  );
}
function Picture({
  node,
  viewport,
}: {
  node: VisualNode;
  viewport: "responsive" | "mobile" | "desktop";
}) {
  const s = node.settings;
  if (!s.image && !s.mobileImage) return null;
  return (
    <picture className="block overflow-hidden rounded-xl">
      {viewport === "responsive" && s.mobileImage && (
        <source media="(max-width: 767px)" srcSet={s.mobileImage} />
      )}
      <img
        src={viewport === "mobile" ? s.mobileImage || s.image : s.image || s.mobileImage}
        alt={s.alt}
        loading="lazy"
        className="max-h-[560px] w-full object-contain"
      />
    </picture>
  );
}
function ProductTiles({
  node,
  products,
  preview,
}: {
  node: VisualNode;
  products: VisualCatalogItem[];
  preview: boolean;
}) {
  const s = node.settings;
  const shown = pickVisualItems(
    products,
    s.productSlugs,
    node.kind === "featured_product" ? 1 : s.maxItems,
  );
  if (!shown.length)
    return <p className="text-sm opacity-70">No matching public products are available.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {shown.map((p) => (
        <a
          key={p.slug}
          href={preview ? undefined : "/product/" + p.slug}
          aria-disabled={preview || undefined}
          className="min-w-0 overflow-hidden rounded-xl border border-current/15 p-2 text-left hover:border-emerald-500 focus-visible:outline"
        >
          {p.image && safeThemeMedia(p.image) && (
            <img
              src={p.image}
              alt=""
              loading="lazy"
              className="aspect-square w-full rounded-lg object-cover"
            />
          )}
          <span className="mt-2 block break-words text-sm font-semibold">{p.title}</span>
        </a>
      ))}
    </div>
  );
}
function ArticleTiles({
  node,
  articles,
  preview,
}: {
  node: VisualNode;
  articles: VisualArticleItem[];
  preview: boolean;
}) {
  const shown = pickVisualItems(articles, node.settings.articleSlugs, node.settings.maxItems);
  if (!shown.length)
    return <p className="text-sm opacity-70">No matching published articles are available.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {shown.map((item) => (
        <a
          key={item.slug}
          href={preview ? undefined : "/blog/" + item.slug}
          aria-disabled={preview || undefined}
          className="min-w-0 rounded-xl border border-current/15 p-3 text-left hover:border-emerald-500 focus-visible:outline"
        >
          {item.image && (
            <img
              src={item.image}
              alt=""
              loading="lazy"
              className="aspect-video w-full rounded-lg object-contain"
            />
          )}
          <span className="mt-2 block break-words text-sm font-semibold">{item.title}</span>
          {item.excerpt && (
            <p className="mt-2 line-clamp-3 break-words text-xs opacity-80">{item.excerpt}</p>
          )}
        </a>
      ))}
    </div>
  );
}
function CollectionTiles({
  node,
  collections,
  preview,
}: {
  node: VisualNode;
  collections: PublicCollection[];
  preview: boolean;
}) {
  const shown = pickVisualItems(collections, node.settings.collectionSlugs, node.settings.maxItems);
  if (!shown.length)
    return <p className="text-sm opacity-70">No matching released collections are available.</p>;
  const carousel = node.kind === "collection_carousel";
  return (
    <div
      className={
        carousel
          ? "flex gap-3 overflow-x-auto snap-x pb-2"
          : "grid grid-cols-2 gap-3 sm:grid-cols-3"
      }
    >
      {shown.map((c) => (
        <a
          key={c.id}
          href={preview ? undefined : "/collections/" + c.slug}
          aria-disabled={preview || undefined}
          className={
            (carousel ? "min-w-[75%] snap-start sm:min-w-[42%] " : "") +
            "min-w-0 rounded-xl border border-current/15 p-3 text-left hover:border-emerald-500 focus-visible:outline"
          }
        >
          {c.image && (
            <img
              src={c.image}
              alt=""
              loading="lazy"
              className="aspect-square w-full rounded-lg object-contain"
            />
          )}
          <span className="mt-2 block break-words text-sm font-semibold">{c.title}</span>
          {c.subtitle && <p className="mt-1 line-clamp-3 text-xs break-words">{c.subtitle}</p>}
        </a>
      ))}
    </div>
  );
}
export function VisualPageRenderer({
  document: source,
  products = [],
  articles = [],
  collections = [],
  preview = false,
  viewport = "responsive",
  entityContent,
  showTitle = true,
}: {
  document: VisualDocument;
  products?: VisualCatalogItem[];
  articles?: VisualArticleItem[];
  collections?: PublicCollection[];
  entityContent?: React.ReactNode;
  showTitle?: boolean;
  preview?: boolean;
  viewport?: "responsive" | "mobile" | "desktop";
}) {
  const doc = publicVisualDocument(source);
  const show = (n: VisualNode) =>
    viewport === "responsive"
      ? visibility[n.visible]
      : n.visible === "hidden" || (n.visible !== "all" && n.visible !== viewport)
        ? "hidden"
        : "";
  const buttonStyle = doc.settings.button === "pill" ? "rounded-full" : "rounded-lg";
  const render = (n: VisualNode): React.ReactNode => {
    const s = n.settings,
      kids = childrenOf(doc, n.id);
    if (n.kind === "entity_content")
      return (
        <div key={n.id} data-section-id={n.id} data-entity-content className="min-w-0">
          {entityContent ??
            (preview ? (
              <p className="rounded-lg border border-dashed border-current/30 p-4 text-sm">
                Existing entity content, controls and access checks appear here.
              </p>
            ) : null)}
        </div>
      );
    const media = isImage.has(n.kind) || s.image || s.mobileImage;
    const video = isVideo.has(n.kind) && s.video;
    const text = s.text ? (
      <p className="whitespace-pre-wrap break-words leading-relaxed">{s.text}</p>
    ) : null;
    const link =
      s.href && s.label ? (
        <a
          href={preview ? undefined : s.href}
          aria-disabled={preview || undefined}
          className={
            buttonStyle +
            " inline-flex min-h-11 items-center justify-center bg-emerald-700 px-5 py-2 text-sm font-semibold text-white focus-visible:outline"
          }
        >
          {s.label}
        </a>
      ) : null;
    let inner;
    if (n.kind === "faq_item")
      inner = (
        <details className="rounded-lg border border-current/15 p-3">
          <summary className="cursor-pointer font-semibold">{s.heading || "Question"}</summary>
          <div className="mt-2">{text}</div>
        </details>
      );
    else if (n.kind === "testimonial")
      inner = (
        <figure>
          <blockquote className="whitespace-pre-wrap">{s.text}</blockquote>
          <figcaption className="mt-2 text-sm font-medium">{s.heading}</figcaption>
        </figure>
      );
    else if (n.kind === "table_row")
      inner = (
        <div
          className="grid auto-cols-fr grid-flow-col gap-2 border-b border-current/15 p-2 text-sm"
          role="row"
        >
          {s.cells.map((cell, i) => (
            <span key={i} role="cell" className="min-w-0 break-words">
              {cell}
            </span>
          ))}
        </div>
      );
    else if (n.kind === "button") inner = link;
    else {
      const childLayout = horizontalKinds.has(n.kind)
        ? "flex snap-x gap-4 overflow-x-auto pb-2 [&>*]:min-w-[75%] [&>*]:snap-start sm:[&>*]:min-w-[42%]"
        : tileKinds.has(n.kind)
          ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          : "grid gap-3";
      const heading = s.heading ? (
        n.parentId === null ? (
          <h2 className="break-words text-xl font-semibold sm:text-3xl">{s.heading}</h2>
        ) : (
          <h3 className="break-words text-base font-semibold">{s.heading}</h3>
        )
      ) : null;
      const copy = (
        <div className="space-y-3">
          {heading}
          {text}
          {link}
        </div>
      );
      const artwork = video ? (
        <video
          src={s.video}
          poster={s.poster || undefined}
          controls
          playsInline
          preload="metadata"
          aria-label={s.heading || "Video"}
          className="max-h-[520px] w-full rounded-xl bg-black"
        />
      ) : media ? (
        <Picture node={n} viewport={viewport} />
      ) : null;
      inner = (
        <>
          {n.kind === "image_with_text" || n.kind === "video_with_text" ? (
            <div className="grid items-center gap-5 md:grid-cols-2">
              {artwork}
              {copy}
            </div>
          ) : (
            <>
              {artwork}
              {copy}
            </>
          )}
          {gridKinds.has(n.kind) && <ProductTiles node={n} products={products} preview={preview} />}
          {n.kind === "articles" && <ArticleTiles node={n} articles={articles} preview={preview} />}
          {(n.kind === "collection_grid" || n.kind === "collection_carousel") && (
            <CollectionTiles node={n} collections={collections} preview={preview} />
          )}
          {n.kind === "countdown" && s.endsAt && <Timer endsAt={s.endsAt} />}
          {kids.length > 0 &&
            (n.kind === "comparison" || n.kind === "size_guide" ? (
              <div role="table" aria-label={s.heading || "Comparison"} className="overflow-x-auto">
                {kids.map(render)}
              </div>
            ) : (
              <div className={childLayout}>{kids.map(render)}</div>
            ))}
        </>
      );
    }
    return n.parentId === null ? (
      <section
        key={n.id}
        data-section-id={n.id}
        className={[
          show(n),
          "min-w-0 space-y-4 rounded-2xl border",
          padding[s.spacing],
          tone[s.tone],
          align[s.align],
        ].join(" ")}
      >
        {inner}
      </section>
    ) : (
      <div
        key={n.id}
        data-block-id={n.id}
        className={[show(n), "min-w-0 space-y-2", align[s.align]].join(" ")}
      >
        {inner}
      </div>
    );
  };
  const font =
    doc.settings.font === "serif"
      ? "font-serif"
      : doc.settings.font === "sans"
        ? "font-sans"
        : "font-display";
  return (
    <article
      className={[
        doc.settings.tone === "dark" ? "bg-zinc-950 text-zinc-100" : "bg-white text-zinc-950",
        font,
        "min-w-0 rounded-xl",
        padding[doc.settings.spacing],
      ].join(" ")}
    >
      {showTitle && (
        <header className="mx-auto mb-6 max-w-5xl space-y-2">
          <h1 className="break-words text-2xl font-bold sm:text-4xl">{doc.title}</h1>
          {doc.description && (
            <p className="break-words text-sm leading-relaxed opacity-80 sm:text-base">
              {doc.description}
            </p>
          )}
        </header>
      )}
      <div className="mx-auto grid max-w-6xl gap-4 sm:gap-6">
        {childrenOf(doc, null).map(render)}
      </div>
    </article>
  );
}
