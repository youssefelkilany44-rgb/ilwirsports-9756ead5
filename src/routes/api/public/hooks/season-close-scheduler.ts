/**
 * Scheduled season close automated hook.
 *
 * Invoked by pg_cron. Authenticated via `Bearer <cron_secret>` from the Supabase
 * vault, verified by `requireCronAuth` in constant time. No env var is involved.
 *
 * C3-E1 — this route decides WHICH seasons to consider and nothing else. The
 * decision to close, and the close itself, belong to `autoCloseSeasonIfReady`,
 * which delegates to the same readiness counts and the same engines the
 * organiser and admin buttons run. A second engine here would be able to
 * disagree with the button, and the nightly run would then be a different
 * product from the one an operator sees.
 *
 * The previous version read `league_seasons.end_date` and table
 * `league_matches`, neither of which exists live (`ends_at`, `league_fixtures`
 * and `flex_matches` do), and called `executeSeasonCloseWorkflow`, which had
 * been removed. Every one of those three would have thrown at 03:00 with no one
 * watching, so the nightly close could never have run at all.
 */

import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { autoCloseSeasonIfReady, type AutoCloseCandidate } from "@/lib/leagues/season-auto-close.server";
import { requireCronAuth } from "@/lib/cron-auth.server";

/** The two statuses a live season can carry. Anything else is not a candidate. */
export const AUTO_CLOSE_STATUSES = ["active", "open"] as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function handleSeasonCloseScheduler(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Canonical cron auth: the same vault-backed secret pg_cron sends, compared in
  // constant time. Every other /api/public/hooks/* route uses this.
  const unauthorized = await requireCronAuth(req);
  if (unauthorized) return unauthorized;

  const now = new Date();

  // `ends_at` is the live column. `league_seasons` has no `end_date`; reading one
  // raised "column does not exist" on every run.
  const { data: candidates, error } = await supabaseAdmin
    .from("league_seasons")
    .select("id, name, league_id, status, ends_at, leagues(name, format, organizer_id)")
    .in("status", [...AUTO_CLOSE_STATUSES])
    .lte("ends_at", now.toISOString());

  if (error) return json({ ok: false, error: error.message }, 500);

  const results = [];
  for (const row of (candidates ?? []) as unknown as AutoCloseCandidate[]) {
    // A season with no end date cannot be "past its end date". `lte` on a NULL
    // column already excludes it, but the guard makes that explicit rather than
    // dependent on SQL null semantics.
    if (!row.ends_at) continue;
    results.push(await autoCloseSeasonIfReady(supabaseAdmin, row, now));
  }

  return json({
    ok: true,
    considered: results.length,
    closed: results.filter((r) => r.outcome === "closed").length,
    blocked: results.filter((r) => r.outcome === "blocked").length,
    timestamp: now.toISOString(),
    results,
  });
}

/**
 * Route registration.
 *
 * Without this the module exported a handler that nothing mounted, so
 * /api/public/hooks/season-close-scheduler answered 404 to GET and POST alike in
 * production. The pg_cron job scheduled to post here would have hit a 404 every
 * night, and a 404 is indistinguishable from a rejected bearer to the caller —
 * the failure would never have surfaced.
 *
 * Only POST is registered, matching the sibling hooks; the method check inside
 * the handler stays as defence for direct callers.
 */
export const Route = createFileRoute("/api/public/hooks/season-close-scheduler")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => handleSeasonCloseScheduler(ctx.request),
    },
  },
});
