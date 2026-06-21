/**
 * Commission rate resolver. Tier-discounted; locked at competition creation.
 *   Free / Plus → 10% (1000 bps)
 *   Pro        →  8% (800 bps)
 *   Elite      →  5% (500 bps)
 */
import type { MembershipTier } from "@/lib/membership-perks";

export const DEFAULT_COMMISSION_BPS = 1000;

export function bpsForTier(tier: MembershipTier): number {
  switch (tier) {
    case "elite":
      return 500;
    case "pro":
      return 800;
    case "plus":
    case "free":
    default:
      return 1000;
  }
}

/** Server-side resolver — pass an authenticated supabase client. */
export async function resolveCommissionBpsForOrganizer(
  supabase: any,
  userId: string,
): Promise<number> {
  try {
    const { data } = await supabase.rpc("get_active_membership_tier", {
      _user_id: userId,
    });
    const tier = (data as MembershipTier | null) ?? "free";
    return bpsForTier(tier);
  } catch {
    return DEFAULT_COMMISSION_BPS;
  }
}

export function formatCommissionPct(bps: number | null | undefined): string {
  if (bps == null) return "0%";
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;
}
