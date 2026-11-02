import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { MembershipTier } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

/** Resolve only the host of a session visible to the caller's RLS-scoped client. */
export async function loadSessionMeta(
  supabase: SupabaseClient<Database>,
  sessionId: string,
  callerId: string,
  scope: "view" | "control" | "host" | "host_metadata",
): Promise<{
  title: string | null;
  host_id: string | null;
  status: string | null;
  is_golden: boolean;
  host_tier: MembershipTier | null;
  host_trial_session: string | null;
  caller_can_control: boolean;
  sport: string | null;
  sport_id: string | null;
  flex_match_id: string | null;
  start_at: string | null;
  end_at: string | null;
}> {
  const { data: s, error: sessionError } = await supabase
    .from("sessions")
    .select("title,host_id,status,is_golden,sport_id,flex_match_id,start_at,end_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionError || !s) throw new Error("SESSION_NOT_FOUND");
  if ((scope === "host" || scope === "host_metadata") && s.host_id !== callerId) {
    throw new Error("HOST_ONLY");
  }
  let callerCanControl = false;
  if (scope === "view") {
    // Session visibility is broader than the Arena state/log SELECT policies.
    // Do not turn an RLS-hidden state into an apparent 0-0 live score.
    const [control, participant] = await Promise.all([
      supabase.rpc("can_control_arena", { p_session: sessionId }),
      supabase.rpc("is_session_participant", { p_session: sessionId }),
    ]);
    const controllerAllowed = !control.error && control.data === true;
    const participantAllowed = !participant.error && participant.data === true;
    if (!controllerAllowed && !participantAllowed) {
      if (control.error || participant.error) throw new Error("ARENA_ACCESS_UNAVAILABLE");
      throw new Error("ARENA_VIEW_RESTRICTED");
    }
    callerCanControl = controllerAllowed;
  }
  if (scope === "control") {
    const { data: canControl, error: controlError } = await supabase.rpc("can_control_arena", {
      p_session: sessionId,
    });
    if (controlError || canControl !== true) throw new Error("ARENA_CONTROL_REQUIRED");
  }

  let sport: string | null = null;
  if (s.sport_id) {
    try {
      const { data: sp } = await supabase
        .from("sports")
        .select("name")
        .eq("id", s.sport_id)
        .maybeSingle();
      sport = sp?.name ?? null;
    } catch {
      /* Preserve the existing optional sport lookup. */
    }
  }

  let hostTier: MembershipTier | null = null;
  if (s.host_id && scope !== "host_metadata") {
    // The user-scoped session read and required action check precede this
    // lookup. Its owner comes from that row, never an arbitrary request ID.
    const tierClient = s.host_id === callerId ? supabase : supabaseAdmin;
    const tierResult = await resolveActiveMembershipTier(tierClient, s.host_id);
    if (!tierResult.ok) throw new Error("MEMBERSHIP_RESOLUTION_FAILED");
    hostTier = tierResult.tier;
  }

  let hostTrialSession: string | null = null;
  if (s.host_id && scope !== "host_metadata") {
    try {
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("arena_pro_trial_session_id")
        .eq("id", s.host_id)
        .maybeSingle();
      hostTrialSession = profile?.arena_pro_trial_session_id ?? null;
    } catch {
      /* Preserve the existing optional trial lookup. */
    }
  }

  return {
    title: s.title ?? null,
    host_id: s.host_id ?? null,
    status: s.status ?? null,
    is_golden: !!s.is_golden,
    host_tier: hostTier,
    host_trial_session: hostTrialSession,
    caller_can_control: callerCanControl,
    sport,
    sport_id: s.sport_id ?? null,
    flex_match_id: s.flex_match_id ?? null,
    start_at: s.start_at ?? null,
    end_at: s.end_at ?? null,
  };
}
