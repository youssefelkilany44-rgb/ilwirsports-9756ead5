/**
 * Sweeper hook — flips stale `pending` orders to `abandoned` after 15 min
 * with no succeeded payment. Idempotent (only touches rows still pending,
 * so re-runs are no-ops). Gated by `requireCronAuth` like other
 * /api/public/hooks/* routes; pg_cron pings every 10 min.
 *
 * Schedule (pg_cron):
 *   select cron.schedule(
 *     'sweep-pending-orders',
 *     '[every 10 min]',           -- cron expression: 0,10,20,30,40,50 * * * *
 *     $$select net.http_post(
 *       url := 'https://project--<id>.lovable.app/api/public/hooks/sweep-pending-orders',
 *       headers := jsonb_build_object(
 *         'Content-Type','application/json',
 *         'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
 *       ),
 *       body := '{}'::jsonb
 *     );$$
 *   );
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const STALE_AFTER_MIN = 15;

async function handler({ request }: { request: Request }) {
  const unauth = await requireCronAuth(request);
  if (unauth) return unauth;

  const cutoff = new Date(Date.now() - STALE_AFTER_MIN * 60 * 1000).toISOString();
  const { data, error } = await supabaseAdmin
    .from("orders")
    .update({ status: "abandoned" as any })
    .eq("status", "pending")
    .lt("created_at", cutoff)
    .select("id");

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }
  return Response.json({ ok: true, swept: data?.length ?? 0, cutoff });
}

export const Route = createFileRoute("/api/public/hooks/sweep-pending-orders")({
  server: { handlers: { POST: handler, GET: handler } },
});
