import { VisualTemplatePreviewControls } from "./VisualTemplatePreviewControls";
import { previewStoreNavigationFn } from "@/lib/store/store-navigation.functions";
import { STORE_NAVIGATION_SLUG } from "@/lib/store/store-navigation";
import { StoreNavigationRenderer } from "@/components/store/StoreNavigation";
import { getVisualCollectionsFn } from "@/lib/store/collection-release.functions";
import { visualSourceRequest } from "@/lib/store/visual-sources";
import { useState, useRef, useMemo, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Copy, Trash2, Eye, Plus } from "lucide-react";
import { toast } from "sonner";
import { MerchantArtworkPicker } from "./MerchantArtworkPicker";
import { VisualPageRenderer } from "@/components/store/VisualPageRenderer";
import { getVisualCatalogFn, getVisualArticlesFn } from "@/lib/store/visual-page.functions";
import {
  blockKinds,
  sectionKinds,
  childrenOf,
  duplicateNode,
  removeNode,
  reorderNodes,
  newNode,
  isSection,
  visualDocumentSchema,
  type VisualDocument,
  type VisualNode,
} from "@/lib/store/visual-page";

const input =
  "min-h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm";
const btn =
  "inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:border-emerald-500 disabled:opacity-40 focus-visible:outline";
const readable = (s: string) => s.replaceAll("_", " ");
export function VisualPageEditor({
  document: doc,
  onChange,
  disabled = false,
  slug,
  kind,
  templateId,
  templateRevision,
}: {
  document: VisualDocument;
  onChange: (d: VisualDocument) => void;
  disabled?: boolean;
  slug?: string;
  kind?: string;
  templateId?: string;
  templateRevision?: number;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [sectionKind, setSectionKind] = useState<VisualNode["kind"]>("hero_image");
  const [blockKind, setBlockKind] = useState<VisualNode["kind"]>("text");
  const [device, setDevice] = useState<"mobile" | "desktop">("mobile");
  const [moveParent, setMoveParent] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const selectedNode = doc.nodes.find((n) => n.id === selected);
  const preview = useMemo(() => visualDocumentSchema.safeParse(doc), [doc]);
  const readNavigationPreview = useServerFn(previewStoreNavigationFn);
  const [navigationDraft, setNavigationDraft] = useState(doc);
  useEffect(() => {
    if (slug !== STORE_NAVIGATION_SLUG) return;
    const timer = setTimeout(() => setNavigationDraft(doc), 250);
    return () => clearTimeout(timer);
  }, [doc, slug]);
  const navigationQuery = useQuery({
    queryKey: ["visual-navigation-draft-preview", navigationDraft],
    queryFn: () => readNavigationPreview({ data: { document: navigationDraft } }),
    enabled:
      slug === STORE_NAVIGATION_SLUG && visualDocumentSchema.safeParse(navigationDraft).success,
    retry: false,
    staleTime: 0,
  });
  const navigationPreview =
    doc === navigationDraft && !navigationQuery.isFetching && !navigationQuery.isError
      ? navigationQuery.data?.navigation
      : null;
  const catalog = useServerFn(getVisualCatalogFn);
  const product = visualSourceRequest(doc, "product"),
    article = visualSourceRequest(doc, "article");
  const articleReader = useServerFn(getVisualArticlesFn);
  const collectionReader = useServerFn(getVisualCollectionsFn),
    collection = visualSourceRequest(doc, "collection");
  const collections = useQuery({
    queryKey: ["visual-page-preview-collections", collection.slugs, collection.latest],
    queryFn: () =>
      collectionReader({ data: { slugs: collection.slugs, latest: collection.latest } }),
    enabled: collection.enabled,
    staleTime: 60000,
  });
  const products = useQuery({
    queryKey: ["visual-page-preview-catalog", product.slugs, product.latest],
    queryFn: () => catalog({ data: { slugs: product.slugs, latest: product.latest } }),
    enabled: product.enabled,
    staleTime: 60000,
  });
  const articles = useQuery({
    queryKey: ["visual-page-preview-articles", article.slugs, article.latest],
    queryFn: () => articleReader({ data: { slugs: article.slugs, latest: article.latest } }),
    enabled: article.enabled,
    staleTime: 60000,
  });
  const safeEdit = (fn: () => VisualDocument) => {
    try {
      onChange(fn());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Invalid editor change");
    }
  };
  const update = (patch: Partial<VisualNode>) =>
    onChange({ ...doc, nodes: doc.nodes.map((n) => (n.id === selected ? { ...n, ...patch } : n)) });
  const setting = <K extends keyof VisualNode["settings"]>(
    key: K,
    value: VisualNode["settings"][K],
  ) => {
    if (selectedNode) update({ settings: { ...selectedNode.settings, [key]: value } });
  };
  const reorder = (node: VisualNode, delta: number) => {
    const siblings = childrenOf(doc, node.parentId).map((n) => n.id),
      i = siblings.indexOf(node.id),
      j = i + delta;
    if (j < 0 || j >= siblings.length) return;
    [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
    safeEdit(() => reorderNodes(doc, node.parentId, siblings));
  };
  const drop = (target: VisualNode) => {
    const source = doc.nodes.find((n) => n.id === dragging);
    setDragging(null);
    if (!source || source.id === target.id || source.parentId !== target.parentId) return;
    const ids = childrenOf(doc, target.parentId)
      .map((n) => n.id)
      .filter((id) => id !== source.id);
    ids.splice(ids.indexOf(target.id), 0, source.id);
    safeEdit(() => reorderNodes(doc, target.parentId, ids));
  };
  const add = (kind: VisualNode["kind"], parent: string | null) => {
    if (parent === null && doc.nodes.filter((n) => n.parentId === null).length >= 25) {
      toast.error("Maximum 25 sections.");
      return;
    }
    if (parent) {
      let current = doc.nodes.find((n) => n.id === parent),
        depth = 0;
      while (current?.parentId && depth < 4) {
        current = doc.nodes.find((n) => n.id === current?.parentId);
        depth++;
      }
      if (depth >= 3) {
        toast.error("Maximum nested block depth is three.");
        return;
      }
    }
    if (doc.nodes.length >= 100) {
      toast.error("Maximum 100 sections and blocks.");
      return;
    }
    const node = newNode(kind, parent);
    // Adding a block is an editable intermediate; final validation happens on save.
    onChange({ ...doc, nodes: [...doc.nodes, node] });
    setSelected(node.id);
  };
  const tree = (parent: string | null, depth = 0): React.ReactNode =>
    childrenOf(doc, parent).map((n, i, siblings) => (
      <div key={n.id} className="min-w-0">
        <div
          draggable={!disabled}
          onDragStart={(e) => {
            e.dataTransfer.setData("text/plain", n.id);
            setDragging(n.id);
          }}
          onDragEnd={() => setDragging(null)}
          onDragOver={(e) => {
            if (dragging) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!disabled) drop(n);
          }}
          className={
            "flex min-w-0 flex-wrap items-center gap-1 rounded-lg border p-1 " +
            (selected === n.id ? "border-emerald-500 bg-emerald-500/10" : "border-border")
          }
        >
          <button
            type="button"
            onClick={() => setSelected(n.id)}
            className="min-h-10 min-w-0 flex-1 break-words px-2 text-left text-xs"
            aria-pressed={selected === n.id}
          >
            {n.settings.heading || readable(n.kind)}
            {n.visible === "hidden" ? " (hidden)" : ""}
          </button>
          <button
            type="button"
            className={btn + " px-2"}
            disabled={disabled || i === 0}
            onClick={() => reorder(n, -1)}
            aria-label={"Move " + readable(n.kind) + " up"}
          >
            <ArrowUp size={14} />
          </button>
          <button
            type="button"
            className={btn + " px-2"}
            disabled={disabled || i === siblings.length - 1}
            onClick={() => reorder(n, 1)}
            aria-label={"Move " + readable(n.kind) + " down"}
          >
            <ArrowDown size={14} />
          </button>
          <button
            type="button"
            className={btn + " px-2"}
            disabled={disabled}
            onClick={() => safeEdit(() => duplicateNode(doc, n.id))}
            aria-label={"Duplicate " + readable(n.kind)}
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className={btn + " px-2"}
            disabled={disabled}
            onClick={() => {
              if (confirm("Remove this item and its nested blocks from the draft?")) {
                safeEdit(() => removeNode(doc, n.id));
                if (selected === n.id) setSelected(null);
              }
            }}
            aria-label={"Remove " + readable(n.kind)}
          >
            <Trash2 size={14} />
          </button>
        </div>
        {depth < 3 && (
          <div className="ml-2 mt-1 space-y-1 border-l border-border pl-2">
            {tree(n.id, depth + 1)}
          </div>
        )}
      </div>
    ));
  useEffect(() => {
    setMoveParent(selectedNode?.parentId ?? "");
  }, [selectedNode?.id, selectedNode?.parentId]);
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <fieldset
          disabled={disabled}
          className="min-w-0 space-y-2 rounded-xl border border-border p-3"
        >
          <legend className="px-1 text-sm font-semibold">Page and design</legend>
          <label className="block text-xs">
            Title
            <input
              className={input}
              value={doc.title}
              onChange={(e) => onChange({ ...doc, title: e.target.value })}
            />
          </label>
          <label className="block text-xs">
            Description
            <textarea
              className={input}
              rows={3}
              value={doc.description}
              onChange={(e) => onChange({ ...doc, description: e.target.value })}
            />
          </label>
          <MerchantArtworkPicker
            label="Social artwork"
            value={doc.ogImage || null}
            onChange={(url) => onChange({ ...doc, ogImage: url ?? "" })}
          />
          <div className="grid grid-cols-2 gap-2">
            {(["font", "tone", "spacing", "button"] as const).map((key) => (
              <label key={key} className="block text-xs capitalize">
                {key}
                <select
                  className={input}
                  value={doc.settings[key]}
                  onChange={(e) =>
                    onChange({ ...doc, settings: { ...doc.settings, [key]: e.target.value } })
                  }
                >
                  {{
                    font: ["brand", "sans", "serif"],
                    tone: ["dark", "light"],
                    spacing: ["compact", "normal", "roomy"],
                    button: ["rounded", "pill"],
                  }[key].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset
          disabled={disabled}
          className="min-w-0 space-y-3 rounded-xl border border-border p-3"
        >
          <legend className="px-1 text-sm font-semibold">Sections and blocks</legend>
          <p className="text-xs text-muted-foreground">
            Drag siblings or use the move buttons. Select an item to edit or add nested blocks.
          </p>
          <div className="flex gap-2">
            <select
              aria-label="Section type"
              className={input}
              value={sectionKind}
              onChange={(e) => setSectionKind(e.target.value as VisualNode["kind"])}
            >
              {sectionKinds
                .filter((k) => kind === "template" || k !== "entity_content")
                .map((k) => (
                  <option key={k} value={k}>
                    {readable(k)}
                  </option>
                ))}
            </select>
            <button type="button" className={btn} onClick={() => add(sectionKind, null)}>
              <Plus size={14} /> Section
            </button>
          </div>
          <div className="space-y-1">{tree(null)}</div>
          {selectedNode && (isSection(selectedNode.kind) || selectedNode.kind === "group") && (
            <div className="flex gap-2">
              <select
                aria-label="Block type"
                className={input}
                value={blockKind}
                onChange={(e) => setBlockKind(e.target.value as VisualNode["kind"])}
              >
                {blockKinds.map((k) => (
                  <option key={k} value={k}>
                    {readable(k)}
                  </option>
                ))}
              </select>
              <button type="button" className={btn} onClick={() => add(blockKind, selectedNode.id)}>
                <Plus size={14} /> Block
              </button>
            </div>
          )}
        </fieldset>
        {selectedNode && (
          <fieldset
            disabled={disabled}
            className="min-w-0 space-y-2 rounded-xl border border-border p-3"
          >
            <legend className="px-1 text-sm font-semibold capitalize">
              {readable(selectedNode.kind)} settings
            </legend>
            <label className="block text-xs">
              Heading / attribution
              <input
                className={input}
                value={selectedNode.settings.heading}
                onChange={(e) => setting("heading", e.target.value)}
              />
            </label>
            <label className="block text-xs">
              Text (plain text only)
              <textarea
                className={input}
                rows={4}
                value={selectedNode.settings.text}
                onChange={(e) => setting("text", e.target.value)}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs">
                Visibility
                <select
                  className={input}
                  value={selectedNode.visible}
                  onChange={(e) => update({ visible: e.target.value as VisualNode["visible"] })}
                >
                  {["all", "mobile", "desktop", "hidden"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {(["align", "tone", "spacing"] as const).map((key) => (
                <label className="block text-xs capitalize" key={key}>
                  {key}
                  <select
                    className={input}
                    value={selectedNode.settings[key]}
                    onChange={(e) => setting(key, e.target.value as never)}
                  >
                    {{
                      align: ["left", "center", "right"],
                      tone: ["default", "muted", "accent"],
                      spacing: ["compact", "normal", "roomy"],
                    }[key].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {selectedNode.parentId !== null && (
              <div className="space-y-1">
                <label className="block text-xs">
                  Move block to section/group
                  <select
                    className={input}
                    value={moveParent}
                    onChange={(e) => setMoveParent(e.target.value)}
                  >
                    {doc.nodes
                      .filter(
                        (n) =>
                          n.id !== selectedNode.id && (isSection(n.kind) || n.kind === "group"),
                      )
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.settings.heading || readable(n.kind)}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  type="button"
                  className={btn}
                  onClick={() =>
                    safeEdit(() =>
                      visualDocumentSchema.parse({
                        ...doc,
                        nodes: doc.nodes.map((n) =>
                          n.id === selectedNode.id ? { ...n, parentId: moveParent } : n,
                        ),
                      }),
                    )
                  }
                >
                  Move block
                </button>
              </div>
            )}
            <label className="block text-xs">
              CTA label
              <input
                className={input}
                value={selectedNode.settings.label}
                onChange={(e) => setting("label", e.target.value)}
              />
            </label>
            <label className="block text-xs">
              Public destination
              <input
                className={input}
                placeholder="/product/product-slug"
                value={selectedNode.settings.href}
                onChange={(e) => setting("href", e.target.value)}
              />
            </label>
            <MerchantArtworkPicker
              key={selectedNode.id + "desktop"}
              label="Desktop artwork"
              value={selectedNode.settings.image || null}
              onChange={(url) => setting("image", url ?? "")}
            />
            <MerchantArtworkPicker
              key={selectedNode.id + "mobile"}
              label="Mobile artwork"
              value={selectedNode.settings.mobileImage || null}
              onChange={(url) => setting("mobileImage", url ?? "")}
            />
            <label className="block text-xs">
              Image alternative text
              <input
                className={input}
                value={selectedNode.settings.alt}
                onChange={(e) => setting("alt", e.target.value)}
              />
            </label>
            {["video", "hero_video", "video_with_text"].includes(selectedNode.kind) && (
              <>
                <label className="block text-xs">
                  Public video URL
                  <input
                    className={input}
                    value={selectedNode.settings.video}
                    onChange={(e) => setting("video", e.target.value)}
                  />
                </label>
                <MerchantArtworkPicker
                  key={selectedNode.id + "poster"}
                  label="Video poster"
                  value={selectedNode.settings.poster || null}
                  videoUrl={selectedNode.settings.video || null}
                  onChange={(url) => setting("poster", url ?? "")}
                />
              </>
            )}
            {selectedNode.kind === "navigation" && (
              <label className="block text-xs">
                Navigation placement
                <select
                  className={input}
                  value={selectedNode.settings.navigationPlacement}
                  onChange={(e) =>
                    setting(
                      "navigationPlacement",
                      e.target.value as VisualNode["settings"]["navigationPlacement"],
                    )
                  }
                >
                  {["body", "header", "footer"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            {selectedNode.kind === "countdown" && (
              <label className="block text-xs">
                Ends at (ISO date/time with offset)
                <input
                  className={input}
                  placeholder="2026-12-01T20:00:00+08:00"
                  value={selectedNode.settings.endsAt}
                  onChange={(e) => setting("endsAt", e.target.value)}
                />
              </label>
            )}
            {["featured_product", "product_grid", "related_products"].includes(
              selectedNode.kind,
            ) && (
              <>
                <label className="block text-xs">
                  Product slugs (comma separated; blank = latest public products)
                  <input
                    className={input}
                    value={selectedNode.settings.productSlugs.join(",")}
                    onChange={(e) =>
                      setting(
                        "productSlugs",
                        e.target.value === "" ? [] : e.target.value.split(",").map((s) => s.trim()),
                      )
                    }
                  />
                </label>
                <label className="block text-xs">
                  Maximum products
                  <input
                    className={input}
                    type="number"
                    min={1}
                    max={12}
                    value={selectedNode.settings.maxItems}
                    onChange={(e) => setting("maxItems", Number(e.target.value))}
                  />
                </label>
              </>
            )}
            {(selectedNode.kind === "collection_grid" ||
              selectedNode.kind === "collection_carousel") && (
              <>
                <label className="block text-xs">
                  Released collection slugs (comma separated; blank = release order)
                  <input
                    className={input}
                    value={selectedNode.settings.collectionSlugs.join(",")}
                    onChange={(e) =>
                      setting(
                        "collectionSlugs",
                        e.target.value === "" ? [] : e.target.value.split(",").map((s) => s.trim()),
                      )
                    }
                  />
                </label>
                <label className="block text-xs">
                  Maximum collections
                  <input
                    type="number"
                    className={input}
                    min={1}
                    max={12}
                    value={selectedNode.settings.maxItems}
                    onChange={(e) => setting("maxItems", Number(e.target.value))}
                  />
                </label>
              </>
            )}
            {selectedNode.kind === "articles" && (
              <>
                <label className="block text-xs">
                  Published article slugs (comma separated; blank = latest published articles)
                  <input
                    className={input}
                    value={selectedNode.settings.articleSlugs.join(",")}
                    onChange={(e) =>
                      setting(
                        "articleSlugs",
                        e.target.value === "" ? [] : e.target.value.split(",").map((s) => s.trim()),
                      )
                    }
                  />
                </label>
                <label className="block text-xs">
                  Maximum articles
                  <input
                    type="number"
                    className={input}
                    min={1}
                    max={12}
                    value={selectedNode.settings.maxItems}
                    onChange={(e) => setting("maxItems", Number(e.target.value))}
                  />
                </label>
              </>
            )}
            {selectedNode.kind === "table_row" && (
              <label className="block text-xs">
                Table cells (one per line)
                <textarea
                  className={input}
                  value={selectedNode.settings.cells.join("\n")}
                  onChange={(e) => setting("cells", e.target.value.split("\n"))}
                />
              </label>
            )}
          </fieldset>
        )}
      </div>
      <div className="min-w-0 space-y-3">
        {kind === "template" && templateId && templateRevision && (
          <VisualTemplatePreviewControls
            templateId={templateId}
            revision={templateRevision}
            document={doc}
            disabled={disabled}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <Eye size={16} /> Draft preview
          </h2>
          <div className="flex gap-1">
            {(["mobile", "desktop"] as const).map((v) => (
              <button
                type="button"
                key={v}
                onClick={() => setDevice(v)}
                aria-pressed={device === v}
                className={btn + (device === v ? " border-emerald-500" : "")}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Private preview. Purchase and navigation links are disabled.{" "}
          {kind === "template"
            ? "Keep one entity content section visible on all screens to preserve the page’s existing controls."
            : ""}
        </p>
        {!preview.success ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/50 p-3 text-sm text-rose-300"
          >
            {preview.error.issues[0]?.message ?? "Invalid settings"}
          </p>
        ) : (
          <div
            className="mx-auto min-w-0 overflow-hidden rounded-xl border border-border"
            style={{ maxWidth: device === "mobile" ? 375 : 1024 }}
          >
            {slug === STORE_NAVIGATION_SLUG ? (
              navigationPreview ? (
                <>
                  <StoreNavigationRenderer
                    navigation={navigationPreview}
                    placement="header"
                    preview
                    viewport={device}
                  />
                  <div className="p-6 text-center text-sm text-muted-foreground">
                    Store content remains unchanged
                  </div>
                  <StoreNavigationRenderer
                    navigation={navigationPreview}
                    placement="footer"
                    preview
                    viewport={device}
                  />
                </>
              ) : (
                <p role="alert" className="p-3 text-sm">
                  {navigationQuery.isError
                    ? "Navigation preview unavailable. Check access and destination availability."
                    : "Checking draft links against current public destinations…"}
                </p>
              )
            ) : (
              <VisualPageRenderer
                showTitle={kind !== "template"}
                document={preview.data}
                products={products.data ?? []}
                articles={articles.data ?? []}
                collections={collections.data ?? []}
                preview
                viewport={device}
              />
            )}
          </div>
        )}
        {(products.isError || articles.isError || collections.isError) && (
          <p role="alert" className="text-xs text-rose-300">
            Public catalog preview could not be loaded.
          </p>
        )}
      </div>
    </div>
  );
}
