/**
 * Reward email showcase (owner decision 2026-12-05): the claim confirmation
 * and the 14-day reward reminder present the reward code WITH the paid
 * catalog — product photos in premium gold framing, pulled from the RECENTLY
 * UPDATED paid products at send time so the emails always show the merchant's
 * freshest catalog work. XP power-ups never get photos in email: they are a
 * text mention only.
 *
 * Strictly decorative: any catalog read failure returns an empty showcase and
 * never blocks a receipt or a reminder. Reads go through the public catalog
 * views, so no cost, stock-reservation or staff-only field can leak into an
 * email.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { emailOptimizedImageUrl } from "@/lib/img";

export type RewardShowcaseItem = {
  name: string;
  slug: string;
  imageUrl: string;
  alt: string;
};
export type RewardShowcase = {
  /** Paid physical/digital products with a photo, most recently updated first. */
  featured: RewardShowcaseItem[];
  /** XP power-up names for the text-only mention. */
  powerUpNames: string[];
};

export const EMPTY_REWARD_SHOWCASE: RewardShowcase = { featured: [], powerUpNames: [] };

export function rewardShowcaseIsEmpty(showcase: RewardShowcase): boolean {
  return showcase.featured.length === 0 && showcase.powerUpNames.length === 0;
}

export async function fetchRewardShowcase(limit = 3): Promise<RewardShowcase> {
  try {
    const { data: products } = await supabaseAdmin
      .from("store_public_products")
      .select("id, title, slug, price_cents, product_kind, updated_at")
      .order("updated_at", { ascending: false })
      .limit(25);
    const paid = (products ?? []).filter(
      (p: any) =>
        typeof p?.price_cents === "number" && p.price_cents > 0 && p.slug && p.title,
    );
    const photoCandidates = paid.filter((p: any) => p.product_kind !== "power_up");
    const powerUpNames = paid
      .filter((p: any) => p.product_kind === "power_up")
      .slice(0, 3)
      .map((p: any) => String(p.title));
    if (!photoCandidates.length) return { featured: [], powerUpNames };
    const { data: images } = await supabaseAdmin
      .from("store_public_product_images")
      .select("product_id, url, alt, position")
      .in(
        "product_id",
        photoCandidates.map((p: any) => p.id),
      )
      .order("position", { ascending: true });
    const firstByProduct = new Map<string, { url: string; alt: string }>();
    for (const img of (images ?? []) as any[]) {
      // Emails can only load absolute URLs; anything else is skipped.
      if (
        img?.product_id &&
        typeof img?.url === "string" &&
        img.url.startsWith("https://") &&
        !firstByProduct.has(img.product_id)
      ) {
        firstByProduct.set(String(img.product_id), {
          url: img.url,
          alt: typeof img.alt === "string" ? img.alt : "",
        });
      }
    }
    const featured: RewardShowcaseItem[] = [];
    for (const p of photoCandidates) {
      if (typeof p.id !== "string") continue;
      const img = firstByProduct.get(p.id);
      if (!img) continue;
      featured.push({
        name: String(p.title),
        slug: String(p.slug),
        // Mail clients fetch the raw URL: right-size it (1000w q80 via the
        // render endpoint, or the local .webp sibling) so receipts stay fast
        // on mobile data while staying crisp on retina screens.
        imageUrl: emailOptimizedImageUrl(img.url),
        alt: img.alt || String(p.title),
      });
      if (featured.length >= limit) break;
    }
    return { featured, powerUpNames };
  } catch {
    return EMPTY_REWARD_SHOWCASE;
  }
}
