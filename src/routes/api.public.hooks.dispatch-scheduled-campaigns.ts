import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth, getCronSecret } from "@/lib/cron-auth.server";

/**
 * Authenticated pg_cron entry point. The canonical dispatcher selects due
 * scheduled campaigns and starts them under their immutable approval.
 * Do not rewrite scheduled rows to queued: that invalidates the approved
 * state transition and would block unrelated transactional outbox work.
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

  // Ping on every authorized run, including when there are no campaigns or
  // FCM credentials. The dispatcher also drains support and store-paid outboxes.
  let dispatchPing: number | null = null;
  try {
    const origin = new URL(request.url).origin;
    const cronSecret = await getCronSecret();
    if (!cronSecret) {
      console.warn("[scheduled-dispatch] cron secret missing; skipping ping");
    } else {
      const response = await fetch(`${origin}/api/public/push-dispatch`, {
        method: "POST",
        headers: { authorization: `Bearer ${cronSecret}` },
      });
      dispatchPing = response.status;
    }
  } catch (error) {
    console.warn("[scheduled-dispatch] failed to ping dispatcher", error);
  }

  const ok = dispatchPing !== null && dispatchPing >= 200 && dispatchPing < 300;
  return Response.json(
    {
      ok,
      // Compatibility field: scheduling is now wholly owned by the dispatcher.
      promoted: 0,
      dispatchPing,
      fcmConfigured: !!status.serviceAccount,
    },
    { status: ok ? 200 : 503 },
  );
}
