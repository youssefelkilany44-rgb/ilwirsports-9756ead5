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
      const { data: tierData, error: tierErr } = await supabase.rpc("get_active_membership_tier", {
        _user_id: userId,
      });
      if (tierErr) throw tierErr;
      const tier: MembershipTier = (tierData as MembershipTier | null) ?? "free";
      // Also resolve which row that effective tier comes from so the
      // Playbook can key its progress to a specific membership cycle.
      let membership_id: string | null = null;
      let period_start: string | null = null;
      if (tier !== "free") {
        const { data: row } = await supabase
          .from("memberships")
          .select("id,period_start")
          .eq("user_id", userId)
          .eq("tier", tier)
          .in("status", ["active", "cancelled"])
          .order("period_end", { ascending: false, nullsFirst: false })
          .limit(1)
          .maybeSingle();
        membership_id = row?.id ?? null;
        period_start = row?.period_start ?? null;
      }
      return { tier, membership_id, period_start, ok: true as const };
    } catch {
      return { tier: "free" as MembershipTier, membership_id: null, period_start: null, ok: false as const };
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
