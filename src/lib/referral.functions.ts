// Growth referral loop + free trial.
//
// Design goals (founder's): tracking is legitimate + can NEVER double-count, and
// the reward is granted even if a downstream step (e.g. push notification) fails.
//  - referral_events has UNIQUE(referee_id) → a user is referred exactly once.
//  - The referral insert uses ignoreDuplicates → a replayed/duplicate redeem is a
//    silent no-op (idempotent), never a second reward.
//  - Membership grants go through grant_membership_days() (atomic SQL upsert;
//    stacking never shortens an active window).
//  - notifyUsers() is fire-and-forget and never throws, and we wrap it in try/catch
//    anyway, so a broken push/email path cannot roll back a real referral.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

const TRIAL_DAYS = 7;
// Referrer milestone ladder (fires once each, when the Nth referral lands).
const REFERRER_LADDER: Record<number, { tier: "plus" | "pro"; days: number; label: string }> = {
  1: { tier: "plus", days: 7, label: "First friend joined — 7 days of ILWIR+" },
  3: { tier: "plus", days: 30, label: "3 friends — 1 month of ILWIR+" },
  5: { tier: "plus", days: 14, label: "5 friends — Founding Referrer + 2 more weeks" },
  10: { tier: "pro", days: 30, label: "10 friends — 1 month of ILWIR+ Pro" },
};

/**
 * `referral_events` (table) and `grant_membership_days` (rpc) are created by
 * migration 20260814020000_referral_growth_loop.sql. Supabase's generated
 * types.ts reflects the LIVE prod schema, so both are absent from the typed
 * client until that migration is applied and typegen reruns. Route ONLY those
 * two pending-schema surfaces through this documented loose alias; every other
 * call (profiles, memberships, get_active_membership_tier) stays fully typed.
 */
type PendingSchemaClient = {
  from: (table: "referral_events" | "referral_milestone_grants") => any;
  rpc: (
    fn: "grant_membership_days",
    args: { _user: string; _tier: "plus" | "pro"; _days: number; _ref: string },
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};

/** Start the one-time 7-day ILWIR+ trial for the signed-in user. */
export const startTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Already used a trial? (a memberships row ever created with provider_ref='trial')
    const { data: prior } = await supabaseAdmin
      .from("memberships")
      .select("id")
      .eq("user_id", userId)
      .eq("provider_ref", "trial")
      .limit(1);
    if (prior && prior.length > 0) {
      return { ok: false as const, reason: "trial_used" as const };
    }
    // Already an active paid member at plus+? Don't downgrade the experience.
    const tierResult = await resolveActiveMembershipTier(supabaseAdmin as any, userId);
    if (!tierResult.ok) {
      return { ok: false as const, reason: "membership_unavailable" as const };
    }
    if (tierResult.tier !== "free") {
      return { ok: false as const, reason: "already_member" as const };
    }
    const db = supabaseAdmin as unknown as PendingSchemaClient;
    const { error } = await db.rpc("grant_membership_days", {
      _user: userId,
      _tier: "plus",
      _days: TRIAL_DAYS,
      _ref: "trial",
    });
    if (error) return { ok: false as const, reason: "grant_failed" as const };
    return { ok: true as const, days: TRIAL_DAYS };
  });

/**
 * Redeem a referral link. Called once, right after the referee finishes signup.
 * `referrerId` is the referrer's user id carried in /join?ref=<uuid>.
 */
export const redeemReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ referrerId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const refereeId = (context as { userId: string }).userId;
    const referrerId = data.referrerId;
    if (referrerId === refereeId) return { ok: false as const, reason: "self" as const };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as PendingSchemaClient;

    // Security hardening (R174b): Only genuine new signups (created within 48h)
    // with zero prior membership/trial history may redeem a referral reward.
    const { data: refereeProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, created_at")
      .eq("id", refereeId)
      .maybeSingle();
    const createdAtMs = refereeProfile?.created_at ? Date.parse(refereeProfile.created_at) : NaN;
    const NEW_ACCOUNT_WINDOW_MS = 48 * 60 * 60 * 1000;
    if (!Number.isFinite(createdAtMs) || Date.now() - createdAtMs > NEW_ACCOUNT_WINDOW_MS) {
      return { ok: false as const, reason: "account_too_old" as const };
    }
    const { data: priorMembership } = await supabaseAdmin
      .from("memberships")
      .select("id")
      .eq("user_id", refereeId)
      .limit(1);
    if (priorMembership && priorMembership.length > 0) {
      return { ok: false as const, reason: "already_member" as const };
    }

    // Referrer must be a real profile.
    const { data: refProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, display_name")
      .eq("id", referrerId)
      .maybeSingle();
    if (!refProfile) return { ok: false as const, reason: "bad_code" as const };

    // Record the referral — UNIQUE(referee_id) + ignoreDuplicates makes this
    // idempotent: a replay returns 0 rows and we stop (no second reward).
    const { data: inserted, error: insErr } = await db
      .from("referral_events")
      .upsert(
        { referrer_id: referrerId, referee_id: refereeId },
        { onConflict: "referee_id", ignoreDuplicates: true },
      )
      .select("id");
    if (insErr) return { ok: false as const, reason: "track_failed" as const };
    if (!inserted || inserted.length === 0) {
      return { ok: false as const, reason: "already_referred" as const };
    }

    // Referee reward: the 7-day trial (best-effort; don't block on failure).
    await db.rpc("grant_membership_days", {
      _user: refereeId,
      _tier: "plus",
      _days: TRIAL_DAYS,
      _ref: "referral",
    });
    await db.from("referral_events").update({ referee_rewarded: true }).eq("referee_id", refereeId);

    // Referrer reward: milestone ladder. Grant EVERY reached-but-unclaimed
    // milestone, each claimed atomically via the referral_milestone_grants PK
    // (referrer_id, milestone) — INSERT ... ignoreDuplicates means only the row
    // that actually inserts is granted, so concurrent same-referrer redemptions
    // can never double-grant, and any milestone a prior race skipped is
    // backfilled here. (Replaces the old count(*)-then-grant, which raced with
    // grant_membership_days' non-idempotent stacking.)
    const { count } = await db
      .from("referral_events")
      .select("id", { count: "exact", head: true })
      .eq("referrer_id", referrerId);
    const n = count ?? 0;
    let milestone: { tier: "plus" | "pro"; days: number; label: string } | null = null;
    const reached = Object.keys(REFERRER_LADDER)
      .map(Number)
      .filter((m) => m <= n)
      .sort((a, b) => a - b);
    for (const m of reached) {
      const rung = REFERRER_LADDER[m];
      // Atomic claim: only the caller that inserts the (referrer, milestone) row
      // proceeds to grant. A duplicate claim returns zero rows → skip.
      const { data: claimed, error: claimErr } = await db
        .from("referral_milestone_grants")
        .upsert(
          { referrer_id: referrerId, milestone: m },
          { onConflict: "referrer_id,milestone", ignoreDuplicates: true },
        )
        .select("milestone");
      if (claimErr || !claimed || claimed.length === 0) continue;
      await db.rpc("grant_membership_days", {
        _user: referrerId,
        _tier: rung.tier,
        _days: rung.days,
        _ref: `referral_milestone_${m}`,
      });
      milestone = rung; // remember the highest milestone actually paid this call
    }
    if (milestone) {
      await db
        .from("referral_events")
        .update({ referrer_rewarded: true, milestone_paid: n })
        .eq("referee_id", refereeId);
    }

    // Notify the referrer — push (even app-closed) + email + in-app. Fire-and-
    // forget; a notify failure must never undo the tracking/reward above.
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [referrerId],
        category: "referrals",
        title: "Someone joined with your link 🎉",
        body: milestone
          ? `${milestone.label}. Keep sharing — your squad is growing.`
          : "A friend just joined ILWIR through you. Keep inviting to unlock rewards.",
        url: "/profile",
        source: "referral_redeem",
      });
    } catch {
      // swallowed — the referral is already durably recorded + rewarded.
    }

    return { ok: true as const, referrerReward: milestone?.label ?? null };
  });
