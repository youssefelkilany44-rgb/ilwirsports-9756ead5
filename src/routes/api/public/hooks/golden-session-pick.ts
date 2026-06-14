/**
 * Golden Session — weekly picker.
 *
 * Once per week (scheduled by pg_cron), for each city that has eligible
 * upcoming PUBLIC sessions in the next 7 days, pick ONE random eligible
 * session and set `is_golden = true`.
 *
 * Eligibility:
 *   - visibility = 'public'
 *   - status != 'cancelled'
 *   - start_at within next 7 days
 *   - capacity >= 4 (not trivially tiny)
 *
 * Idempotent: re-running the same week never creates a second golden
 * session per city — if a city already has an upcoming golden session
 * (start_at in next 7 days, not cancelled), it is skipped.
 *
 * READ-ONLY: award_xp, all XP triggers, REWARDS, reward_unlocks.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";

export const Route = createFileRoute("/api/public/hooks/golden-session-pick")({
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
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const now = new Date();
  const horizon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  // 1) Pull all eligible upcoming public sessions
  const { data: sessions, error } = await supabaseAdmin
    .from("sessions")
    .select("id, city, capacity, start_at, is_golden, status, visibility")
    .eq("visibility", "public")
    .neq("status", "cancelled")
    .gte("start_at", now.toISOString())
    .lte("start_at", horizon.toISOString())
    .gte("capacity", 4)
    .limit(5000);

  if (error) {
    console.error("[golden-session-pick] select failed", error);
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!sessions || sessions.length === 0) {
    return Response.json({ ok: true, cities: 0, picked: 0 });
  }

  // 2) Group by city (skip sessions with no city — can't bucket them)
  const byCity = new Map<string, typeof sessions>();
  const cityHasGolden = new Set<string>();
  for (const s of sessions) {
    const city = (s.city ?? "").trim();
    if (!city) continue;
    if (!byCity.has(city)) byCity.set(city, []);
    byCity.get(city)!.push(s);
    if (s.is_golden) cityHasGolden.add(city);
  }

  let picked = 0;
  const pickedIds: string[] = [];

  // 3) For each city without an existing upcoming golden session, pick one
  for (const [city, list] of byCity) {
    if (cityHasGolden.has(city)) continue; // idempotent: already has one
    const candidate = list[Math.floor(Math.random() * list.length)];
    const { error: upErr } = await supabaseAdmin
      .from("sessions")
      .update({ is_golden: true, golden_source: "auto" } as never)
      .eq("id", candidate.id)
      .eq("is_golden", false); // race-safe; never overrides admin picks (they already have is_golden=true and are skipped above via cityHasGolden)
    if (upErr) {
      console.error("[golden-session-pick] update failed", city, upErr);
      continue;
    }
    picked++;
    pickedIds.push(candidate.id);
  }

  return Response.json({
    ok: true,
    cities: byCity.size,
    picked,
    pickedIds,
  });
}
