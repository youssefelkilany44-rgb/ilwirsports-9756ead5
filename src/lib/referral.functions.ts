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
// The referrer milestone ladder (1, 3, 5, 10 referrals) now lives in
// public.settle_referral_milestones(), which pays it at the moment the referee is
// marked attended. It is deliberately not duplicated here: one definition of what
// a rung is worth, in the place that pays it.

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
    fn: "grant_membership_days" | "settle_referral_milestones",
    args:
      | { _user: string; _tier: "plus" | "pro"; _days: number; _ref: string }
      | { _referee: string },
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
    // 2026-12-15: the gate above is keyed on user_id, and a new signup is a new
    // user id, so the same mailbox could trial again with a plus-address. Claim
    // the folded address before granting. The fold lives in the database
    // (public.trial_email_key) so the stored key and the lookup cannot drift.
    const admin = supabaseAdmin as any;
    let claimedKey: string | null = null;
    try {
      const { data: userRes } = await admin.auth.admin.getUserById(userId);
      const email: string | null = userRes?.user?.email ?? null;
      if (email) {
        const { data: key } = await admin.rpc("trial_email_key", { p_email: email });
        const emailKey = typeof key === "string" && key ? key : null;
        if (emailKey) {
          const { data: claimed } = await admin
            .from("membership_trial_redemptions")
            .upsert(
              { email_key: emailKey, email, user_id: userId },
              { onConflict: "email_key", ignoreDuplicates: true },
            )
            .select("email_key");
          const rows = Array.isArray(claimed) ? claimed : [];
          if (rows.length === 0) {
            // Another account on this mailbox already used the trial.
            return { ok: false as const, reason: "trial_used" as const };
          }
          claimedKey = emailKey;
        }
      }
    } catch {
      // A gate that cannot read the address must not hand out a trial it cannot
      // record; the user_id check above has already run.
      return { ok: false as const, reason: "trial_used" as const };
    }

    const db = supabaseAdmin as unknown as PendingSchemaClient;
    const { error } = await db.rpc("grant_membership_days", {
      _user: userId,
      _tier: "plus",
      _days: TRIAL_DAYS,
      _ref: "trial",
    });
    if (error) {
      // The grant failed, so the address must not stay burned.
      if (claimedKey) {
        await admin.from("membership_trial_redemptions").delete().eq("email_key", claimedKey);
      }
      return { ok: false as const, reason: "grant_failed" as const };
    }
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

    // Referrer reward: paid when the friend actually plays, not here.
    //
    // This block used to run the whole milestone ladder at redeem time. Nothing
    // tied the referee to the referrer, so ten throwaway accounts run through one
    // link paid 81 days of membership. The ladder now settles in one place -
    // public.settle_referral_milestones(), called by the trigger on the
    // attendance flip - so this is usually a no-op returning 0. It stays because
    // a referee can already be attended when they redeem (an existing player
    // following a link after the fact), and that referral is genuine too.
    const { data: settledCount } = await db.rpc("settle_referral_milestones", {
      _referee: refereeId,
    });
    const paidNow = typeof settledCount === "number" ? settledCount : 0;

    if (paidNow > 0) {
      try {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: [referrerId],
          category: "referrals",
          title: "Your friend played 🎉",
          body: "Your referral reward has been added to your membership.",
          url: "/profile",
          source: "referral_redeem",
        });
      } catch {
        // swallowed - the grant is already claimed and paid.
      }
    }

    return { ok: true as const, referrerReward: paidNow > 0, referrerPending: paidNow === 0 };
  });

/**
 * Referral progress for the signed-in referrer, for the invite card.
 *
 * `played` counts referees who attended a session somebody else hosted - the same
 * qualification the settlement trigger uses - so the card can say "waiting" only
 * when it is actually waiting, and never promise a reward the server will not pay.
 */
export const getMyReferralProgress = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: events } = await db
      .from("referral_events")
      .select("referee_id, referrer_rewarded")
      .eq("referrer_id", userId);

    const refereeIds = ((events ?? []) as any[])
      .map((e) => e.referee_id as string)
      .filter(Boolean);
    if (refereeIds.length === 0) {
      return { joined: 0, played: 0, waiting: 0, rewarded: false };
    }

    const { data: attended } = await db
      .from("session_participants")
      .select("user_id, sessions(host_id)")
      .in("user_id", refereeIds)
      .eq("status", "attended");

    const playedIds = new Set<string>();
    for (const row of (attended ?? []) as any[]) {
      const hostId = row?.sessions?.host_id;
      if (hostId && hostId !== row.user_id) playedIds.add(row.user_id as string);
    }

    return {
      joined: refereeIds.length,
      played: playedIds.size,
      waiting: refereeIds.length - playedIds.size,
      rewarded: ((events ?? []) as any[]).some((e) => !!e.referrer_rewarded),
    };
  });
