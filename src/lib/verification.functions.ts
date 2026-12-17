/**
 * Verification — Batch 3 auto-verification + celebration.
 *
 * Owner intent: verification is a CELEBRATION of the user's first real
 * commitment to ILWIR, not a gate. `maybeAutoVerify(trigger)` is called
 * from the canonical "real action" paths (QR check-in today; hosting
 * + first-session confirm later) and is idempotent — already-verified
 * users get a noop. The celebration modal fires once on the next app
 * boot and is then sealed by `markVerificationCelebrated`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type VerificationTrigger = "qr_checkin" | "host_confirm" | "first_session" | "manual";

const Trigger = z.enum(["qr_checkin", "host_confirm", "first_session", "manual"]);

const TRIGGER_COPY: Record<VerificationTrigger, { title: string; body: string }> = {
  qr_checkin: {
    title: "You're Verified ✓",
    body: "Your first real check-in earned your ILWIR blue tick.",
  },
  host_confirm: {
    title: "You're Verified ✓",
    body: "Hosting a real session earned your ILWIR blue tick.",
  },
  first_session: {
    title: "You're Verified ✓",
    body: "Creating your first real session earned your ILWIR blue tick.",
  },
  manual: {
    title: "You're Verified ✓",
    body: "ILWIR has verified your account.",
  },
};

/**
 * Idempotently flip is_verified=true on the calling user, stamp the
 * trigger, and drop a `verification_earned` notification. Safe to call
 * from any "real action" handler — already-verified users are a noop.
 */
/**
 * A tick is earned by something the user cannot write. The trigger name arrives
 * from the caller, so on its own it proves nothing: before this, any signed-in
 * user could call maybeAutoVerify with "manual" and grant themselves the badge.
 * Each trigger is now checked against a row only the server can produce.
 */
async function hasVerificationEvidence(
  admin: any,
  userId: string,
  trigger: VerificationTrigger,
): Promise<boolean> {
  try {
    if (trigger === "qr_checkin") {
      const { data } = await admin
        .from("session_participants")
        .select("id")
        .eq("user_id", userId)
        .eq("status", "attended")
        .limit(1);
      return ((data ?? []) as unknown[]).length > 0;
    }
    if (trigger === "first_session") {
      const { data } = await admin.from("sessions").select("id").eq("host_id", userId).limit(1);
      return ((data ?? []) as unknown[]).length > 0;
    }
    if (trigger === "host_confirm") {
      const { data: hosted } = await admin
        .from("sessions")
        .select("id")
        .eq("host_id", userId)
        .limit(200);
      const sessionIds = ((hosted ?? []) as { id: string }[]).map((s) => s.id);
      if (sessionIds.length === 0) return false;
      const { data: attended } = await admin
        .from("session_participants")
        .select("session_id, user_id")
        .in("session_id", sessionIds)
        .eq("status", "attended")
        .neq("user_id", userId);
      const bySession = new Map<string, Set<string>>();
      for (const row of ((attended ?? []) as { session_id: string; user_id: string }[])) {
        const set = bySession.get(row.session_id) ?? new Set<string>();
        set.add(row.user_id);
        bySession.set(row.session_id, set);
      }
      return [...bySession.values()].some((set) => set.size >= 3);
    }
    // "manual" is the platform vouching for an account, so only a platform admin
    // may ask for it.
    const { data: isAdmin } = await admin.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    return isAdmin === true;
  } catch {
    return false;
  }
}

export const maybeAutoVerify = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { trigger: VerificationTrigger }) => z.object({ trigger: Trigger }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("is_verified")
      .eq("id", userId)
      .maybeSingle();
    if (prof?.is_verified) return { newlyVerified: false as const };

    // The trigger is the caller's claim, not evidence. Refuse unless the server
    // can see the thing that earned it.
    const earned = await hasVerificationEvidence(supabaseAdmin, userId, data.trigger);
    if (!earned) {
      // A caller asking for a trigger the server cannot see is worth recording:
      // it is the shape of someone probing a privilege. Nothing happens to the
      // account, and a member who is simply not verified yet sees the usual
      // nothing. Server log only - no user-facing error, no row written.
      console.warn("[verification] trigger evidence missing", {
        userId,
        claimedTrigger: data.trigger,
      });
      return { newlyVerified: false as const, reason: "no_evidence" as const };
    }

    // Service role, because profiles.is_verified is guarded against authenticated
    // writes by the guard trigger; the decision to write is made above.
    const { error: upErr } = await supabaseAdmin
      .from("profiles")
      .update({
        is_verified: true,
        verified_trigger: data.trigger,
        verification_celebrated_at: null,
      })
      .eq("id", userId)
      .eq("is_verified", false);
    if (upErr) throw new Error(upErr.message);

    const copy = TRIGGER_COPY[data.trigger];
    const { createBellNotification } = await import("@/lib/bell-notification.server");
    await createBellNotification({
      userId,
      type: "verification_earned",
      title: copy.title,
      body: copy.body,
      link: "/profile",
      logTag: "verification.earned",
    });

    return { newlyVerified: true as const, trigger: data.trigger };
  });

/**
 * Polled once on app boot. Returns `shouldCelebrate=true` when the user
 * is verified but the celebration has not yet been shown.
 */
export const getMyVerificationCelebration = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data } = await supabase
      .from("profiles")
      .select("is_verified, verification_celebrated_at")
      .eq("id", userId)
      .maybeSingle();
    const shouldCelebrate = !!data?.is_verified && !data?.verification_celebrated_at;
    return {
      shouldCelebrate,
      trigger: "manual" as VerificationTrigger,
    };
  });

/**
 * Seal the celebration so it never replays. Called as soon as the modal
 * opens — even if the user closes early — to keep it strictly one-shot.
 */
export const markVerificationCelebrated = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ verification_celebrated_at: new Date().toISOString() })
      .eq("id", userId)
      .is("verification_celebrated_at", null);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

