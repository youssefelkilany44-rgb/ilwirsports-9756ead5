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
import { getRequestHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { MembershipTier, PerkKey } from "@/lib/membership-perks";
import { hasPerk, requiredTierFor } from "@/lib/membership-perks";

const FREE_MEMBERSHIP = {
  tier: "free" as MembershipTier,
  membership_id: null as string | null,
  period_start: null as string | null,
  ok: false as const,
};

const MEMBERSHIP_TIERS = new Set<MembershipTier>(["free", "plus", "pro", "elite"]);

function normalizeTier(tier: unknown): MembershipTier {
  return typeof tier === "string" && MEMBERSHIP_TIERS.has(tier as MembershipTier)
    ? (tier as MembershipTier)
    : "free";
}

export type MembershipTierResult =
  | { ok: true; tier: MembershipTier }
  | { ok: false; reason: string };

/** Resolve the caller's effective tier from the database, failing closed. */
export async function resolveActiveMembershipTier(
  supabase: {
    rpc: (name: string, args: Record<string, string>) => Promise<{ data: unknown; error: unknown }>;
  },
  userId: string,
): Promise<MembershipTierResult> {
  try {
    const { data, error } = await supabase.rpc("get_active_membership_tier", {
      _user_id: userId,
    });
    if (error) {
      const reason =
        typeof error === "object" && error && "message" in error
          ? String((error as any).message)
          : "Database RPC error resolving membership tier";
      return { ok: false, reason };
    }
    return { ok: true, tier: normalizeTier(data) };
  } catch (err: any) {
    const reason = err?.message ? String(err.message) : "Failed to resolve membership tier";
    return { ok: false, reason };
  }
}

export const getMyMembership = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return FREE_MEMBERSHIP;

    const authHeader = getRequestHeader("authorization");
    if (!authHeader?.startsWith("Bearer ")) return FREE_MEMBERSHIP;
    const token = authHeader.replace("Bearer ", "").trim();
    if (!token) return FREE_MEMBERSHIP;

    const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });

    const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims(token);
    const userId = claimsData?.claims?.sub;
    if (claimsErr || !userId) return FREE_MEMBERSHIP;

    const { data: tierData, error: tierErr } = await supabase.rpc("get_active_membership_tier", {
      _user_id: userId,
    });
    if (tierErr) throw tierErr;
    const tier = normalizeTier(tierData);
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
  } catch (error) {
    console.warn("[membership] getMyMembership fell back to free tier", {
      message: error instanceof Error ? error.message : String(error),
    });
    return FREE_MEMBERSHIP;
  }
});

/**
 * Server-side perk re-check helper. Use inside any gated WRITE server fn:
 *   await requireTier(context, "host.unlimited");
 * Throws (fail-CLOSED) when the caller lacks the perk.
 */
export async function requireTier(context: any, perk: PerkKey): Promise<void> {
  const { supabase, userId } = context;
  const res = await resolveActiveMembershipTier(supabase, userId);
  if (!res.ok) {
    throw new Error(`Membership resolution failed (${res.reason}): cannot verify access to ${perk}`);
  }
  if (!hasPerk(res.tier, perk)) {
    throw new Error(`Upgrade required: ${perk} needs ${requiredTierFor(perk)}+`);
  }
}
