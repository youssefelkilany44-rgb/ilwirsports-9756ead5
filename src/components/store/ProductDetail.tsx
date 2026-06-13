// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles, ShoppingBag, Check } from "lucide-react";
import { addPreviewCartItem } from "@/lib/store-preview.functions";
import { useStorefrontProduct } from "./useStorefrontData";
import type { StorefrontSource, StorefrontMode } from "./types";

export interface ProductDetailProps {
  slug: string;
  source: StorefrontSource;
  mode: StorefrontMode;
}

export function ProductDetail({ slug, source, mode }: ProductDetailProps) {
  const { data, isLoading, isError, error } = useStorefrontProduct(source, slug);
  const product = data?.product;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const addPreview = useServerFn(addPreviewCartItem);

  const [variantId, setVariantId] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  const add = useMutation({
    mutationFn: async (vid: string) => {
      if (mode === "sandbox") {
        return addPreview({ data: { variant_id: vid, quantity: 1 } });
      }
      // Live cart wiring lands in Phase 2 (real cart functions).
      throw new Error("Live cart coming in Phase 2");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["preview-cart"] });
      setAdded(true);
      setTimeout(() => setAdded(false), 1600);
    },
  });

  if (isLoading) return <p className="p-10 text-mist">Loading…</p>;
  if (isError || !product) {
    return <p className="p-10 text-rose-300">{(error as Error)?.message ?? "Not found"}</p>;
  }

  const images = (product.product_images ?? []).slice().sort((a, b) => a.position - b.position);
  const variants = product.product_variants ?? [];
  const selected = variants.find((v) => v.id === variantId) ?? variants[0];
  const price = selected?.price_cents ?? product.price_cents;
  const heroUrl = activeImage ?? images[0]?.url;
  const cartHref = source === "live" ? "/cart" : "/admin/store/preview/cart";

  return (
    <div className="grid gap-8 px-4 pb-16 pt-6 md:grid-cols-[1.1fr_1fr] md:px-10 md:pt-8">
      <div>
        <div className="aspect-square w-full overflow-hidden rounded-3xl bg-gradient-to-br from-graphite to-card ring-1 ring-border">
          {heroUrl ? (
            <img src={heroUrl} alt={product.title} className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full place-items-center">
              <Sparkles className="h-10 w-10 text-mist" />
            </div>
          )}
        </div>
        {images.length > 1 && (
          <div className="mt-3 flex gap-2 overflow-x-auto">
            {images.map((img, i) => (
              <button
                key={`${img.url}-${i}`}
                onClick={() => setActiveImage(img.url)}
                className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg ring-1 ${
                  (activeImage ?? images[0]?.url) === img.url ? "ring-emerald-400" : "ring-border"
                }`}
              >
                <img src={img.url} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        {product.status && (
          <span className="inline-block rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-200 ring-1 ring-emerald-400/30">
            {product.status}
          </span>
        )}
        <h1 className="mt-3 font-display text-3xl font-black text-pearl md:text-4xl">
          {product.title}
        </h1>
        <p className="mt-2 font-display text-2xl text-emerald-200">
          {product.currency?.toUpperCase()} {(price / 100).toFixed(2)}
        </p>

        {product.description && (
          <p className="mt-4 whitespace-pre-line text-sm text-pearl/70">{product.description}</p>
        )}

        {variants.length > 0 && (
          <div className="mt-6">
            <p className="text-[11px] uppercase tracking-widest text-mist">Choose variant</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {variants.map((v) => {
                const label = [v.size, v.color].filter(Boolean).join(" · ") || v.sku || "Default";
                const out = (v.stock ?? 0) <= 0;
                const isActive = (selected?.id ?? null) === v.id;
                return (
                  <button
                    key={v.id}
                    disabled={out}
                    onClick={() => setVariantId(v.id)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs transition ${
                      isActive
                        ? "border-emerald-400 bg-emerald-500/15 text-pearl"
                        : "border-border text-mist hover:border-emerald-500/40"
                    } ${out ? "opacity-40" : ""}`}
                  >
                    {label} {out && "· out"}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-8 flex gap-3">
          <button
            onClick={() => selected && add.mutate(selected.id)}
            disabled={!selected || (selected?.stock ?? 0) <= 0 || add.isPending}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-emerald-500 px-5 py-3 text-sm font-semibold text-emerald-950 shadow-[0_0_28px_rgba(52,211,153,0.4)] transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {added ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
            {added ? "Added" : mode === "sandbox" ? "Add to sandbox cart" : "Add to cart"}
          </button>
          <button
            onClick={() => navigate({ to: cartHref as any })}
            className="rounded-full border border-border px-5 py-3 text-sm text-pearl hover:bg-emerald-500/10"
          >
            View cart
          </button>
        </div>
        {add.error && <p className="mt-2 text-xs text-rose-400">{(add.error as any).message}</p>}
      </div>
    </div>
  );
}
