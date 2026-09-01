/**
 * Scheduled season close automated hook.
 *
 * Invoked by pg_cron / Supabase scheduled worker.
 * Authenticated via Bearer <cron_secret> from Supabase vault, verified by
 * requireCronAuth (constant-time). No env var is involved.
 * Queries active league seasons where end_date <= NOW(), checks readiness,
 * and executes or flags automated close.
 */

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { executeSeasonCloseWorkflow } from "@/lib/leagues/season-close";
import { requireCronAuth } from "@/lib/cron-auth.server";

export async function handleSeasonCloseScheduler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Canonical cron auth: the same vault-backed secret pg_cron sends, compared in
  // constant time. This route previously read the secret from a process env var and
  // compared it with !==, which (a) split the secret across env and vault so the two
  // could silently disagree, and (b) leaked timing. Every other /api/public/hooks/*
  // route already uses requireCronAuth; this one was the outlier.
  const unauthorized = await requireCronAuth(req);
  if (unauthorized) return unauthorized;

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
