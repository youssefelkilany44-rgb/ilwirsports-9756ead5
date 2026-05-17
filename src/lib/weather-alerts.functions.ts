/**
 * Outdoor weather alert notifications.
 *
 * Lets a host fan a short, probabilistic weather warning out to themselves
 * and every joined participant. Writes into `public.notifications` (picked
 * up by the realtime hook → in-app toast), with a 30-minute dedup window
 * per session+tone so re-tapping never spams players.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";

const TONE = z.enum(["ideal", "low", "moderate", "storm"]);

const DEDUPE_MINUTES = 30;

export const notifyOutdoorWeatherRisk = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        sessionId: z.string().uuid(),
        tone: TONE,
        badge: z.string().min(1).max(60),
        message: z.string().min(1).max(240),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };

    // Verify caller is the session host. Use the user-scoped client so RLS
    // applies and we can't escalate.
    const { data: session, error: sErr } = await supabase
      .from("sessions")
      .select("id, host_id, title")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!session) throw new Error("Session not found");
    if (session.host_id !== userId) {
      throw new Error("Only the session host can send weather alerts");
    }

    // Only warn for moderate/storm — ideal/low aren't actionable.
    if (data.tone === "ideal" || data.tone === "low") {
      return { sent: 0, skipped: "tone_not_actionable" as const };
    }

    // Dedup: skip if we already sent the same tone for this session recently.
    const cooldownSince = new Date(
      Date.now() - DEDUPE_MINUTES * 60_000,
    ).toISOString();
    const dedupKey = `weather:${data.sessionId}:${data.tone}`;
    const { data: recent } = await supabaseAdmin
      .from("notifications")
      .select("id")
      .eq("type", "weather_alert")
      .ilike("title", `${dedupKey}%`)
      .gte("created_at", cooldownSince)
      .limit(1);
    if ((recent ?? []).length > 0) {
      return { sent: 0, skipped: "cooldown" as const };
    }

    // Resolve recipients: host + every joined / active participant.
    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status")
      .eq("session_id", data.sessionId);

    const recipients = new Set<string>([session.host_id]);
    for (const p of parts ?? []) {
      if (p.moderation_status && p.moderation_status !== "active") continue;
      if (p.status !== "joined" && p.status !== "confirmed") continue;
      if (p.user_id) recipients.add(p.user_id);
    }

    if (recipients.size === 0) return { sent: 0, skipped: "no_recipients" as const };

    const titleVisible =
      data.tone === "storm" ? `⚡ Weather alert · ${session.title}` : `🌧 Weather note · ${session.title}`;

    const inserts = Array.from(recipients).map((uid) => ({
      user_id: uid,
      type: "weather_alert",
      // Prepend dedup key so the ilike check above can find it on re-send.
      title: `${dedupKey} · ${titleVisible}`,
      body: data.message,
      link: `/sessions/${data.sessionId}`,
    }));

    const { error: insErr } = await supabaseAdmin
      .from("notifications")
      .insert(inserts);
    if (insErr) throw new Error(insErr.message);

    return { sent: inserts.length, skipped: null };
  });
