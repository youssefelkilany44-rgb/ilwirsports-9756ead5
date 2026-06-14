import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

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
        const { campaignId, notificationId, type } = parsed.data;

        // Per-user history stamp
        if (notificationId) {
          const stamp = new Date().toISOString();
          let patch: Record<string, unknown> | null = null;
          if (type === "clicked") patch = { clicked_at: stamp, opened_at: stamp };
          else if (type === "opened") patch = { opened_at: stamp };
          else if (type === "delivered") patch = { delivered_at: stamp, status: "delivered" };
          if (patch) {
            await supabaseAdmin
              .from("notification_history")
              .update(patch as never)
              .eq("id", notificationId);
          }
        }

        // Per-campaign aggregate counter
        if (campaignId) {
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
