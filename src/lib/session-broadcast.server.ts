/**
 * Server-side dispatch for the instant city session auto-broadcast (ILWIR+).
 *
 * SAFETY BY CONSTRUCTION — this fires automatically on session creation, so it
 * is bounded on every axis:
 *   - tier-gated (canBroadcastSession) — free hosts never broadcast;
 *   - KL quiet-hours guarded (22:00–08:00) — no unsolicited night pings;
 *   - zero-drop audience ladder: city+sport → city → all athletes (no
 *     `is_verified` gate); per-user `nearby` opt-out still honoured;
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
  selectBroadcastTier,
  type BroadcastAudienceTier,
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
  | "no_audience"
  | "error";

/** Which fallback tier served the broadcast (set on `ok` outcomes). */
export type BroadcastTierMeta = {
  tier: BroadcastAudienceTier | null;
};

export type BroadcastOutcome = BroadcastTierMeta & {
  broadcast: boolean;
  reason: BroadcastReason;
  recipients: number;
};

export async function broadcastNewSession(input: BroadcastInput): Promise<BroadcastOutcome> {
  const now = input.now ?? new Date();
  try {
    const decision = broadcastDecision(input.tier, input.isAdmin ?? false, now);
    if (decision !== "ok") return { broadcast: false, reason: decision, recipients: 0, tier: null };

    const city = input.city?.trim() || null;

    // ─── Zero-drop audience ladder ─────────────────────────────────────
    // Tier 1: same city + same sport. Tier 2: same city, any sport.
    // Tier 3: all active platform athletes. No `is_verified` gate — every
    // registered member gets match invites; notifyUsers still honours the
    // per-user `nearby` opt-out and KL quiet-hours upstream.

    // Tier 1/2 candidates — profiles in the host's city (over-fetch a
    // little before capping). Skipped entirely when no city is known.
    let citySportIds: string[] = [];
    let cityAnyIds: string[] = [];
    if (city) {
      const { data: cityRows, error: cityErr } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("city", city)
        .limit(BROADCAST_AUDIENCE_CAP * 2);
      if (cityErr) throw new Error(cityErr.message);
      cityAnyIds = (cityRows ?? []).map((r: any) => r.id as string);

      if (input.sportId && cityAnyIds.length) {
        const { data: sportRows, error: sportErr } = await supabaseAdmin
          .from("user_sports")
          .select("user_id")
          .eq("sport_id", input.sportId)
          .in("user_id", cityAnyIds);
        if (sportErr) throw new Error(sportErr.message);
        const playing = new Set((sportRows ?? []).map((r: any) => r.user_id as string));
        citySportIds = cityAnyIds.filter((id) => playing.has(id));
      }
    }

    // Tier 3 candidates — all active platform athletes (only fetched when
    // both city tiers came back empty, to keep the common path cheap).
    let globalIds: string[] = [];
    if (citySportIds.length === 0 && cityAnyIds.length === 0) {
      const { data: globalRows, error: globalErr } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .limit(BROADCAST_AUDIENCE_CAP * 2);
      if (globalErr) throw new Error(globalErr.message);
      globalIds = (globalRows ?? []).map((r: any) => r.id as string);
    }

    const { tier, candidates } = selectBroadcastTier({
      citySport: citySportIds,
      city: cityAnyIds,
      global: globalIds,
    });

    const recipients = filterBroadcastAudience(candidates, input.hostId);
    if (recipients.length === 0) return { broadcast: false, reason: "no_audience", recipients: 0, tier };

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

    return {
      broadcast: true,
      reason: "ok",
      recipients: recipients.length,
      tier,
    };
  } catch (e) {
    console.warn("[broadcastNewSession] non-critical failure", (e as Error).message);
    return { broadcast: false, reason: "error", recipients: 0, tier: null };
  }
}
