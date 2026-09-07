// Reward-unlock ladder for the storefront. Wires the tiles to REAL
// products flagged with a nullable products.unlock_level. If no products
// carry an unlock_level, the caller shows a graceful empty state.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { levelFromXp } from "@/lib/xp-utils";
import { excludeNonXpReasons } from "@/lib/scoring/xp-reasons";

export type RewardLadderTile = {
  id: string;
  slug: string;
  title: string;
  price_cents: number;
  currency: string;
  image_url: string | null;
  unlock_level: number;
  unlocked: boolean;
};

export type RewardLadderPayload = {
  user_level: number;
  tiles: RewardLadderTile[];
};

export const getRewardLadder = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<RewardLadderPayload> => {
    const { supabase, userId } = context as any;

    // The XP total stays on the caller's client — it is the user's own data and
    // RLS should own it. The catalogue read moves to the service client because
    // migration 20260907040000 revokes products from `authenticated`, and
    // because a reward-ladder product is selected by unlock_level, not by
    // whether it is on the storefront: reading it through the public catalogue
    // view would silently drop rewards the owner has deliberately kept off the
    // shop grid.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [xpRes, prodRes] = await Promise.all([
      excludeNonXpReasons(supabase.from("xp_events").select("amount")).eq("user_id", userId),
      supabaseAdmin
        .from("products")
        .select(
          "id, slug, title, price_cents, currency, unlock_level, product_images(url, position)",
        )
        .eq("is_active", true)
        .not("unlock_level", "is", null)
        .order("unlock_level", { ascending: true })
        .limit(12),
    ]);

    const xp = ((xpRes.data as Array<{ amount: number }> | null) ?? []).reduce(
      (s, r) => s + (Number(r.amount) || 0),
      0,
    );
    const { level } = levelFromXp(xp);

    const tiles: RewardLadderTile[] = ((prodRes.data as any[] | null) ?? []).map((p) => {
      const imgs = (p.product_images ?? [])
        .slice()
        .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
      const unlockLevel = Number(p.unlock_level) || 0;
      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        price_cents: p.price_cents,
        currency: p.currency ?? "MYR",
        image_url: imgs[0]?.url ?? null,
        unlock_level: unlockLevel,
        unlocked: level >= unlockLevel,
      };
    });

    return { user_level: level, tiles };
  });
