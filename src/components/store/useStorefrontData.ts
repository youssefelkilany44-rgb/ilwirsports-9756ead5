import { readMediaSlotProjection } from "@/lib/store/product-media-slots";
// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listProducts, getProduct } from "@/lib/store.functions";
import { getPreviewStorefront, getPreviewProduct } from "@/lib/store-preview.functions";
import {
  getLiveStorefrontContent,
  type LiveStorefrontContentError,
} from "@/lib/store-public.functions";
import { parsePublishedProductInput } from "@/lib/product-personalization";
import { safeThemeLink, safeThemeMedia } from "@/lib/store/homepage-theme";
import type {
  StorefrontProduct,
  StorefrontRelated,
  StorefrontReview,
  StorefrontSource,
} from "./types";

/**
 * Exported for testing only. This mapper rebuilds every variant field by field,
 * so a field it does not name is silently dropped — which already killed the
 * badge system once (see the `badges` note below) and made the availability fix
 * inert on every client surface. That failure mode is invisible to a string
 * assertion, so it is covered by a real behaviour test instead:
 * src/test/store-normalize-product.test.ts
 */
export function normalizeProduct(p: any): StorefrontProduct {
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
    currency: p.currency ?? "MYR",
    status: p.status ?? null,
    // Spec 015: carry the kind through instead of coercing everything that is
    // not a power_up to "physical" — that coercion is what made a
    // digital_download render as a shipped jersey. Unknown values stay visible
    // (the resolver refuses them rather than guessing).
    product_kind: (p.product_kind ?? null) as StorefrontProduct["product_kind"],
    preorder: p.preorder === true,
    // Spec 015 capability columns. Named field by field, because this mapper
    // drops anything it does not name (see the note above).
    fulfillment_type: p.fulfillment_type ?? null,
    billing_model: p.billing_model ?? null,
    inventory_policy: p.inventory_policy ?? null,
    delivery_method: p.delivery_method ?? null,
    payment_policy: p.payment_policy ?? null,
    external_url: typeof p.external_url === "string" && p.external_url.length > 0 ? p.external_url : null,
    requires_package: p.requires_package === true,
    free_claim_limit: typeof p.free_claim_limit === "number" ? p.free_claim_limit : null,
    download_limit: typeof p.download_limit === "number" ? p.download_limit : null,
    media_slots: readMediaSlotProjection(p.media_slots),
    product_images: (p.product_images ?? []).map((i: any) => ({
      url: i.url,
      id: typeof i.id === 'string' ? i.id : undefined,
      alt: typeof i.alt === 'string' ? i.alt : null,
      position: i.position ?? 0,
    })),
    thumb_url: typeof p.thumb_url === "string" && p.thumb_url.length > 0 ? p.thumb_url : null,
    product_variants: (p.product_variants ?? []).map((v: any) => ({
      id: v.id,
      size: v.size ?? null,
      color: v.color ?? null,
      stock: v.stock ?? 0,
      // MUST be carried through. This mapper rebuilds each variant field by
      // field, so any field it does not name is silently dropped — which is
      // exactly how the badge system was killed here once before (see the
      // `badges` / `total_stock` note below). Dropping `available` makes every
      // consumer fall back to on-hand `stock`, i.e. it makes the availability
      // fix inert on the grid and the PDP while the server halves still use
      // sellable units — the two would then contradict each other.
      available: typeof v.available === "number" ? v.available : null,
      price_cents: v.price_cents ?? null,
      sku: v.sku ?? null,
      package_id: v.package_id ?? null,
      product_packages: v.product_packages ?? null,
    })),
    spin_frames: spin && spin.length > 0 ? spin : null,
    video_url: typeof p.video_url === "string" && p.video_url.length > 0 ? p.video_url : null,
    video_poster_url:
      typeof p.video_poster_url === "string" && p.video_poster_url.length > 0
        ? p.video_poster_url
        : null,
    video_aspect: typeof p.video_aspect === "number" && p.video_aspect > 0 ? p.video_aspect : null,
    primary_media: p.primary_media === "video" ? "video" : "image",
    metadata: p.metadata && typeof p.metadata === "object" ? p.metadata : null,
    pillars: p.pillars ?? null,
    faq: p.faq ?? null,
    customer_input_schema: p.customer_input_schema == null
      ? null : parsePublishedProductInput(p.customer_input_schema),
    // Honest badges + the real stock count are computed server-side; carry them
    // through so the card can render them. Dropping these here silently killed
    // the whole low_stock/best_seller/sale/new badge system on the grid.
    badges: Array.isArray(p.badges) ? p.badges : null,
    total_stock: typeof p.total_stock === "number" ? p.total_stock : null,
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
    // Spec 016 FR-016-10: owner edits must reach shoppers fast (Shopify-like).
    // The app default is refetchOnMount:false; the storefront opts back in so a
    // revisit or tab focus after staleTime picks up a saved change.
    refetchOnWindowFocus: true,
    refetchOnMount: true,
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
  featured_product_id?: string | null;
  sort?: number | null;
  body?: string;
  ends_at?: string;
  mobile_image_url?: string;
  alignment?: "left" | "center" | "right";
};

export type StorefrontCollection = {
  id: string;
  slug?: string | null;
  title?: string | null;
  image_url?: string | null;
  sort?: number | null;
};

export function normalizeSection(input: unknown): StorefrontSection {
  const s = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const p =
    s.payload && typeof s.payload === "object" ? (s.payload as Record<string, unknown>) : {};
  const kind = s.kind ?? p.kind;
  const alignment = p.alignment;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);
  const endsAt = text(p.ends_at ?? s.ends_at, 64);
  const mobileImage = safeThemeMedia(p.mobile_image_url);
  const body = text(p.body, 2400);
  return {
    id: typeof s.id === "string" ? s.id : "",
    kind: typeof kind === "string" ? kind : null,
    headline: text(p.headline ?? p.title ?? s.headline ?? s.title, 120),
    sub: text(p.subtitle ?? p.sub ?? s.sub, 500),
    image_url: safeThemeMedia(p.image_url || p.hero_url || s.image_url),
    cta_label: text(p.cta_label ?? s.cta_label, 60),
    cta_href: safeThemeLink(p.cta_url || p.cta_href || s.cta_href),
    featured_product_id:
      typeof p.featured_product_id === "string" && /^[0-9a-f-]{36}$/i.test(p.featured_product_id)
        ? p.featured_product_id.toLowerCase()
        : null,
    sort: typeof s.sort === "number" ? s.sort : null,
    ...(endsAt ? { ends_at: endsAt } : {}),
    ...(mobileImage ? { mobile_image_url: mobileImage } : {}),
    ...(body ? { body } : {}),
    ...(alignment === "left" || alignment === "center" || alignment === "right"
      ? { alignment }
      : {}),
  };
}

function normalizeCollection(c: any): StorefrontCollection {
  return {
    id: c.id,
    slug: c.slug ?? null,
    title: c.title ?? null,
    image_url: c.image_url ?? c.hero_url ?? null,
    sort: c.sort ?? null,
  };
}

export type StorefrontHomePayload = {
  products: StorefrontProduct[];
  /** Current public products referenced by released heroes, outside the grid cap. */
  sectionProducts?: StorefrontProduct[];
  /** Partial homepage failure: the independently read public catalog remains usable. */
  contentError?: LiveStorefrontContentError;
  collections: StorefrontCollection[];
  sections: StorefrontSection[];
};

/** R224: one shared public projection for server-rendered catalog and client
 * query. No parallel pricing, availability, badges or visibility logic. */
export function normalizeLiveStorefrontHome(
  rows: unknown,
  content: unknown,
): StorefrontHomePayload {
  const home =
    content && typeof content === "object" && !Array.isArray(content)
      ? (content as {
          collections?: unknown;
          sections?: unknown;
          section_products?: unknown;
          content_error?: unknown;
        })
      : {};
  const productRows = Array.isArray(rows) ? rows : [];
  const collections = Array.isArray(home.collections) ? home.collections : [];
  const sections = Array.isArray(home.sections) ? home.sections : [];
  const failure =
    home.content_error && typeof home.content_error === "object"
      ? (home.content_error as { stage?: unknown })
      : null;
  const stage = failure?.stage;
  const unavailable =
    home.content_error != null || !Array.isArray(home.sections) || !Array.isArray(home.collections);
  return {
    products: productRows.map(normalizeProduct),
    ...(unavailable
      ? {
          contentError: {
            code: "homepage_unavailable" as const,
            stage:
              stage === "deployment" || stage === "version" || stage === "references"
                ? stage
                : ("transport" as const),
          },
        }
      : {}),
    ...(Array.isArray(home.section_products)
      ? { sectionProducts: home.section_products.map(normalizeProduct) }
      : {}),
    collections: collections.map(normalizeCollection),
    sections: sections.map(normalizeSection),
  };
}

/** A secondary read must never hold a primary surface hostage. */
function withDeadline<T>(work: Promise<T>, ms: number, fallback: () => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      try { resolve(fallback()); } catch (err) { reject(err); }
    }, ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); try { resolve(fallback()); } catch (err) { reject(err); } },
    );
  });
}

const HOMEPAGE_CONTENT_DEADLINE_MS = 6000;
const CATALOGUE_DEADLINE_MS = 15000;

/** Same partial-failure semantics for SSR and browser reads. Catalog failures
 * still reject; unavailable homepage content never becomes an empty success. */
export async function fetchLiveStorefrontHome(
  live: (args: {
    data: { sort: "new"; limit: number };
  }) => Promise<unknown> = listProducts as never,
  liveContent: () => Promise<unknown> = getLiveStorefrontContent as never,
): Promise<StorefrontHomePayload> {
  const degradedContent = () => ({
    sections: [],
    collections: [],
    content_error: { code: "homepage_unavailable" as const, stage: "transport" as const },
  });
  const contentRead = withDeadline(
    Promise.resolve().then(() => liveContent()),
    HOMEPAGE_CONTENT_DEADLINE_MS,
    degradedContent,
  );
  const catalogueRead = withDeadline(
    live({ data: { sort: "new", limit: 40 } }),
    CATALOGUE_DEADLINE_MS,
    () => { throw new Error("catalogue_unavailable"); },
  );
  const [rows, content] = await Promise.all([catalogueRead, contentRead]);
  return normalizeLiveStorefrontHome(rows, content);
}

/**
 * Combined storefront home payload: products + collections + sections.
 * Preview reads from getPreviewStorefront (draft/pinned). Live combines the
 * public catalog grid with released sections and their current public product
 * references, using the same payload normalization for SSR and the browser.
 */
export function useStorefrontHome(source: StorefrontSource, initialHome?: StorefrontHomePayload | null) {
  const live = useServerFn(listProducts);
  const liveContent = useServerFn(getLiveStorefrontContent);
  const preview = useServerFn(getPreviewStorefront);
  return useQuery({
    queryKey: ["storefront", source, "home"],
    queryFn: async (): Promise<StorefrontHomePayload> => {
      if (source === "preview") {
        const res: any = await preview();
        return {
          products: (res?.products ?? []).map(normalizeProduct),
          collections: (res?.collections ?? []).map(normalizeCollection),
          sections: (res?.sections ?? []).map(normalizeSection),
        };
      }
      return fetchLiveStorefrontHome(live, liveContent);
    },
    // Only public LIVE data may seed the public store. Preview/draft views
    // still use their own authenticated query and must never be mixed.
    initialData: source === "live" ? (initialHome ?? undefined) : undefined,
    // Failed SSR content must retry on mount instead of being fresh for a minute.
    staleTime: (query) => (query.state.data?.contentError ? 0 : 60_000),
    gcTime: 5 * 60_000,
    // Spec 016 FR-016-10: owner edits must reach shoppers fast (Shopify-like).
    // The app default is refetchOnMount:false; the storefront opts back in so a
    // revisit or tab focus after staleTime picks up a saved change.
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });
}

export type StorefrontProductData = {
  product: StorefrontProduct;
  reviews: StorefrontReview[];
  related: StorefrontRelated[];
};

export const storefrontProductKey = (source: StorefrontSource, slug: string) =>
  ["storefront", source, "product", slug] as const;

/**
 * The live PDP read, shared by the hook and the route loader. The loader starts
 * it in parallel with the SEO read so a product tap does not wait for SEO and
 * THEN for the product (live 2026-10-12: buy button at ~3.1 s).
 */
export async function fetchLiveStorefrontProduct(
  slug: string,
  live: (args: { data: { slug: string } }) => Promise<unknown> = getProduct as never,
): Promise<StorefrontProductData> {
  const res: any = await live({ data: { slug } });
  return {
    product: normalizeProduct(res.product),
    reviews: (res.reviews ?? []) as StorefrontReview[],
    related: ((res.related ?? []) as any[]).map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      price_cents: r.price_cents,
      currency: r.currency ?? "MYR",
      product_images: (r.product_images ?? []).map((i: any) => ({
        url: i.url,
        position: i.position ?? 0,
      })),
    })),
  };
}

export function useStorefrontProduct(
  source: StorefrontSource,
  slug: string,
  initial?: StorefrontProductData | null,
) {
  const live = useServerFn(getProduct);
  const preview = useServerFn(getPreviewProduct);
  return useQuery({
    queryKey: storefrontProductKey(source, slug),
    // Server-rendered first paint: the route loader hands over the same read so
    // the HTML a crawler receives carries the real product. staleTime 0 plus
    // refetchOnMount still revalidate on the client, so a price never goes stale.
    initialData: initial ?? undefined,
    initialDataUpdatedAt: 0,
    queryFn: async (): Promise<StorefrontProductData> => {
      if (source === "preview") {
        const p: any = await preview({ data: { slug } });
        return { product: normalizeProduct(p), reviews: [], related: [] };
      }
      return fetchLiveStorefrontProduct(slug, live as never);
    },
    staleTime: 0,
    // MCP edits happen outside this browser's QueryClient. Revalidate on the
    // next product read/mount instead of treating an old price as fresh.
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });
}

