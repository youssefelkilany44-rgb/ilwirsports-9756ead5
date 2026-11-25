/** Spec037 A32–A48: presentation facts shared by PDP and merchant agents.
 * Product kind is authoritative. Never infer materials, fulfilment, or benefits
 * from the title or from a different SKU.
 */
import { resolveCapabilities, type ProductCapabilityInput } from "@/lib/product-capabilities";

export type MerchandisingProduct = ProductCapabilityInput & {
  product_kind?: string | null;
  billing_model?: string | null;
  metadata?: Record<string, unknown> | null;
  pillars?: unknown;
};
export const PRODUCT_MEDIA_GUIDANCE = {
  master: { width: 1600, height: 2000, aspect: "4:5" },
  minShortEdge: 1200,
  maxBytes: 1_572_864,
  formats: ["webp", "avif"],
  gallery: "Contain complete artwork; use the primary image aspect ratio (bounded 4:5 to 3:2) for stable gallery geometry. Preserve text and details; do not crop or stretch.",
  cardRenditions: [{ width: 640, height: 800 }, { width: 1280, height: 1600 }],
  storageTransform: "Always send BOTH width and height with resize=contain for store artwork. Width-only transforms on this host produced narrow strips (640x2000 instead of 640x800). Use the original if the transform fails. Featured art may use its natural aspect ratio; keep labels outside the artwork.",
  thumbnail: "Use the full product or a purpose-made 4:5 rendition, not a center-cropped square. Keep consistent safe padding. Reserve 8% margin around headline and product; at mobile card size the main promise should remain legible.",
  gallerySequence: ["One clear benefit and genuine product", "Actual product or sample page", "How it works", "Why choose it", "Real evidence or product contents; no invented reviews or endorsements"],
  video: "Provide a truthful poster; expose controls; no unexpected audio or autoplay with reduced motion.",
  alt: "Describe the actual frame, not a guessed product attribute.",
} as const;

export function authoredProductBenefits(metadata: Record<string, unknown> | null | undefined): string[] {
  if (!Array.isArray(metadata?.benefits)) return [];
  return [...new Set(metadata.benefits.flatMap((v: unknown) => typeof v === "string" && v.trim() ? [v.trim()] : []))].slice(0, 8);
}
/** Facts from a merchant-authored digital metadata record, never from a different SKU. */
export function factualProductBenefits(product: MerchandisingProduct): string[] {
  const authored = authoredProductBenefits(product.metadata);
  if (authored.length || product.product_kind !== "digital_download") return authored;
  const m = product.metadata ?? {};
  const facts: string[] = [];
  if (typeof m.dua_count === "number" && Number.isInteger(m.dua_count) && m.dua_count > 0) facts.push(m.dua_count + " Qur’anic duas");
  if (typeof m.page_count === "number" && Number.isInteger(m.page_count) && m.page_count > 0) facts.push(m.page_count + " pages");
  if (Array.isArray(m.levels) && m.levels.length > 0 && m.levels.every(v => typeof v === "string" && v.trim())) facts.push(m.levels.length + " learning levels");
  if (m.asset_format === "application/pdf") facts.push("Digital PDF");
  return facts;
}
/** Split long plain prose at sentence boundaries, preserving the author's wording. */
export function readableProductParagraphs(summary: string): string[] {
  return summary.trim().split(/\n{2,}/).flatMap(paragraph => {
    if (paragraph.length < 240) return [paragraph];
    const sentences = paragraph.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g);
    if (!sentences || sentences.map(s => s.trim()).join(" ") !== paragraph.trim().replace(/\s+/g, " ")) return [paragraph];
    return sentences.map(s => s.trim()).filter(Boolean);
  });
}
export const PILLAR_KEYS = ["iman", "leadership", "workrate", "ikhlas", "respect"] as const;
export function authoredProductPillars(value: unknown): Partial<Record<typeof PILLAR_KEYS[number], string>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  return Object.fromEntries(PILLAR_KEYS.flatMap(key => typeof record[key] === "string" && record[key].trim() ? [[key, record[key].trim()]] : []));
}
export function purchaseJourney(product: MerchandisingProduct, requiresPackage = false): { title: string; description: string }[] {
  const caps = resolveCapabilities(product.product_kind ?? null, product);
  const free = caps.billingModel === "free" || product.billing_model === "free";
  const unknown = [{ title: "Review the item", description: "Check the published terms and available fulfillment before continuing." }];
  if (caps.refused || (!caps.supported && product.product_kind != null)) return unknown;
  if (caps.billingModel === "subscription") return [
    { title: "Review your plan", description: "Check the billing period, recurring price and cancellation terms before confirming." },
    { title: "Manage access", description: "Review your active subscription and renewal status in your account." },
  ];
  if (caps.deliveryMethod === "event_access") return [
    { title: "Review event access", description: "Check dates, eligibility and the access terms." },
    { title: "Confirm your reservation", description: "Follow the published confirmation and access instructions." },
  ];
  switch (product.product_kind) {
    case "digital_download":
      return [
        { title: free ? "Claim your free access" : "Choose your digital item", description: free ? "Confirm your claim. No payment is required." : "Review the file or access details before checkout." },
        { title: "Access confirmation", description: free ? "Keep your confirmation email or order record." : "Access is issued after payment is confirmed." },
        { title: "Open your downloads", description: "Use your library or secure guest receipt. Download limits may apply." },
      ];
    case "external_link":
      return [{ title: "Visit the provider", description: "Review the external destination, its price and its terms before continuing." }];
    case "power_up":
      return [
        { title: "Review the benefit", description: "Check the multiplier and duration shown for this item." },
        { title: free ? "Confirm free access" : "Confirm your purchase", description: free ? "No payment is required." : "Review your total and complete checkout." },
        { title: "Check your account", description: "See the activation status in your account after confirmation." },
      ];
    case "physical":
    case null:
    case undefined:
      return [
        { title: requiresPackage ? "Choose your package" : "Choose your item", description: "Review the available options and any required personalization." },
        { title: free ? "Confirm free item" : "Review your order", description: "Check your delivery details and final total before confirming." },
        { title: "Follow your order", description: "Use your account or secure guest receipt for fulfillment updates." },
      ];
    default:
      return [{ title: "Review the item", description: "Check the published terms and available fulfillment before continuing." }];
  }
}
export function kindDisplayLabel(kind: string | null | undefined): string | null {
  switch(kind) {
    case "digital_download": return "Digital download";
    case "external_link": return "External offer";
    case "power_up": return "XP power-up";
    case "physical": return "Physical product";
    default: return null;
  }
}
