import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth, getCronSecret } from "@/lib/cron-auth.server";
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
  const gate = await requireCronAuth(request);
  if (gate) return gate;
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
  //
  // Spec 016 FR-016-01: ping on EVERY run. The dispatcher also drains the
  // transactional outboxes (support push + store-paid buyer receipt and
  // merchant email), which are independent of push campaigns and of FCM.
  // The old `promoted > 0 && serviceAccount` guard meant those outboxes
  // were never drained (24 jobs stuck since 2026-10-02, attempts=0), so
  // paid store orders never sent a receipt. The dispatcher itself returns
  // early for the FCM-campaign lane when FCM is not configured.
  let dispatchPing: number | null = null;
  {
    try {
      const origin = new URL(request.url).origin;
      const cronSecret = await getCronSecret();
      if (!cronSecret) {
        console.warn("[scheduled-dispatch] cron secret missing; skipping ping");
      } else {
        const r = await fetch(`${origin}/api/public/push-dispatch`, {
          method: "POST",
          headers: { authorization: `Bearer ${cronSecret}` },
        });
        dispatchPing = r.status;
      }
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
