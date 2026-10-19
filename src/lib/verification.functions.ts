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
export const maybeAutoVerify = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { trigger: VerificationTrigger }) => z.object({ trigger: Trigger }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: prof } = await supabase
      .from("profiles")
      .select("is_verified")
      .eq("id", userId)
      .maybeSingle();
    if (prof?.is_verified) return { newlyVerified: false as const };

    const { error: upErr } = await supabase
      .from("profiles")
      .update({
        is_verified: true,
        verified_trigger: data.trigger,
        verification_celebrated_at: null,
      })
      .eq("id", userId);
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
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("profiles")
      .update({ verification_celebrated_at: new Date().toISOString() })
      .eq("id", userId)
      .is("verification_celebrated_at", null);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
