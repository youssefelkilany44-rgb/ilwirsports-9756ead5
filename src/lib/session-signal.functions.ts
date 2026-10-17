/**
 * Session Signal (city auto-broadcast) — host-observable status + retry.
 *
 * The broadcast itself fires automatically inside `createSession`
 * (`src/lib/session-broadcast.server.ts`) and NEVER throws into session
 * creation. This module is the Host Operations window into it:
 *
 *   - `getSessionSignalStatus` — eligible audience right now, last send
 *     (recipients / clicks / opens / joins since), and whether a retry
 *     is allowed. Host-only.
 *   - `retrySessionSignal` — re-invokes the broadcast for this session.
 *     Dedupe-safe: users already notified for this session are skipped by
 *     the `session_broadcast:<sessionId>` key, so a retry only reaches
 *     newly-eligible residents. Host-only, test/stub-gated: never sends
 *     to production users from a test run (see IS_TEST_SEND below).
 *
 * All sends stay inside the existing FCM/VAPID/service-worker chain —
 * there is exactly one push-registration system and this does not build
 * another. No production mass send: the audience is city-scoped and
 * capped, and retries reuse the same gates (tier, quiet hours,
 * frequency cap, opt-out, dedupe).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  BROADCAST_AUDIENCE_CAP,
  broadcastDecision,
  filterBroadcastAudience,
  selectBroadcastTier,
  type BroadcastAudienceTier,
} from "@/lib/session-broadcast";
import type { BroadcastOutcome } from "@/lib/session-broadcast.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

export type SignalDelivery = {
  sent: number;
  opened: number;
  clicked: number;
  lastSentAt: string | null;
  joinsSinceSend: number;
};

export type SessionSignalStatus = {
  /** The host may use the signal at all (Plus perk or platform admin). */
  eligible: boolean;
  tier: string | null;
  /** Gate outcome evaluated right now (ok / tier / quiet_hours). */
  gate: "ok" | "tier" | "quiet_hours";
  /** Audience the ladder would serve today: city+sport first, then city. */
  audienceTier: "city_sport" | "city" | null;
  audienceCount: number;
  audienceCappedAt: number;
  delivery: SignalDelivery;
  /** A retry is useful when the gate passes and residents remain unreached. */
  canRetry: boolean;
  retryHint: string | null;
};

export type SummarizeSignalInput = {
  historyRows: Array<{
    created_at: string;
    opened_at?: string | null;
    clicked_at?: string | null;
  }>;
  joinsSinceSend: number;
};

/** Pure fold of notification_history rows into delivery counters. */
export function summarizeSignalDelivery(input: SummarizeSignalInput): SignalDelivery {
  let opened = 0;
  let clicked = 0;
  let lastSentAt: string | null = null;
  for (const row of input.historyRows) {
    if (row.opened_at) opened += 1;
    if (row.clicked_at) clicked += 1;
    if (!lastSentAt || row.created_at > lastSentAt) lastSentAt = row.created_at;
  }
  return {
    sent: input.historyRows.length,
    opened,
    clicked,
    lastSentAt,
    joinsSinceSend: input.joinsSinceSend,
  };
}

async function assertSessionHost(supabase: any, userId: string, sessionId: string) {
  const { data: session, error } = await supabase
    .from("sessions")
    .select("id, host_id, title, city, sport_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!session) throw new Error("Session not found");
  if ((session as any).host_id !== userId) throw new Error("Only the session host can view signal status");
  return session as { id: string; host_id: string; title: string | null; city: string | null; sport_id: string | null };
}

async function resolveAudienceCounts(
  city: string | null,
  sportId: string | null,
  hostId: string,
): Promise<{ tier: "city_sport" | "city" | null; count: number }> {
  if (!city) return { tier: null, count: 0 };
  const { data: cityRows, error: cityErr } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("city", city)
    .limit(BROADCAST_AUDIENCE_CAP * 2);
  if (cityErr) throw new Error(cityErr.message);
  const cityAnyIds = ((cityRows ?? []) as Array<{ id: string }>).map((r) => r.id);
  let citySportIds: string[] = [];
  if (sportId && cityAnyIds.length) {
    const { data: sportRows, error: sportErr } = await supabaseAdmin
      .from("user_sports")
      .select("user_id")
      .eq("sport_id", sportId)
      .in("user_id", cityAnyIds);
    if (sportErr) throw new Error(sportErr.message);
    const playing = new Set(((sportRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));
    citySportIds = cityAnyIds.filter((id) => playing.has(id));
  }
  const picked = selectBroadcastTier({ citySport: citySportIds, city: cityAnyIds });
  const recipients = filterBroadcastAudience(picked.candidates, hostId);
  return { tier: picked.tier, count: recipients.length };
}

export const getSessionSignalStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<SessionSignalStatus> => {
    const { supabase, userId } = context as any;
    const session = await assertSessionHost(supabase, userId, data.sessionId);

    const { resolveActiveMembershipTier } = await import("@/lib/membership.functions");
    const tierResult = await resolveActiveMembershipTier(supabase, userId);
    const tier = tierResult.ok ? tierResult.tier : "free";
    const { data: adminRow } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ADMIN_AUTHORITY_ROLES)
      .maybeSingle();
    const isAdmin = !!adminRow;

    const gate = broadcastDecision(tier as any, isAdmin, new Date());
    const eligible = gate !== "tier";

    const audience = await resolveAudienceCounts(session.city, session.sport_id, userId).catch(
      () => ({ tier: null, count: 0 }) as const,
    );

    const dedupeKey = `session_broadcast:${data.sessionId}`;
    const { data: history } = await supabaseAdmin
      .from("notification_history")
      .select("created_at, opened_at, clicked_at")
      .eq("dedupe_key", dedupeKey)
      .order("created_at", { ascending: true })
      .limit(2000);

    const rows = ((history ?? []) as Array<{
      created_at: string;
      opened_at: string | null;
      clicked_at: string | null;
    }>);
    const firstSend = rows.length ? rows[0].created_at : null;
    let joinsSinceSend = 0;
    if (firstSend) {
      const { count } = await supabaseAdmin
        .from("session_participants")
        .select("id", { count: "exact", head: true })
        .eq("session_id", data.sessionId)
        .in("status", ["joined", "attended"])
        .gte("joined_at", firstSend);
      joinsSinceSend = count ?? 0;
    }
    const delivery = summarizeSignalDelivery({ historyRows: rows, joinsSinceSend });

    const unreached = Math.max(0, audience.count - delivery.sent);
    const canRetry = gate === "ok" && audience.tier !== null && (delivery.sent === 0 || unreached > 0);
    const retryHint = !eligible
      ? "City Signal is a Plus perk — upgrade to reach nearby players automatically."
      : gate === "quiet_hours"
        ? "Quiet hours (22:00–08:00 KL) — retry after 08:00."
        : audience.tier === null
          ? "No residents with a matching city on file — share the session link manually."
          : delivery.sent > 0 && unreached === 0
            ? "Everyone eligible has been notified."
            : null;

    return {
      eligible,
      tier,
      gate,
      audienceTier: audience.tier,
      audienceCount: audience.count,
      audienceCappedAt: BROADCAST_AUDIENCE_CAP,
      delivery,
      canRetry,
      retryHint,
    };
  });

/**
 * Stub/test gate — retries from an automated test run or an explicitly
 * flagged test send never reach production users. Production host taps in
 * the app always pass `test: false` (default).
 */
export async function isTestSend(input: { test?: boolean }): Promise<boolean> {
  if (input.test === true) return true;
  if (process.env.ILWIR_NOTIFICATIONS_TEST_MODE === "1") return true;
  return false;
}

export const retrySessionSignal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ sessionId: z.string().uuid(), test: z.boolean().optional() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const session = await assertSessionHost(supabase, userId, data.sessionId);

    if (await isTestSend({ test: data.test })) {
      return { broadcast: false, reason: "test_stub" as const, recipients: 0, tier: null };
    }

    const { resolveActiveMembershipTier } = await import("@/lib/membership.functions");
    const tierResult = await resolveActiveMembershipTier(supabase, userId);
    if (!tierResult.ok) throw new Error(`Membership resolution failed: ${tierResult.reason}`);
    const { data: adminRow } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ADMIN_AUTHORITY_ROLES)
      .maybeSingle();
    const [{ data: hostProfile }, { data: sport }] = await Promise.all([
      supabase.from("profiles").select("city").eq("id", userId).maybeSingle(),
      session.sport_id
        ? supabase.from("sports").select("name").eq("id", session.sport_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const { broadcastNewSession } = await import("@/lib/session-broadcast.server");
    const outcome = await broadcastNewSession({
      sessionId: data.sessionId,
      hostId: userId,
      tier: tierResult.tier,
      isAdmin: !!adminRow,
      city: ((hostProfile as any)?.city ?? session.city) as string | null,
      sportId: session.sport_id,
      sportName: (sport as any)?.name ?? null,
      title: session.title,
    });
    return outcome as BroadcastOutcome;
  });
