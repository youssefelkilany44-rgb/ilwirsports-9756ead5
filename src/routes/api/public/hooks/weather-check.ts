/**
 * Outdoor session weather-check cron hook.
 *
 * Scheduled by pg_cron every ~3 hours. For each OUTDOOR session starting in
 * the next 24 hours, fetch a short Open-Meteo forecast for the session's
 * venue coordinates near kickoff. If the derived `RainTone` is medium / high
 * / storm, fan a calm, athlete-tone notification out to the host + every
 * active joined participant.
 *
 * Indoor sessions are filtered out entirely — they never receive weather
 * pushes (no spam).
 *
 * Dedupe is per `session + tone` via `enqueueNotification.dedupKey`, so the
 * same warning cannot fire twice for the same recipient. If conditions
 * worsen (e.g. medium → storm), a new tone unlocks a fresh push.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
type EnqueueFn = typeof import("@/lib/notify.server")["enqueueNotification"];
let _enqueue: EnqueueFn | null = null;
async function enqueueNotification(...args: Parameters<EnqueueFn>): ReturnType<EnqueueFn> {
  if (!_enqueue) _enqueue = (await import("@/lib/notify.server")).enqueueNotification;
  return _enqueue(...args);
}
import {
  fetchVenueForecast,
  getWeatherCopy,
  type RainTone,
} from "@/lib/weather";

const LOOKAHEAD_HOURS = 24;
const ACTIONABLE: RainTone[] = ["medium", "high", "storm"];
const PRIORITY_BY_TONE: Record<RainTone, number> = {
  ideal: 0,
  light: 0,
  medium: 6,
  high: 8,
  storm: 9,
};

function badgeFor(tone: RainTone): string {
  switch (tone) {
    case "storm":
      return "⚡ Storm watch";
    case "high":
      return "🌧 Heavy rain likely";
    case "medium":
      return "🌦 Weather note";
    default:
      return "Weather update";
  }
}

export const Route = createFileRoute("/api/public/hooks/weather-check")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
          const r = await requireCronAuth(ctx.request);
          if (r) return r;
          return handler();
        },
    },
  },
});

async function handler() {
  const now = Date.now();
  const earliest = new Date(now).toISOString();
  const latest = new Date(now + LOOKAHEAD_HOURS * 60 * 60_000).toISOString();

  const { data: sessions, error } = await supabaseAdmin
    .from("sessions")
    .select("id, title, start_at, host_id, lat, lng, venue_type")
    .eq("status", "scheduled")
    .eq("venue_type", "outdoor")
    .gte("start_at", earliest)
    .lte("start_at", latest)
    .limit(500);

  if (error) {
    console.error("[weather-check] select failed", error);
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!sessions || sessions.length === 0) {
    return Response.json({ ok: true, sessions: 0, sent: 0 });
  }

  let totalSent = 0;
  let totalSkipped = 0;
  const details: Array<{
    id: string;
    tone: RainTone | "no_forecast" | "no_coords";
    sent: number;
    skipped: number;
  }> = [];

  for (const s of sessions) {
    if (s.lat == null || s.lng == null) {
      details.push({ id: s.id, tone: "no_coords", sent: 0, skipped: 0 });
      continue;
    }

    let forecast;
    try {
      forecast = await fetchVenueForecast({
        lat: Number(s.lat),
        lng: Number(s.lng),
        at: s.start_at,
      });
    } catch (err) {
      console.error("[weather-check] forecast failed", s.id, err);
      forecast = null;
    }

    if (!forecast) {
      details.push({ id: s.id, tone: "no_forecast", sent: 0, skipped: 0 });
      continue;
    }
    if (!ACTIONABLE.includes(forecast.tone)) {
      details.push({ id: s.id, tone: forecast.tone, sent: 0, skipped: 0 });
      continue;
    }

    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status")
      .eq("session_id", s.id);

    const recipients = new Set<string>();
    if (s.host_id) recipients.add(s.host_id);
    for (const p of parts ?? []) {
      if (p.moderation_status && p.moderation_status !== "active") continue;
      if (p.status !== "joined" && p.status !== "attended") continue;
      if (p.user_id) recipients.add(p.user_id);
    }
    if (recipients.size === 0) {
      details.push({ id: s.id, tone: forecast.tone, sent: 0, skipped: 0 });
      continue;
    }

    const tone = forecast.tone;
    const badge = badgeFor(tone);
    const body = getWeatherCopy({ tone });
    const titleVisible =
      tone === "storm"
        ? `⚡ Weather alert · ${s.title}`
        : `🌦 Weather note · ${s.title}`;
    const dedup = `weather:${s.id}:${tone}`;
    const link = `/sessions/${s.id}`;

    let sent = 0;
    let skipped = 0;
    for (const uid of recipients) {
      const res = await enqueueNotification({
        userId: uid,
        category: "weather",
        type: "weather_alert",
        title: titleVisible,
        body,
        link,
        dedupKey: dedup,
        priority: PRIORITY_BY_TONE[tone],
        metadata: {
          session_id: s.id,
          tone,
          badge,
          precipitation_prob: forecast.precipitationProb,
          wind_kph: forecast.windKph,
          weather_code: forecast.weatherCode,
          forecast_for: forecast.forecastFor,
        },
      });
      if (res.sent) sent += 1;
      else skipped += 1;
    }

    totalSent += sent;
    totalSkipped += skipped;
    details.push({ id: s.id, tone, sent, skipped });
  }

  return Response.json({
    ok: true,
    sessions: sessions.length,
    sent: totalSent,
    skipped: totalSkipped,
    details,
  });
}
