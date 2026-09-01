/**
 * Scheduled season close automated hook.
 *
 * Invoked by pg_cron / Supabase scheduled worker.
 * Authenticated via Bearer <cron_secret> or service role.
 * Queries active league seasons where end_date <= NOW(), checks readiness,
 * and executes or flags automated close.
 */

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { executeSeasonCloseWorkflow } from "@/lib/leagues/season-close";

export async function handleSeasonCloseScheduler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");

  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || token !== cronSecret) {
    return new Response(JSON.stringify({ error: "Unauthorized cron caller" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const sb = supabaseAdmin;
  const now = new Date().toISOString();

  // Find open seasons past their end_date
  const { data: expiredSeasons, error } = await sb
    .from("league_seasons")
    .select("id, league_id, name, end_date")
    .eq("status", "active")
    .lte("end_date", now);

  if (error) {
    return new Response(JSON.stringify({ ok: false, error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const results = [];
  for (const season of (expiredSeasons || []) as any[]) {
    const report = await executeSeasonCloseWorkflow(sb, {
      seasonId: season.id,
      actorId: null, // system automated
      dryRun: false,
      overrideDisputes: false, // automated close halts on disputes
    });
    results.push(report);
  }

  return new Response(
    JSON.stringify({
      ok: true,
      processed: results.length,
      timestamp: now,
      results,
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );
}
