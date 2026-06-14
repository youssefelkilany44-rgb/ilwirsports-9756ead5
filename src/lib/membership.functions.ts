/**
 * Membership server functions.
 *
 * READ-ONLY for app code: returns the caller's effective tier resolved by the
 * SECURITY DEFINER `get_active_membership_tier(uuid)` RPC. Memberships are
 * mutated only via the admin/console paths and the (future) HitPay webhook —
 * never directly from client UI.
 *
 * Fail-OPEN: any error returns `{ tier: "free", ok: false }` so the app never
 * crashes if the row/RPC is missing. Gated WRITES must server-side re-check
 * via `requireTier(perk)` (see below) — fail-CLOSED on writes.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MembershipTier, PerkKey } from "@/lib/membership-perks";
import { hasPerk, requiredTierFor } from "@/lib/membership-perks";

export const getMyMembership = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    try {
      const { data, error } = await supabase.rpc("get_active_membership_tier", {
        _user_id: userId,
      });
      if (error) throw error;
      const tier: MembershipTier = (data as MembershipTier | null) ?? "free";
      return { tier, ok: true as const };
    } catch {
      return { tier: "free" as MembershipTier, ok: false as const };
    }
  });

/**
 * Server-side perk re-check helper. Use inside any gated WRITE server fn:
 *   await requireTier(context, "host.unlimited");
 * Throws (fail-CLOSED) when the caller lacks the perk.
 */
export async function requireTier(context: any, perk: PerkKey): Promise<void> {
  const { supabase, userId } = context;
  const { data } = await supabase.rpc("get_active_membership_tier", {
    _user_id: userId,
  });
  const tier: MembershipTier = (data as MembershipTier | null) ?? "free";
  if (!hasPerk(tier, perk)) {
    throw new Error(`Upgrade required: ${perk} needs ${requiredTierFor(perk)}+`);
  }
}
