/**
 * Membership server functions.
 *
 * READ-ONLY for app code: returns the caller's effective tier resolved by the
 * SECURITY DEFINER `get_active_membership_tier(uuid)` RPC. Memberships are
 * mutated only via the admin/console paths and the (future) HitPay webhook —
 * never directly from client UI.
 *
 * A failed or unauthenticated read returns `{ tier: null, ok: false }`. The UI
 * must not turn an unavailable membership read into a confirmed Free label.
 * Gated WRITES still server-side re-check via `requireTier(perk)` (see below).
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { MembershipTier, PerkKey } from "@/lib/membership-perks";
import { hasPerk, requiredTierFor } from "@/lib/membership-perks";
import { resolveHitpayCurrentMode } from "@/lib/hitpay-runtime.server";

const MEMBERSHIP_UNAVAILABLE = {
  tier: null as MembershipTier | null,
  membership_id: null as string | null,
  period_start: null as string | null,
  // D8-F2: present on every branch so callers can read them unconditionally.
  status: null as string | null,
  period_end: null as string | null,
  provider: null as string | null,
  provider_ref: null as string | null,
  // Which record produced the tier: the memberships table or the provider
  // ledger. Callers use it to say where a plan comes from.
  tier_source: null as string | null,
  is_trial: false,
  trial_used: false,
  ok: false as const,
  reason: "Membership status unavailable",
};

const MEMBERSHIP_TIERS = new Set<MembershipTier>(["free", "plus", "pro", "elite"]);

function normalizeTier(tier: unknown): MembershipTier | null {
  // A null RPC value is the documented legitimate Free result. Any other
  // unknown payload is an unavailable/invalid membership read, not Free.
  if (tier === null) return "free";
  return typeof tier === "string" && MEMBERSHIP_TIERS.has(tier as MembershipTier)
    ? (tier as MembershipTier)
    : null;
}

export type MembershipTierResult =
  | { ok: true; tier: MembershipTier }
  | { ok: false; reason: string };

type MembershipRpcClient = {
  // Supabase's typed rpc method returns a thenable builder and restricts the
  // function-name generic. Keep this boundary structural so the resolver can
  // be used by both typed clients and small test doubles.
  rpc: (...args: any[]) => PromiseLike<{ data: unknown; error: unknown }>;
};

/** Resolve the caller's effective tier from the database, failing closed. */
export async function resolveActiveMembershipTier(
  supabase: MembershipRpcClient,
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
    const tier = normalizeTier(data);
    return tier ? { ok: true, tier } : { ok: false, reason: "Invalid membership tier response" };
  } catch (err: any) {
    const reason = err?.message ? String(err.message) : "Failed to resolve membership tier";
    return { ok: false, reason };
  }
}

const PROVIDER_TIER_RANK: Record<string, number> = { elite: 4, pro: 3, plus: 2, free: 1 };

/**
 * The provider ledger is the record of what HitPay is actually billing. It is
 * service-role only, so it is read here, on the server, for the verified caller.
 *
 * `get_active_membership_tier` reads the memberships table alone, so a member
 * whose entitlement exists only in this ledger (a webhook that never landed, a
 * memberships row that lapsed while the provider kept billing) reads as Free on
 * their own billing page. This is the second source that stops that.
 */
async function readActiveProviderSubscription(
  userId: string,
): Promise<{ tier: MembershipTier; recurring_billing_id: string | null } | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    // R192: the ledger may only speak for the mode that is live now, and only for a row
    // that has not been superseded. Sandbox-era rows keep status 'active' for ever, and
    // this fallback runs exactly when the authority RPC has already answered Free - so
    // without this a member with no live billing is handed a paid tier by a sandbox row.
    const { mode } = await resolveHitpayCurrentMode();
    const { data, error } = await db
      .from("membership_provider_subscriptions")
      .select("tier,status,recurring_billing_id,membership_billing_intents!inner(payment_mode)")
      .eq("user_id", userId)
      .eq("status", "active")
      .is("superseded_at", null)
      .eq("membership_billing_intents.payment_mode", mode)
      // 2026-12-15 (defect, owner-visible): creating the HitPay object writes the
      // ledger row as status 'active' while its intent is still 'pending', so an
      // abandoned checkout handed the buyer a paid tier. Proven on cleanqa15dec
      // (uid daa5d5d2): sub 92468f4b 'active' on intent 3e5311da 'pending', and
      // the page rendered "YOUR PLAN · PRO" with the tier unbuyable. A row only
      // speaks for an entitlement once its intent completed ('completed' is the
      // only paid terminal status: completed 16, pending 2, failed 17,
      // abandoned 52, cancelled 9 on 2026-12-15).
      .eq("membership_billing_intents.status", "completed");
    if (error || !Array.isArray(data)) return null;
    const rows = (data as Array<{ tier?: unknown; recurring_billing_id?: unknown }>)
      .filter(
        (row): row is { tier: MembershipTier; recurring_billing_id?: unknown } =>
          typeof row.tier === "string" && MEMBERSHIP_TIERS.has(row.tier as MembershipTier),
      )
      .sort((a, b) => (PROVIDER_TIER_RANK[b.tier] ?? 0) - (PROVIDER_TIER_RANK[a.tier] ?? 0));
    const best = rows[0];
    if (!best) return null;
    return {
      tier: best.tier,
      recurring_billing_id:
        typeof best.recurring_billing_id === "string" ? best.recurring_billing_id : null,
    };
  } catch {
    return null;
  }
}

export const getMyMembership = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return MEMBERSHIP_UNAVAILABLE;

    const authHeader = getRequestHeader("authorization");
    if (!authHeader?.startsWith("Bearer ")) return MEMBERSHIP_UNAVAILABLE;
    const token = authHeader.replace("Bearer ", "").trim();
    if (!token) return MEMBERSHIP_UNAVAILABLE;

    const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });

    const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims(token);
    const userId = claimsData?.claims?.sub;
    if (claimsErr || !userId) return MEMBERSHIP_UNAVAILABLE;

    const { data: tierData, error: tierErr } = await supabase.rpc("get_active_membership_tier", {
      _user_id: userId,
    });
    if (tierErr) throw tierErr;
    let tier = normalizeTier(tierData);
    if (!tier) return MEMBERSHIP_UNAVAILABLE;
    // Also resolve which row that effective tier comes from so the
    // Playbook can key its progress to a specific membership cycle.
    let membership_id: string | null = null;
    let period_start: string | null = null;
    // D8-F2: the effective row's own status has to travel with the tier.
    // get_active_membership_tier deliberately counts a `cancelled` row that is
    // still inside its paid period (cancel-at-period-end), so a cancelled Elite
    // row legitimately outranks an active Pro row — but the UI must not render
    // that as "Active". Without the status the badge can only hard-code it.
    let status: string | null = null;
    let period_end: string | null = null;
    let provider: string | null = null;
    let provider_ref: string | null = null;
    let tier_source: "memberships" | "provider" = "memberships";
    if (tier === "free") {
      const ledger = await readActiveProviderSubscription(userId);
      if (ledger) {
        tier = ledger.tier;
        tier_source = "provider";
        provider = "hitpay";
        provider_ref = ledger.recurring_billing_id;
        status = "active";
      }
    }
    const { data: trialRows } = await supabase
      .from("memberships")
      .select("id")
      .eq("user_id", userId)
      .in("provider", ["manual", "gift"])
      // Referral rewards are granted through grant_membership_days with
      // provider_ref "referral" — the same 7-day ILWIR+ trial, a different
      // reference. A trial the app does not recognise is a trial it cannot
      // offer to convert, so both count here.
      .in("provider_ref", ["trial", "referral"])
      .limit(1);
    const trial_used = Array.isArray(trialRows) && trialRows.length > 0;
    if (tier !== "free" && tier_source === "memberships") {
      const { data: row } = await supabase
        .from("memberships")
        .select("id,period_start,status,period_end,provider,provider_ref")
        .eq("user_id", userId)
        .eq("tier", tier)
        .in("status", ["active", "cancelled"])
        .order("period_end", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      membership_id = row?.id ?? null;
      period_start = row?.period_start ?? null;
      status = row?.status ?? null;
      period_end = row?.period_end ?? null;
      provider = row?.provider ?? null;
      provider_ref = row?.provider_ref ?? null;
    }
    const is_trial =
      tier === "plus" &&
      (provider === "manual" || provider === "gift") &&
      (provider_ref === "trial" || provider_ref === "referral") &&
      status === "active";
    return { tier, membership_id, period_start, status, period_end, provider, provider_ref, tier_source, is_trial, trial_used, ok: true as const };
  } catch (error) {
    console.warn("[membership] getMyMembership could not resolve membership", {
      message: error instanceof Error ? error.message : String(error),
    });
    return MEMBERSHIP_UNAVAILABLE;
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
    throw new Error(
      `Membership resolution failed (${res.reason}): cannot verify access to ${perk}`,
    );
  }
  if (!hasPerk(res.tier, perk)) {
    throw new Error(`Upgrade required: ${perk} needs ${requiredTierFor(perk)}+`);
  }
}
