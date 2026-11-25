import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const ORIGINS = new Set([
  "https://ilwirsports.app",
  "https://www.ilwirsports.app",
  "https://ilwirsports.lovable.app",
  "https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app",
  "https://id-preview--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app",
  "capacitor://localhost",
  "https://localhost",
  "http://localhost",
]);
const Body = z
  .object({
    campaignId: z.string().uuid(),
    notificationId: z.string().uuid(),
    trackToken: z.string().max(2048),
    type: z.enum([
      "received",
      "displayed",
      "opened",
      "clicked",
      "delivered",
      "route_resolved",
      "route_failed",
      "installed",
    ]),
  })
  .strict();
function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  return {
    "cache-control": "no-store",
    vary: "Origin",
    ...(origin && ORIGINS.has(origin)
      ? {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "600",
        }
      : {}),
  };
}
export async function handlePushTrack(request: Request): Promise<Response> {
  const headers = cors(request);
  const origin = request.headers.get("origin");
  if (origin && !ORIGINS.has(origin))
    return Response.json({ ok: false, code: "origin_not_allowed" }, { status: 403, headers });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST")
    return Response.json(
      { ok: false, code: "method_not_allowed" },
      { status: 405, headers: { ...headers, allow: "POST, OPTIONS" } },
    );
  // Only the signed capability authorizes metrics; no cookies are needed.
  let raw = "";
  try {
    const reader = request.body?.getReader();
    if (!reader)
      return Response.json({ ok: false, code: "invalid_request" }, { status: 400, headers });
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return Response.json({ ok: false, code: "request_too_large" }, { status: 413, headers });
      }
      raw += decoder.decode(next.value, { stream: true });
    }
    raw += decoder.decode();
  } catch {
    return Response.json({ ok: false, code: "invalid_request" }, { status: 400, headers });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, code: "invalid_request" }, { status: 400, headers });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success)
    return Response.json({ ok: false, code: "invalid_request" }, { status: 400, headers });
  const { verifyPushTrackCapability } = await import("@/lib/push-track-token.server");
  const claim = verifyPushTrackCapability(parsed.data.trackToken);
  if (
    !claim ||
    claim.notificationId !== parsed.data.notificationId ||
    claim.campaignId !== parsed.data.campaignId
  ) {
    return Response.json(
      { ok: false, code: "tracking_capability_invalid_or_legacy" },
      { status: 403, headers },
    );
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // A v2 legacy worker reports its explicit display completion as delivered.
  const { data, error } = await supabaseAdmin.rpc(
    "record_push_tracking_receipt" as never,
    {
      p_delivery_id: claim.deliveryId,
      p_notification_id: claim.notificationId,
      p_campaign_id: claim.campaignId,
      p_recipient_id: claim.recipientId,
      p_registration_id: claim.registrationId,
      p_registration_version: claim.registrationVersion,
      p_expires_at: new Date(claim.exp * 1000).toISOString(),
      p_event: parsed.data.type === "delivered" ? "displayed" : parsed.data.type,
    } as never,
  );
  if (error) {
    const bindingError = error.message?.includes("push_receipt_binding_invalid");
    return Response.json(
      { ok: false, code: bindingError ? "receipt_binding_invalid" : "receipt_unavailable" },
      { status: bindingError ? 403 : 503, headers },
    );
  }
  const receipt = data as unknown as {
    recorded?: unknown;
    duplicate?: unknown;
    metrics_version?: unknown;
  } | null;
  if (
    receipt?.recorded !== true ||
    typeof receipt.duplicate !== "boolean" ||
    receipt.metrics_version !== 2
  ) {
    return Response.json({ ok: false, code: "receipt_unverified" }, { status: 503, headers });
  }
  return Response.json({ ok: true, duplicate: receipt.duplicate, metrics_version: 2 }, { headers });
}
export const Route = createFileRoute("/api/public/push-track")({
  server: {
    handlers: {
      POST: ({ request }) => handlePushTrack(request),
      OPTIONS: ({ request }) => handlePushTrack(request),
    },
  },
});
