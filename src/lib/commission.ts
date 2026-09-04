/**
 * Commission rate resolver. Tier-discounted; locked at competition creation.
 *   Free / Plus → 10% (1000 bps)
 *   Pro        →  8% (800 bps)
 *   Elite      →  5% (500 bps)
 */
import type { MembershipTier } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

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
  const result = await resolveActiveMembershipTier(supabase, userId);
  if (!result.ok) {
    throw new Error(
      `MEMBERSHIP_RESOLUTION_FAILED: commission rate refused until membership is verified (${result.reason})`,
    );
  }
  return bpsForTier(result.tier);
}

export function formatCommissionPct(bps: number | null | undefined): string {
  if (bps == null) return "0%";
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;
}
