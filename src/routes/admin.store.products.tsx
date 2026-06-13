import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  listProducts,
  upsertProduct,
  deleteProduct,
  upsertVariant,
  deleteVariant,
  addProductImage,
  removeProductImage,
  getProductImageUploadUrl,
} from "@/lib/admin.functions";
import { Plus, Trash2, ChevronDown, ChevronRight } from "lucide-react";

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
      setEditing(null);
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
          onSave={(v) => save.mutate(v)}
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
  onSave: (v: any) => void;
  saving: boolean;
  error?: string;
}) {
  const [v, setV] = useState({
    id: editing.id,
    title: editing.title || "",
    slug: editing.slug || "",
    description: editing.description || "",
    price_cents: editing.price_cents ?? 0,
    currency: editing.currency || "MYR",
    is_active: editing.is_active ?? true,
    spin_frames_text: Array.isArray(editing.spin_frames)
      ? (editing.spin_frames as string[]).join("\n")
      : "",
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-2xl rounded-3xl border border-emerald-900/50 bg-[#02080a] p-6">
        <h2 className="font-display text-xl font-bold text-emerald-50">
          {v.id ? "Edit product" : "New product"}
        </h2>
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
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
              360° spin frames — one image URL per line (leave empty to use the standard gallery)
            </span>
            <textarea
              rows={4}
              placeholder="https://…/frame-01.jpg&#10;https://…/frame-02.jpg"
              value={v.spin_frames_text}
              onChange={(e) => setV({ ...v, spin_frames_text: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 sm:col-span-2">
            <span className="text-sm text-emerald-100">Active</span>
            <input
              type="checkbox"
              checked={v.is_active}
              onChange={(e) => setV({ ...v, is_active: e.target.checked })}
              className="accent-emerald-500"
            />
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onCancel} className="rounded-full px-4 py-2 text-sm text-emerald-200/60">
            Cancel
          </button>
          <button
            onClick={() => {
              const frames = v.spin_frames_text
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean);
              const { spin_frames_text, ...rest } = v;
              onSave({ ...rest, spin_frames: frames.length > 0 ? frames : null });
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

  async function uploadImage(file: File) {
    const ext = (file.name.split(".").pop() || "png").toLowerCase();
    const { signedUrl, publicUrl } = await getUpload({ data: { ext } });
    await fetch(signedUrl, { method: "PUT", body: file });
    await addImg({ data: { product_id: product.id, url: publicUrl } });
    refresh();
  }

  return (
    <div className="space-y-6 border-t border-emerald-900/30 p-4">
      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
          Variants & Inventory
        </h3>
        <div className="mt-3 space-y-2">
          {(product.product_variants ?? []).map((v: any) => (
            <div key={v.id} className="flex items-center gap-2 rounded-lg bg-emerald-950/30 p-2 text-xs">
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
        <h3 className="text-[11px] uppercase tracking-widest text-emerald-200/50">Images</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {(product.product_images ?? []).map((img: any) => (
            <div key={img.id} className="relative h-20 w-20 overflow-hidden rounded-lg ring-1 ring-emerald-900/40">
              <img src={img.url} alt="" className="h-full w-full object-cover" />
              <button
                onClick={() => removeImage.mutate(img.id)}
                className="absolute right-1 top-1 rounded-full bg-rose-500/80 p-1 text-white"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-lg border border-dashed border-emerald-900/40 text-emerald-200/50 hover:bg-emerald-500/5">
            <Plus className="h-5 w-5" />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && uploadImage(e.target.files[0])}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
