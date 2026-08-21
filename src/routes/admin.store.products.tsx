import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  listProducts,
  upsertProduct,
  deleteProduct,
  upsertVariant,
  deleteVariant,
  addProductImage,
  removeProductImage,
  updateProductImage,
  getProductImageUploadUrl,
  getStoreAssetUploadUrl,
  publishProductContent,
  auditProductSeo,
  upsertProductDraftContent,
  getProductDraftContent,
  listPendingDraftProductIds,
  validateProductImage,
  ensureProductPoster,
  pingSocialScrapers,
} from "@/lib/admin.functions";
import {
  importProductFromUrl,
  importProductsFromApify,
  rehostImageToStore,
  polishProductCopy,
  generateProductContent,
} from "@/lib/product-import.functions";
import { brandImageForStore } from "@/lib/brand-image.functions";
import { listCollections } from "@/lib/store-admin.functions";
import { Plus, Trash2, ChevronDown, ChevronRight, Star, ArrowLeft, ArrowRight, Download, Image as ImageIcon, Loader2, History as HistoryIcon, RotateCcw, Sparkles } from "lucide-react";
import { generateProductArticleDraft } from "@/lib/product-article.functions";
import { upsertArticle } from "@/lib/admin-articles.functions";
import { StoreImageDrop } from "@/components/admin/StoreImageDrop";
import { StoreVideoDrop } from "@/components/admin/StoreVideoDrop";
import { ProductVideo } from "@/components/store/ProductVideo";
import { validateJsonLd } from "@/lib/seo-jsonld-validate";
import {
  saveProductAiDraft,
  listProductAiDrafts,
  deleteProductAiDraft,
  logProductDraftEvent,
} from "@/lib/product-drafts.functions";
import { getProductFeedDiff } from "@/lib/product-feed-diff.functions";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/admin/store/products")({ component: ProductsPage });

const inputCls =
  "w-full rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-500/50";

/**
 * "Generate SEO Article" — drafts a 1,000-word product marketing article via the
 * Lovable AI gateway and saves it to `articles` as a draft for review. Reuses the
 * existing article infra; the store "markets itself" on demand. Fails loud with a
 * clear toast (e.g. missing LOVABLE_API_KEY / out of AI credits).
 */
function GenerateArticleButton({ productId }: { productId: string }) {
  const generate = useServerFn(generateProductArticleDraft);
  const save = useServerFn(upsertArticle);
  const run = useMutation({
    mutationFn: async () => {
      const draft: any = await generate({ data: { productId } });
      const row: any = await save({ data: draft });
      return (row?.slug ?? draft.slug) as string;
    },
    onSuccess: (slug) =>
      toast.success("SEO article drafted", {
        description: `Saved as draft “${slug}”. Review it in Store → Articles before publishing.`,
      }),
    onError: (err: any) => toast.error(err?.message ?? "Article generation failed"),
  });
  return (
    <span
      onClick={(e) => {
        e.stopPropagation();
        if (!run.isPending) run.mutate();
      }}
      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1.5 text-xs text-amber-100 ring-1 ring-amber-400/30 hover:bg-amber-500/25 aria-disabled:opacity-60"
      aria-disabled={run.isPending}
      title="Draft a 1,000-word SEO marketing article for this product"
    >
      {run.isPending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Sparkles className="h-3.5 w-3.5" />
      )}
      SEO Article
    </span>
  );
}

function ProductsPage() {
  const list = useServerFn(listProducts);
  const upsert = useServerFn(upsertProduct);
  const del = useServerFn(deleteProduct);
  const publishContent = useServerFn(publishProductContent);
  const listDrafts = useServerFn(listPendingDraftProductIds);
  const auditFn = useServerFn(auditProductSeo);
  const getDraft = useServerFn(getProductDraftContent);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({ queryKey: ["admin-products"], queryFn: () => list() });
  const { data: draftIds } = useQuery({
    queryKey: ["admin-product-draft-ids"],
    queryFn: () => listDrafts(),
  });
  const draftSet = new Set(draftIds ?? []);
  const [editing, setEditing] = useState<any | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [auditFor, setAuditFor] = useState<{ id: string; title: string } | null>(null);
  const [diffFor, setDiffFor] = useState<{ id: string; title: string } | null>(null);
  const [filter, setFilter] = useState<"all" | "pending">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);

  const save = useMutation({
    mutationFn: (v: any) => upsert({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["admin-product-draft-ids"] });
      qc.invalidateQueries({ queryKey: ["staging-state"] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["staging-state"] });
    },
  });

  const rawProducts = (data ?? []) as any[];
  const filtered =
    filter === "pending" ? rawProducts.filter((p) => draftSet.has(p.id)) : rawProducts;

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function exportAudit(format: "csv" | "json") {
    if (selected.size === 0) {
      toast.error("Select at least one product first.");
      return;
    }
    setExporting(true);
    try {
      const rows: Array<{
        product_id: string;
        title: string;
        slug: string;
        ok: boolean;
        errors: number;
        warnings: number;
        issues: Array<{ field: string; severity: string; message: string }>;
      }> = [];
      for (const id of selected) {
        const p = rawProducts.find((x) => x.id === id);
        try {
          const r: any = await auditFn({ data: { id } });
          rows.push({
            product_id: id,
            title: p?.title ?? "",
            slug: p?.slug ?? "",
            ok: r.ok,
            errors: r.counts.errors,
            warnings: r.counts.warnings,
            issues: r.issues,
          });
        } catch (e: any) {
          rows.push({
            product_id: id,
            title: p?.title ?? "",
            slug: p?.slug ?? "",
            ok: false,
            errors: 1,
            warnings: 0,
            issues: [{ field: "audit", severity: "error", message: e?.message ?? "Audit failed" }],
          });
        }
      }
      let blob: Blob;
      let filename: string;
      if (format === "json") {
        blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
        filename = `ilwir-seo-audit-${new Date().toISOString().slice(0, 10)}.json`;
      } else {
        const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const header = [
          "product_id",
          "title",
          "slug",
          "ok",
          "errors",
          "warnings",
          "field",
          "severity",
          "message",
        ].join(",");
        const lines = [header];
        for (const r of rows) {
          if (r.issues.length === 0)
            lines.push(
              [r.product_id, r.title, r.slug, r.ok, r.errors, r.warnings, "", "", ""]
                .map(esc)
                .join(","),
            );
          else
            for (const iss of r.issues)
              lines.push(
                [
                  r.product_id,
                  r.title,
                  r.slug,
                  r.ok,
                  r.errors,
                  r.warnings,
                  iss.field,
                  iss.severity,
                  iss.message,
                ]
                  .map(esc)
                  .join(","),
              );
        }
        blob = new Blob([lines.join("\n")], { type: "text/csv" });
        filename = `ilwir-seo-audit-${new Date().toISOString().slice(0, 10)}.csv`;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(
        `Exported ${rows.length} product${rows.length === 1 ? "" : "s"} (${format.toUpperCase()})`,
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-emerald-50">Products</h1>
          <p className="text-xs text-emerald-200/50">Drafts stay private until you deploy live.</p>
        </div>
        <button
          onClick={() =>
            setEditing({
              title: "",
              slug: "",
              description: "",
              price_cents: 0,
              currency: "MYR",
              is_active: false,
            })
          }
          className="flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-2 text-sm text-emerald-50 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
        >
          <Plus className="h-4 w-4" /> New product
        </button>
      </div>

      <ImportSourcesPanel
        onCreated={() => qc.invalidateQueries({ queryKey: ["admin-products"] })}
      />

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {(["all", "pending"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1.5 text-xs ring-1 ${filter === f ? "bg-emerald-500/25 text-emerald-50 ring-emerald-400/50" : "bg-black/40 text-emerald-200/70 ring-emerald-900/50 hover:bg-emerald-500/10"}`}
          >
            {f === "all" ? `All (${rawProducts.length})` : `Pending drafts (${draftSet.size})`}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 text-[11px] text-emerald-200/60">
          {selected.size > 0 && <span>{selected.size} selected</span>}
          <button
            onClick={() => exportAudit("csv")}
            disabled={exporting || selected.size === 0}
            className="rounded-full bg-sky-500/15 px-3 py-1.5 text-xs text-sky-100 ring-1 ring-sky-400/30 hover:bg-sky-500/25 disabled:opacity-40"
          >
            {exporting ? "Exporting…" : "Export audit · CSV"}
          </button>
          <button
            onClick={() => exportAudit("json")}
            disabled={exporting || selected.size === 0}
            className="rounded-full bg-sky-500/15 px-3 py-1.5 text-xs text-sky-100 ring-1 ring-sky-400/30 hover:bg-sky-500/25 disabled:opacity-40"
          >
            Export · JSON
          </button>
        </div>
      </div>

      <ReadyChecklist products={rawProducts} pendingCount={draftSet.size} />

      <div className="mt-4 space-y-3">
        {isLoading && <p className="text-emerald-200/70">Loading your products…</p>}
        {filter === "pending" && filtered.length === 0 && !isLoading && (
          <p className="rounded-2xl border border-emerald-900/40 bg-black/30 p-4 text-sm text-emerald-200/70">
            You're all caught up — every product's SEO draft is already live. Nothing to review
            here.
          </p>
        )}

        {filtered.map((p: any) => (
          <div key={p.id} className="rounded-2xl border border-emerald-900/40 bg-black/40">
            <div className="flex w-full items-start gap-2 p-4">
              <input
                type="checkbox"
                checked={selected.has(p.id)}
                onChange={() => toggleSelected(p.id)}
                onClick={(e) => e.stopPropagation()}
                className="mt-1.5 accent-sky-500"
                title="Select for audit export"
              />
              <button
                onClick={() => setExpanded(expanded === p.id ? null : p.id)}
                className="flex flex-1 items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3">
                  {expanded === p.id ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                  <div>
                    <p className="font-display text-base text-emerald-50">{p.title}</p>
                    <p className="text-xs text-emerald-200/50">
                      {p.currency} {(p.price_cents / 100).toFixed(2)} ·{" "}
                      {p.product_variants?.length ?? 0} variants ·{" "}
                      <span
                        className={
                          p.status === "published"
                            ? "text-emerald-300"
                            : p.status === "draft"
                              ? "text-amber-300"
                              : "text-emerald-200/40"
                        }
                      >
                        {p.status ?? (p.is_active ? "active" : "inactive")}
                      </span>
                    </p>
                    {(() => {
                      const missingImage = (p.product_images?.length ?? 0) === 0;
                      const hasDraft = draftSet.has(p.id);
                      if (!missingImage && !hasDraft) return null;
                      return (
                        <p className="mt-0.5 text-[10px] text-amber-300/90">
                          {missingImage && "⚠ No image (share preview will use site logo). "}
                          {hasDraft && "• Draft FAQ/pillars pending publish."}
                        </p>
                      );
                    })()}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setAuditFor({ id: p.id, title: p.title });
                    }}
                    className="cursor-pointer rounded-full bg-sky-500/15 px-3 py-1.5 text-xs text-sky-100 ring-1 ring-sky-400/30 hover:bg-sky-500/25"
                    title="Audit SEO fields, FAQ, pillars, images"
                  >
                    Audit SEO
                  </span>
                  {draftSet.has(p.id) && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setDiffFor({ id: p.id, title: p.title });
                      }}
                      className="cursor-pointer rounded-full bg-amber-500/15 px-3 py-1.5 text-xs text-amber-100 ring-1 ring-amber-400/30 hover:bg-amber-500/25"
                      title="Review draft vs live before publishing"
                    >
                      Review & publish
                    </span>
                  )}
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditing(p);
                    }}
                    className="cursor-pointer rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25"
                  >
                    Edit
                  </span>
                  <GenerateArticleButton productId={p.id} />
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Delete ${p.title}?`)) remove.mutate(p.id);
                    }}
                    className="cursor-pointer rounded-full bg-rose-500/15 p-1.5 text-rose-200 ring-1 ring-rose-400/30 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-4 w-4" />
                  </span>
                </div>
              </button>
            </div>
            {expanded === p.id && <ProductDetails product={p} />}
          </div>
        ))}
      </div>

      {auditFor && (
        <AuditModal
          productId={auditFor.id}
          productTitle={auditFor.title}
          onClose={() => setAuditFor(null)}
        />
      )}
      {diffFor && (
        <PublishDiffModal
          productId={diffFor.id}
          productTitle={diffFor.title}
          getDraft={getDraft}
          liveProduct={rawProducts.find((p) => p.id === diffFor.id)}
          onClose={() => setDiffFor(null)}
          onPublish={async () => {
            try {
              await publishContent({ data: { id: diffFor.id } });
              toast.success("Draft content published — live on storefront.");
              qc.invalidateQueries({ queryKey: ["admin-products"] });
              qc.invalidateQueries({ queryKey: ["admin-product-draft-ids"] });
              setDiffFor(null);
            } catch (err: any) {
              toast.error(err?.message ?? "Publish failed");
            }
          }}
        />
      )}

      {editing && (
        <ProductDialog
          editing={editing}
          onCancel={() => setEditing(null)}
          onSave={async (v) => {
            const out = await save.mutateAsync(v);
            setEditing(null);
            return out;
          }}
          saving={save.isPending}
          error={(save.error as any)?.message}
        />
      )}
    </div>
  );
}

function ProductDialog({
  editing,
  onCancel,
  onSave,
  saving,
  error,
}: {
  editing: any;
  onCancel: () => void;
  onSave: (v: any) => Promise<any>;
  saving: boolean;
  error?: string;
}) {
  const listColls = useServerFn(listCollections);
  const importFn = useServerFn(importProductFromUrl);
  const rehostFn = useServerFn(rehostImageToStore);
  const brandFn = useServerFn(brandImageForStore);
  const polishFn = useServerFn(polishProductCopy);
  const genFn = useServerFn(generateProductContent);
  const addImg = useServerFn(addProductImage);
  const getUpload = useServerFn(getProductImageUploadUrl);
  const upsertDraft = useServerFn(upsertProductDraftContent);
  const validateImg = useServerFn(validateProductImage);
  const saveHistory = useServerFn(saveProductAiDraft);
  const listHistory = useServerFn(listProductAiDrafts);
  const deleteHistory = useServerFn(deleteProductAiDraft);
  const logDraftEvent = useServerFn(logProductDraftEvent);
  const feedDiffFn = useServerFn(getProductFeedDiff);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [jsonLdWarnings, setJsonLdWarnings] = useState<string[]>([]);
  const [jsonLdErrors, setJsonLdErrors] = useState<string[]>([]);
  const [warningsAcked, setWarningsAcked] = useState(false);
  const [feedDiffReport, setFeedDiffReport] = useState<{
    channels: Record<
      string,
      { title?: string; price?: string; availability?: string; warnings: string[] }
    >;
    storefront?: { title?: string; price?: string; stock?: number } | null;
    totalWarnings: number;
  } | null>(null);
  const [runningValidations, setRunningValidations] = useState(false);
  const [restoreConfirm, setRestoreConfirm] = useState<any | null>(null);
  const [preRestoreV, setPreRestoreV] = useState<any | null>(null);
  const [compareIds, setCompareIds] = useState<[string | null, string | null]>([null, null]);
  const qcInner = useQueryClient();
  const { data: historyRows, refetch: refetchHistory } = useQuery({
    queryKey: ["product-ai-drafts", editing.id ?? "new"],
    queryFn: () =>
      editing.id ? listHistory({ data: { product_id: editing.id } }) : Promise.resolve([]),
    enabled: !!editing.id && historyOpen,
  });
  const { data: collections } = useQuery({
    queryKey: ["admin-collections-options"],
    queryFn: () => listColls(),
  });

  // Load the private draft (admin-only via RLS) so the editor opens with
  // pending changes pre-filled and never leaks drafts to non-admins.
  const getDraft = useServerFn(getProductDraftContent);
  const { data: draftRow } = useQuery({
    queryKey: ["product-draft", editing.id ?? "new"],
    queryFn: () =>
      editing.id ? getDraft({ data: { product_id: editing.id } }) : Promise.resolve(null),
    enabled: !!editing.id,
  });
  const meta = editing.metadata ?? {};
  const draftPillars =
    draftRow?.pillars && typeof draftRow.pillars === "object" ? draftRow.pillars : null;
  const draftFaq: any = Array.isArray(draftRow?.faq) ? draftRow.faq : null;
  const initialPillars = draftPillars ??
    (editing.pillars as any) ?? {
      iman: "",
      leadership: "",
      workrate: "",
      ikhlas: "",
      respect: "",
    };
  const initialFaq: Array<{ q: string; a: string }> =
    draftFaq ?? (Array.isArray(editing.faq) ? editing.faq : []);
  const initialKeywords: string[] = Array.isArray(meta.seo_keywords) ? meta.seo_keywords : [];
  const hasPendingDraft = !!draftRow;

  const [v, setV] = useState({
    id: editing.id,
    title: editing.title || "",
    slug: editing.slug || "",
    description: editing.description || "",
    price_cents: editing.price_cents ?? 0,
    currency: editing.currency || "MYR",
    is_active: editing.is_active ?? true,
    product_kind: (editing.product_kind as string) || "physical",
    pu_multiplier: meta.power_up?.multiplier != null ? String(meta.power_up.multiplier) : "2",
    pu_duration_hours:
      meta.power_up?.duration_hours != null ? String(meta.power_up.duration_hours) : "24",
    collection_id: editing.collection_id ?? "",
    product_type: meta.product_type || meta.category || "",
    google_product_category: meta.google_product_category || "",
    gender: meta.gender || "",
    age_group: meta.age_group || "",
    material: meta.material || "",
    size_system: meta.size_system || "",
    size_type: meta.size_type || "",
    gtin: meta.gtin || "",
    mpn: meta.mpn || "",
    identifier_exists:
      typeof meta.identifier_exists === "boolean" ? String(meta.identifier_exists) : "unknown",
    source_url: meta.source_url || "",
    source_brand: meta.source_brand || "",
    benefits_text: Array.isArray(meta.benefits) ? meta.benefits.join(", ") : "",
    limited: !!meta.limited,
    seo_title: meta.seo_title || "",
    seo_description: meta.seo_description || "",
    seo_keywords_text: initialKeywords.join(", "),
    faq: initialFaq,
    pillars: {
      iman: initialPillars.iman ?? "",
      leadership: initialPillars.leadership ?? "",
      workrate: initialPillars.workrate ?? "",
      ikhlas: initialPillars.ikhlas ?? "",
      respect: initialPillars.respect ?? "",
    },
    spin_frames_text: Array.isArray(editing.spin_frames)
      ? (editing.spin_frames as string[]).join("\n")
      : "",
    video_url: (editing.video_url as string | null) ?? null,
    video_poster_url: (editing.video_poster_url as string | null) ?? null,
    showSpinAdvanced: false,
  });

  // Sync draft into the editor once it arrives (RLS-guarded, admin only).
  useEffect(() => {
    if (!draftRow) return;
    setV((prev: any) => ({
      ...prev,
      faq: Array.isArray((draftRow as any).faq)
        ? ((draftRow as any).faq as any[])
            .filter((r) => r && typeof r.q === "string" && typeof r.a === "string")
            .map((r) => ({ q: String(r.q), a: String(r.a) }))
        : prev.faq,
      pillars:
        (draftRow as any).pillars && typeof (draftRow as any).pillars === "object"
          ? { ...prev.pillars, ...((draftRow as any).pillars as any) }
          : prev.pillars,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftRow?.updated_at]);

  // Imported (not-yet-rehosted) remote image URLs. On save we rehost into
  // store-assets and attach as gallery images so they persist even if the
  // source site removes them.
  const [importedImages, setImportedImages] = useState<string[]>([]);
  const [importUrl, setImportUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importAttempts, setImportAttempts] = useState<SingleImportPreview["attempts"]>([]);
  const [importRecovery, setImportRecovery] = useState<string[]>([]);

  async function getPendingImageSignedUrl(
    ext: string,
    opts?: { contentType?: string; size?: number },
  ) {
    return await getUpload({ data: { ext, ...(opts ?? {}) } as any });
  }

  async function runGenerate() {
    if (!v.title) {
      toast.error("Add a title first — AI grounds on real product content.");
      return;
    }
    setGenerating(true);
    try {
      const benefits = v.benefits_text
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean);
      const out: any = await genFn({
        data: { title: v.title, description: v.description, benefits },
      });
      setV((prev) => ({
        ...prev,
        seo_title: out.seo_title || prev.seo_title,
        seo_description: out.seo_description || prev.seo_description,
        seo_keywords_text: Array.isArray(out.keywords)
          ? out.keywords.join(", ")
          : prev.seo_keywords_text,
        faq: Array.isArray(out.faq) ? out.faq : prev.faq,
        pillars: {
          iman: out.pillars?.iman || prev.pillars.iman,
          leadership: out.pillars?.leadership || prev.pillars.leadership,
          workrate: out.pillars?.workrate || prev.pillars.workrate,
          ikhlas: out.pillars?.ikhlas || prev.pillars.ikhlas,
          respect: out.pillars?.respect || prev.pillars.respect,
        },
      }));
      toast.success("AI drafted — review, edit, then save");
    } catch (e: any) {
      toast.error(e?.message || "AI generation failed");
    } finally {
      setGenerating(false);
    }
  }

  function slugify(s: string) {
    return s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
  }

  async function runImport() {
    if (!importUrl) return;
    setImporting(true);
    setImportMsg(null);
    setImportAttempts([]);
    setImportRecovery([]);
    try {
      const r: any = await importFn({ data: { url: importUrl } });
      setImportAttempts(Array.isArray(r.attempts) ? r.attempts : []);
      setImportRecovery(Array.isArray(r.recovery) ? r.recovery : []);
      setV((prev) => ({
        ...prev,
        title: prev.title || r.title || "",
        slug: prev.slug || (r.title ? slugify(r.title) : ""),
        description: prev.description || r.description || "",
        price_cents: prev.price_cents || (r.price_cents ?? 0),
        currency: r.currency || prev.currency,
        product_type: prev.product_type || r.product_type || "",
        gtin: prev.gtin || r.gtin || "",
        mpn: prev.mpn || r.mpn || "",
        source_url: r.source_url || prev.source_url,
        source_brand: r.brand || prev.source_brand,
      }));
      if (Array.isArray(r.images) && r.images.length) {
        setImportedImages((prev) => Array.from(new Set([...prev, ...r.images])));
      }
      if (r.degraded) {
        setImportMsg(r.message || "Partial product data recovered. Review every field.");
        toast.warning(
          r.title || r.description || r.images?.length
            ? "Partial product data recovered"
            : "Source checked — use a recovery path below",
        );
      } else {
        toast.success("Imported — review and save as draft");
      }
    } catch (e: any) {
      setImportMsg(e?.message || "Import failed");
      toast.error(e?.message || "Import failed");
    } finally {
      setImporting(false);
    }
  }

  async function runPolish() {
    setPolishing(true);
    try {
      const out: any = await polishFn({
        data: { title: v.title, description: v.description, brand: v.source_brand },
      });
      setV((prev) => ({
        ...prev,
        title: out.title || prev.title,
        description: out.description || prev.description,
        seo_title: out.seo_title || prev.seo_title,
        seo_description: out.seo_description || prev.seo_description,
        benefits_text:
          Array.isArray(out.benefits) && out.benefits.length
            ? out.benefits.join(", ")
            : prev.benefits_text,
      }));
      toast.success("Polished — review before saving");
    } catch (e: any) {
      toast.error(e?.message || "AI polish failed");
    } finally {
      setPolishing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4">
      <div className="max-h-[95dvh] w-full max-w-2xl overflow-y-auto overflow-x-hidden rounded-3xl border border-emerald-900/50 bg-[#02080a] p-4 sm:p-6 [&_input]:min-w-0 [&_textarea]:min-w-0 [&_select]:min-w-0">
        <h2 className="font-display text-xl font-bold text-emerald-50">
          {v.id ? "Edit product" : "New product"}
        </h2>

        {/* Import from URL */}
        <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-amber-200/80">
            <Download className="h-3.5 w-3.5" /> Import from URL
            <span className="ml-auto text-[10px] normal-case tracking-normal text-amber-200/50">
              Agentic · draft only
            </span>
          </div>
          {/* AI drafting flow — step indicator */}
          {(() => {
            const step1 = !!v.title;
            const step2 = !!v.description && v.description.length > 40;
            const step3 = v.faq.length > 0 && v.faq.every((r) => r.q.trim() && r.a.trim());
            const Dot = ({ done, label, n }: { done: boolean; label: string; n: number }) => (
              <span
                className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 ring-1 ${
                  done
                    ? "bg-emerald-500/15 text-emerald-100 ring-emerald-400/40"
                    : "bg-black/30 text-emerald-200/60 ring-emerald-800/60"
                }`}
              >
                <span
                  className={`grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold ${done ? "bg-emerald-400/30" : "bg-emerald-900/60"}`}
                >
                  {done ? "✓" : n}
                </span>
                {label}
              </span>
            );
            return (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-widest">
                <Dot n={1} done={step1} label="Draft" />
                <span className="text-emerald-600">→</span>
                <Dot n={2} done={step2} label="Polish" />
                <span className="text-emerald-600">→</span>
                <Dot n={3} done={step3} label="FAQ + Save" />
              </div>
            );
          })()}
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="https://brand.com/products/…"
              className={`${inputCls} flex-1 min-w-[200px]`}
            />
            <button
              type="button"
              onClick={runImport}
              disabled={importing || !importUrl}
              className="rounded-full bg-amber-500/20 px-4 py-2 text-xs text-amber-100 ring-1 ring-amber-400/40 hover:bg-amber-500/30 disabled:opacity-50"
            >
              {importing ? "Importing…" : "Import"}
            </button>
            <button
              type="button"
              onClick={runPolish}
              disabled={polishing || (!v.title && !v.description)}
              className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-4 py-2 text-xs text-emerald-100 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-50"
              title="Rewrite title + description with AI"
            >
              <DiamondIcon className="h-3.5 w-3.5" />
              {polishing ? "Polishing…" : "Improve with AI"}
            </button>
            <button
              type="button"
              onClick={runGenerate}
              disabled={generating || !v.title}
              className="flex items-center gap-1 rounded-full bg-amber-500/25 px-4 py-2 text-xs text-amber-100 ring-1 ring-amber-400/50 hover:bg-amber-500/35 disabled:opacity-50"
              title="Draft SEO, FAQ, and ILWIR pillar copy grounded on this product"
            >
              <DiamondIcon className="h-3.5 w-3.5" />
              {generating ? "Generating…" : "Generate with AI"}
            </button>
          </div>
          {importMsg && <p className="mt-2 text-[11px] text-amber-200/80">{importMsg}</p>}
          {importAttempts.length > 0 && (
            <div className="mt-2 grid gap-1 rounded-xl border border-amber-500/20 bg-black/25 p-2.5">
              {importAttempts.map((attempt, index) => (
                <p key={`${attempt.stage}-${index}`} className="text-[10px] text-amber-50/70">
                  <span
                    className={
                      attempt.status === "success"
                        ? "text-emerald-300"
                        : attempt.status === "skipped"
                          ? "text-amber-300"
                          : "text-rose-300"
                    }
                  >
                    {attempt.status === "success" ? "Ready" : attempt.status}
                  </span>{" "}
                  · {attempt.detail}
                </p>
              ))}
            </div>
          )}
          {importRecovery.length > 0 && (
            <ol className="mt-2 grid gap-1 rounded-xl border border-amber-500/20 bg-amber-500/5 p-2.5 text-[10px] text-amber-50/75">
              {importRecovery.map((step, index) => (
                <li key={step}>
                  <span className="mr-2 font-semibold text-amber-300">{index + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
          )}
          {importedImages.length > 0 && (
            <div className="mt-3">
              <p className="text-[10px] uppercase tracking-widest text-amber-200/60">
                {importedImages.length} imported image{importedImages.length === 1 ? "" : "s"} —
                rehosted to store on save
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {importedImages.map((u, i) => (
                  <div
                    key={u}
                    className="group relative h-14 w-14 overflow-hidden rounded ring-1 ring-amber-400/30"
                  >
                    <img src={u} alt="" className="h-full w-full object-cover" loading="lazy" />
                    <button
                      type="button"
                      onClick={() => setImportedImages((p) => p.filter((_, idx) => idx !== i))}
                      className="absolute right-0 top-0 hidden rounded-bl bg-rose-500/80 p-0.5 text-white group-hover:block"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                    <ImageIcon className="absolute bottom-0.5 left-0.5 h-3 w-3 text-white/70" />
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-emerald-200/70">
              Product media
            </p>
            <StoreImageDrop
              multiple
              label="Upload real product photos - they stay attached to this draft"
              getSignedUrl={getPendingImageSignedUrl}
              onUploaded={({ publicUrl }) =>
                setImportedImages((current) => Array.from(new Set([...current, publicUrl])))
              }
            />
            <p className="mt-2 text-[10px] leading-relaxed text-emerald-100/55">
              Use this when a marketplace blocks automated image access. The source link stays in
              the audit trail; only photos you upload or verify are used.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              Title
            </span>
            <input
              value={v.title}
              onChange={(e) => setV({ ...v, title: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              Slug
            </span>
            <input
              value={v.slug}
              onChange={(e) => setV({ ...v, slug: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              Price (cents)
            </span>
            <input
              type="number"
              value={v.price_cents}
              onChange={(e) => setV({ ...v, price_cents: Number(e.target.value) || 0 })}
              className={inputCls}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              Description
            </span>
            <textarea
              rows={4}
              value={v.description}
              onChange={(e) => setV({ ...v, description: e.target.value })}
              className={inputCls}
            />
          </label>

          <fieldset className="grid gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-[11px] uppercase tracking-widest text-amber-200/80">
              Channel catalog truth
            </legend>
            <p className="text-[11px] leading-relaxed text-amber-100/70 sm:col-span-2">
              Used by Google, Meta, and TikTok feeds. Enter only verified manufacturer identifiers;
              an internal SKU is not an MPN.
            </p>
            <label className="block">
              <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                ILWIR product type
              </span>
              <input
                value={v.product_type}
                onChange={(e) => setV({ ...v, product_type: e.target.value })}
                className={inputCls}
                placeholder="Apparel > Training > Hoodies"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                Google product category
              </span>
              <input
                value={v.google_product_category}
                onChange={(e) => setV({ ...v, google_product_category: e.target.value })}
                className={inputCls}
                placeholder="Full Google taxonomy path or numeric ID"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                Gender
              </span>
              <select
                value={v.gender}
                onChange={(e) => setV({ ...v, gender: e.target.value })}
                className={inputCls}
              >
                <option value="">Not set</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="unisex">Unisex</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                Age group
              </span>
              <select
                value={v.age_group}
                onChange={(e) => setV({ ...v, age_group: e.target.value })}
                className={inputCls}
              >
                <option value="">Not set</option>
                <option value="adult">Adult</option>
                <option value="kids">Kids</option>
                <option value="toddler">Toddler</option>
                <option value="infant">Infant</option>
                <option value="newborn">Newborn</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                Material
              </span>
              <input
                value={v.material}
                onChange={(e) => setV({ ...v, material: e.target.value })}
                className={inputCls}
                placeholder="e.g. Cotton blend"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                Size system / type
              </span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={v.size_system}
                  onChange={(e) => setV({ ...v, size_system: e.target.value })}
                  className={inputCls}
                  placeholder="US"
                />
                <input
                  value={v.size_type}
                  onChange={(e) => setV({ ...v, size_type: e.target.value })}
                  className={inputCls}
                  placeholder="regular"
                />
              </div>
            </label>
            {(editing.product_variants?.length ?? 0) === 0 && (
              <>
                <label className="block">
                  <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                    GTIN
                  </span>
                  <input
                    value={v.gtin}
                    onChange={(e) => setV({ ...v, gtin: e.target.value.replace(/\D/g, "") })}
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="8-14 digits, if assigned"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                    Manufacturer MPN
                  </span>
                  <input
                    value={v.mpn}
                    onChange={(e) => setV({ ...v, mpn: e.target.value })}
                    className={inputCls}
                    placeholder="Never use the internal SKU"
                  />
                </label>
              </>
            )}
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                Identifier status
              </span>
              <select
                value={v.identifier_exists}
                onChange={(e) => setV({ ...v, identifier_exists: e.target.value })}
                className={inputCls}
              >
                <option value="unknown">Not reviewed</option>
                <option value="true">Manufacturer identifiers exist</option>
                <option value="false">Confirmed: no GTIN or MPN assigned</option>
              </select>
            </label>
            {(editing.product_variants?.length ?? 0) > 0 && (
              <p className="text-[11px] text-emerald-200/60 sm:col-span-2">
                This product has variants. Add each variant's real GTIN/MPN in Variants & Inventory
                below; identifiers must be unique to that variant.
              </p>
            )}
          </fieldset>

          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              Collection
            </span>
            <select
              value={v.collection_id || ""}
              onChange={(e) => setV({ ...v, collection_id: e.target.value })}
              className={inputCls}
            >
              <option value="">— none —</option>
              {(collections ?? []).map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              Benefits (comma-separated — e.g. Lightweight, Breathable, Quick Dry)
            </span>
            <input
              value={v.benefits_text}
              onChange={(e) => setV({ ...v, benefits_text: e.target.value })}
              className={inputCls}
              placeholder="Lightweight, Breathable, Quick Dry, Elite Comfort, Anti Sweat"
            />
          </label>

          {/* ── Power-Up (digital XP boost) ─────────────────────────────── */}
          <div className="sm:col-span-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.04] p-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[11px] uppercase tracking-widest text-amber-300/80">
                Product kind
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["physical", "power_up"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setV({ ...v, product_kind: k })}
                  className={`rounded-lg border px-3 py-2 text-sm transition ${
                    v.product_kind === k
                      ? "border-amber-400/70 bg-amber-500/15 text-amber-100"
                      : "border-emerald-900/40 bg-black/30 text-emerald-100/60 hover:text-emerald-100"
                  }`}
                >
                  {k === "physical" ? "Physical — ships" : "⚡ XP Power-Up — digital"}
                </button>
              ))}
            </div>
            {v.product_kind === "power_up" && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-[11px] uppercase tracking-widest text-amber-300/70">
                      XP multiplier (1–10)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      step="0.5"
                      value={v.pu_multiplier}
                      onChange={(e) => setV({ ...v, pu_multiplier: e.target.value })}
                      className={inputCls}
                    />
                    <div className="mt-1.5 flex gap-1.5">
                      {["2", "3", "5"].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setV({ ...v, pu_multiplier: m })}
                          className="rounded-md border border-amber-500/30 px-2 py-0.5 text-xs text-amber-200/80 hover:bg-amber-500/10"
                        >
                          {m}×
                        </button>
                      ))}
                    </div>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] uppercase tracking-widest text-amber-300/70">
                      Duration (hours)
                    </span>
                    <input
                      type="number"
                      min={1}
                      value={v.pu_duration_hours}
                      onChange={(e) => setV({ ...v, pu_duration_hours: e.target.value })}
                      className={inputCls}
                    />
                    <div className="mt-1.5 flex gap-1.5">
                      {[
                        { h: "24", label: "1d" },
                        { h: "168", label: "7d" },
                        { h: "720", label: "30d" },
                      ].map((d) => (
                        <button
                          key={d.h}
                          type="button"
                          onClick={() => setV({ ...v, pu_duration_hours: d.h })}
                          className="rounded-md border border-amber-500/30 px-2 py-0.5 text-xs text-amber-200/80 hover:bg-amber-500/10"
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </label>
                </div>
                <p className="text-xs text-amber-200/70">
                  Grants <b className="text-amber-100">{v.pu_multiplier || "?"}×</b> XP for{" "}
                  <b className="text-amber-100">
                    {v.pu_duration_hours
                      ? `${Math.round((Number(v.pu_duration_hours) / 24) * 10) / 10} days`
                      : "?"}
                  </b>{" "}
                  on paid order. Additive only — never rewrites earned XP. Digital: no shipping,
                  excluded from stock gating. Buying more extends the timer.
                </p>
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2">
            <span className="text-sm text-emerald-100">Limited edition badge</span>
            <input
              type="checkbox"
              checked={v.limited}
              onChange={(e) => setV({ ...v, limited: e.target.checked })}
              className="accent-emerald-500"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2">
            <span className="text-sm text-emerald-100">Active</span>
            <input
              type="checkbox"
              checked={v.is_active}
              onChange={(e) => setV({ ...v, is_active: e.target.checked })}
              className="accent-emerald-500"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              SEO meta title
            </span>
            <input
              value={v.seo_title}
              onChange={(e) => setV({ ...v, seo_title: e.target.value })}
              className={inputCls}
              placeholder="Falls back to product title"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              SEO meta description
            </span>
            <textarea
              rows={2}
              value={v.seo_description}
              onChange={(e) => setV({ ...v, seo_description: e.target.value })}
              className={inputCls}
              placeholder="Falls back to product description"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              SEO keywords (comma-separated)
            </span>
            <input
              value={v.seo_keywords_text}
              onChange={(e) => setV({ ...v, seo_keywords_text: e.target.value })}
              className={inputCls}
              placeholder="ilwir jersey, muslim football kit, breathable training top…"
            />
          </label>

          <div className="sm:col-span-2 rounded-2xl border border-emerald-900/40 bg-black/30 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-widest text-amber-300/80">
                FAQ (rich-result eligible)
              </span>
              <button
                type="button"
                onClick={() => setV({ ...v, faq: [...v.faq, { q: "", a: "" }] })}
                className="text-[11px] text-emerald-200 hover:text-emerald-100"
              >
                + Add
              </button>
            </div>
            {v.faq.length === 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-100">
                <b>No FAQ authored.</b> The public product page will hide the FAQ block and
                <b> no FAQPage JSON-LD</b> will be emitted (Google policy — never fake Q&A). Click{" "}
                <i>Generate with AI</i> above, then edit the drafts before saving.
              </div>
            )}
            {v.faq.length > 0 && v.faq.some((r) => !r.q.trim() || !r.a.trim()) && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] leading-relaxed text-rose-100">
                Some FAQ rows are missing a question or answer. Empty rows are dropped on save and
                won't appear in JSON-LD.
              </div>
            )}

            <div className="space-y-2">
              {v.faq.map((row, idx) => (
                <div key={idx} className="rounded-xl border border-emerald-900/40 bg-black/40 p-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={row.q}
                      onChange={(e) => {
                        const next = [...v.faq];
                        next[idx] = { ...next[idx], q: e.target.value };
                        setV({ ...v, faq: next });
                      }}
                      placeholder="Question"
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => setV({ ...v, faq: v.faq.filter((_, i) => i !== idx) })}
                      className="rounded-full p-1 text-rose-300 hover:bg-rose-500/10"
                      title="Remove"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={row.a}
                    onChange={(e) => {
                      const next = [...v.faq];
                      next[idx] = { ...next[idx], a: e.target.value };
                      setV({ ...v, faq: next });
                    }}
                    placeholder="Answer"
                    className={`${inputCls} mt-1.5`}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2 rounded-2xl border border-emerald-900/40 bg-black/30 p-3">
            <div className="mb-2 text-[11px] uppercase tracking-widest text-amber-300/80">
              ILWIR pillars · canonical 5 (Iman · Leadership · Workrate · Ikhlas · Respect)
            </div>
            {(["iman", "leadership", "workrate", "ikhlas", "respect"] as const).map((k) => (
              <label key={k} className="mb-2 block">
                <span className="mb-1 block text-[10px] uppercase tracking-widest text-emerald-200/60">
                  {k}
                </span>
                <textarea
                  rows={2}
                  value={v.pillars[k]}
                  onChange={(e) => setV({ ...v, pillars: { ...v.pillars, [k]: e.target.value } })}
                  className={inputCls}
                  placeholder={`How this product connects to ${k}…`}
                />
              </label>
            ))}
          </div>

          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={() => setV({ ...v, showSpinAdvanced: !v.showSpinAdvanced })}
              className="text-[11px] uppercase tracking-widest text-emerald-300/70 hover:text-emerald-200"
            >
              {v.showSpinAdvanced ? "▾" : "▸"} 360° spin frames — advanced URL fallback
            </button>
            {v.showSpinAdvanced && (
              <textarea
                rows={4}
                placeholder={"https://…/frame-01.jpg\nhttps://…/frame-02.jpg"}
                value={v.spin_frames_text}
                onChange={(e) => setV({ ...v, spin_frames_text: e.target.value })}
                className={`${inputCls} mt-2`}
              />
            )}
            <p className="mt-1 text-[10px] text-emerald-200/40">
              Prefer the drag-drop spin uploader in the product detail view below the list.
            </p>
          </div>
        </div>
        <SeoPreviewPanel
          v={v}
          hasImage={(editing.product_images?.length ?? 0) > 0 || importedImages.length > 0}
        />
        {/* Save validation: block Save until Draft → Polish → FAQ + required
             fields are ready, and run a client-side JSON-LD validator so
             admins see honesty warnings before shipping to the storefront. */}
        {(() => {
          const missing: string[] = [];
          if (!v.title?.trim()) missing.push("title");
          if (!v.slug?.trim()) missing.push("slug");
          if (!(v.price_cents > 0)) missing.push("price > 0");
          if (!v.description || v.description.trim().length < 40)
            missing.push("description (≥40 chars)");
          const hasImage = (editing.product_images?.length ?? 0) > 0 || importedImages.length > 0;
          if (!hasImage) missing.push("at least 1 image");
          const faqAuthored = (v.faq ?? []).filter((r: any) => r.q?.trim() && r.a?.trim());
          const faqIncomplete = (v.faq ?? []).some(
            (r: any) => (r.q?.trim() || r.a?.trim()) && !(r.q?.trim() && r.a?.trim()),
          );
          if (faqIncomplete) missing.push("finish every FAQ row (both Q + A)");
          if (missing.length || jsonLdErrors.length || jsonLdWarnings.length || feedDiffReport) {
            return (
              <div className="mt-4 space-y-2 text-xs">
                {missing.length > 0 && (
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-100">
                    <b>Publish readiness:</b> {missing.join(" · ")}. You can still save an
                    incomplete draft.
                  </div>
                )}
                {jsonLdErrors.length > 0 && (
                  <div className="rounded-2xl border border-rose-500/50 bg-rose-500/10 p-3 text-rose-100">
                    <b>JSON-LD errors — publishing blocked:</b>
                    <ul className="mt-1 list-disc pl-5">
                      {jsonLdErrors.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {jsonLdWarnings.length > 0 && (
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-100">
                    <div className="flex items-center justify-between gap-2">
                      <b>Honesty warnings (won't block save):</b>
                      <label className="inline-flex items-center gap-1 text-[11px] text-amber-200">
                        <input
                          type="checkbox"
                          checked={warningsAcked}
                          onChange={(e) => setWarningsAcked(e.target.checked)}
                        />
                        I've reviewed these
                      </label>
                    </div>
                    <ul className="mt-1 list-disc pl-5">
                      {jsonLdWarnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {feedDiffReport && feedDiffReport.totalWarnings > 0 && (
                  <div className="rounded-2xl border border-rose-500/50 bg-rose-500/10 p-3 text-rose-100">
                    <b>
                      Feed mapping mismatches — publish blocked ({feedDiffReport.totalWarnings}):
                    </b>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      {(["google", "meta", "tiktok"] as const).map((ch) => {
                        const c = feedDiffReport.channels[ch] ?? { warnings: [] as string[] };
                        const s = feedDiffReport.storefront ?? {};
                        const w = c.warnings ?? [];
                        const Row = ({
                          label,
                          expected,
                          actual,
                        }: {
                          label: string;
                          expected?: any;
                          actual?: any;
                        }) => {
                          const mismatch = String(expected ?? "") !== String(actual ?? "");
                          return (
                            <div className="mt-1 text-[10px] leading-tight">
                              <div className="uppercase tracking-wider text-rose-200/60">
                                {label}
                              </div>
                              <div className="text-emerald-100/80">
                                <span className="opacity-60">expected:</span>{" "}
                                {String(expected ?? "—")}
                              </div>
                              <div className={mismatch ? "text-rose-100" : "text-emerald-100/80"}>
                                <span className="opacity-60">{ch}:</span> {String(actual ?? "—")}
                              </div>
                            </div>
                          );
                        };
                        return (
                          <div
                            key={ch}
                            className="rounded-lg border border-rose-500/30 bg-black/30 p-2"
                          >
                            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-rose-200/80">
                              {ch}
                            </div>
                            {w.length === 0 ? (
                              <div className="text-[11px] text-emerald-200/70">✓ No issues</div>
                            ) : (
                              <ul className="list-disc pl-4 text-[11px]">
                                {w.map((msg, i) => (
                                  <li key={i}>{msg}</li>
                                ))}
                              </ul>
                            )}
                            <Row label="title" expected={s.title} actual={c.title} />
                            <Row label="price" expected={s.price} actual={c.price} />
                            <Row
                              label="availability"
                              expected={(s.stock ?? 0) > 0 ? "in stock" : "out of stock"}
                              actual={c.availability}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          }
          return null;
        })()}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button onClick={onCancel} className="rounded-full px-4 py-2 text-sm text-emerald-200/60">
            Cancel
          </button>
          {editing.id && (
            <button
              type="button"
              onClick={() => {
                setHistoryOpen(true);
                refetchHistory();
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-black/40 px-4 py-2 text-sm text-emerald-100 ring-1 ring-emerald-800/60 hover:bg-black/60"
              title="View timestamped AI draft snapshots and restore any of them"
            >
              <HistoryIcon className="h-3.5 w-3.5" /> History
            </button>
          )}
          {editing.id && (
            <button
              type="button"
              disabled={runningValidations}
              onClick={async () => {
                setRunningValidations(true);
                setJsonLdErrors([]);
                setJsonLdWarnings([]);
                setFeedDiffReport(null);
                try {
                  // Step 1 — JSON-LD validator (blocking errors vs
                  // acknowledge-required warnings). We build the same
                  // FAQPage node the storefront will emit.
                  const cleanFaq = (v.faq ?? []).filter((r: any) => r.q?.trim() && r.a?.trim());
                  if (cleanFaq.length > 0) {
                    const faqNode = {
                      "@context": "https://schema.org",
                      "@type": "FAQPage",
                      mainEntity: cleanFaq.map((r: any) => ({
                        "@type": "Question",
                        name: r.q,
                        acceptedAnswer: { "@type": "Answer", text: r.a },
                      })),
                    };
                    const jr = validateJsonLd(faqNode);
                    const errs: string[] = [];
                    const warns: string[] = [];
                    if (!jr.ok)
                      jr.errors.forEach((e) =>
                        errs.push(`${e.type}: missing ${e.missing.join(", ")}`),
                      );
                    const suspicious = cleanFaq.filter((r: any) => r.a.length < 20);
                    if (suspicious.length)
                      warns.push(`${suspicious.length} FAQ answer(s) look too short (<20 chars).`);
                    setJsonLdErrors(errs);
                    setJsonLdWarnings(warns);
                    if (errs.length) {
                      toast.error(`Validation blocked: ${errs.length} JSON-LD error(s).`);
                      return;
                    }
                    if (warns.length) {
                      toast.warning(`${warns.length} warning(s) — acknowledge to proceed.`);
                    }
                  }
                  // Step 2 — Feed diff (per-channel expected vs actual).
                  const report: any = await feedDiffFn({ data: { product_id: editing.id! } });
                  if (report?.included && (report.totalWarnings ?? 0) > 0) {
                    setFeedDiffReport({
                      channels: report.channels,
                      storefront: report.storefront ?? null,
                      totalWarnings: report.totalWarnings,
                    });
                    toast.error(
                      `Feed mapping mismatches (${report.totalWarnings}) — publish blocked.`,
                    );
                    return;
                  }
                  toast.success("All validations passed — safe to publish.");
                } catch (e: any) {
                  toast.error(`Validation failed: ${e?.message ?? "unknown"}`);
                } finally {
                  setRunningValidations(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-4 py-2 text-sm text-amber-100 ring-1 ring-amber-400/40 hover:bg-amber-500/25 disabled:opacity-50"
              title="Run JSON-LD + feed mapping validations before publish. Errors block; warnings need acknowledgement."
            >
              {runningValidations ? "Running validations…" : "Run validations"}
            </button>
          )}
          {(["draft", "publish"] as const).map((mode) => (
            <button
              key={mode}
              onClick={async () => {
                const frames = v.spin_frames_text
                  .split(/\r?\n/)
                  .map((s) => s.trim())
                  .filter(Boolean);
                const benefits = v.benefits_text
                  .split(",")
                  .map((s: string) => s.trim())
                  .filter(Boolean);
                const {
                  spin_frames_text,
                  benefits_text,
                  limited,
                  seo_title,
                  seo_description,
                  seo_keywords_text,
                  faq: faqDraft,
                  pillars: pillarsDraft,
                  showSpinAdvanced,
                  collection_id,
                  product_type,
                  google_product_category,
                  gender,
                  age_group,
                  material,
                  size_system,
                  size_type,
                  gtin,
                  mpn,
                  identifier_exists,
                  source_url,
                  source_brand,
                  pu_multiplier,
                  pu_duration_hours,
                  ...rest
                } = v;
                const keywords = seo_keywords_text
                  .split(",")
                  .map((s: string) => s.trim())
                  .filter(Boolean);
                const cleanFaq = (faqDraft ?? [])
                  .map((r) => ({ q: (r.q ?? "").trim(), a: (r.a ?? "").trim() }))
                  .filter((r) => r.q && r.a);
                const cleanPillars: Record<string, string | null> = {};
                for (const k of ["iman", "leadership", "workrate", "ikhlas", "respect"] as const) {
                  const val = (pillarsDraft?.[k] ?? "").trim();
                  cleanPillars[k] = val ? val : null;
                }
                const hasAnyPillar = Object.values(cleanPillars).some((x) => !!x);
                const metadata: any = {
                  ...(editing.metadata ?? {}),
                  benefits,
                  limited,
                  seo_title: seo_title || null,
                  seo_description: seo_description || null,
                  seo_keywords: keywords.length > 0 ? keywords : null,
                  product_type: product_type.trim() || null,
                  google_product_category: google_product_category.trim() || null,
                  gender: gender || null,
                  age_group: age_group || null,
                  material: material.trim() || null,
                  size_system: size_system.trim() || null,
                  size_type: size_type.trim() || null,
                  gtin: gtin.trim() || null,
                  mpn: mpn.trim() || null,
                  identifier_exists:
                    identifier_exists === "unknown" ? null : identifier_exists === "true",
                  source_url: source_url || null,
                  source_brand: source_brand || null,
                  power_up:
                    rest.product_kind === "power_up"
                      ? {
                          multiplier: Number(pu_multiplier) || null,
                          duration_hours: Number(pu_duration_hours) || null,
                        }
                      : null,
                };
                // Base product payload never includes drafts. Publish mode
                // additionally writes into the live `faq` / `pillars` cols;
                // draft mode routes FAQ + pillars into product_seo_drafts
                // (admin-only via RLS) so the public storefront never sees them.
                const payload: any = {
                  ...rest,
                  collection_id: collection_id || null,
                  spin_frames: frames.length > 0 ? frames : null,
                  metadata,
                  validation_intent: mode === "publish" ? "publish" : "edit",
                };
                if (mode === "publish") {
                  payload.faq = cleanFaq.length > 0 ? cleanFaq : null;
                  payload.pillars = hasAnyPillar ? cleanPillars : null;
                }
                // Client-side JSON-LD validator: build the same FAQPage node
                // we'd emit on the storefront and surface any missing/honesty
                // issues inline before save.
                const errors: string[] = [];
                const warnings: string[] = [];
                if (mode === "publish" && cleanFaq.length > 0) {
                  const faqNode = {
                    "@context": "https://schema.org",
                    "@type": "FAQPage",
                    mainEntity: cleanFaq.map((r) => ({
                      "@type": "Question",
                      name: r.q,
                      acceptedAnswer: { "@type": "Answer", text: r.a },
                    })),
                  };
                  const result = validateJsonLd(faqNode);
                  if (!result.ok) {
                    result.errors.forEach((e) =>
                      errors.push(`${e.type}: missing ${e.missing.join(", ")}`),
                    );
                  }
                  const suspicious = cleanFaq.filter((r) => r.a.length < 20);
                  if (suspicious.length)
                    warnings.push(
                      `${suspicious.length} FAQ answer(s) look too short (<20 chars) — consider writing longer answers.`,
                    );
                }
                // Pre-publish feed mapping re-check: mirror the rules in
                // store-feed-diff so we block on the same issues the ad
                // channels reject (long titles, missing image, price <=0).
                if (mode === "publish") {
                  const titleLen = (v.title ?? "").trim().length;
                  if (titleLen > 150)
                    errors.push(
                      `Feed rule: title is ${titleLen} chars — Google Merchant hard-caps at 150.`,
                    );
                  if (titleLen < 10)
                    warnings.push(
                      "Feed rule: title is very short (<10 chars) — ad channels prefer 20–70.",
                    );
                  const imageCount = (editing.product_images?.length ?? 0) + importedImages.length;
                  if (imageCount === 0)
                    errors.push(
                      "Feed rule: at least one product image is required for Meta/Google/TikTok feeds.",
                    );
                  if (!(v.price_cents > 0))
                    errors.push("Feed rule: price must be greater than 0 for paid channels.");
                  if (!v.description || v.description.trim().length < 40)
                    errors.push("Feed rule: description must be at least 40 characters.");
                  if (v.gtin && !/^\d{8,14}$/.test(v.gtin))
                    errors.push("Feed rule: GTIN must contain 8-14 digits or be left blank.");
                  const isApparel = /apparel|clothing|sportswear/i.test(
                    `${v.google_product_category} ${v.product_type}`,
                  );
                  if (isApparel) {
                    if (!v.gender)
                      errors.push(
                        "Apparel feed rule: gender is required (male, female, or unisex).",
                      );
                    if (!v.age_group)
                      errors.push("Apparel feed rule: age group is required for free listings.");
                    const variants = editing.product_variants ?? [];
                    if (variants.some((variant: any) => !variant.size))
                      errors.push("Apparel feed rule: every variant needs a size.");
                    if (variants.some((variant: any) => !variant.color))
                      errors.push("Apparel feed rule: every variant needs a color.");
                  }
                  if (!v.product_type)
                    warnings.push(
                      "Catalog quality: add a detailed product type so channels can classify and report it accurately.",
                    );
                  if (v.identifier_exists === "unknown")
                    warnings.push(
                      "Catalog honesty: confirm whether manufacturer identifiers exist; the feed will not guess.",
                    );
                }
                setJsonLdErrors(errors);
                setJsonLdWarnings(warnings);
                if (errors.length && mode === "publish") {
                  toast.error("JSON-LD errors — fix before publishing");
                  return;
                }
                if (warnings.length && mode === "publish" && !warningsAcked) {
                  toast.error("Review the honesty warnings and tick the checkbox to continue");
                  return;
                }
                // Pre-publish feed-mapping diff: mirror the MCP feed_preview_diff
                // rules so publish is blocked on any per-channel mismatch.
                if (mode === "publish" && editing.id) {
                  try {
                    const report: any = await feedDiffFn({ data: { product_id: editing.id } });
                    if (report?.included && (report.totalWarnings ?? 0) > 0) {
                      setFeedDiffReport({
                        channels: report.channels,
                        storefront: report.storefront ?? null,
                        totalWarnings: report.totalWarnings,
                      });
                      toast.error("Feed mapping mismatches — publish blocked. See details below.");
                      return;
                    }
                    setFeedDiffReport(null);
                  } catch (e: any) {
                    toast.error(`Feed diff check failed: ${e?.message ?? "unknown"}`);
                    return;
                  }
                }
                const saved: any = await onSave(payload);
                const productId = saved?.id ?? rest.id;
                // Snapshot to draft history (best-effort, non-blocking).
                if (productId) {
                  saveHistory({
                    data: {
                      product_id: productId,
                      snapshot: { ...payload, faq: cleanFaq, pillars: cleanPillars, mode },
                      label: mode === "publish" ? "Publish snapshot" : "Draft snapshot",
                    },
                  }).catch(() => {});
                }
                if (mode === "draft" && productId) {
                  try {
                    await upsertDraft({
                      data: {
                        product_id: productId,
                        faq: cleanFaq.length > 0 ? cleanFaq : null,
                        pillars: hasAnyPillar ? (cleanPillars as any) : null,
                      },
                    });
                    qcInner.invalidateQueries({ queryKey: ["admin-product-draft-ids"] });
                    qcInner.invalidateQueries({ queryKey: ["product-draft", productId] });
                  } catch (e: any) {
                    toast.error(`Draft save failed: ${e?.message ?? "unknown"}`);
                  }
                } else if (mode === "publish" && productId) {
                  // Clear any lingering draft so the pending badge disappears.
                  await upsertDraft({
                    data: { product_id: productId, faq: null, pillars: null },
                  }).catch(() => {});
                  qcInner.invalidateQueries({ queryKey: ["admin-product-draft-ids"] });
                }
                toast.success(
                  mode === "publish"
                    ? "Published — live on storefront"
                    : "Draft saved (invisible to shoppers)",
                );
                if (mode === "publish" && productId) {
                  logDraftEvent({
                    data: {
                      product_id: productId,
                      action: "product_published",
                      details: { title: v.title },
                    },
                  }).catch(() => {});
                }
                if (productId && importedImages.length > 0) {
                  let pos = (editing.product_images?.length ?? 0) + 1;
                  let ok = 0;
                  for (const url of importedImages) {
                    try {
                      const b: any = await brandFn({ data: { url } });
                      // Validate the plain hosted image against OG/Twitter specs.
                      try {
                        const check: any = await validateImg({ data: { url: b.plainUrl } });
                        if (check.errors?.length) toast.error(`Image issue: ${check.errors[0]}`);
                        else if (check.warnings?.length)
                          toast.warning(`Image warning: ${check.warnings[0]}`);
                      } catch {
                        /* validation failure never blocks save */
                      }
                      await addImg({
                        data: {
                          product_id: productId,
                          url: b.plainUrl,
                          position: pos++,
                          alt: "original",
                        },
                      });
                      if (b.brandedUrl) {
                        await addImg({
                          data: {
                            product_id: productId,
                            url: b.brandedUrl,
                            position: pos++,
                            alt: "branded",
                          },
                        });
                      }
                      ok++;
                    } catch (e: any) {
                      toast.error(
                        `Couldn't rehost ${url.slice(0, 40)}… — ${e?.message ?? "failed"}`,
                      );
                    }
                  }
                  if (ok > 0)
                    toast.success(
                      `Imported ${ok} image${ok === 1 ? "" : "s"} (plain + ILWIR-branded)`,
                    );
                }
              }}
              disabled={
                saving ||
                !v.title?.trim() ||
                !v.slug?.trim() ||
                (mode === "publish" &&
                  (!(v.price_cents > 0) ||
                    !v.description ||
                    v.description.trim().length < 40 ||
                    (editing.product_images?.length ?? 0) + importedImages.length === 0 ||
                    (v.faq ?? []).some(
                      (r: any) => (r.q?.trim() || r.a?.trim()) && !(r.q?.trim() && r.a?.trim()),
                    )))
              }
              className={
                mode === "publish"
                  ? "rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
                  : "rounded-full bg-emerald-500/15 px-5 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25 disabled:opacity-50"
              }
              title={
                mode === "publish"
                  ? "Write FAQ + pillars into live columns"
                  : "Save FAQ + pillars as draft in metadata (invisible to shoppers)"
              }
            >
              {saving ? "Saving…" : mode === "publish" ? "Save & publish content" : "Save draft"}
            </button>
          ))}
        </div>
        {hasPendingDraft && (
          <p className="mt-2 text-right text-[11px] text-amber-300/80">
            Draft FAQ / pillars pending — click <b>Save & publish content</b> to expose them.
          </p>
        )}
        {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
      </div>
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-stretch justify-end bg-black/70 p-0 sm:p-4"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            className="ml-auto flex h-full w-full max-w-md flex-col overflow-hidden rounded-none border border-emerald-800/40 bg-[#0a1512] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-emerald-900/40 p-4">
              <h4 className="text-sm font-semibold text-emerald-100">Draft history</h4>
              <button
                onClick={() => setHistoryOpen(false)}
                className="text-xs text-emerald-200/60 hover:text-emerald-100"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 text-xs text-emerald-100/80">
              {!historyRows || historyRows.length === 0 ? (
                <p className="text-emerald-200/50">
                  No draft snapshots yet — each save records a timestamped version here.
                </p>
              ) : (
                <>
                  <div className="mb-3 rounded-lg border border-emerald-900/40 bg-black/30 p-2 text-[11px] text-emerald-200/70">
                    Tick two snapshots below to compare their differences side by side.
                  </div>
                  <ul className="space-y-2">
                    {historyRows.map((row: any) => {
                      const [aId, bId] = compareIds;
                      const checked = aId === row.id || bId === row.id;
                      return (
                        <li
                          key={row.id}
                          className="rounded-xl border border-emerald-900/40 bg-black/30 p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex flex-1 items-start gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    if (!aId) setCompareIds([row.id, bId]);
                                    else if (!bId) setCompareIds([aId, row.id]);
                                    else setCompareIds([bId, row.id]);
                                  } else {
                                    setCompareIds([
                                      aId === row.id ? null : aId,
                                      bId === row.id ? null : bId,
                                    ]);
                                  }
                                }}
                                className="mt-1"
                              />
                              <div>
                                <div className="text-emerald-100">{row.label ?? "Snapshot"}</div>
                                <div className="text-[10px] text-emerald-200/50">
                                  {new Date(row.created_at).toLocaleString()}
                                </div>
                              </div>
                            </label>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => setRestoreConfirm(row)}
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
                              >
                                <RotateCcw className="h-3 w-3" /> Restore
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteHistory({ data: { id: row.id } });
                                  refetchHistory();
                                }}
                                className="rounded-full px-2 py-1 text-[11px] text-rose-300/80 hover:text-rose-200"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {compareIds[0] &&
                    compareIds[1] &&
                    (() => {
                      const a = historyRows.find((r: any) => r.id === compareIds[0]);
                      const b = historyRows.find((r: any) => r.id === compareIds[1]);
                      if (!a || !b) return null;
                      const keys = ["title", "description", "price_cents", "faq", "pillars"];
                      const diffs = keys.filter(
                        (k) =>
                          JSON.stringify((a.snapshot as any)?.[k]) !==
                          JSON.stringify((b.snapshot as any)?.[k]),
                      );
                      return (
                        <div className="mt-4 rounded-xl border border-emerald-800/40 bg-black/50 p-3">
                          <div className="mb-2 text-[11px] font-semibold text-emerald-200">
                            Diff: {new Date(a.created_at).toLocaleString()} →{" "}
                            {new Date(b.created_at).toLocaleString()}
                          </div>
                          {diffs.length === 0 ? (
                            <div className="text-[11px] text-emerald-300">
                              No differences in tracked fields.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {diffs.map((k) => (
                                <div key={k} className="grid grid-cols-2 gap-2 text-[11px]">
                                  <div className="rounded bg-rose-500/10 p-2 ring-1 ring-rose-500/30">
                                    <div className="mb-1 text-rose-200/80">{k} — before</div>
                                    <pre className="whitespace-pre-wrap break-words text-rose-100/90">
                                      {JSON.stringify((a.snapshot as any)?.[k] ?? null, null, 2)}
                                    </pre>
                                  </div>
                                  <div className="rounded bg-emerald-500/10 p-2 ring-1 ring-emerald-500/30">
                                    <div className="mb-1 text-emerald-200/80">{k} — after</div>
                                    <pre className="whitespace-pre-wrap break-words text-emerald-100/90">
                                      {JSON.stringify((b.snapshot as any)?.[k] ?? null, null, 2)}
                                    </pre>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </>
              )}
            </div>
            {preRestoreV && (
              <div className="border-t border-emerald-900/40 bg-emerald-950/60 p-3 text-[11px] text-emerald-100">
                Restored a previous snapshot.{" "}
                <button
                  onClick={() => {
                    setV(preRestoreV);
                    setPreRestoreV(null);
                    toast.success("Reverted to your previous edits");
                  }}
                  className="ml-1 rounded-full bg-emerald-500/25 px-2 py-0.5 ring-1 ring-emerald-400/30 hover:bg-emerald-500/35"
                >
                  Undo restore
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {restoreConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setRestoreConfirm(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-emerald-800/40 bg-[#0a1512] p-5 text-sm text-emerald-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 text-base font-semibold">Restore this snapshot?</div>
            <div className="mb-4 text-xs text-emerald-200/70">
              This will replace your current edits (title, description, price, FAQ, pillars) with
              the snapshot from{" "}
              <span className="text-emerald-100">
                {new Date(restoreConfirm.created_at).toLocaleString()}
              </span>
              . You can undo right after.
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRestoreConfirm(null)}
                className="rounded-full px-3 py-1.5 text-xs text-emerald-200/70 hover:text-emerald-100"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const s = restoreConfirm.snapshot ?? {};
                  setPreRestoreV(v);
                  setV((prev: any) => ({
                    ...prev,
                    title: s.title ?? prev.title,
                    description: s.description ?? prev.description,
                    price_cents: s.price_cents ?? prev.price_cents,
                    faq: (s.faq ?? prev.faq) as any,
                    pillars: (s.pillars ?? prev.pillars) as any,
                  }));
                  toast.success("Restored — review then Save to persist");
                  if (editing?.id) {
                    logDraftEvent({
                      data: {
                        product_id: editing.id,
                        action: "draft_restored",
                        details: {
                          snapshot_id: restoreConfirm.id,
                          snapshot_at: restoreConfirm.created_at,
                        },
                      },
                    }).catch(() => {});
                  }
                  setRestoreConfirm(null);
                }}
                className="rounded-full bg-emerald-500/30 px-3 py-1.5 text-xs text-emerald-50 ring-1 ring-emerald-400/40 hover:bg-emerald-500/40"
              >
                Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProductDetails({ product }: { product: any }) {
  const upsertV = useServerFn(upsertVariant);
  const delV = useServerFn(deleteVariant);
  const addImg = useServerFn(addProductImage);
  const rmImg = useServerFn(removeProductImage);
  const updImg = useServerFn(updateProductImage);
  const upsertP = useServerFn(upsertProduct);
  const getUpload = useServerFn(getProductImageUploadUrl);
  const getStoreAsset = useServerFn(getStoreAssetUploadUrl);
  const ensurePoster = useServerFn(ensureProductPoster);
  const pingScrapers = useServerFn(pingSocialScrapers);
  const [rescrapeState, setRescrapeState] = useState<
    { status: "idle" } | { status: "loading" } | { status: "done"; fb: string; twitter: string }
  >({ status: "idle" });
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-products"] });

  const [nv, setNv] = useState({
    size: "",
    color: "",
    sku: "",
    gtin: "",
    mpn: "",
    stock: 0,
    price_cents: "",
  });

  const saveVariant = useMutation({
    mutationFn: (v: any) =>
      upsertV({
        data: {
          ...v,
          product_id: product.id,
          stock: Number(v.stock) || 0,
          price_cents: v.price_cents ? Number(v.price_cents) : null,
          gtin: v.gtin || null,
          mpn: v.mpn || null,
        },
      }),
    onSuccess: () => {
      refresh();
      setNv({
        size: "",
        color: "",
        sku: "",
        gtin: "",
        mpn: "",
        stock: 0,
        price_cents: "",
      });
    },
  });
  const removeVariant = useMutation({
    mutationFn: (id: string) => delV({ data: { id } }),
    onSuccess: refresh,
  });
  const removeImage = useMutation({
    mutationFn: (id: string) => rmImg({ data: { id } }),
    onSuccess: refresh,
  });
  const repositionImage = useMutation({
    mutationFn: ({ id, position }: { id: string; position: number }) =>
      updImg({ data: { id, position } }),
    onSuccess: refresh,
  });

  const sortedImages = [...(product.product_images ?? [])].sort(
    (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0),
  );

  async function setPrimary(imgId: string) {
    // Renumber so chosen image gets position 0, others increment.
    const others = sortedImages.filter((i: any) => i.id !== imgId);
    await Promise.all([
      updImg({ data: { id: imgId, position: 0 } }),
      ...others.map((img: any, idx: number) => updImg({ data: { id: img.id, position: idx + 1 } })),
    ]);
    refresh();
  }

  async function moveImage(imgId: string, dir: -1 | 1) {
    const idx = sortedImages.findIndex((i: any) => i.id === imgId);
    const swap = sortedImages[idx + dir];
    if (!swap) return;
    await Promise.all([
      updImg({ data: { id: imgId, position: swap.position ?? idx + dir } }),
      updImg({ data: { id: swap.id, position: sortedImages[idx].position ?? idx } }),
    ]);
    refresh();
  }

  // Spin frames
  const spinFrames: string[] = Array.isArray(product.spin_frames) ? product.spin_frames : [];
  const saveSpin = useMutation({
    mutationFn: (frames: string[]) =>
      upsertP({
        data: {
          id: product.id,
          title: product.title,
          slug: product.slug,
          price_cents: product.price_cents,
          currency: product.currency,
          is_active: product.is_active,
          spin_frames: frames.length > 0 ? frames : null,
        },
      }),
    onSuccess: refresh,
  });

  // Video (mp4/webm) + optional poster frame. Reuses store-assets bucket.
  // onError surfaces an inline banner AND re-enables the media controls (isPending
  // flips back to false automatically), so the admin can retry without a reload.
  const saveMedia = useMutation({
    mutationFn: (patch: {
      video_url?: string | null;
      video_poster_url?: string | null;
      video_aspect?: number | null;
      video_width?: number | null;
      video_height?: number | null;
      primary_media?: "image" | "video";
    }) =>
      upsertP({
        data: {
          id: product.id,
          title: product.title,
          slug: product.slug,
          price_cents: product.price_cents,
          currency: product.currency,
          is_active: product.is_active,
          video_url: "video_url" in patch ? patch.video_url : (product.video_url ?? null),
          video_poster_url:
            "video_poster_url" in patch
              ? patch.video_poster_url
              : (product.video_poster_url ?? null),
          video_aspect:
            "video_aspect" in patch ? patch.video_aspect : (product.video_aspect ?? null),
          video_width: "video_width" in patch ? patch.video_width : (product.video_width ?? null),
          video_height:
            "video_height" in patch ? patch.video_height : (product.video_height ?? null),
          primary_media:
            "primary_media" in patch
              ? patch.primary_media!
              : ((product.primary_media as "image" | "video") ?? "image"),
        },
      }),
    onSuccess: () => {
      saveMedia.reset(); // clear any previous error state on success
      refresh();
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Couldn't update product media";
      toast.error(msg);
    },
  });

  /** Client-side probe: reads intrinsic video dimensions before we save. */
  async function probeVideoDimensions(
    url: string,
  ): Promise<{ width: number; height: number; aspect: number } | null> {
    return new Promise((resolve) => {
      try {
        const el = document.createElement("video");
        el.preload = "metadata";
        el.muted = true;
        el.playsInline = true;
        el.crossOrigin = "anonymous";
        const done = (v: any) => {
          el.onloadedmetadata = null;
          el.onerror = null;
          resolve(v);
        };
        el.onloadedmetadata = () => {
          const w = el.videoWidth;
          const h = el.videoHeight;
          if (w > 0 && h > 0) done({ width: w, height: h, aspect: w / h });
          else done(null);
        };
        el.onerror = () => done(null);
        el.src = url;
        setTimeout(() => done(null), 8000);
      } catch {
        resolve(null);
      }
    });
  }

  /**
   * Capture a poster JPEG from a local video File (no CORS issue — pixels
   * come from the same-origin blob URL), then upload it via the poster
   * signed-URL flow. Returns the public poster URL, or null on any failure
   * (silent: an empty poster is a UX regression, not a save-blocker).
   */
  async function capturePosterFromFile(file: File): Promise<string | null> {
    try {
      const objectUrl = URL.createObjectURL(file);
      const posterBlob = await new Promise<Blob | null>((resolve) => {
        const v = document.createElement("video");
        v.preload = "metadata";
        v.muted = true;
        v.playsInline = true;
        v.src = objectUrl;
        const done = (b: Blob | null) => {
          v.onloadedmetadata = null;
          v.onseeked = null;
          v.onerror = null;
          resolve(b);
        };
        v.onloadedmetadata = () => {
          const seekTo = Math.min(1.0, isFinite(v.duration) ? v.duration / 10 : 0.5);
          try {
            v.currentTime = seekTo;
          } catch {
            done(null);
          }
        };
        v.onseeked = () => {
          try {
            const w = v.videoWidth;
            const h = v.videoHeight;
            if (!w || !h) return done(null);
            const canvas = document.createElement("canvas");
            const max = 1280;
            const scale = Math.min(1, max / Math.max(w, h));
            canvas.width = Math.round(w * scale);
            canvas.height = Math.round(h * scale);
            const ctx = canvas.getContext("2d");
            if (!ctx) return done(null);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            canvas.toBlob((b) => done(b), "image/jpeg", 0.85);
          } catch {
            done(null);
          }
        };
        v.onerror = () => done(null);
        setTimeout(() => done(null), 8000);
      });
      URL.revokeObjectURL(objectUrl);
      if (!posterBlob) return null;
      const { signedUrl, publicUrl } = await getProductPosterSignedUrl("jpg", {
        contentType: "image/jpeg",
        size: posterBlob.size,
      });
      const res = await fetch(signedUrl, {
        method: "PUT",
        headers: { "content-type": "image/jpeg" },
        body: posterBlob,
      });
      if (!res.ok) return null;
      return publicUrl;
    } catch {
      return null;
    }
  }

  async function getProductSignedUrl(ext: string, opts?: { contentType?: string; size?: number }) {
    return await getUpload({ data: { ext, ...(opts ?? {}) } as any });
  }
  async function getProductVideoSignedUrl(
    ext: string,
    opts?: { contentType?: string; size?: number },
  ) {
    return await getStoreAsset({ data: { folder: "products-video", ext, ...(opts ?? {}) } });
  }
  async function getProductPosterSignedUrl(
    ext: string,
    opts?: { contentType?: string; size?: number },
  ) {
    return await getStoreAsset({ data: { folder: "products-video-poster", ext, ...(opts ?? {}) } });
  }

  return (
    <div className="space-y-6 border-t border-emerald-900/30 p-4">
      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
          Variants & Inventory
        </h3>
        <div className="mt-3 space-y-2">
          {(product.product_variants ?? []).map((v: any) => (
            <div
              key={v.id}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-950/30 p-2 text-xs"
            >
              <input
                defaultValue={v.size ?? ""}
                onBlur={(e) =>
                  e.target.value !== (v.size ?? "") &&
                  saveVariant.mutate({ ...v, size: e.target.value })
                }
                placeholder="size"
                className={`${inputCls} max-w-[80px]`}
              />
              <input
                defaultValue={v.color ?? ""}
                onBlur={(e) =>
                  e.target.value !== (v.color ?? "") &&
                  saveVariant.mutate({ ...v, color: e.target.value })
                }
                placeholder="color"
                className={`${inputCls} max-w-[100px]`}
              />
              <input
                defaultValue={v.sku ?? ""}
                onBlur={(e) =>
                  e.target.value !== (v.sku ?? "") &&
                  saveVariant.mutate({ ...v, sku: e.target.value })
                }
                placeholder="sku"
                className={`${inputCls} max-w-[120px]`}
              />
              <input
                defaultValue={v.gtin ?? ""}
                onBlur={(e) =>
                  e.target.value !== (v.gtin ?? "") &&
                  saveVariant.mutate({ ...v, gtin: e.target.value.replace(/\D/g, "") })
                }
                inputMode="numeric"
                placeholder="GTIN"
                title="Manufacturer-assigned GTIN, 8-14 digits"
                className={`${inputCls} max-w-[130px]`}
              />
              <input
                defaultValue={v.mpn ?? ""}
                onBlur={(e) =>
                  e.target.value !== (v.mpn ?? "") &&
                  saveVariant.mutate({ ...v, mpn: e.target.value })
                }
                placeholder="MPN"
                title="Manufacturer part number; never copy the internal SKU"
                className={`${inputCls} max-w-[130px]`}
              />
              <input
                type="number"
                defaultValue={v.stock}
                onBlur={(e) =>
                  Number(e.target.value) !== v.stock &&
                  saveVariant.mutate({ ...v, stock: Number(e.target.value) })
                }
                placeholder="stock"
                className={`${inputCls} max-w-[80px]`}
              />
              {(v.reserved ?? 0) > 0 && (
                <span
                  className="self-center whitespace-nowrap text-[10px] text-amber-200/80"
                  title="Units held by in-flight checkouts. available = stock − reserved; a hold is released on payment failure, cancellation, or after the reservation TTL."
                >
                  {Math.max((v.stock ?? 0) - (v.reserved ?? 0), 0)} avail · {v.reserved} held
                </span>
              )}
              <input
                type="number"
                defaultValue={v.price_cents ?? ""}
                onBlur={(e) =>
                  String(e.target.value) !== String(v.price_cents ?? "") &&
                  saveVariant.mutate({ ...v, price_cents: e.target.value })
                }
                placeholder="price¢"
                className={`${inputCls} max-w-[100px]`}
              />
              <button
                onClick={() => removeVariant.mutate(v.id)}
                className="ml-auto rounded-full bg-rose-500/15 p-1.5 text-rose-200 ring-1 ring-rose-400/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-emerald-900/40 p-2">
            <input
              value={nv.size}
              onChange={(e) => setNv({ ...nv, size: e.target.value })}
              placeholder="size"
              className={`${inputCls} max-w-[80px]`}
            />
            <input
              value={nv.color}
              onChange={(e) => setNv({ ...nv, color: e.target.value })}
              placeholder="color"
              className={`${inputCls} max-w-[100px]`}
            />
            <input
              value={nv.sku}
              onChange={(e) => setNv({ ...nv, sku: e.target.value })}
              placeholder="sku"
              className={`${inputCls} max-w-[120px]`}
            />
            <input
              value={nv.gtin}
              onChange={(e) => setNv({ ...nv, gtin: e.target.value.replace(/\D/g, "") })}
              inputMode="numeric"
              placeholder="GTIN"
              title="Manufacturer-assigned GTIN, 8-14 digits"
              className={`${inputCls} max-w-[130px]`}
            />
            <input
              value={nv.mpn}
              onChange={(e) => setNv({ ...nv, mpn: e.target.value })}
              placeholder="MPN"
              title="Manufacturer part number; never copy the internal SKU"
              className={`${inputCls} max-w-[130px]`}
            />
            <input
              type="number"
              value={nv.stock}
              onChange={(e) => setNv({ ...nv, stock: Number(e.target.value) || 0 })}
              placeholder="stock"
              className={`${inputCls} max-w-[80px]`}
            />
            <input
              type="number"
              value={nv.price_cents}
              onChange={(e) => setNv({ ...nv, price_cents: e.target.value })}
              placeholder="price¢"
              className={`${inputCls} max-w-[100px]`}
            />
            <button
              onClick={() => saveVariant.mutate(nv)}
              disabled={saveVariant.isPending}
              className="rounded-full bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-100 ring-1 ring-emerald-400/30"
            >
              Add
            </button>
          </div>
        </div>
      </section>

      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
          Gallery images
        </h3>
        <p className="mt-1 text-[10px] text-emerald-200/40">
          First image is the primary — used as cover.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {sortedImages.map((img: any, idx: number) => (
            <div
              key={img.id}
              className="relative h-24 w-24 overflow-hidden rounded-lg ring-1 ring-emerald-900/40"
            >
              <img src={img.url} alt={img.alt ?? ""} className="h-full w-full object-cover" />
              {idx === 0 && (
                <span className="absolute left-1 top-1 rounded-full bg-amber-400/90 px-1.5 py-0.5 text-[9px] font-semibold text-amber-950">
                  Primary
                </span>
              )}
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/60 px-1 py-0.5">
                <button
                  onClick={() => moveImage(img.id, -1)}
                  disabled={idx === 0}
                  className="text-emerald-100 disabled:opacity-30"
                  title="Move earlier"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                {idx !== 0 && (
                  <button
                    onClick={() => setPrimary(img.id)}
                    className="text-amber-300"
                    title="Set primary"
                  >
                    <Star className="h-3 w-3" />
                  </button>
                )}
                <button
                  onClick={() => moveImage(img.id, 1)}
                  disabled={idx === sortedImages.length - 1}
                  className="text-emerald-100 disabled:opacity-30"
                  title="Move later"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <button
                onClick={() => removeImage.mutate(img.id)}
                className="absolute right-1 top-1 rounded-full bg-rose-500/80 p-1 text-white"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          <div className="h-24 w-24">
            <StoreImageDrop
              compact
              multiple
              getSignedUrl={getProductSignedUrl}
              onUploaded={async ({ publicUrl }) => {
                await addImg({
                  data: {
                    product_id: product.id,
                    url: publicUrl,
                    position: sortedImages.length + 1,
                  },
                });
                refresh();
              }}
            />
          </div>
        </div>
      </section>

      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
          Product video {product.video_url ? "· uploaded" : ""}
        </h3>
        <p className="mt-1 text-[10px] text-emerald-200/40">
          Autoplays muted on the product page (blends into the gallery). MP4 or WEBM, max 50MB.
        </p>
        {saveMedia.isError && !saveMedia.isPending && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-100">
            <span className="truncate">
              Couldn't refresh media: {(saveMedia.error as Error)?.message ?? "unknown error"}
            </span>
            <button
              type="button"
              onClick={() => saveMedia.reset()}
              className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] ring-1 ring-rose-400/30 hover:bg-rose-500/30"
            >
              Dismiss
            </button>
          </div>
        )}
        <div
          className={`relative mt-3 grid gap-3 md:grid-cols-2 transition ${saveMedia.isPending ? "pointer-events-none opacity-60" : ""}`}
          aria-busy={saveMedia.isPending}
        >
          <div>
            {product.video_url ? (
              <div className="relative overflow-hidden rounded-xl ring-1 ring-emerald-900/40">
                <video
                  src={product.video_url}
                  poster={product.video_poster_url ?? undefined}
                  muted
                  loop
                  playsInline
                  controls
                  className="aspect-square w-full bg-black object-contain"
                />
                <button
                  onClick={() => {
                    if (
                      typeof window !== "undefined" &&
                      !window.confirm(
                        "Remove the product video and poster? The storefront will immediately fall back to the spin/image gallery.",
                      )
                    )
                      return;
                    // Clear both + revert cover to image so the storefront hero
                    // never renders a stale poster after the video URL is gone.
                    saveMedia.mutate({
                      video_url: null,
                      video_poster_url: null,
                      video_aspect: null,
                      video_width: null,
                      video_height: null,
                      primary_media: "image",
                    });
                  }}
                  disabled={saveMedia.isPending}
                  className="absolute right-2 top-2 rounded-full bg-rose-500/80 p-1.5 text-white ring-1 ring-white/10"
                  title="Remove video"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                {/* Set-as-cover toggle — mirrors "primary image" behavior
                    but for the video. When ON, storefront card + PDP hero
                    autoplay this looping video instead of the first image. */}
                <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-emerald-950/40 px-3 py-2 text-[11px]">
                  <div className="min-w-0">
                    <p className="font-medium text-emerald-100">
                      {product.primary_media === "video"
                        ? "Video is the cover"
                        : "Set video as cover"}
                    </p>
                    <p className="text-[10px] text-emerald-200/60">
                      Shows the looping video on the storefront card + PDP hero.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      saveMedia.mutate({
                        primary_media: product.primary_media === "video" ? "image" : "video",
                      })
                    }
                    disabled={saveMedia.isPending}
                    aria-pressed={product.primary_media === "video"}
                    className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-widest ring-1 transition ${
                      product.primary_media === "video"
                        ? "bg-amber-400 text-amber-950 ring-amber-300"
                        : "bg-transparent text-emerald-100 ring-emerald-700 hover:bg-emerald-900/40"
                    }`}
                  >
                    {product.primary_media === "video" ? "Cover" : "Set as cover"}
                  </button>
                </div>
              </div>
            ) : (
              <StoreVideoDrop
                getSignedUrl={getProductVideoSignedUrl}
                onUploaded={async ({ publicUrl, file }) => {
                  // Probe dimensions client-side so the storefront frame reserves
                  // the correct aspect (no black bars, no CLS) on first paint.
                  const dims = await probeVideoDimensions(publicUrl);
                  // Auto-generate a poster from the local File (same-origin
                  // blob → no CORS taint on canvas). Only when no poster is
                  // already set, so we never clobber an admin-picked frame.
                  const shouldCapturePoster = !product.video_poster_url;
                  const capturedPoster = shouldCapturePoster
                    ? await capturePosterFromFile(file)
                    : null;
                  // Server-side fallback: if the client capture failed AND
                  // the product already has an image, ask the server to copy
                  // it into video_poster_url so OG previews are never empty.
                  let serverFallbackPoster: string | null = null;
                  if (shouldCapturePoster && !capturedPoster && product.id) {
                    try {
                      const res = await ensurePoster({ data: { productId: product.id } });
                      if (res?.updated && res.url) serverFallbackPoster = res.url;
                    } catch {
                      /* silent — surfaced by the toast below */
                    }
                  }
                  if (shouldCapturePoster && !capturedPoster && !serverFallbackPoster) {
                    toast.message(
                      "Couldn't auto-generate a poster frame — upload one below before publishing.",
                    );
                  }
                  saveMedia.mutate({
                    video_url: publicUrl,
                    ...(capturedPoster
                      ? { video_poster_url: capturedPoster }
                      : serverFallbackPoster
                        ? { video_poster_url: serverFallbackPoster }
                        : {}),
                    ...(dims
                      ? {
                          video_width: dims.width,
                          video_height: dims.height,
                          video_aspect: Number(dims.aspect.toFixed(4)),
                        }
                      : {}),
                  });
                }}
              />
            )}
          </div>
          <div>
            <p className="mb-2 text-[10px] uppercase tracking-widest text-emerald-200/40">
              Poster frame (shown before the video plays)
            </p>
            {product.video_poster_url ? (
              <div className="relative h-40 w-full overflow-hidden rounded-xl ring-1 ring-emerald-900/40">
                <img
                  src={product.video_poster_url}
                  alt="poster"
                  className="h-full w-full object-cover"
                />
                <button
                  onClick={() => {
                    if (
                      typeof window !== "undefined" &&
                      !window.confirm(
                        "Remove the poster frame? The video will fall back to its first frame.",
                      )
                    )
                      return;
                    saveMedia.mutate({ video_poster_url: null });
                  }}
                  disabled={saveMedia.isPending}
                  className="absolute right-2 top-2 rounded-full bg-rose-500/80 p-1.5 text-white ring-1 ring-white/10"
                  title="Remove poster"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <StoreImageDrop
                multiple={false}
                label="Drop poster image"
                getSignedUrl={getProductSignedUrl}
                onUploaded={({ publicUrl }) => saveMedia.mutate({ video_poster_url: publicUrl })}
              />
            )}
          </div>
          {saveMedia.isPending && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl bg-onyx/40 backdrop-blur-sm">
              <div className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-[11px] text-emerald-100 ring-1 ring-emerald-400/30">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Refreshing preview…
              </div>
            </div>
          )}
        </div>
      </section>

      {product.video_url && (
        <section>
          <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
            Video cover preview — mobile & desktop
          </h3>
          <p className="mt-1 text-[10px] text-emerald-200/40">
            Exactly what shoppers see: 375px iPhone width and a full desktop card. Poster fallback
            shown for reduced-motion users; tap the toggle to hear sound.
          </p>
          <div className="mt-3 grid gap-4 md:grid-cols-[375px_1fr]">
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-widest text-emerald-200/40">
                Mobile · 375px
              </p>
              <div className="w-[375px] max-w-full overflow-hidden rounded-2xl ring-1 ring-emerald-900/40">
                <ProductVideo
                  src={product.video_url}
                  poster={product.video_poster_url ?? null}
                  title={(product as any).title ?? "Product"}
                  aspectRatio={(product as any).video_aspect ?? null}
                  variant="hero"
                />
              </div>
            </div>
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-widest text-emerald-200/40">
                Desktop
              </p>
              <div className="w-full overflow-hidden rounded-2xl ring-1 ring-emerald-900/40">
                <ProductVideo
                  src={product.video_url}
                  poster={product.video_poster_url ?? null}
                  title={(product as any).title ?? "Product"}
                  aspectRatio={(product as any).video_aspect ?? null}
                  variant="hero"
                />
              </div>
            </div>
          </div>

          {/* Social re-scrape trigger — publish updates take ~24h to reach
              FB/Twitter caches on their own; this forces a refresh so the
              new poster shows up in shares within seconds. */}
          <div className="mt-4 rounded-xl border border-emerald-900/40 bg-black/30 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-emerald-100">Refresh social preview</p>
                <p className="text-[10px] text-emerald-200/50">
                  Forces Facebook to re-scrape the poster/OG tags; opens the Twitter Card Validator
                  (X has no public API).
                </p>
              </div>
              <button
                type="button"
                disabled={rescrapeState.status === "loading"}
                onClick={async () => {
                  const origin = typeof window !== "undefined" ? window.location.origin : "";
                  const url = `${origin}/product/${product.slug}`;
                  setRescrapeState({ status: "loading" });
                  try {
                    const res = await pingScrapers({ data: { url } });
                    setRescrapeState({
                      status: "done",
                      fb: res.facebook.ok
                        ? "Facebook cache refreshed ✓"
                        : `Facebook: ${res.facebook.message ?? res.facebook.status}`,
                      twitter: res.twitterValidator,
                    });
                    if (typeof window !== "undefined")
                      window.open(res.twitterValidator, "_blank", "noopener");
                    toast.success("Requested social preview refresh");
                  } catch (e) {
                    setRescrapeState({ status: "idle" });
                    toast.error(`Rescrape failed: ${(e as Error).message}`);
                  }
                }}
                className="shrink-0 rounded-full bg-emerald-500/20 px-3 py-1.5 text-[11px] font-medium text-emerald-100 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-50"
              >
                {rescrapeState.status === "loading" ? "Refreshing…" : "Refresh preview"}
              </button>
            </div>
            {rescrapeState.status === "done" && (
              <p className="mt-2 text-[10px] text-emerald-200/60">{rescrapeState.fb}</p>
            )}
          </div>

          <AutoplayDiagnostics />
        </section>
      )}

      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
          360° Spin frames ({spinFrames.length})
        </h3>
        <p className="mt-1 text-[10px] text-emerald-200/40">
          Drop frames in order. They'll be appended in the order you drop them.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {spinFrames.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="relative h-16 w-16 overflow-hidden rounded ring-1 ring-emerald-900/40"
            >
              <img src={url} alt={`frame ${idx + 1}`} className="h-full w-full object-cover" />
              <span className="absolute left-0 top-0 bg-black/60 px-1 text-[9px] text-emerald-100">
                {idx + 1}
              </span>
              <button
                onClick={() => {
                  const next = spinFrames.filter((_, i) => i !== idx);
                  saveSpin.mutate(next);
                }}
                className="absolute right-0 top-0 bg-rose-500/80 p-0.5 text-white"
                title="Remove frame"
              >
                <Trash2 className="h-2.5 w-2.5" />
              </button>
            </div>
          ))}
          <div className="h-16 w-16">
            <StoreImageDrop
              compact
              multiple
              getSignedUrl={getProductSignedUrl}
              onUploaded={({ publicUrl }) => {
                const next = [...spinFrames, publicUrl];
                saveSpin.mutate(next);
              }}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------
// ImportSourcesPanel — two side-by-side import sources on the
// products page header: (A) Apify dataset → multi-item checklist
// → batch-create drafts; (B) single URL importer that opens the
// existing ProductDialog with prefilled content.
// All imports land as drafts. Rehost happens after create so the
// gallery survives the source site removing the image.
// ---------------------------------------------------------------
/**
 * Autoplay support diagnostics + admin test checklist. Renders live browser
 * capability flags and logs them to the console (dev only) so cover-play
 * issues can be diagnosed per browser without any extra tooling.
 */
function AutoplayDiagnostics() {
  const [flags, setFlags] = useState<{
    io: boolean;
    reduced: boolean;
    inlineVideo: boolean;
    ua: string;
  } | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const io = typeof IntersectionObserver !== "undefined";
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const testVideo = document.createElement("video");
    const inlineVideo = "playsInline" in testVideo;
    const ua = navigator.userAgent;
    const snapshot = { io, reduced, inlineVideo, ua };
    setFlags(snapshot);
    if (import.meta.env.DEV) {
      // Dev-only diagnostic — check the console for autoplay behavior per browser.

      console.info("[ILWIR video autoplay]", snapshot);
    }
  }, []);
  const items: Array<{ label: string; ok: boolean; hint?: string }> = flags
    ? [
        {
          label: "IntersectionObserver (viewport autoplay)",
          ok: flags.io,
          hint: flags.io ? "Plays only when in view" : "Falls back to unconditional autoplay",
        },
        {
          label: "prefers-reduced-motion honored",
          ok: true,
          hint: flags.reduced ? "User prefers no motion — poster only" : "Motion allowed",
        },
        {
          label: "playsinline supported (iOS)",
          ok: flags.inlineVideo,
          hint: flags.inlineVideo ? "Video stays inline on iOS" : "Older iOS may fullscreen",
        },
      ]
    : [];
  return (
    <div className="mt-4 rounded-xl border border-emerald-900/40 bg-black/30 p-3 text-[11px] text-emerald-100">
      <p className="font-medium">Autoplay test checklist (this browser)</p>
      <ul className="mt-2 space-y-1">
        {items.map((i) => (
          <li key={i.label} className="flex items-start gap-2">
            <span className={i.ok ? "text-emerald-300" : "text-amber-300"}>{i.ok ? "✓" : "•"}</span>
            <span>
              {i.label}
              {i.hint ? <span className="ml-1 text-emerald-200/50">— {i.hint}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <details className="mt-2 text-[10px] text-emerald-200/50">
        <summary className="cursor-pointer">Manual test steps</summary>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4">
          <li>Scroll cover into view → video plays muted, poster fades.</li>
          <li>Scroll cover out of view → video pauses (or keeps playing if IO unsupported).</li>
          <li>Tap unmute → sound plays; refresh → unmute preference persists for the session.</li>
          <li>Enable OS Reduce Motion → cover shows poster only, no playback.</li>
          <li>Disable JS or use an old webview → poster still shows (no black frame).</li>
        </ol>
      </details>
    </div>
  );
}

type SingleImportPreview = {
  source_url: string;
  title: string;
  description: string;
  price_cents: number;
  currency: string;
  brand: string;
  product_type: string;
  gtin: string;
  mpn: string;
  images: string[];
  benefits: string[];
  seo_title: string;
  seo_description: string;
  degraded: boolean;
  message: string | null;
  provider: string;
  attempts: Array<{
    stage: string;
    status: "success" | "skipped" | "failed";
    detail: string;
  }>;
  recovery: string[];
};

function ImportSourcesPanel({ onCreated }: { onCreated: () => void }) {
  const apifyFn = useServerFn(importProductsFromApify);
  const importUrlFn = useServerFn(importProductFromUrl);
  const upsertFn = useServerFn(upsertProduct);
  const brandFn = useServerFn(brandImageForStore);
  const polishFn = useServerFn(polishProductCopy);
  const addImg = useServerFn(addProductImage);
  const getUpload = useServerFn(getProductImageUploadUrl);

  const [apifyUrl, setApifyUrl] = useState("");
  const [apifyLoading, setApifyLoading] = useState(false);
  const [items, setItems] = useState<any[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [autoPolish, setAutoPolish] = useState(true);
  const [creating, setCreating] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const [singleUrl, setSingleUrl] = useState("");
  const [singleLoading, setSingleLoading] = useState(false);
  const [singleSaving, setSingleSaving] = useState(false);
  const [singlePreview, setSinglePreview] = useState<SingleImportPreview | null>(null);

  function slugify(s: string) {
    return (
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80) || `p-${Date.now()}`
    );
  }

  async function fetchApify() {
    if (!apifyUrl) return;
    setApifyLoading(true);
    setItems(null);
    setPicked(new Set());
    try {
      const r: any = await apifyFn({ data: { url: apifyUrl, limit: 60 } });
      setItems(r.items ?? []);
      setPicked(new Set((r.items ?? []).map((_: any, i: number) => i)));
      if (!r.items?.length) toast.warning(r.message || "No items in dataset");
      else toast.success(`Fetched ${r.items.length} items`);
    } catch (e: any) {
      toast.error(e?.message || "Apify import failed");
    } finally {
      setApifyLoading(false);
    }
  }

  async function createSelected() {
    if (!items || picked.size === 0) return;
    setCreating(true);
    const chosen = Array.from(picked)
      .map((i) => items[i])
      .filter(Boolean);
    setProgress({ done: 0, total: chosen.length });
    let ok = 0;
    for (const it of chosen) {
      try {
        let copy: any = {
          title: it.title,
          description: it.description ?? "",
          seo_title: null as string | null,
          seo_description: null as string | null,
          benefits: [] as string[],
        };
        if (autoPolish) {
          try {
            const p: any = await polishFn({
              data: {
                title: it.title || "",
                description: it.description || "",
                brand: it.brand || "",
              },
            });
            copy = {
              title: p.title || copy.title,
              description: p.description || copy.description,
              seo_title: p.seo_title || null,
              seo_description: p.seo_description || null,
              benefits: Array.isArray(p.benefits) ? p.benefits : [],
            };
          } catch {
            /* fail-soft: keep raw */
          }
        }
        const saved: any = await upsertFn({
          data: {
            title: copy.title,
            slug: slugify(copy.title),
            description: copy.description,
            price_cents: it.price_cents ?? 0,
            currency: it.currency || "MYR",
            is_active: false,
            metadata: {
              benefits: copy.benefits,
              limited: false,
              seo_title: copy.seo_title,
              seo_description: copy.seo_description,
              imported_from: it.source_url || apifyUrl,
            },
          },
        });
        const pid = saved?.id;
        if (pid && Array.isArray(it.images)) {
          let pos = 1;
          for (const url of it.images.slice(0, 6)) {
            try {
              const b: any = await brandFn({ data: { url } });
              await addImg({
                data: { product_id: pid, url: b.plainUrl, position: pos++, alt: "original" },
              });
              if (b.brandedUrl) {
                await addImg({
                  data: { product_id: pid, url: b.brandedUrl, position: pos++, alt: "branded" },
                });
              }
            } catch {
              /* fail-soft per image */
            }
          }
        }
        ok++;
      } catch (e: any) {
        toast.error(`Failed: ${it.title?.slice(0, 40)} — ${e?.message ?? "error"}`);
      }
      setProgress((prev) => (prev ? { ...prev, done: prev.done + 1 } : prev));
    }
    setCreating(false);
    setProgress(null);
    setItems(null);
    setPicked(new Set());
    setApifyUrl("");
    onCreated();
    toast.success(`Created ${ok} draft${ok === 1 ? "" : "s"}`);
  }

  async function fetchSingle() {
    if (!singleUrl) return;
    setSingleLoading(true);
    setSinglePreview(null);
    try {
      const r: any = await importUrlFn({ data: { url: singleUrl } });
      // Auto-polish for ILWIR voice
      let copy: any = {
        title: r.title,
        description: r.description,
        seo_title: null,
        seo_description: null,
        benefits: [],
      };
      try {
        const p: any = await polishFn({
          data: { title: r.title || "", description: r.description || "", brand: r.brand || "" },
        });
        copy = {
          title: p.title || copy.title,
          description: p.description || copy.description,
          seo_title: p.seo_title || null,
          seo_description: p.seo_description || null,
          benefits: Array.isArray(p.benefits) ? p.benefits : [],
        };
      } catch {
        /* fail-soft */
      }
      setSinglePreview({
        source_url: r.source_url || singleUrl,
        title: copy.title || r.title || "",
        description: copy.description || r.description || "",
        price_cents: Number(r.price_cents ?? 0),
        currency: r.currency || "MYR",
        brand: r.brand || "",
        product_type: r.product_type || "",
        gtin: r.gtin || "",
        mpn: r.mpn || "",
        images: Array.isArray(r.images) ? r.images.slice(0, 6) : [],
        benefits: copy.benefits,
        seo_title: copy.seo_title || "",
        seo_description: copy.seo_description || "",
        degraded: Boolean(r.degraded),
        message: r.message || null,
        provider: r.provider || "generic",
        attempts: Array.isArray(r.attempts) ? r.attempts : [],
        recovery: Array.isArray(r.recovery) ? r.recovery : [],
      });
      if (!r.title && !r.description && !r.images?.length) {
        toast.warning("Source checked — choose a recovery path in the import report");
      } else {
        toast.success("Import preview ready — review before saving");
      }
    } catch (e: any) {
      toast.error(e?.message || "Import failed");
    } finally {
      setSingleLoading(false);
    }
  }

  async function saveSingleDraft() {
    if (!singlePreview) return;
    if (!singlePreview.title.trim()) {
      toast.error("Add a product title before saving the draft");
      return;
    }
    setSingleSaving(true);
    try {
      const saved: any = await upsertFn({
        data: {
          title: singlePreview.title.trim(),
          slug: slugify(singlePreview.title),
          description: singlePreview.description.trim(),
          price_cents: Math.max(0, Math.round(singlePreview.price_cents)),
          currency: singlePreview.currency.trim().toUpperCase() || "MYR",
          is_active: false,
          metadata: {
            benefits: singlePreview.benefits,
            limited: false,
            seo_title: singlePreview.seo_title || null,
            seo_description: singlePreview.seo_description || null,
            imported_from: singlePreview.source_url,
            source_brand: singlePreview.brand || null,
            product_type: singlePreview.product_type || null,
            gtin: singlePreview.gtin || null,
            mpn: singlePreview.mpn || null,
          },
        },
      });
      const pid = saved?.id;
      let copiedImages = 0;
      if (pid) {
        let pos = 1;
        for (const url of singlePreview.images) {
          try {
            const branded: any = await brandFn({ data: { url } });
            await addImg({
              data: { product_id: pid, url: branded.plainUrl, position: pos++, alt: "original" },
            });
            copiedImages++;
            if (branded.brandedUrl) {
              await addImg({
                data: {
                  product_id: pid,
                  url: branded.brandedUrl,
                  position: pos++,
                  alt: "ILWIR branded variation",
                },
              });
              copiedImages++;
            }
          } catch {
            // Preserve the draft when one remote image is blocked or disappears.
          }
        }
      }
      onCreated();
      setSingleUrl("");
      setSinglePreview(null);
      toast.success(
        copiedImages > 0
          ? `Draft saved with ${copiedImages} stored image${copiedImages === 1 ? "" : "s"}`
          : "Draft saved — add product media before publishing",
      );
    } catch (e: any) {
      toast.error(e?.message || "Couldn't save import draft");
    } finally {
      setSingleSaving(false);
    }
  }

  async function getPreviewUploadUrl(ext: string, opts?: { contentType?: string; size?: number }) {
    return await getUpload({ data: { ext, ...(opts ?? {}) } as any });
  }

  return (
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      {/* A — Apify dataset */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-amber-200/80">
          <Download className="h-3.5 w-3.5" /> Import from Apify dataset
        </div>
        <p className="mt-1 text-[11px] text-amber-200/60">
          Paste a dataset JSON URL (Shopee · Lazada · AliExpress · Amazon · any actor).
        </p>
        <div className="mt-2 flex gap-2">
          <input
            value={apifyUrl}
            onChange={(e) => setApifyUrl(e.target.value)}
            placeholder="https://api.apify.com/v2/datasets/…/items?format=json"
            className={`${inputCls} flex-1`}
          />
          <button
            type="button"
            onClick={fetchApify}
            disabled={apifyLoading || !apifyUrl}
            className="rounded-full bg-amber-500/20 px-4 py-2 text-xs text-amber-100 ring-1 ring-amber-400/40 hover:bg-amber-500/30 disabled:opacity-50"
          >
            {apifyLoading ? "Fetching…" : "Fetch"}
          </button>
        </div>

        {items && (
          <div className="mt-3 max-h-72 overflow-y-auto rounded-xl border border-amber-500/20 bg-black/30 p-2">
            {items.length === 0 && <p className="p-2 text-xs text-amber-200/60">No items.</p>}
            {items.map((it: any, i: number) => (
              <label
                key={i}
                className="flex cursor-pointer items-start gap-2 rounded-lg p-2 hover:bg-amber-500/5"
              >
                <input
                  type="checkbox"
                  checked={picked.has(i)}
                  onChange={(e) => {
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(i);
                      else next.delete(i);
                      return next;
                    });
                  }}
                  className="mt-1 accent-amber-400"
                />
                {it.images?.[0] ? (
                  <img
                    src={it.images[0]}
                    alt=""
                    className="h-10 w-10 rounded object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded bg-amber-500/10 text-[9px] text-amber-200/60">
                    no img
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-amber-50">
                    {it.title || <span className="text-amber-300">Untitled</span>}
                  </p>
                  <p className="text-[10px] text-amber-200/50">
                    {it.currency} {((it.price_cents ?? 0) / 100).toFixed(2)} ·{" "}
                    {it.images?.length ?? 0} img
                  </p>
                  {(() => {
                    const missing: string[] = [];
                    if (!it.title) missing.push("title");
                    if (!it.description) missing.push("description");
                    if (!it.price_cents) missing.push("price");
                    if (!it.images?.length) missing.push("images");
                    return missing.length ? (
                      <p className="mt-0.5 text-[10px] text-amber-300/80">
                        Missing: {missing.join(" · ")}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[10px] text-emerald-300/70">
                        All fields ok — saves as draft
                      </p>
                    );
                  })()}
                </div>
              </label>
            ))}
          </div>
        )}

        {items && items.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-amber-200/80">
              <input
                type="checkbox"
                checked={autoPolish}
                onChange={(e) => setAutoPolish(e.target.checked)}
                className="accent-amber-400"
              />
              <DiamondIcon className="h-3 w-3" /> Auto-polish with ILWIR voice
            </label>
            <button
              type="button"
              onClick={createSelected}
              disabled={creating || picked.size === 0}
              className="ml-auto rounded-full bg-emerald-500 px-4 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {creating
                ? `Creating ${progress?.done ?? 0}/${progress?.total ?? 0}…`
                : `Import ${picked.size} as drafts`}
            </button>
          </div>
        )}
      </div>

      {/* B — Single URL */}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-emerald-200/80">
          <Download className="h-3.5 w-3.5" /> Import from any website URL
        </div>
        <p className="mt-1 text-[11px] text-emerald-200/60">
          URL → extract → ILWIR polish → media protection → editable draft. Nothing publishes
          automatically.
        </p>
        <div className="mt-2 flex min-w-0 flex-col gap-2 sm:flex-row">
          <input
            value={singleUrl}
            onChange={(e) => {
              setSingleUrl(e.target.value);
              setSinglePreview(null);
            }}
            placeholder="https://brand.com/products/…"
            className={`${inputCls} min-w-0 flex-1`}
          />
          <button
            type="button"
            onClick={fetchSingle}
            disabled={singleLoading || singleSaving || !singleUrl}
            className="min-h-11 shrink-0 rounded-full bg-emerald-500/20 px-4 py-2 text-xs text-emerald-100 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            {singleLoading ? "Building preview…" : "Fetch preview"}
          </button>
        </div>
        <p className="mt-2 text-[10px] text-emerald-200/50">
          Public pages use direct HTML or a public reader. Login/CAPTCHA marketplaces switch to a
          guided dataset or media fallback without inventing facts.
        </p>

        {singlePreview && (
          <div className="mt-4 min-w-0 border-t border-emerald-500/20 pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-50">Review imported draft</p>
                <p className="mt-0.5 break-all text-[10px] text-emerald-200/50">
                  Source: {singlePreview.source_url}
                </p>
                <p className="mt-1 text-[9px] uppercase tracking-widest text-emerald-300/70">
                  {singlePreview.provider} pipeline
                </p>
              </div>
              <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-widest text-emerald-200">
                Draft only
              </span>
            </div>

            {(singlePreview.degraded || singlePreview.message) && (
              <p className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">
                {singlePreview.message ||
                  "The source blocked part of the import. Review every field before saving."}
              </p>
            )}

            {singlePreview.attempts.length > 0 && (
              <div className="mt-3 rounded-xl border border-emerald-500/15 bg-black/25 p-3">
                <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-200/60">
                  Import report
                </p>
                <div className="mt-2 grid gap-2">
                  {singlePreview.attempts.map((attempt, index) => (
                    <div
                      key={`${attempt.stage}-${index}`}
                      className="grid grid-cols-[0.55rem_minmax(0,1fr)] items-start gap-2"
                    >
                      <span
                        className={`mt-1 h-2 w-2 rounded-full ${
                          attempt.status === "success"
                            ? "bg-emerald-400"
                            : attempt.status === "skipped"
                              ? "bg-amber-300"
                              : "bg-rose-400"
                        }`}
                        aria-hidden
                      />
                      <p className="min-w-0 text-[10px] leading-relaxed text-emerald-50/70">
                        <span className="font-semibold capitalize text-emerald-100">
                          {attempt.stage.replaceAll("_", " ")}
                        </span>{" "}
                        · {attempt.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {singlePreview.recovery.length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3">
                <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-amber-200">
                  Finish the draft
                </p>
                <ol className="mt-2 grid gap-1.5 text-[10px] leading-relaxed text-amber-50/75">
                  {singlePreview.recovery.map((step, index) => (
                    <li key={step} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2">
                      <span className="font-semibold text-amber-300">{index + 1}</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="mt-3 grid min-w-0 gap-3">
              <label className="min-w-0 text-[10px] uppercase tracking-widest text-emerald-200/60">
                Product title
                <input
                  value={singlePreview.title}
                  onChange={(e) =>
                    setSinglePreview((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                  }
                  className={`${inputCls} mt-1 w-full min-w-0 normal-case tracking-normal`}
                />
              </label>
              <label className="min-w-0 text-[10px] uppercase tracking-widest text-emerald-200/60">
                Description
                <textarea
                  value={singlePreview.description}
                  onChange={(e) =>
                    setSinglePreview((prev) =>
                      prev ? { ...prev, description: e.target.value } : prev,
                    )
                  }
                  rows={4}
                  className={`${inputCls} mt-1 w-full min-w-0 resize-y normal-case tracking-normal`}
                />
              </label>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
                <label className="min-w-0 text-[10px] uppercase tracking-widest text-emerald-200/60">
                  Price
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={(singlePreview.price_cents / 100).toString()}
                    onChange={(e) =>
                      setSinglePreview((prev) =>
                        prev
                          ? {
                              ...prev,
                              price_cents: Math.max(
                                0,
                                Math.round(Number(e.target.value || 0) * 100),
                              ),
                            }
                          : prev,
                      )
                    }
                    className={`${inputCls} mt-1 w-full min-w-0 normal-case tracking-normal`}
                  />
                </label>
                <label className="min-w-0 text-[10px] uppercase tracking-widest text-emerald-200/60">
                  Currency
                  <input
                    value={singlePreview.currency}
                    maxLength={3}
                    onChange={(e) =>
                      setSinglePreview((prev) =>
                        prev ? { ...prev, currency: e.target.value.toUpperCase() } : prev,
                      )
                    }
                    className={`${inputCls} mt-1 w-full min-w-0 uppercase tracking-normal`}
                  />
                </label>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    ["Product type", "product_type"],
                    ["GTIN", "gtin"],
                    ["MPN", "mpn"],
                  ] as const
                ).map(([label, key]) => (
                  <label
                    key={key}
                    className="min-w-0 text-[10px] uppercase tracking-widest text-emerald-200/60"
                  >
                    {label}
                    <input
                      value={singlePreview[key]}
                      onChange={(e) =>
                        setSinglePreview((prev) =>
                          prev ? { ...prev, [key]: e.target.value } : prev,
                        )
                      }
                      className={`${inputCls} mt-1 w-full min-w-0 normal-case tracking-normal`}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-widest text-emerald-200/60">
                  Selected media
                </p>
                <span className="text-[10px] text-emerald-200/50">
                  {singlePreview.images.length} source image
                  {singlePreview.images.length === 1 ? "" : "s"}
                </span>
              </div>
              {singlePreview.images.length > 0 ? (
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {singlePreview.images.map((url, index) => (
                    <div
                      key={`${url}-${index}`}
                      className="group relative aspect-square min-w-0 overflow-hidden rounded-lg border border-emerald-400/20 bg-black/30"
                    >
                      <img
                        src={url}
                        alt={`Imported product view ${index + 1}`}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSinglePreview((prev) =>
                            prev
                              ? { ...prev, images: prev.images.filter((_, i) => i !== index) }
                              : prev,
                          )
                        }
                        className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/80 text-white ring-1 ring-white/20 hover:bg-rose-500"
                        aria-label={`Remove imported image ${index + 1}`}
                        title="Remove image"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">
                  This marketplace did not expose a usable public image. Upload the real product
                  photos below; ILWIR keeps the draft inactive until its media and price are ready.
                </p>
              )}
              <div className="mt-3 rounded-xl border border-emerald-400/20 bg-black/20 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-100">
                  Add real product photos
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-emerald-100/55">
                  Fast recovery for Shopee, AliExpress, and other login-protected pages. Images are
                  compressed, stored in ILWIR, and remain draft-only.
                </p>
                <div className="mt-3">
                  <StoreImageDrop
                    getSignedUrl={getPreviewUploadUrl}
                    onUploaded={({ publicUrl }) => {
                      setSinglePreview((prev) =>
                        prev && !prev.images.includes(publicUrl)
                          ? { ...prev, images: [...prev.images, publicUrl].slice(0, 8) }
                          : prev,
                      );
                    }}
                    multiple
                    label="Drop product photos here or choose from your device"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-1 text-[10px] text-emerald-100/60">
              <p>
                Saving stores a plain source copy plus an ILWIR-framed catalog variation when the
                source image can be safely fetched.
              </p>
              <p>ILWIR copy and SEO fields are prepared for review in the full product editor.</p>
              <p>
                Variants are not invented. Add real size, color, stock, shipping, and identifiers
                after saving.
              </p>
              {singlePreview.brand && <p>Source brand retained for audit: {singlePreview.brand}</p>}
              {singlePreview.price_cents <= 0 && (
                <p className="text-amber-200">Price is missing. Add it before publishing.</p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setSinglePreview(null)}
                disabled={singleSaving}
                className="min-h-11 rounded-full border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/5 disabled:opacity-50"
              >
                Discard preview
              </button>
              <button
                type="button"
                onClick={saveSingleDraft}
                disabled={singleSaving || !singlePreview.title.trim()}
                className="min-h-11 rounded-full bg-emerald-400 px-5 py-2 text-xs font-semibold text-emerald-950 shadow-[0_10px_30px_rgba(52,211,153,0.2)] hover:bg-emerald-300 disabled:opacity-50"
              >
                {singleSaving ? "Saving draft…" : "Save as draft"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Renders the meta tags + JSON-LD (Product + FAQPage) exactly as the public
 *  product route will output them, so admins can validate SEO before saving. */
function SeoPreviewPanel({ v, hasImage }: { v: any; hasImage: boolean }) {
  const url = `https://ilwirsports.app/product/${v.slug || "your-slug"}`;
  const metaTitle = (v.seo_title && v.seo_title.trim()) || `${v.title || "Untitled"} — ILWIR Store`;
  const metaDesc =
    (v.seo_description && v.seo_description.trim()) ||
    (v.description ?? "").trim().slice(0, 158) ||
    "Shop premium ILWIR sports gear — curated by players, hosts, and clubs.";
  const price = ((Number(v.price_cents) || 0) / 100).toFixed(2);
  const keywords = v.seo_keywords_text
    .split(",")
    .map((s: string) => s.trim())
    .filter(Boolean);
  const cleanFaq = (v.faq ?? []).filter((r: any) => r.q?.trim() && r.a?.trim());
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${url}#product`,
        name: v.title || "Untitled",
        url,
        description: v.description || undefined,
        sku: v.slug,
        brand: { "@type": "Brand", name: "ILWIR" },
        offers: {
          "@type": "Offer",
          url,
          priceCurrency: v.currency || "MYR",
          price,
          availability: "https://schema.org/InStock",
        },
      },
      cleanFaq.length > 0 && {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: cleanFaq.map((f: any) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ].filter(Boolean),
  };
  const titleLen = metaTitle.length;
  const descLen = metaDesc.length;
  return (
    <div className="mt-4 rounded-2xl border border-sky-500/30 bg-sky-500/5 p-3 sm:col-span-2">
      <div className="mb-2 text-[11px] uppercase tracking-widest text-sky-200/80">
        SEO preview — exactly what search engines & social share cards will see
      </div>
      {!hasImage && (
        <div className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-100">
          ⚠ No product image — social previews will fall back to the ILWIR site logo. Add a hero
          image below.
        </div>
      )}
      <div className="rounded-lg bg-black/40 p-3">
        <p className="text-[11px] text-emerald-200/50">Google result</p>
        <p className="mt-1 truncate text-sm text-sky-300">
          {metaTitle}
          <span
            className={`ml-2 text-[10px] ${titleLen > 60 ? "text-rose-300" : "text-emerald-300/60"}`}
          >
            {titleLen}/60
          </span>
        </p>
        <p className="text-[11px] text-emerald-200/40">{url}</p>
        <p className="mt-1 text-xs text-emerald-100/80">
          {metaDesc}
          <span
            className={`ml-2 text-[10px] ${descLen > 160 ? "text-rose-300" : "text-emerald-300/60"}`}
          >
            {descLen}/160
          </span>
        </p>
        {keywords.length > 0 && (
          <p className="mt-1 text-[10px] text-emerald-200/50">keywords: {keywords.join(", ")}</p>
        )}
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-[11px] text-sky-200/80 hover:text-sky-100">
          View JSON-LD (Product{cleanFaq.length > 0 ? " + FAQPage" : ""})
        </summary>
        <pre className="mt-1 max-h-56 overflow-auto rounded-lg bg-black/60 p-2 text-[10px] text-emerald-100/70">
          {JSON.stringify(graph, null, 2)}
        </pre>
      </details>
    </div>
  );
}

/** One-click SEO audit modal — invokes the server-side auditor and lists
 *  every specific issue to fix (SEO title/desc, keywords, FAQ, pillars, image). */
function AuditModal({
  productId,
  productTitle,
  onClose,
}: {
  productId: string;
  productTitle: string;
  onClose: () => void;
}) {
  const auditFn = useServerFn(auditProductSeo);
  const { data, isLoading, error } = useQuery({
    queryKey: ["seo-audit", productId],
    queryFn: () => auditFn({ data: { id: productId } }),
  });
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[95dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-emerald-900/50 bg-[#02080a] p-4 sm:p-6"
      >
        <h3 className="font-display text-lg font-bold text-emerald-50">
          SEO audit — {productTitle}
        </h3>
        {isLoading && <p className="mt-3 text-xs text-emerald-200/60">Auditing…</p>}
        {error && (
          <p className="mt-3 text-xs text-rose-300">{(error as any)?.message ?? "Audit failed"}</p>
        )}
        {data && (
          <>
            <p className="mt-2 text-[11px] text-emerald-200/70">
              {data.counts.errors} error{data.counts.errors === 1 ? "" : "s"} ·{" "}
              {data.counts.warnings} warning{data.counts.warnings === 1 ? "" : "s"}
            </p>
            {data.issues.length === 0 ? (
              <p className="mt-3 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-100">
                ✓ All checks passed — this product is SEO-ready.
              </p>
            ) : (
              <ul className="mt-3 max-h-[60vh] space-y-2 overflow-auto">
                {data.issues.map((iss, i) => (
                  <li
                    key={i}
                    className={`rounded-lg border p-2 text-xs ${iss.severity === "error" ? "border-rose-500/40 bg-rose-500/5 text-rose-100" : "border-amber-500/40 bg-amber-500/5 text-amber-100"}`}
                  >
                    <span className="font-mono text-[10px] uppercase opacity-70">
                      {iss.severity} · {iss.field}
                    </span>
                    <p className="mt-0.5">{iss.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="mt-4 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-full bg-emerald-500/20 px-4 py-1.5 text-xs text-emerald-100 ring-1 ring-emerald-400/30"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/** Confirmation modal shown before Publish. Renders live-vs-draft diffs for
 *  FAQ and pillars so the admin can see exactly what the public page changes
 *  to. Publish button is disabled until the draft actually loads. */
function PublishDiffModal({
  productId,
  productTitle,
  liveProduct,
  getDraft,
  onClose,
  onPublish,
}: {
  productId: string;
  productTitle: string;
  liveProduct: any;
  getDraft: (args: { data: { product_id: string } }) => Promise<any>;
  onClose: () => void;
  onPublish: () => Promise<void>;
}) {
  const { data: draft, isLoading } = useQuery({
    queryKey: ["product-draft-diff", productId],
    queryFn: () => getDraft({ data: { product_id: productId } }),
  });
  const [publishing, setPublishing] = useState(false);
  const liveFaq: Array<{ q: string; a: string }> = Array.isArray(liveProduct?.faq)
    ? liveProduct.faq
    : [];
  const draftFaq: Array<{ q: string; a: string }> = Array.isArray(draft?.faq) ? draft.faq : [];
  const livePillars: any = liveProduct?.pillars ?? {};
  const draftPillars: any = draft?.pillars ?? {};
  const pillarKeys = ["iman", "leadership", "workrate", "ikhlas", "respect"] as const;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[95dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-amber-500/40 bg-[#02080a] p-4 sm:p-6"
      >
        <h3 className="font-display text-lg font-bold text-amber-100">
          Review before publishing — {productTitle}
        </h3>
        <p className="mt-1 text-[11px] text-amber-200/70">
          Confirm the diff below. Publish rewrites the live storefront copy.
        </p>
        {isLoading && <p className="mt-4 text-sm text-emerald-200/60">Loading draft…</p>}
        {!isLoading && !draft && (
          <p className="mt-4 text-sm text-rose-300">No draft found — close and refresh.</p>
        )}
        {draft && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-emerald-900/40 bg-black/30 p-3">
              <p className="text-[10px] uppercase tracking-widest text-emerald-200/60">
                Live (current public page)
              </p>
              <p className="mt-2 text-[11px] font-semibold text-emerald-200">
                FAQ ({liveFaq.length})
              </p>
              {liveFaq.length === 0 ? (
                <p className="text-[11px] text-emerald-200/40">— none —</p>
              ) : (
                <ul className="mt-1 space-y-1.5 text-[11px] text-emerald-100/80">
                  {liveFaq.map((f, i) => (
                    <li key={i}>
                      <b className="text-emerald-200">Q:</b> {f.q}
                      <br />
                      <b className="text-emerald-200">A:</b> {f.a}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11px] font-semibold text-emerald-200">Pillars</p>
              {pillarKeys.map((k) => (
                <p key={k} className="mt-1 text-[11px] text-emerald-100/80">
                  <b className="uppercase text-emerald-200/70">{k}:</b>{" "}
                  {(livePillars as any)?.[k] || (
                    <span className="italic text-emerald-200/40">— empty —</span>
                  )}
                </p>
              ))}
            </div>
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3">
              <p className="text-[10px] uppercase tracking-widest text-amber-200/80">
                Draft (will replace live)
              </p>
              <p className="mt-2 text-[11px] font-semibold text-amber-100">
                FAQ ({draftFaq.length})
              </p>
              {draftFaq.length === 0 ? (
                <p className="text-[11px] text-amber-100/40">— none —</p>
              ) : (
                <ul className="mt-1 space-y-1.5 text-[11px] text-amber-100/90">
                  {draftFaq.map((f, i) => {
                    const same = liveFaq[i]?.q === f.q && liveFaq[i]?.a === f.a;
                    return (
                      <li key={i} className={same ? "opacity-60" : ""}>
                        <b>Q:</b> {f.q}
                        <br />
                        <b>A:</b> {f.a}
                        {!same && <span className="ml-1 text-[9px] text-amber-300">● changed</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-3 text-[11px] font-semibold text-amber-100">Pillars</p>
              {pillarKeys.map((k) => {
                const same =
                  ((livePillars as any)?.[k] ?? "") === ((draftPillars as any)?.[k] ?? "");
                return (
                  <p
                    key={k}
                    className={`mt-1 text-[11px] ${same ? "text-amber-100/60" : "text-amber-50"}`}
                  >
                    <b className="uppercase">{k}:</b>{" "}
                    {(draftPillars as any)?.[k] || (
                      <span className="italic opacity-50">— empty —</span>
                    )}
                    {!same && <span className="ml-1 text-[9px] text-amber-300">● changed</span>}
                  </p>
                );
              })}
            </div>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-full px-4 py-2 text-xs text-emerald-200/60">
            Cancel
          </button>
          <button
            disabled={!draft || publishing}
            onClick={async () => {
              setPublishing(true);
              try {
                await onPublish();
              } finally {
                setPublishing(false);
              }
            }}
            className="rounded-full bg-amber-500 px-5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {publishing ? "Publishing…" : "Confirm & publish"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ReadyChecklist({ products, pendingCount }: { products: any[]; pendingCount: number }) {
  const total = products.length;
  const active = products.filter((p) => p.is_active).length;
  const missingDesc = products.filter((p) => !(p.description ?? "").trim()).length;
  const missingMedia = products.filter(
    (p) => !p.image_url && !p.video_url && !p.images?.length,
  ).length;
  const missingPrice = products.filter((p) => !p.price_cents || p.price_cents <= 0).length;

  const items: Array<{ ok: boolean; label: string; hint: string }> = [
    {
      ok: total > 0,
      label: `${total} product${total === 1 ? "" : "s"} in your catalogue`,
      hint: total === 0 ? "Add your first product to open the store." : "",
    },
    {
      ok: total > 0 && active === total,
      label: `${active} of ${total} live to shoppers`,
      hint: active < total ? `${total - active} still hidden — flip them on when ready.` : "",
    },
    {
      ok: missingDesc === 0 && total > 0,
      label:
        missingDesc === 0
          ? "Every product has a description"
          : `${missingDesc} missing a description`,
      hint: missingDesc > 0 ? "Shoppers skip cards without a short pitch." : "",
    },
    {
      ok: missingMedia === 0 && total > 0,
      label:
        missingMedia === 0
          ? "Every product has an image or video"
          : `${missingMedia} missing media`,
      hint: missingMedia > 0 ? "Add a photo or short video so the card looks premium." : "",
    },
    {
      ok: missingPrice === 0 && total > 0,
      label: missingPrice === 0 ? "Every product has a price" : `${missingPrice} missing a price`,
      hint:
        missingPrice > 0
          ? "Set a price before publishing — free items still need 0 confirmed."
          : "",
    },
    {
      ok: pendingCount === 0,
      label:
        pendingCount === 0
          ? "All SEO drafts are live"
          : `${pendingCount} SEO draft${pendingCount === 1 ? "" : "s"} waiting for review`,
      hint: pendingCount > 0 ? "Open Pending drafts to publish or discard them." : "",
    },
  ];
  const doneCount = items.filter((i) => i.ok).length;

  return (
    <section className="mt-6 rounded-2xl border border-emerald-900/40 bg-black/30 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-emerald-50">Ready checklist</h2>
          <p className="text-[11px] text-emerald-200/60">
            Read-only summary of your catalogue — nothing here publishes anything.
          </p>
        </div>
        <div className="rounded-full border border-emerald-900/50 bg-black/40 px-2.5 py-1 text-[11px] text-emerald-100">
          {doneCount} / {items.length} looking good
        </div>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {items.map((it, i) => (
          <li
            key={i}
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
              it.ok
                ? "border-emerald-900/40 bg-emerald-500/5 text-emerald-100"
                : "border-amber-900/40 bg-amber-500/5 text-amber-100"
            }`}
          >
            <span
              aria-hidden
              className={`mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full ${
                it.ok ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span className="min-w-0">
              <span className="block">{it.label}</span>
              {it.hint && <span className="block text-[11px] text-emerald-200/60">{it.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
