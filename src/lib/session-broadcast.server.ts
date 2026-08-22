/**
 * Server-side dispatch for the instant city session auto-broadcast (ILWIR+).
 *
 * SAFETY BY CONSTRUCTION — this fires automatically on session creation, so it
 * is bounded on every axis:
 *   - tier-gated (canBroadcastSession) — free hosts never broadcast;
 *   - KL quiet-hours guarded (22:00–08:00) — no unsolicited night pings;
 *   - verified players only, same city, matching sport when known;
 *   - excludes the host, hard-capped at BROADCAST_AUDIENCE_CAP;
 *   - routed through the `nearby` category, so opted-out users are skipped
 *     inside notifyUsers;
 *   - fire-and-forget: NEVER throws — a broadcast failure must not fail (or
 *     roll back) session creation.
 *
 * GIT ≠ LIVE: committing this changes nothing for customers. It only reaches
 * real users once the app is Published.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { notifyUsers } from "@/lib/notify.server";
import {
  BROADCAST_AUDIENCE_CAP,
  broadcastDecision,
  buildBroadcastMessage,
  filterBroadcastAudience,
} from "@/lib/session-broadcast";
import type { MembershipTier } from "@/lib/membership-perks";

export type BroadcastInput = {
  sessionId: string;
  hostId: string;
  tier: MembershipTier;
  isAdmin?: boolean;
  /** Host's city — the broadcast audience is scoped to verified players here. */
  city?: string | null;
  sportId?: string | null;
  sportName?: string | null;
  title?: string | null;
  /** Injectable for tests; defaults to now. */
  now?: Date;
};

export type BroadcastReason =
  | "ok"
  | "tier"
  | "quiet_hours"
  | "no_city"
  | "no_audience"
  | "error";

export type BroadcastOutcome = {
  broadcast: boolean;
  reason: BroadcastReason;
  recipients: number;
};

export async function broadcastNewSession(input: BroadcastInput): Promise<BroadcastOutcome> {
  const now = input.now ?? new Date();
  try {
    const decision = broadcastDecision(input.tier, input.isAdmin ?? false, now);
    if (decision !== "ok") return { broadcast: false, reason: decision, recipients: 0 };

    const city = input.city?.trim();
    if (!city) return { broadcast: false, reason: "no_city", recipients: 0 };

    // Verified players in the host's city (over-fetch a little before capping).
    const { data: cityRows, error: cityErr } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("is_verified", true)
      .eq("city", city)
      .limit(BROADCAST_AUDIENCE_CAP * 2);
    if (cityErr) throw new Error(cityErr.message);
    let candidateIds = (cityRows ?? []).map((r: any) => r.id as string);

    // Narrow to players who actually play this sport, when the session has one.
    if (input.sportId && candidateIds.length) {
      const { data: sportRows, error: sportErr } = await supabaseAdmin
        .from("user_sports")
        .select("user_id")
        .eq("sport_id", input.sportId)
        .in("user_id", candidateIds);
      if (sportErr) throw new Error(sportErr.message);
      const playing = new Set((sportRows ?? []).map((r: any) => r.user_id as string));
      candidateIds = candidateIds.filter((id) => playing.has(id));
    }

    const recipients = filterBroadcastAudience(candidateIds, input.hostId);
    if (recipients.length === 0) return { broadcast: false, reason: "no_audience", recipients: 0 };

    const { title, body } = buildBroadcastMessage({
      title: input.title,
      city,
      sportName: input.sportName,
    });

    await notifyUsers({
      userIds: recipients,
      category: "nearby",
      title,
      body,
      url: `/sessions/${input.sessionId}`,
      source: "session_broadcast",
      // One logical broadcast per session — re-invocations are silent no-ops.
      dedupeKey: `session_broadcast:${input.sessionId}`,
    });

    return { broadcast: true, reason: "ok", recipients: recipients.length };
  } catch (e) {
    console.warn("[broadcastNewSession] non-critical failure", (e as Error).message);
    return { broadcast: false, reason: "error", recipients: 0 };
  }
}
