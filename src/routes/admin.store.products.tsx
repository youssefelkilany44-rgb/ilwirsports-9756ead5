import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
} from "@/lib/admin.functions";
import {
  importProductFromUrl,
  importProductsFromApify,
  rehostImageToStore,
  polishProductCopy,
} from "@/lib/product-import.functions";
import { listCollections } from "@/lib/store-admin.functions";
import { Plus, Trash2, ChevronDown, ChevronRight, Star, ArrowLeft, ArrowRight, Download, Sparkles, Image as ImageIcon } from "lucide-react";
import { StoreImageDrop } from "@/components/admin/StoreImageDrop";


export const Route = createFileRoute("/admin/store/products")({ component: ProductsPage });

const inputCls =
  "w-full rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-500/50";

function ProductsPage() {
  const list = useServerFn(listProducts);
  const upsert = useServerFn(upsertProduct);
  const del = useServerFn(deleteProduct);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({ queryKey: ["admin-products"], queryFn: () => list() });
  const [editing, setEditing] = useState<any | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (v: any) => upsert({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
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
              is_active: true,
            })
          }
          className="flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-2 text-sm text-emerald-50 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
        >
          <Plus className="h-4 w-4" /> New product
        </button>
      </div>

      <ImportSourcesPanel onCreated={() => qc.invalidateQueries({ queryKey: ["admin-products"] })} />

      <div className="mt-8 space-y-3">

        {isLoading && <p className="text-emerald-200/50">Loading…</p>}
        {(data ?? []).map((p: any) => (
          <div key={p.id} className="rounded-2xl border border-emerald-900/40 bg-black/40">
            <button
              onClick={() => setExpanded(expanded === p.id ? null : p.id)}
              className="flex w-full items-center justify-between gap-3 p-4 text-left"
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
                </div>
              </div>
              <div className="flex gap-2">
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditing(p);
                  }}
                  className="cursor-pointer rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25"
                >
                  Edit
                </span>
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
            {expanded === p.id && <ProductDetails product={p} />}
          </div>
        ))}
      </div>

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
  const polishFn = useServerFn(polishProductCopy);
  const addImg = useServerFn(addProductImage);
  const { data: collections } = useQuery({
    queryKey: ["admin-collections-options"],
    queryFn: () => listColls(),
  });

  const meta = editing.metadata ?? {};

  const [v, setV] = useState({
    id: editing.id,
    title: editing.title || "",
    slug: editing.slug || "",
    description: editing.description || "",
    price_cents: editing.price_cents ?? 0,
    currency: editing.currency || "MYR",
    is_active: editing.is_active ?? true,
    collection_id: editing.collection_id ?? "",
    benefits_text: Array.isArray(meta.benefits) ? meta.benefits.join(", ") : "",
    limited: !!meta.limited,
    seo_title: meta.seo_title || "",
    seo_description: meta.seo_description || "",
    spin_frames_text: Array.isArray(editing.spin_frames)
      ? (editing.spin_frames as string[]).join("\n")
      : "",
    showSpinAdvanced: false,
  });

  // Imported (not-yet-rehosted) remote image URLs. On save we rehost into
  // store-assets and attach as gallery images so they persist even if the
  // source site removes them.
  const [importedImages, setImportedImages] = useState<string[]>([]);
  const [importUrl, setImportUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  function slugify(s: string) {
    return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  }

  async function runImport() {
    if (!importUrl) return;
    setImporting(true);
    setImportMsg(null);
    try {
      const r: any = await importFn({ data: { url: importUrl } });
      setV((prev) => ({
        ...prev,
        title: prev.title || r.title || "",
        slug: prev.slug || (r.title ? slugify(r.title) : ""),
        description: prev.description || r.description || "",
        price_cents: prev.price_cents || (r.price_cents ?? 0),
        currency: r.currency || prev.currency,
      }));
      if (Array.isArray(r.images) && r.images.length) {
        setImportedImages((prev) => Array.from(new Set([...prev, ...r.images])));
      }
      if (r.degraded) {
        setImportMsg(r.message || "Partial import — fill in manually.");
        toast.warning(r.message || "Partial import");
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
        data: { title: v.title, description: v.description, brand: "" },
      });
      setV((prev) => ({
        ...prev,
        title: out.title || prev.title,
        description: out.description || prev.description,
        seo_title: out.seo_title || prev.seo_title,
        seo_description: out.seo_description || prev.seo_description,
        benefits_text: Array.isArray(out.benefits) && out.benefits.length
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-emerald-900/50 bg-[#02080a] p-6">
        <h2 className="font-display text-xl font-bold text-emerald-50">
          {v.id ? "Edit product" : "New product"}
        </h2>

        {/* Import from URL */}
        <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-amber-200/80">
            <Download className="h-3.5 w-3.5" /> Import from URL
            <span className="ml-auto text-[10px] normal-case tracking-normal text-amber-200/50">
              Best-effort · saves as draft
            </span>
          </div>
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
              <Sparkles className="h-3.5 w-3.5" />
              {polishing ? "Polishing…" : "Improve with AI"}
            </button>
          </div>
          {importMsg && <p className="mt-2 text-[11px] text-amber-200/80">{importMsg}</p>}
          {importedImages.length > 0 && (
            <div className="mt-3">
              <p className="text-[10px] uppercase tracking-widest text-amber-200/60">
                {importedImages.length} imported image{importedImages.length === 1 ? "" : "s"} — rehosted to store on save
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {importedImages.map((u, i) => (
                  <div key={u} className="group relative h-14 w-14 overflow-hidden rounded ring-1 ring-amber-400/30">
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
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">

          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">Title</span>
            <input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">Slug</span>
            <input value={v.slug} onChange={(e) => setV({ ...v, slug: e.target.value })} className={inputCls} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">Price (cents)</span>
            <input
              type="number"
              value={v.price_cents}
              onChange={(e) => setV({ ...v, price_cents: Number(e.target.value) || 0 })}
              className={inputCls}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">Description</span>
            <textarea
              rows={4}
              value={v.description}
              onChange={(e) => setV({ ...v, description: e.target.value })}
              className={inputCls}
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">Collection</span>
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
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">SEO meta title</span>
            <input
              value={v.seo_title}
              onChange={(e) => setV({ ...v, seo_title: e.target.value })}
              className={inputCls}
              placeholder="Falls back to product title"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">SEO meta description</span>
            <textarea
              rows={2}
              value={v.seo_description}
              onChange={(e) => setV({ ...v, seo_description: e.target.value })}
              className={inputCls}
              placeholder="Falls back to product description"
            />
          </label>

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
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onCancel} className="rounded-full px-4 py-2 text-sm text-emerald-200/60">
            Cancel
          </button>
          <button
            onClick={async () => {
              const frames = v.spin_frames_text
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean);
              const benefits = v.benefits_text
                .split(",")
                .map((s: string) => s.trim())
                .filter(Boolean);
              const { spin_frames_text, benefits_text, limited, seo_title, seo_description, showSpinAdvanced, collection_id, ...rest } = v;
              const metadata = {
                ...(editing.metadata ?? {}),
                benefits,
                limited,
                seo_title: seo_title || null,
                seo_description: seo_description || null,
              };
              const saved: any = await onSave({
                ...rest,
                collection_id: collection_id || null,
                spin_frames: frames.length > 0 ? frames : null,
                metadata,
              });
              // Rehost imported images into store-assets + attach to product.
              const productId = saved?.id ?? rest.id;
              if (productId && importedImages.length > 0) {
                let pos = (editing.product_images?.length ?? 0) + 1;
                let ok = 0;
                for (const url of importedImages) {
                  try {
                    const reh: any = await rehostFn({ data: { url } });
                    await addImg({
                      data: { product_id: productId, url: reh.publicUrl, position: pos++ },
                    });
                    ok++;
                  } catch (e: any) {
                    toast.error(`Couldn't rehost ${url.slice(0, 40)}… — ${e?.message ?? "failed"}`);
                  }
                }
                if (ok > 0) toast.success(`Rehosted ${ok} image${ok === 1 ? "" : "s"} to store`);
              }
            }}
            disabled={saving || !v.title || !v.slug}
            className="rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save draft"}
          </button>

        </div>

        {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
      </div>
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
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-products"] });

  const [nv, setNv] = useState({ size: "", color: "", sku: "", stock: 0, price_cents: "" });

  const saveVariant = useMutation({
    mutationFn: (v: any) =>
      upsertV({
        data: {
          ...v,
          product_id: product.id,
          stock: Number(v.stock) || 0,
          price_cents: v.price_cents ? Number(v.price_cents) : null,
        },
      }),
    onSuccess: () => {
      refresh();
      setNv({ size: "", color: "", sku: "", stock: 0, price_cents: "" });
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
      ...others.map((img: any, idx: number) =>
        updImg({ data: { id: img.id, position: idx + 1 } }),
      ),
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

  async function getProductSignedUrl(ext: string) {
    return await getUpload({ data: { ext } });
  }

  return (
    <div className="space-y-6 border-t border-emerald-900/30 p-4">
      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
          Variants & Inventory
        </h3>
        <div className="mt-3 space-y-2">
          {(product.product_variants ?? []).map((v: any) => (
            <div key={v.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-950/30 p-2 text-xs">
              <input
                defaultValue={v.size ?? ""}
                onBlur={(e) =>
                  e.target.value !== (v.size ?? "") && saveVariant.mutate({ ...v, size: e.target.value })
                }
                placeholder="size"
                className={`${inputCls} max-w-[80px]`}
              />
              <input
                defaultValue={v.color ?? ""}
                onBlur={(e) =>
                  e.target.value !== (v.color ?? "") && saveVariant.mutate({ ...v, color: e.target.value })
                }
                placeholder="color"
                className={`${inputCls} max-w-[100px]`}
              />
              <input
                defaultValue={v.sku ?? ""}
                onBlur={(e) =>
                  e.target.value !== (v.sku ?? "") && saveVariant.mutate({ ...v, sku: e.target.value })
                }
                placeholder="sku"
                className={`${inputCls} max-w-[120px]`}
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
            <input value={nv.size} onChange={(e) => setNv({ ...nv, size: e.target.value })} placeholder="size" className={`${inputCls} max-w-[80px]`} />
            <input value={nv.color} onChange={(e) => setNv({ ...nv, color: e.target.value })} placeholder="color" className={`${inputCls} max-w-[100px]`} />
            <input value={nv.sku} onChange={(e) => setNv({ ...nv, sku: e.target.value })} placeholder="sku" className={`${inputCls} max-w-[120px]`} />
            <input type="number" value={nv.stock} onChange={(e) => setNv({ ...nv, stock: Number(e.target.value) || 0 })} placeholder="stock" className={`${inputCls} max-w-[80px]`} />
            <input type="number" value={nv.price_cents} onChange={(e) => setNv({ ...nv, price_cents: e.target.value })} placeholder="price¢" className={`${inputCls} max-w-[100px]`} />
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
        <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">Gallery images</h3>
        <p className="mt-1 text-[10px] text-emerald-200/40">First image is the primary — used as cover.</p>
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
                  <button onClick={() => setPrimary(img.id)} className="text-amber-300" title="Set primary">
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
          360° Spin frames ({spinFrames.length})
        </h3>
        <p className="mt-1 text-[10px] text-emerald-200/40">
          Drop frames in order. They'll be appended in the order you drop them.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {spinFrames.map((url, idx) => (
            <div key={`${url}-${idx}`} className="relative h-16 w-16 overflow-hidden rounded ring-1 ring-emerald-900/40">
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
