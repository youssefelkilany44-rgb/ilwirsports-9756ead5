/**
 * Broadcast dispatcher.
 *
 * Triggered every 5 min by pg_cron. Finds notification_campaigns whose
 * scheduled_for is in the past and status='queued', then dispatches each.
 * Per-row dispatchCampaign() atomically claims it (status -> 'sending')
 * before fanning out, so two overlapping cron ticks won't double-send.
 *
 * Auth: this is a /api/public/* route. We additionally require the
 * Supabase anon `apikey` header so we don't accept totally unauthenticated
 * POSTs.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { dispatchCampaign } from "@/lib/broadcasts.functions";

export const Route = createFileRoute("/api/public/hooks/broadcast-dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = request.headers.get("apikey");
        const expected =
          process.env.SUPABASE_PUBLISHABLE_KEY ||
          process.env.SUPABASE_ANON_KEY ||
          "";
        if (!expected || apiKey !== expected) {
          return new Response("Unauthorized", { status: 401 });
        }

        const nowIso = new Date().toISOString();
        const { data: due, error } = await supabaseAdmin
          .from("notification_campaigns")
          .select("id")
          .eq("status", "queued")
          .lte("scheduled_for", nowIso)
          .order("scheduled_for", { ascending: true })
          .limit(20);
        if (error) {
          return Response.json({ error: error.message }, { status: 500 });
        }

        const results: Array<{ id: string; sent: number; skipped: number; status: string }> = [];
        for (const row of due ?? []) {
          const r = await dispatchCampaign(row.id);
          results.push({ id: row.id, ...r });
        }
        return Response.json({ processed: results.length, results });
      },
    },
  },
});
