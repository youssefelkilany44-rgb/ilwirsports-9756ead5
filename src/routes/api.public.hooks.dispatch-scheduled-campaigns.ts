import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";


/**
 * pg_cron-callable hook. Promotes any campaign whose scheduled_at <= now()
 * from 'scheduled' to 'queued', then pings the dispatcher.
 *
 * The dispatcher in /api/public/push-dispatch does the heavy lifting; this
 * route just keeps the cron job tiny + idempotent.
 */
export const Route = createFileRoute("/api/public/hooks/dispatch-scheduled-campaigns")({
  server: { handlers: { POST: guarded, GET: guarded } },
});

async function guarded({ request }: { request: Request }) {
  const apiKey = request.headers.get("apikey");
  const expected =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    "";
  if (!expected || apiKey !== expected) {
    return new Response("Unauthorized", { status: 401 });
  }
  return handler({ request });
}

async function handler({ request }: { request: Request }) {
  const { fcmConfigStatus } = await import("@/lib/fcm.server");
  const status = fcmConfigStatus();

  const nowIso = new Date().toISOString();
  const { data: promoted, error } = await supabaseAdmin
    .from("push_campaigns")
    .update({ status: "queued" } as never)
    .eq("status", "scheduled")
    .lte("scheduled_at", nowIso)
    .select("id");

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  // Ping the dispatcher on this same origin so we don't have to know the
  // public hostname ahead of time.
  let dispatchPing: number | null = null;
  if ((promoted?.length ?? 0) > 0 && status.serviceAccount) {
    try {
      const origin = new URL(request.url).origin;
      const apikey =
        process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "";
      const r = await fetch(`${origin}/api/public/push-dispatch`, {
        method: "POST",
        headers: { apikey },
      });
      dispatchPing = r.status;
    } catch (e) {
      console.warn("[scheduled-dispatch] failed to ping dispatcher", e);
    }
  }

  return Response.json({
    ok: true,
    promoted: promoted?.length ?? 0,
    dispatchPing,
    fcmConfigured: !!status.serviceAccount,
  });
}
