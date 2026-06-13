// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listProducts, getProduct } from "@/lib/store.functions";
import { getPreviewStorefront, getPreviewProduct } from "@/lib/store-preview.functions";
import type {
  StorefrontProduct,
  StorefrontReview,
  StorefrontSource,
} from "./types";

function normalizeProduct(p: any): StorefrontProduct {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    description: p.description ?? null,
    price_cents: p.price_cents,
    currency: p.currency ?? "USD",
    status: p.status ?? null,
    product_images: (p.product_images ?? []).map((i: any) => ({
      url: i.url,
      position: i.position ?? 0,
    })),
    product_variants: (p.product_variants ?? []).map((v: any) => ({
      id: v.id,
      size: v.size ?? null,
      color: v.color ?? null,
      stock: v.stock ?? 0,
      price_cents: v.price_cents ?? null,
      sku: v.sku ?? null,
    })),
  };
}

export function useStorefrontProducts(source: StorefrontSource) {
  const live = useServerFn(listProducts);
  const preview = useServerFn(getPreviewStorefront);
  return useQuery({
    queryKey: ["storefront", source, "products"],
    queryFn: async (): Promise<StorefrontProduct[]> => {
      if (source === "preview") {
        const res: any = await preview();
        return (res?.products ?? []).map(normalizeProduct);
      }
      const rows: any = await live({ data: { sort: "new", limit: 40 } });
      return (rows ?? []).map(normalizeProduct);
    },
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useStorefrontProduct(source: StorefrontSource, slug: string) {
  const live = useServerFn(getProduct);
  const preview = useServerFn(getPreviewProduct);
  return useQuery({
    queryKey: ["storefront", source, "product", slug],
    queryFn: async (): Promise<{
      product: StorefrontProduct;
      reviews: StorefrontReview[];
    }> => {
      if (source === "preview") {
        const p: any = await preview({ data: { slug } });
        return { product: normalizeProduct(p), reviews: [] };
      }
      const res: any = await live({ data: { slug } });
      return {
        product: normalizeProduct(res.product),
        reviews: (res.reviews ?? []) as StorefrontReview[],
      };
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}
