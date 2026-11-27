import { StoreShareDiagnostics } from "@/components/admin/StoreShareDiagnostics";
import { InventoryAdjustmentControl } from "./-inventory-adjustment";
import { merchantPhysicalInventory } from "@/lib/store/merchant-product-index";
import { useState, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  addProductImage,
  removeProductImage,
  updateProductImage,
  getProductImageUploadUrl,
  getStoreAssetUploadUrl,
  validateProductImage,
  ensureProductPoster,
  pingSocialScrapers,
  upsertVariant,
  deleteVariant,
  upsertProduct,
} from "@/lib/admin.functions";
import { StoreImageDrop } from "@/components/admin/StoreImageDrop";
import { StoreVideoDrop } from "@/components/admin/StoreVideoDrop";
import { ProductVideo } from "@/components/store/ProductVideo";
import {
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  Star,
  ArrowLeft,
  ArrowRight,
  Download,
  Image as ImageIcon,
  Loader2,
} from "lucide-react";
import { AutoplayDiagnostics } from "./-autoplay-diagnostics";
import { inputCls } from "./-constants";
import {
  defaultImageAlt,
  normalizeSku,
  variantErrorMessage,
} from "@/lib/store-product-editor";

/**
 * D-02 — editable alt text per gallery image. Saves on blur / Enter only when
 * the value changed; empty alt is allowed to be saved (readiness will flag it).
 */
export function ImageAltInput({
  imageId,
  index,
  savedAlt,
  pending,
  onSave,
}: {
  imageId: string;
  index: number;
  savedAlt: string;
  pending: boolean;
  onSave: (alt: string) => void;
}) {
  const [draft, setDraft] = useState(savedAlt);
  const missing = !draft.trim();
  const commit = () => {
    if (draft.trim() !== savedAlt.trim()) onSave(draft);
  };
  return (
    <label className="mt-1 block">
      <span className="sr-only">Alt text for image {index}</span>
      <input
        data-testid={`image-alt-${imageId}`}
        value={draft}
        maxLength={200}
        disabled={pending}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
        placeholder="Alt text"
        title="Describe what this photo shows (used by screen readers, SEO and publish readiness)"
        aria-invalid={missing}
        className={`w-full rounded-lg border bg-card px-2 py-1 text-[10px] text-foreground outline-none focus:border-emerald-500/50 disabled:opacity-60 ${missing ? "border-amber-400/60" : "border-border"}`}
      />
    </label>
  );
}

export function ProductDetails({ product }: { product: any }) {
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

  // The app QueryClient defaults mutations to `throwOnError` (non-auth), which
  // re-throws a failed mutation during render into the route ErrorBoundary.
  // Every editor mutation handles its own error with a toast instead, so the
  // page (and any typed form state) survives a refused write.
  const saveVariant = useMutation({
    mutationFn: (v: any) =>
      upsertV({
        data: {
          ...v,
          product_id: product.id,
          // D-01: blank SKU -> null (server normalises too).
          sku: normalizeSku(v.sku),
          stock: v.id ? undefined : Number(v.stock) || 0,
          price_cents:
            v.price_cents === "" || v.price_cents == null ? null : Number(v.price_cents),
          gtin: v.gtin || null,
          mpn: v.mpn || null,
        },
      }),
    throwOnError: false,
    onSuccess: (_row, vars: any) => {
      refresh();
      // Only reset the "add" row after creating a variant — an inline edit of
      // an existing row must not wipe what the admin is typing in the add row.
      if (!vars?.id) {
        setNv({
          size: "",
          color: "",
          sku: "",
          gtin: "",
          mpn: "",
          stock: 0,
          price_cents: "",
        });
      }
    },
    onError: (e) => {
      toast.error(variantErrorMessage(e));
      // Inline edits are uncontrolled inputs; refetch so they show the saved value.
      refresh();
    },
  });
  const removeVariant = useMutation({
    mutationFn: (id: string) => delV({ data: { id } }),
    throwOnError: false,
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't remove the variant"),
  });
  const removeImage = useMutation({
    mutationFn: (id: string) => rmImg({ data: { id } }),
    throwOnError: false,
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't remove the image"),
  });
  const saveAlt = useMutation({
    mutationFn: ({ id, alt }: { id: string; alt: string }) =>
      updImg({ data: { id, alt: alt.trim() ? alt.trim().slice(0, 200) : null } }),
    throwOnError: false,
    onSuccess: () => {
      toast.success("Alt text saved");
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save alt text"),
  });

  const sortedImages = [...(product.product_images ?? [])].sort(
    (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0),
  );
  const [reordering, setReordering] = useState(false);
  const nextImageIndexRef = useRef(sortedImages.length);
  useEffect(() => {
    nextImageIndexRef.current = sortedImages.length;
  }, [sortedImages.length]);

  async function setPrimary(imgId: string) {
    if (reordering) return;
    setReordering(true);
    try {
      // Renumber so chosen image gets position 0, others increment.
      const others = sortedImages.filter((i: any) => i.id !== imgId);
      await Promise.all([
        updImg({ data: { id: imgId, position: 0 } }),
        ...others.map((img: any, idx: number) =>
          updImg({ data: { id: img.id, position: idx + 1 } }),
        ),
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't set the primary image");
    } finally {
      setReordering(false);
      refresh();
    }
  }

  async function moveImage(imgId: string, dir: -1 | 1) {
    if (reordering) return;
    const idx = sortedImages.findIndex((i: any) => i.id === imgId);
    const swap = sortedImages[idx + dir];
    if (!swap) return;
    setReordering(true);
    try {
      await Promise.all([
        updImg({ data: { id: imgId, position: swap.position ?? idx + dir } }),
        updImg({ data: { id: swap.id, position: sortedImages[idx].position ?? idx } }),
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't reorder images");
    } finally {
      setReordering(false);
      refresh();
    }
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
    throwOnError: false,
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't update spin frames"),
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
    // Without this the app default re-throws into the ErrorBoundary and the
    // inline error banner below could never render.
    throwOnError: false,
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
    <div className="space-y-6 border-t border-border p-4">
      {product.status === "published" && product.is_active === true && product.is_qa_fixture !== true && product.slug && <StoreShareDiagnostics kind="product" slug={product.slug}/> }
      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-muted-foreground">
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
              {merchantPhysicalInventory(product) && (product.inventory_policy == null || ["finite", "preorder"].includes(product.inventory_policy)) ? (
                <InventoryAdjustmentControl variantId={v.id} stock={v.stock} onChanged={() => { void refresh(); }} />
              ) : (
                <span className="text-muted-foreground">On hand: {v.stock ?? "unavailable"}</span>
              )}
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
                type="button"
                onClick={() => removeVariant.mutate(v.id)}
                disabled={removeVariant.isPending}
                title="Remove variant"
                aria-label="Remove variant"
                className="ml-auto rounded-full bg-rose-500/15 p-1.5 text-rose-200 ring-1 ring-rose-400/30 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border p-2">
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
              type="button"
              onClick={() => {
                if (!saveVariant.isPending) saveVariant.mutate(nv);
              }}
              disabled={saveVariant.isPending}
              className="rounded-full bg-emerald-500/20 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30 disabled:opacity-50"
            >
              {saveVariant.isPending && !(saveVariant.variables as any)?.id ? "Adding…" : "Add"}
            </button>
          </div>
        </div>
      </section>

      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-muted-foreground">
          Gallery images
        </h3>
        <p className="mt-1 text-[10px] text-muted-foreground">
          First image is the primary — used as cover. Every image needs alt text describing
          that frame (required to publish).
        </p>
        <div className="mt-3 flex flex-wrap items-start gap-2">
          {sortedImages.map((img: any, idx: number) => (
            <div key={img.id} className="w-28 shrink-0">
              <div className="relative h-24 w-28 overflow-hidden rounded-lg ring-1 ring-emerald-900/40">
                <img src={img.url} alt={img.alt ?? ""} className="h-full w-full object-cover" />
                {idx === 0 && (
                  <span className="absolute left-1 top-1 rounded-full bg-amber-400/90 px-1.5 py-0.5 text-[9px] font-semibold text-amber-950">
                    Primary
                  </span>
                )}
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-card px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => moveImage(img.id, -1)}
                    disabled={idx === 0 || reordering}
                    className="text-foreground disabled:opacity-30"
                    title="Move earlier"
                    aria-label="Move image earlier"
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                  {idx !== 0 && (
                    <button
                      type="button"
                      onClick={() => setPrimary(img.id)}
                      disabled={reordering}
                      className="text-amber-300 disabled:opacity-30"
                      title="Set primary"
                      aria-label="Set as primary image"
                    >
                      <Star className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => moveImage(img.id, 1)}
                    disabled={idx === sortedImages.length - 1 || reordering}
                    className="text-foreground disabled:opacity-30"
                    title="Move later"
                    aria-label="Move image later"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => removeImage.mutate(img.id)}
                  disabled={removeImage.isPending}
                  className="absolute right-1 top-1 rounded-full bg-rose-500/80 p-1 text-white disabled:opacity-50"
                  title="Remove image"
                  aria-label="Remove image"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              <ImageAltInput
                key={`${img.id}:${img.alt ?? ""}`}
                imageId={img.id}
                index={idx + 1}
                savedAlt={img.alt ?? ""}
                pending={saveAlt.isPending && saveAlt.variables?.id === img.id}
                onSave={(alt) => saveAlt.mutate({ id: img.id, alt })}
              />
            </div>
          ))}
          <div className="h-24 w-24">
            <StoreImageDrop
              compact
              multiple
              getSignedUrl={getProductSignedUrl}
              onUploaded={async ({ publicUrl }) => {
                // A multi-file drop reuses this closure, so number images from
                // a ref rather than the (stale) sortedImages length.
                const n = Math.max(nextImageIndexRef.current, sortedImages.length) + 1;
                nextImageIndexRef.current = n;
                await addImg({
                  data: {
                    product_id: product.id,
                    url: publicUrl,
                    position: n,
                    // D-02: default alt so publish readiness can clear; editable below.
                    alt: defaultImageAlt(product.title, n),
                  },
                });
                refresh();
              }}
            />
          </div>
        </div>
      </section>

      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-muted-foreground">
          Product video {product.video_url ? "· uploaded" : ""}
        </h3>
        <p className="mt-1 text-[10px] text-muted-foreground">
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
                <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-card px-3 py-2 text-[11px]">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">
                      {product.primary_media === "video"
                        ? "Video is the cover"
                        : "Set video as cover"}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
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
                        : "bg-transparent text-foreground ring-emerald-700 hover:bg-emerald-900/40"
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
            <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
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
              <div className="flex items-center gap-2 rounded-full bg-card px-3 py-1.5 text-[11px] text-foreground ring-1 ring-emerald-400/30">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Refreshing preview…
              </div>
            </div>
          )}
        </div>
      </section>

      {product.video_url && (
        <section>
          <h3 className="text-[11px] uppercase tracking-widest text-muted-foreground">
            Video cover preview — mobile & desktop
          </h3>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Exactly what shoppers see: 375px iPhone width and a full desktop card. Poster fallback
            shown for reduced-motion users; tap the toggle to hear sound.
          </p>
          <div className="mt-3 grid gap-4 md:grid-cols-[375px_1fr]">
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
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
              <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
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
          <div className="mt-4 rounded-xl border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-foreground">Refresh social preview</p>
                <p className="text-[10px] text-muted-foreground">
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
                className="shrink-0 rounded-full bg-emerald-500/20 px-3 py-1.5 text-[11px] font-medium text-foreground ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-50"
              >
                {rescrapeState.status === "loading" ? "Refreshing…" : "Refresh preview"}
              </button>
            </div>
            {rescrapeState.status === "done" && (
              <p className="mt-2 text-[10px] text-muted-foreground">{rescrapeState.fb}</p>
            )}
          </div>

          <AutoplayDiagnostics />
        </section>
      )}

      <section>
        <h3 className="text-[11px] uppercase tracking-widest text-muted-foreground">
          360° Spin frames ({spinFrames.length})
        </h3>
        <p className="mt-1 text-[10px] text-muted-foreground">
          Drop frames in order. They'll be appended in the order you drop them.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {spinFrames.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="relative h-16 w-16 overflow-hidden rounded ring-1 ring-emerald-900/40"
            >
              <img src={url} alt={`frame ${idx + 1}`} className="h-full w-full object-cover" />
              <span className="absolute left-0 top-0 bg-card px-1 text-[9px] text-foreground">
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
