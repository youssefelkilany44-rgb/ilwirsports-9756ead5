/**
 * Golden Week — one real upcoming public session per trusted global region.
 * The weekly cron can be invoked again safely after a transient failure.
 * City + country takes priority; legacy location-only sessions use a small
 * geographic grid, never an invented city label.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { goldenRegionKey } from "@/lib/golden-session-region";

type SessionCandidate = {
  id: string;
  city: string | null;
  country_code: string | null;
  lat: number | null;
  lng: number | null;
  venue_id: string | null;
  capacity: number;
  start_at: string;
  is_golden: boolean;
};
type VenueSummary = { id: string; city: string | null; country: string | null; lat: number | null; lng: number | null };
const PAGE_SIZE = 500;
const MAX_PAGES = 40;

export const Route = createFileRoute("/api/public/hooks/golden-session-pick")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
        const unauthorized = await requireCronAuth(ctx.request);
        if (unauthorized) return unauthorized;
        return pickGoldenSessions();
      },
    },
  },
});

async function pickGoldenSessions() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const horizon = new Date(now.getTime() + 7 * 86400000);
  const sessions: SessionCandidate[] = [];
  let exhausted = false;

  // Bounded page-by-page scan, not a hidden 1,000-row global cap.
  // Fail visibly rather than silently excluding entire countries.
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await supabaseAdmin
      .from("sessions")
      .select("id,city,country_code,lat,lng,venue_id,capacity,start_at,is_golden")
      .eq("visibility", "public")
      .neq("status", "cancelled")
      .gte("start_at", now.toISOString())
      .lte("start_at", horizon.toISOString())
      .gte("capacity", 4)
      .order("start_at", { ascending: true })
      .order("id", { ascending: true })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) {
      console.error("[golden-session-pick] session discovery failed", error);
      return Response.json({ ok: false, error: "session_discovery_failed" }, { status: 503 });
    }
    const batch = (data ?? []) as SessionCandidate[];
    sessions.push(...batch);
    if (batch.length < PAGE_SIZE) {
      exhausted = true;
      break;
    }
  }
  if (!exhausted) {
    console.error("[golden-session-pick] global coverage cap hit", sessions.length);
    return Response.json({ ok: false, error: "region_coverage_incomplete" }, { status: 503 });
  }
  if (!sessions.length) return Response.json({ ok: true, regions: 0, picked: 0, unbucketed: 0 });

  const venues = new Map<string, VenueSummary>();
  const ids = [...new Set(sessions.map((s) => s.venue_id).filter((id): id is string => Boolean(id)))];
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabaseAdmin.from("venues")
      .select("id,city,country,lat,lng").in("id", ids.slice(i, i + 150));
    if (error) {
      // Session GPS data is still usable when the venue directory is down.
      console.warn("[golden-session-pick] venue fallback unavailable", error.message);
      break;
    }
    for (const venue of (data ?? []) as VenueSummary[]) venues.set(venue.id, venue);
  }

  const groups = new Map<string, SessionCandidate[]>();
  const alreadyPicked = new Set<string>();
  let unbucketed = 0;
  for (const session of sessions) {
    const venue = session.venue_id ? venues.get(session.venue_id) : undefined;
    const key = goldenRegionKey({
      city: session.city,
      country_code: session.country_code,
      lat: session.lat,
      lng: session.lng,
      venue_city: venue?.city,
      venue_country: venue?.country,
      venue_lat: venue?.lat,
      venue_lng: venue?.lng,
    });
    if (!key) {
      unbucketed++;
      continue;
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(session);
    if (session.is_golden) alreadyPicked.add(key);
  }

  let picked = 0;
  let failed = 0;
  const pickedIds: string[] = [];
  for (const [region, list] of groups) {
    if (alreadyPicked.has(region)) continue;
    const eligible = list.filter((s) => !s.is_golden);
    if (!eligible.length) continue;
    const candidate = eligible[Math.floor(Math.random() * eligible.length)];
    const { data, error } = await supabaseAdmin.from("sessions")
      .update({ is_golden: true, golden_source: "auto" } as never)
      .eq("id", candidate.id)
      .eq("is_golden", false)
      .select("id")
      .maybeSingle();
    if (error) {
      failed++;
      console.error("[golden-session-pick] selected update failed", region, error);
    } else if (data) {
      picked++;
      pickedIds.push(candidate.id);
    }
  }
  return Response.json({
    ok: failed === 0,
    regions: groups.size,
    candidates: sessions.length,
    unbucketed,
    picked,
    pickedIds,
    failed,
  }, { status: failed ? 503 : 200 });
}
