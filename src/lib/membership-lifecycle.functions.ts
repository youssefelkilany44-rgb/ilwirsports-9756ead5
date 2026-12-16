/**
 * Lifecycle helpers used by /membership and /membership/success.
 *
 *  - `getMyMembershipReceiptStatus`: did a receipt email get queued for me
 *    in the last 30 days? Used by the success page to decide between the
 *    "Receipt emailed" and "Receipt saved in Billing" footer copy.
 *  - `getMyEndedMembership`: the most recent paid row whose period has
 *    already ended, if the user is now effectively `free`. Used by /membership
 *    to render the graceful "membership ended" state with a reactivate CTA.
 *    Deliberately does not require the row's `status` to have been flipped to
 *    expired/cancelled/past_due: `get_active_membership_tier` demotes a row the
 *    moment `period_end` passes, and the daily sweep that rewrites `status`
 *    runs at 19:15 UTC, so requiring a flipped status left up to ~19 hours in
 *    which the member had lost access with nothing on the page saying so.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MembershipTier } from "@/lib/membership-perks";

const MEMBERSHIP_TIERS = new Set<MembershipTier>(["free", "plus", "pro", "elite"]);

export const getMyMembershipReceiptStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    try {
      const { data: user } = await supabase.auth.getUser();
      const email = user?.user?.email;
      if (!email) return { sent: false };
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { count } = await supabaseAdmin
        .from("email_send_log")
        .select("id", { count: "exact", head: true })
        .eq("template_name", "membership-receipt")
        .eq("recipient_email", email)
        .neq("status", "failed")
        .gte("created_at" as any, since)
        .limit(1);
      return { sent: (count ?? 0) > 0 };
    } catch {
      return { sent: false };
    }
  });

export interface EndedMembershipInfo {
  tier: MembershipTier;
  endedAt: string;
  cycle: "monthly" | "yearly" | null;
}

export const getMyEndedMembership = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EndedMembershipInfo | null> => {
    const { supabase, userId } = context as any;
    try {
      // Effective tier — if still active/cancelled (within period), no ended state.
      const { data: tierData, error: tierError } = await supabase.rpc(
        "get_active_membership_tier",
        {
          _user_id: userId,
        },
      );
      if (
        tierError ||
        (tierData !== null &&
          (typeof tierData !== "string" || !MEMBERSHIP_TIERS.has(tierData as MembershipTier)))
      ) {
        return null;
      }
      const tier = (tierData as MembershipTier | null) ?? "free";
      if (tier !== "free") return null;

      // 2026-12-15: the strict entitlement gate can reject a row that is still
      // active and inside its period - a sandbox-era entitlement, or a row whose
      // payment proof is missing. Announcing "your PRO has ended" while such a
      // row exists means this banner and the page's own tier read are describing
      // different rows. Say nothing instead of contradicting the read.
      const { data: inPeriodRow } = await supabase
        .from("memberships")
        .select("id")
        .eq("user_id", userId)
        .eq("status", "active")
        .gt("period_end", new Date().toISOString())
        .limit(1)
        .maybeSingle();
      if (inPeriodRow) return null;

      const { data: row } = await supabase
        .from("memberships")
        .select("tier, status, period_end")
        .eq("user_id", userId)
        // `active` is included on purpose: a period that has simply run out
        // is still `active` until the daily sweep flips it. Excluding it made
        // the demotion silent for up to ~19 hours after `period_end`.
        .in("status", ["active", "expired", "cancelled", "past_due"])
        .order("period_end", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      if (!row || !row.period_end) return null;
      // Only show if period_end is in the past.
      if (new Date(row.period_end).getTime() > Date.now()) return null;
      if (row.tier === "free") return null;

      // Best-effort cycle lookup from last intent.
      const { data: intent } = await supabase
        .from("membership_billing_intents")
        .select("cycle")
        .eq("user_id", userId)
        .eq("tier", row.tier)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      return {
        tier: row.tier as MembershipTier,
        endedAt: row.period_end as string,
        cycle: (intent?.cycle as "monthly" | "yearly" | null) ?? null,
      };
    } catch {
      return null;
    }
  });
