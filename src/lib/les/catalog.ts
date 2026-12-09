// Little Egypt Shop (LES) storefront: catalogue access + types.
//
// Truth rules (from the LES Drive playbooks): never invent prices, materials,
// stock, delivery or reviews. Placeholder rows carry
// metadata.les.placeholder=true and price_cents=0; the UI never renders a
// price for them, only a "WhatsApp for the price" affordance.

export const LES_STORE_SLUG = "littleegyptshop";

// Confirmed by Yusuf (2026-12-09): the Little Egypt Shop WhatsApp Business
// number. WhatsApp-first
// is the shop's real sales flow ("WhatsApp us for prices and options").
export const LES_WHATSAPP_NUMBER = "60172242624";

export type LesPaymentRails = { hitpay?: boolean; whatsapp?: boolean; duitnow?: boolean };

export type LesVariant = {
  id: string;
  sku: string | null;
  size: string | null;
  color: string | null;
  price_cents: number | null;
  stock: number;
  sort: number;
};

export type LesProduct = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  price_cents: number;
  currency: string;
  thumb_url: string | null;
  metadata: Record<string, unknown> | null;
  payment_rails?: LesPaymentRails | null;
  variants?: LesVariant[] | null;
};

export type LesMeta = {
  placeholder?: boolean;
  finish_options?: string[];
  size_options?: string[];
  category?: string;
  images?: string[];
  finish_images?: Record<string, string>;
};

export function lesMeta(p: LesProduct | null | undefined): LesMeta {
  const m = p?.metadata;
  if (!m || typeof m !== "object") return {};
  const les = (m as Record<string, unknown>).les;
  if (!les || typeof les !== "object") return {};
  return les as LesMeta;
}

export function lesHasPrice(p: LesProduct): boolean {
  return !lesMeta(p).placeholder && p.price_cents > 0;
}

/** Documented shop-wide options (Little Egypt Shop Facebook: Gold, Rose Gold
 * or Silver finishes; custom colours and sizes). Placeholder rows use these. */
export const LES_FINISH_OPTIONS = ["gold", "rose_gold", "silver"] as const;
export const LES_SIZE_OPTIONS = ["custom"] as const;

export function lesFinishOptions(p: LesProduct): string[] {
  return lesMeta(p).finish_options ?? [...LES_FINISH_OPTIONS];
}
export function lesSizeOptions(p: LesProduct): string[] {
  return lesMeta(p).size_options ?? [...LES_SIZE_OPTIONS];
}

/** Enabled payment rails for the product. Rows pre-dating per-product rails
 * default to the shop's real launch rail: WhatsApp only (LES truth rules). */
export function lesRails(p: LesProduct): Required<LesPaymentRails> {
  const r = p.payment_rails;
  return {
    hitpay: r?.hitpay === true,
    whatsapp: r?.whatsapp !== false,
    duitnow: r?.duitnow === true,
  };
}

/** Variant matching the selected finish/size, when one exists. */
export function lesVariantFor(p: LesProduct, finish: string | null, size: string | null): LesVariant | null {
  const vs = p.variants ?? [];
  if (vs.length === 0) return null;
  const f = finish ?? null;
  const s = size ?? null;
  return (
    vs.find((v) => (v.color ?? null) === f && (v.size ?? null) === s) ??
    vs.find((v) => (v.color ?? null) === f) ??
    vs.find((v) => (v.size ?? null) === s) ??
    null
  );
}

export function lesEffectiveUnitPrice(p: LesProduct, variant: LesVariant | null): number {
  return variant?.price_cents ?? p.price_cents;
}

/** Optional category from metadata (Set 01, Ayatul Kursi, Custom Sets, ...). */
export function lesCategory(p: LesProduct): string | null {
  const c = lesMeta(p).category;
  return typeof c === "string" && c.trim() ? c : null;
}

/** Build the WhatsApp order deep link (wa.me) with a readable order text. */
export function lesWhatsAppLink(lines: string[]): string {
  const text = lines.filter(Boolean).join("\n");
  return `https://wa.me/${LES_WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

/** Preview catalogue: mirrors the draft seed rows so the storefront design is
 * reviewable before real products/prices exist. Only rendered when the page
 * is opened with ?preview=1 and the live catalogue is still empty. */
export const LES_PREVIEW_PRODUCTS: LesProduct[] = [
  { id: "preview-set-01", slug: "les-set-01", title: "Set 01", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-01.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-03", slug: "les-set-03", title: "Set 03", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-03.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-04", slug: "les-set-04", title: "Set 04", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-04.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-05", slug: "les-set-05", title: "Set 05", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-05.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  // Set 06-18: real shop photos from the LES Drive ("MH ISLAM.txt" -> Set
  // folders), confirmed by Yusuf 2026-12-09. Set 02's folder was empty.
  { id: "preview-set-06", slug: "les-set-06", title: "Set 06", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-06.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-07", slug: "les-set-07", title: "Set 07", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-07.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-08", slug: "les-set-08", title: "Set 08", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-08.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-09", slug: "les-set-09", title: "Set 09", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-09.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-10", slug: "les-set-10", title: "Set 10", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-10.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-11", slug: "les-set-11", title: "Set 11", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-11.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-12", slug: "les-set-12", title: "Set 12", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-12.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-13", slug: "les-set-13", title: "Set 13", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-13.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-14", slug: "les-set-14", title: "Set 14", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-14.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-15", slug: "les-set-15", title: "Set 15", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-15.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-16", slug: "les-set-16", title: "Set 16", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-16.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-17", slug: "les-set-17", title: "Set 17", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-17.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
  { id: "preview-set-18", slug: "les-set-18", title: "Set 18", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-18.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } }, payment_rails: { whatsapp: true } },
];

export type LesShippingRate = {
  region: string;
  rate_cents: number;
  free_above_cents: number | null;
  currency: string;
  label: string | null;
};

/** LES delivery terms shown on the product page (owner decision 2026-12-09:
 * pickup/delivery terms are unset, so the PDP shows the shop's current
 * les_shipping_rates exactly as stored). Anon-readable via policy; returns
 * [] when the table or policy is not deployed yet. */
export async function fetchLesShippingRates(): Promise<LesShippingRate[]> {
  try {
    const client = (await import("@/integrations/supabase/client")).supabase;
    const { data, error } = await client
      .from("les_shipping_rates")
      .select("region, rate_cents, free_above_cents, currency, label");
    if (error) return [];
    const rows = (data ?? []) as LesShippingRate[];
    const rank = (r: string) => (r === "MY" ? 0 : r === "SG" ? 1 : r === "BN" ? 2 : 3);
    return rows.sort((a, b) => rank(a.region) - rank(b.region) || a.region.localeCompare(b.region));
  } catch {
    return [];
  }
}

/** Live catalogue from the LES-only public view (anon-readable). Returns null
 * when the view is not deployed yet so callers can fall back to preview. */
export async function fetchLesProducts(): Promise<LesProduct[] | null> {
  try {
    const client = (await import("@/integrations/supabase/client")).supabase;
    const { data, error } = await client
      .from("les_public_products")
      .select("id, slug, title, description, price_cents, currency, thumb_url, metadata, payment_rails, variants")
      .order("sort", { ascending: true });
    if (error) return null;
    return (data ?? []) as LesProduct[];
  } catch {
    return null;
  }
}
