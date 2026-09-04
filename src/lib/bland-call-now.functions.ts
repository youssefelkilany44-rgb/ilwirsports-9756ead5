/**
 * Host trigger: "Call now" — fire AI confirm calls for all still-unconfirmed
 * players right now (don't wait for T-30m). Cost caps + perk gate still
 * enforced inside runPlaceConfirmCall.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasPerk } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { runPlaceConfirmCall, MAX_CALLS_PER_SESSION } from "@/lib/bland-calls.functions";

export const callNowForSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ session_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: session } = await supabase
      .from("sessions")
      .select("id, host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!session) throw new Error("Session not found");
    if ((session as any).host_id !== userId) throw new Error("Forbidden");

    // Perk / trial gate
    const tierResult = await resolveActiveMembershipTier(supabase as any, userId);
    if (!tierResult.ok) {
      throw new Error(
        `MEMBERSHIP_RESOLUTION_FAILED: AI call access cannot be verified (${tierResult.reason})`,
      );
    }
    const tier = tierResult.tier;
    let allowed = hasPerk(tier, "calls.aiConfirm");
    if (!allowed) {
      const { supabaseAdmin: sbAdmin } = await import("@/integrations/supabase/client.server");
      const { data: prof, error: profErr } = await sbAdmin
        .from("profiles")
        .select("ai_call_trial_session_id")
        .eq("id", userId)
        .maybeSingle();
      if (profErr) throw profErr;
      const trial = (prof as any)?.ai_call_trial_session_id ?? null;
      if (trial && trial !== data.session_id) {
        throw new Error("AI Confirm Calls require Pro+. Your free trial was already used.");
      }
      if (!trial) {
        await sbAdmin
          .from("profiles")
          .update({ ai_call_trial_session_id: data.session_id })
          .eq("id", userId);
      }
      allowed = true;
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Pre-flight session cap check (hard stop).
    const { count: alreadyPlaced } = await supabaseAdmin
      .from("session_call_attempts")
      .select("id", { count: "exact", head: true })
      .eq("session_id", data.session_id);
    const remaining = Math.max(0, MAX_CALLS_PER_SESSION - (alreadyPlaced ?? 0));
    if (remaining <= 0) {
      throw new Error(
        `Session call cap reached (${MAX_CALLS_PER_SESSION}). No more AI calls can be placed for this session.`,
      );
    }

    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status, rsvp_status, reconfirmed_at")
      .eq("session_id", data.session_id);

    const targets: string[] = [];
    for (const p of parts ?? []) {
      const pa = p as any;
      if (!pa.user_id) continue;
      if (pa.moderation_status && pa.moderation_status !== "active") continue;
      if (pa.status !== "joined" && pa.status !== "attended") continue;
      const rsvp = (pa.rsvp_status as string) ?? "pending";
      const confirmed = rsvp === "in" || rsvp === "late";
      if (rsvp === "pending" || (confirmed && !pa.reconfirmed_at)) {
        targets.push(pa.user_id);
      }
    }

    // Manual trigger audit.
    try {
      const { logAiCallAudit } = await import("@/lib/ai-call-audit.server");
      await logAiCallAudit({
        actorId: userId,
        sessionId: data.session_id,
        action: "ai_call.trigger.manual",
        metadata: { targets: targets.length, remaining, tier },
      });
    } catch {
      /* best-effort */
    }

    let fired = 0;
    let skipped = 0;
    for (const uid of targets) {
      if (fired >= remaining) break;
      const res = await runPlaceConfirmCall(data.session_id, uid, 1);
      if (res.ok) fired += 1;
      else skipped += 1;
    }
    return {
      ok: true,
      fired,
      skipped,
      considered: targets.length,
      remaining: Math.max(0, remaining - fired),
    };
  });
