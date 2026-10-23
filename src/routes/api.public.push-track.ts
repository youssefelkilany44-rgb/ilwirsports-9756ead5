import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isUnackedDelivery } from "@/lib/push-delivery-stamp";

/**
 * Tracking endpoint pinged by the FCM service worker when a notification is
 * shown ("delivered" — for foreground sync only), opened, or clicked. Bumps
 * the per-campaign counter and stamps the per-user notification_history row
 * when a `notificationId` is supplied.
 */
const ALLOWED_ORIGINS = [
  "https://ilwirsports.app",
  "https://www.ilwirsports.app",
  "https://ilwirsports.lovable.app",
  "https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app",
  "https://id-preview--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app",
];

export const Route = createFileRoute("/api/public/push-track")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Origin allowlist — service worker / browser only. Blocks arbitrary HTTP
        // clients replaying notificationId UUIDs to inflate analytics counters.
        const origin = request.headers.get("origin") || "";
        const referer = request.headers.get("referer") || "";
        const sourceOk =
          ALLOWED_ORIGINS.includes(origin) ||
          ALLOWED_ORIGINS.some((o) => referer.startsWith(o + "/"));
        if (!sourceOk) {
          return new Response("Forbidden", { status: 403 });
        }
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return new Response("Bad request", { status: 400 });
        }
        const parsed = z
          .object({
            campaignId: z.string().uuid().optional(),
            notificationId: z.string().uuid().optional(),
            trackToken: z.string().max(128).optional(),
            type: z.enum([
              "opened",
              "clicked",
              "delivered",
              "route_resolved",
              "route_failed",
              "installed",
            ]),
          })
          .safeParse(body);
        if (!parsed.success) return new Response("Bad request", { status: 400 });
        const { campaignId, notificationId, trackToken, type } = parsed.data;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { verifyPushTrackToken } = await import("@/lib/push-track-token.server");

        // Per-user history stamp
        // Only the device that received the push holds the server-signed token
        // for this notificationId; without it, history rows are never touched.
        if (notificationId && verifyPushTrackToken(notificationId, trackToken)) {
          const stamp = new Date().toISOString();
          let patch: Record<string, unknown> | null = null;
          let stampCol: string | null = null;
          if (type === "clicked") {
            patch = { clicked_at: stamp };
            stampCol = "clicked_at";
          } else if (type === "opened") {
            patch = { opened_at: stamp };
            stampCol = "opened_at";
          } else if (type === "delivered") {
            patch = { delivered_at: stamp, status: "delivered" };
            stampCol = "delivered_at";
          }
          if (patch && stampCol) {
            // Write-once, recent-only: the notification UUID is a capability held
            // by the recipient's device; stamps can't be overwritten or replayed
            // against old rows.
            const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
            if (stampCol === "delivered_at") {
              // D-196: most rows are inserted without delivered_at, so the
              // column DEFAULT now() fills it with the insert time and an
              // `IS NULL` guard could never match. A row is still un-acked
              // while delivered_at is NULL (outbox rows) or equals created_at
              // (DEFAULT now() — same transaction timestamp). Compare-and-set
              // on the value we read keeps the stamp write-once.
              const { data: cur } = await supabaseAdmin
                .from("notification_history")
                .select("delivered_at,created_at")
                .eq("id", notificationId)
                .gte("created_at", since)
                .maybeSingle();
              const row = cur as { delivered_at: string | null; created_at: string } | null;
              if (row && isUnackedDelivery(row)) {
                const q = supabaseAdmin
                  .from("notification_history")
                  .update(patch as never)
                  .eq("id", notificationId);
                await (row.delivered_at === null
                  ? q.is("delivered_at", null)
                  : q.eq("delivered_at", row.delivered_at));
              }
            } else {
              await supabaseAdmin
                .from("notification_history")
                .update(patch as never)
                .eq("id", notificationId)
                .is(stampCol, null)
                .gte("created_at", since);
            }
            if (type === "clicked") {
              await supabaseAdmin
                .from("notification_history")
                .update({ opened_at: stamp } as never)
                .eq("id", notificationId)
                .is("opened_at", null)
                .gte("created_at", since);
            }
          }
        }

        // Per-campaign aggregate counter
        // Only count when the caller holds the signed token for a notification
        // that actually belongs to this campaign.
        let campaignVerified = false;
        if (campaignId && notificationId && verifyPushTrackToken(notificationId, trackToken)) {
          const { data: nh } = await supabaseAdmin
            .from("notification_history")
            .select("campaign_id")
            .eq("id", notificationId)
            .maybeSingle();
          campaignVerified = (nh as { campaign_id: string | null } | null)?.campaign_id === campaignId;
        }
        if (campaignId && campaignVerified) {
          const col =
            type === "clicked"
              ? "clicked_count"
              : type === "opened"
                ? "opened_count"
                : type === "delivered"
                  ? "delivered_count"
                  : null;
          if (col) {
            const { data: row } = await supabaseAdmin
              .from("push_campaigns")
              .select(`id,${col}`)
              .eq("id", campaignId)
              .maybeSingle();
            if (row) {
              const current = ((row as unknown as Record<string, number>)[col] as number) ?? 0;
              await supabaseAdmin
                .from("push_campaigns")
                .update({ [col]: current + 1 } as never)
                .eq("id", campaignId);
            }
          }
        }

        return Response.json({ ok: true });
      },
    },
  },
});
