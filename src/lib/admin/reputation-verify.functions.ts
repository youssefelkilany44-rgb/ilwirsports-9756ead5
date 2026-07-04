/**
 * Admin reputation verifier — diffs the self-view vs public-view reputation
 * for a given userId so staff can confirm both surfaces resolve to the same
 * canonical compute (axes + OVR + tier).
 *
 * - Self view: direct call to `computeCanonicalReputation` (bypass cache).
 * - Public view: re-runs the same compute through the public gate
 *   (`profiles_private.reputation_public` toggle). When the user has hidden
 *   their reputation, the public view returns `null` and we report that as
 *   "hidden" rather than a mismatch.
 *
 * Returns: stats side-by-side, per-axis diffs, OVR diff, and an overall
 * `ok` flag. A non-empty `mismatches` array is the bug signal.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  computeCanonicalReputation,
  type CanonicalReputationStat,
} from "@/lib/reputation-compute.server";
import { getPublicReputation } from "@/lib/reputation-public.functions";

// Generic error — never leak target existence or DB internals to non-admins.
const FORBIDDEN = "Forbidden";

async function assertAdmin(userId: string) {
  // Canonical role check via the security-definer RPC so the verifier and
  // the rest of the admin surface agree on who counts as an admin.
  const { data, error } = await supabaseAdmin.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || data !== true) throw new Error(FORBIDDEN);
}

export type ReputationVerifyMismatch = {
  field: string;
  self: number | string | null;
  public: number | string | null;
};

export type ReputationVerifyResult = {
  userId: string;
  targetExists: boolean;
  publicHidden: boolean;
  self: {
    ovr: number;
    tier: string;
    stats: CanonicalReputationStat[];
  } | null;
  public: {
    ovr: number;
    tier: string;
    stats: Array<{ key: CanonicalReputationStat["key"]; value: number; label?: string }>;
  } | null;
  diff: Array<{ key: string; selfValue: number | null; publicValue: number | null; equal: boolean }>;
  mismatches: ReputationVerifyMismatch[];
  ok: boolean;
};

// Strict UUID validator — trims input, lowercases, then enforces uuid shape
// so callers can't probe for non-uuid edge cases or whitespace bypasses.
const VerifyInput = z.object({
  userId: z
    .string()
    .trim()
    .toLowerCase()
    .uuid({ message: "userId must be a valid uuid" }),
});

export const verifyReputationParity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => VerifyInput.parse(d))
  .handler(async ({ data, context }): Promise<ReputationVerifyResult> => {
    const { userId: viewerId } = context as any;
    await assertAdmin(viewerId);

    const targetId = data.userId;

    // Existence check
    const { data: target } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("id", targetId)
      .maybeSingle();
    if (!target) {
      return {
        userId: targetId,
        targetExists: false,
        publicHidden: false,
        self: null,
        public: null,
        diff: [],
        mismatches: [],
        ok: false,
      };
    }

    // Privacy gate
    const { data: priv } = await supabaseAdmin
      .from("profiles_private")
      .select("reputation_public")
      .eq("id", targetId)
      .maybeSingle();
    const publicHidden = priv?.reputation_public === false;

    // Self view: direct canonical compute (bypass cache).
    // Public view: invoke the real public-facing resolver used by /u/$handle
    // so this verifier exercises the genuine public code path (privacy gate,
    // shape mapping, tier/OVR resolution) instead of running the internal
    // compute twice.
    const selfRep = await computeCanonicalReputation(supabaseAdmin, targetId, {
      bypassCache: true,
    });
    const publicResp = publicHidden
      ? null
      : await getPublicReputation({ data: { userId: targetId } });

    const selfBlock = {
      ovr: selfRep.ovr,
      tier: selfRep.tier.label,
      stats: selfRep.stats,
    };
    const publicBlock =
      publicResp && publicResp.public
        ? { ovr: publicResp.ovr, tier: publicResp.tier.label, stats: publicResp.stats }
        : null;

    const mismatches: ReputationVerifyMismatch[] = [];
    const diff: ReputationVerifyResult["diff"] = [];

    if (publicBlock) {
      if (selfBlock.ovr !== publicBlock.ovr) {
        mismatches.push({ field: "ovr", self: selfBlock.ovr, public: publicBlock.ovr });
      }
      if (selfBlock.tier !== publicBlock.tier) {
        mismatches.push({ field: "tier", self: selfBlock.tier, public: publicBlock.tier });
      }
      const byKey = new Map(publicBlock.stats.map((s) => [s.key, s.value]));
      for (const s of selfBlock.stats) {
        const pv = byKey.get(s.key);
        const equal = pv === s.value;
        diff.push({ key: s.key, selfValue: s.value, publicValue: pv ?? null, equal });
        if (!equal) {
          mismatches.push({ field: `axis:${s.key}`, self: s.value, public: pv ?? null });
        }
      }
    } else {
      for (const s of selfBlock.stats) {
        diff.push({ key: s.key, selfValue: s.value, publicValue: null, equal: false });
      }
    }

    return {
      userId: targetId,
      targetExists: true,
      publicHidden,
      self: selfBlock,
      public: publicBlock,
      diff,
      mismatches,
      ok: mismatches.length === 0,
    };
  });
