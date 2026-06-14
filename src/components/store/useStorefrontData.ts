// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listProducts, getProduct } from "@/lib/store.functions";
import { getPreviewStorefront, getPreviewProduct } from "@/lib/store-preview.functions";
import { getLiveStorefrontContent } from "@/lib/store-public.functions";
import type {
  StorefrontProduct,
  StorefrontReview,
  StorefrontSource,
} from "./types";

function normalizeProduct(p: any): StorefrontProduct {
  const rawSpin = p.spin_frames;
  const spin = Array.isArray(rawSpin)
    ? rawSpin.filter((u: any) => typeof u === "string" && u.length > 0)
    : null;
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
    spin_frames: spin && spin.length > 0 ? spin : null,
    metadata: (p.metadata && typeof p.metadata === "object") ? p.metadata : null,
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

export type StorefrontSection = {
  id: string;
  kind?: string | null;
  headline?: string | null;
  sub?: string | null;
  image_url?: string | null;
  cta_label?: string | null;
  cta_href?: string | null;
  sort?: number | null;
};

export type StorefrontCollection = {
  id: string;
  slug?: string | null;
  title?: string | null;
  image_url?: string | null;
  sort?: number | null;
};

/**
 * Combined storefront home payload: products + collections + sections.
 * Preview reads from getPreviewStorefront (draft/pinned). Live reads products
 * only — collections/sections come back empty until a public-facing fn ships,
 * so the shared <Storefront> renders gracefully in both modes.
 */
export function useStorefrontHome(source: StorefrontSource) {
  const live = useServerFn(listProducts);
  const liveContent = useServerFn(getLiveStorefrontContent);
  const preview = useServerFn(getPreviewStorefront);
  return useQuery({
    queryKey: ["storefront", source, "home"],
    queryFn: async (): Promise<{
      products: StorefrontProduct[];
      collections: StorefrontCollection[];
      sections: StorefrontSection[];
    }> => {
      if (source === "preview") {
        const res: any = await preview();
        return {
          products: (res?.products ?? []).map(normalizeProduct),
          collections: (res?.collections ?? []) as StorefrontCollection[],
          sections: (res?.sections ?? []) as StorefrontSection[],
        };
      }
      const [rows, content] = await Promise.all([
        live({ data: { sort: "new", limit: 40 } }) as Promise<any>,
        liveContent().catch(() => ({ sections: [], collections: [] })) as Promise<any>,
      ]);
      return {
        products: (rows ?? []).map(normalizeProduct),
        collections: (content?.collections ?? []) as StorefrontCollection[],
        sections: (content?.sections ?? []) as StorefrontSection[],
      };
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
