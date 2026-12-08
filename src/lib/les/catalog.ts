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

export type LesProduct = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  price_cents: number;
  currency: string;
  thumb_url: string | null;
  metadata: Record<string, unknown> | null;
};

export type LesMeta = {
  placeholder?: boolean;
  finish_options?: string[];
  size_options?: string[];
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

/** Build the WhatsApp order deep link (wa.me) with a readable order text. */
export function lesWhatsAppLink(lines: string[]): string {
  const text = lines.filter(Boolean).join("\n");
  return `https://wa.me/${LES_WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

/** Preview catalogue: mirrors the draft seed rows so the storefront design is
 * reviewable before real products/prices exist. Only rendered when the page
 * is opened with ?preview=1 and the live catalogue is still empty. */
export const LES_PREVIEW_PRODUCTS: LesProduct[] = [
  { id: "preview-set-01", slug: "les-set-01", title: "Set 01", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-01.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } } },
  { id: "preview-set-03", slug: "les-set-03", title: "Set 03", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-03.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } } },
  { id: "preview-set-04", slug: "les-set-04", title: "Set 04", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-04.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } } },
  { id: "preview-set-05", slug: "les-set-05", title: "Set 05", description: null, price_cents: 0, currency: "MYR", thumb_url: "/les/sets/set-05.webp", metadata: { les: { placeholder: true, finish_options: [...LES_FINISH_OPTIONS], size_options: [...LES_SIZE_OPTIONS] } } },
];

/** Live catalogue from the LES-only public view (anon-readable). Returns null
 * when the view is not deployed yet so callers can fall back to preview. */
export async function fetchLesProducts(): Promise<LesProduct[] | null> {
  try {
    const client = (await import("@/integrations/supabase/client")).supabase;
    const { data, error } = await client
      .from("les_public_products")
      .select("id, slug, title, description, price_cents, currency, thumb_url, metadata")
      .order("sort", { ascending: true });
    if (error) return null;
    return (data ?? []) as LesProduct[];
  } catch {
    return null;
  }
}
